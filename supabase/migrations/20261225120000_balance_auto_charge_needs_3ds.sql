-- ============================================================================
-- Charging the balance to the saved card needs a 3D Secure deposit.
--
-- Unattended balance charges were turned off on 16 Oct 2026
-- (sq_balance_auto_charge = 0) because banks refused them for want of
-- authentication. Checkout now asks for 3DS when the deposit saves the card,
-- which is what a later unattended charge relies on. The webhook records
-- whether the cardholder really passed it.
--
-- sq_open_balance: with the switch on, only a job whose deposit card was
-- authenticated goes to the worker ('due'). Every other job (older deposits,
-- wallets, Klarna) is still asked to pay ('requested').
--
-- The switch itself is NOT changed here: it stays 0.
-- ============================================================================

alter table public.job_payments
  add column if not exists card_authenticated boolean not null default false;

comment on column public.job_payments.card_authenticated is
  'Deposit rows: the cardholder passed a 3D Secure challenge when the card was saved.';

CREATE OR REPLACE FUNCTION public.sq_open_balance(p_submission_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_js      job_submissions%rowtype;
  v_price   int;
  v_basis   text;
  v_paid    int;
  v_balance int;
  v_dep     job_payments%rowtype;
  v_days    int;
  v_auto    boolean := app_config_num('sq_balance_auto_charge', 0) >= 1;
  v_due     timestamptz;
begin
  select * into v_js from job_submissions where id = p_submission_id;
  if not found or v_js.accepted_client_quote_id is null then return 0; end if;

  -- Already open (or already settled) — nothing to do.
  if exists (select 1 from job_payments
              where submission_id = p_submission_id and kind = 'balance'
                and status in ('due', 'requested', 'failed', 'paid', 'pending')) then
    return 0;
  end if;

  select client_price_pence, price_basis into v_price, v_basis
    from client_quotes where id = v_js.accepted_client_quote_id;
  if v_price is null then return 0; end if;

  select coalesce(sum(amount_pence), 0) into v_paid
    from job_payments
   where submission_id = p_submission_id and kind = 'deposit' and status = 'paid';

  v_balance := v_price - v_paid;
  if v_balance <= 0 then return 0; end if;   -- rate 1.0: the flag-off path

  -- Carry the saved card forward from the deposit. Without it the worker has
  -- nothing to charge and every balance falls straight through to the link.
  select * into v_dep from job_payments
   where submission_id = p_submission_id and kind = 'deposit' and status = 'paid'
   order by paid_at desc limit 1;
  -- Only a card the bank authenticated is worth charging unattended.
  v_auto := v_auto and coalesce(v_dep.card_authenticated, false)
            and v_dep.stripe_customer_id is not null
            and v_dep.stripe_payment_method_id is not null;

  v_days := app_config_num('sq_balance_terms_days', 7)::int;
  v_due  := now() + make_interval(days => v_days);

  -- 'requested' = the customer pays (link or transfer); 'due' = the worker
  -- charges the saved card. The worker claims only 'due'.
  insert into job_payments (submission_id, client_quote_id, amount_pence, status, kind,
                            expires_at, due_at, stripe_customer_id, stripe_payment_method_id)
  values (p_submission_id, v_js.accepted_client_quote_id, v_balance,
          case when v_auto then 'due' else 'requested' end, 'balance',
          v_due, v_due, v_dep.stripe_customer_id, v_dep.stripe_payment_method_id);

  perform log_job_event(p_submission_id, 'balance_due', null, null, 'system', null,
    format('balance of %s pence %s, %s', v_balance,
           case when v_auto then 'due' else 'requested' end,
           case when v_days > 0 then format('within %s days of sign-off', v_days)
                else 'on receipt' end),
    jsonb_build_object('amount_pence', v_balance, 'total_pence', v_price,
                       'deposit_pence', v_paid, 'terms_days', v_days, 'auto_charge', v_auto,
                       'invoice_in', v_js.contractor_invoice_path is not null));

  perform sq_notify_once(p_submission_id, coalesce(v_js.contact_email, 'unknown'),
    case when v_auto then 'sq_balance_due' else 'sq_balance_request' end,
    v_js.contact_email, jsonb_build_object(
      'submission_id', p_submission_id,
      'client_token', v_js.client_token,
      'due_at', v_due,
      'contact_name', v_js.contact_name,
      'amount_pence', v_balance,
      'total_pence', v_price,
      'deposit_pence', v_paid,
      'terms_days', v_days,
      'price_basis', v_basis,
      'invoice_in', v_js.contractor_invoice_path is not null,
      'contractor_business_name',
        (select business_name from contractors where id = v_js.awarded_contractor_id)));

  return v_balance;
end;
$function$;

revoke all on function public.sq_open_balance(uuid) from public, anon, authenticated;
grant execute on function public.sq_open_balance(uuid) to service_role;
