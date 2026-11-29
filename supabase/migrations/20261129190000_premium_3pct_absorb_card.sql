-- Premium (the 'open' tier) pricing (2026-11-29): 3% commission, a £25
-- minimum and the £100 cap, and we pay the card costs ourselves unless the
-- cap applies (fee at £100), where the customer's price carries them as for
-- everyone else. Hay, straw and haylage keep £2 a bale with card costs on top.
-- Settings: sq_open_markup_rate (0.03), sq_fee_floor_open_pence (2500).
--
-- The floor and whether card costs were absorbed are kept on client_quotes
-- (fee_floor_pence, fee_absorbs_card) so later changes to a price agree.
-- Fee functions gain p_floor and p_absorb_card; the four-argument versions
-- are dropped first so existing calls don't become ambiguous.
-- Mirrored in src/lib/sealedQuotes/money.ts.
--
-- Active Premium prices on jobs still taking prices are repriced.

insert into public.app_config (key, value) values
  ('sq_open_markup_rate', '0.03'::jsonb),
  ('sq_fee_floor_open_pence', '2500'::jsonb)
on conflict (key) do nothing;

alter table public.client_quotes
  add column if not exists fee_floor_pence integer,
  add column if not exists fee_absorbs_card boolean;

drop function if exists public.client_price_pence(integer, numeric);
drop function if exists public.sq_client_price(integer, numeric, integer, integer);
drop function if exists public.sq_gross_pence(integer, numeric, integer, integer);
drop function if exists public.sq_fee_pence(integer, numeric, integer, integer);

create function public.sq_fee_pence(p_contractor_pence integer, p_rate numeric, p_bales integer default null,
                                    p_cap integer default 10000, p_floor integer default 2000)
 returns numeric
 language sql
 immutable
as $function$
  select case
    when p_bales is not null and p_bales > 0 then 200::numeric * p_bales
    else least(greatest(p_contractor_pence::numeric * p_rate, coalesce(p_floor, 2000)), coalesce(p_cap, 10000))
  end;
$function$;

-- The customer's total before £5 rounding. With p_absorb_card, the card
-- costs come out of our fee, except on a capped fee or hay.
create function public.sq_gross_pence(p_contractor_pence integer, p_rate numeric, p_bales integer default null,
                                      p_cap integer default 10000, p_floor integer default 2000,
                                      p_absorb_card boolean default false)
 returns numeric
 language sql
 immutable
as $function$
  select case
    when coalesce(p_absorb_card, false)
         and (p_bales is null or p_bales <= 0)
         and sq_fee_pence(p_contractor_pence, p_rate, p_bales, p_cap, p_floor) < coalesce(p_cap, 10000)
      then p_contractor_pence + sq_fee_pence(p_contractor_pence, p_rate, p_bales, p_cap, p_floor)
    else (p_contractor_pence + sq_fee_pence(p_contractor_pence, p_rate, p_bales, p_cap, p_floor) + 40) / (1 - 0.015)
  end;
$function$;

create function public.sq_client_price(p_contractor_pence integer, p_rate numeric, p_bales integer default null,
                                       p_cap integer default 10000, p_floor integer default 2000,
                                       p_absorb_card boolean default false)
 returns integer
 language sql
 immutable
as $function$
  select (ceil(sq_gross_pence(p_contractor_pence, p_rate, p_bales, p_cap, p_floor, p_absorb_card) / 500) * 500)::int;
$function$;

create function public.client_price_pence(p_contractor_pence integer, p_rate numeric)
 returns integer
 language sql
 immutable
as $function$
  select sq_client_price(p_contractor_pence, p_rate, null, 10000, 2000, false);
$function$;

CREATE OR REPLACE FUNCTION public.sq_publish_quote(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cq contractor_quotes%rowtype;
  v_js job_submissions%rowtype;
  v_rate numeric;
  v_label text;
  v_ct contractors%rowtype;
  v_premium boolean;
  v_bales int;
  v_cap int;
  v_floor int := 2000;
  v_absorb boolean := false;
  v_client int;
  v_ratio numeric;
begin
  select * into v_cq from contractor_quotes where id = p_quote_id;
  select * into v_js from job_submissions where id = v_cq.submission_id;
  select * into v_ct from contractors where id = v_cq.contractor_id;
  -- The job's own rate: assigned on its first price (a split-test arm, or
  -- the standing rate), and the same for every price on the job after.
  v_rate := sq_job_markup_rate(v_cq.submission_id);
  -- Premium members pay the premium rate on every price, whatever the job's.
  v_premium := contractor_is_premium(v_cq.contractor_id);
  if v_premium then
    v_rate := least(v_rate, app_config_num('sq_premium_markup_rate', 0.05));
  end if;

  -- Hay, straw and haylage: £2 a bale, from the contractor's own count when
  -- they priced per bale, else the bales the customer asked for (20261129).
  if v_js.service_id = 16 then
    v_bales := case when v_cq.unit_label ilike '%bale%' and v_cq.unit_quantity > 0
                    then ceil(v_cq.unit_quantity)::int end;
    if v_bales is null and coalesce(v_js.service_attributes->>'bale_count', '') ~ '^[0-9]{1,6}$' then
      v_bales := nullif((v_js.service_attributes->>'bale_count')::int, 0);
    end if;
  end if;
  -- The cap on our fee: £100 for members, £200 without (20261129170000).
  v_cap := case when v_premium then app_config_num('sq_fee_cap_member_pence', 10000)
                else app_config_num('sq_fee_cap_free_pence', 20000) end::int;
  -- Premium (the 'open' tier): 3%, £25 minimum, and we pay the card costs
  -- unless the £100 cap applies (20261129190000). Hay keeps its own rule.
  if contractor_is_open(v_cq.contractor_id) then
    v_rate := least(v_rate, app_config_num('sq_open_markup_rate', 0.03));
    v_floor := app_config_num('sq_fee_floor_open_pence', 2500)::int;
    v_absorb := true;
  end if;
  v_client := sq_client_price(v_cq.contractor_price_pence, v_rate, v_bales, v_cap, v_floor, v_absorb);
  -- A rate quote's rate and minimum carry the same proportion as the total.
  v_ratio := sq_gross_pence(v_cq.contractor_price_pence, v_rate, v_bales, v_cap, v_floor, v_absorb)
             / v_cq.contractor_price_pence::numeric;

  -- Stable label, shared with the message thread: a contractor who asked the
  -- customer a question before pricing already has one (20260925140000).
  v_label := sq_invitation_label(v_cq.invitation_id);

  insert into client_quotes (
    submission_id, contractor_quote_id, contractor_id,
    client_price_pence, markup_rate, premium,
    client_rate_value_pence, client_rate_minimum_pence,
    contractor_display_label, contractor_rating_avg, contractor_rating_count,
    distance_miles, site_visit_required, valid_until, price_basis,
    contractor_note, unit_label, unit_quantity, fee_bales, fee_cap_pence, fee_floor_pence, fee_absorbs_card
  )
  select
    v_cq.submission_id, v_cq.id, v_cq.contractor_id,
    v_client, v_rate, v_premium,
    -- Rate quotes: the rate itself is marked up to the penny (ceil); the
    -- headline indicative total above gets the full ceil-to-£5 treatment.
    case when v_cq.rate_value_pence is not null
         then ceil(v_cq.rate_value_pence * v_ratio)::int end,
    case when v_cq.rate_minimum_pence is not null
         then ceil(v_cq.rate_minimum_pence * v_ratio)::int end,
    v_label, v_ct.rating_avg, v_ct.rating_count,
    i.distance_miles, v_cq.site_visit_required, v_cq.valid_until, v_cq.price_basis,
    v_cq.note_to_client,
    -- Carried so the customer sees "£12 per bale × 20", not a bare total with
    -- no way to tell how it was arrived at.
    v_cq.unit_label, v_cq.unit_quantity, v_bales, v_cap, v_floor, v_absorb
  from job_invitations i where i.id = v_cq.invitation_id;

  update job_invitations set status = 'priced' where id = v_cq.invitation_id;

  perform log_job_event(v_cq.submission_id, 'quote_received', null, null, 'contractor',
    v_cq.contractor_id, null,
    jsonb_build_object('quote_id', v_cq.id,
      'client_price_pence', v_client));

  -- First price → quotes_receiving + immediate client email (§16a.1).
  -- The note deliberately does NOT go in this email: email cannot be
  -- retracted and toHtml() linkifies anything that looks like a URL.
  if v_js.status = 'distributed' then
    update job_submissions set status = 'quotes_receiving', quotes_notified_at = now()
     where id = v_js.id;
    perform log_job_event(v_js.id, 'status_change', 'distributed', 'quotes_receiving',
      'system', null, null, '{}');
    insert into pending_emails (kind, to_email, payload)
    values ('sq_first_quote', v_js.contact_email, jsonb_build_object(
      'client_token', v_js.client_token,
      'service', sq_service_label(v_js.service_id, v_js.service_verbatim),
      'client_price_pence', v_client,
      'contractor_label', v_label,
      'price_basis', v_cq.price_basis,
      'contact_name', v_js.contact_name,
      'sole_offer', v_js.first_refusal and not v_js.premium_window
                    and v_js.market_opens_at is not null
                    and v_js.preferred_contractor_id = v_cq.contractor_id));
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sq_apply_invoice_amount(p_submission_id uuid, p_actor uuid, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_js      job_submissions%rowtype;
  v_inv     contractor_invoice_amounts%rowtype;
  v_cl      client_quotes%rowtype;
  v_new     int;
  v_paid    int;
  v_due     int;
  v_open    job_payments%rowtype;
  v_payment uuid;
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_js from job_submissions where id = p_submission_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  select * into v_inv from contractor_invoice_amounts where submission_id = p_submission_id for update;
  if not found or v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;
  if v_js.status not in ('completed', 'paid') then
    return jsonb_build_object('ok', false, 'reason', 'status_' || v_js.status);
  end if;
  if exists (select 1 from contractor_payouts where submission_id = p_submission_id) then
    return jsonb_build_object('ok', false, 'reason', 'paid_out');
  end if;

  select * into v_cl from client_quotes where id = v_js.accepted_client_quote_id for update;
  v_new := sq_client_price(v_inv.invoiced_pence, v_cl.markup_rate, v_cl.fee_bales, coalesce(v_cl.fee_cap_pence, 10000), coalesce(v_cl.fee_floor_pence, 2000), coalesce(v_cl.fee_absorbs_card, false));

  select coalesce(sum(amount_pence), 0) into v_paid from job_payments
   where submission_id = v_js.id and status = 'paid';
  v_due := v_new - v_paid;

  -- Whatever was open is superseded, whichever way the total moved.
  for v_open in
    select * from job_payments
     where submission_id = v_js.id and kind = 'balance' and status in ('requested', 'due', 'failed')
     for update
  loop
    update job_payments
       set status = 'expired', expires_at = now(),
           last_error = 'superseded: invoice amount applied'
     where id = v_open.id;
  end loop;

  if v_due > 0 then
    insert into job_payments (submission_id, client_quote_id, amount_pence, status, kind,
                              expires_at, due_at)
    values (v_js.id, v_cl.id, v_due, 'requested', 'balance', now(), now())
    returning id into v_payment;
    -- Collecting again: not paid in full until this one settles.
    if v_js.status = 'paid' then
      update job_submissions set status = 'completed' where id = v_js.id;
      perform log_job_event(v_js.id, 'status_change', 'paid', 'completed', 'operator', p_actor,
        'invoice amount applied; a further balance is due', '{}');
    end if;
  end if;

  -- The invoiced figure is now the price, as a revised site-visit price is:
  -- a total, whatever rate it was first quoted on.
  update contractor_quotes
     set contractor_price_pence = v_inv.invoiced_pence, quote_type = 'total'
   where id = v_cl.contractor_quote_id;
  update client_quotes
     set client_price_pence = v_new,
         client_rate_value_pence = null, client_rate_minimum_pence = null,
         unit_label = null, unit_quantity = null
   where id = v_cl.id;

  update contractor_invoice_amounts
     set status = 'applied', client_before_pence = v_cl.client_price_pence,
         client_after_pence = v_new, decided_at = now(), decided_by = p_actor,
         decision_note = v_note, updated_at = now()
   where submission_id = v_js.id;

  perform log_job_event(v_js.id, 'invoice_amount_applied', null, null, 'operator', p_actor,
    coalesce(v_note, 'customer charged the invoiced amount'),
    jsonb_build_object('quoted_pence', v_inv.quoted_pence, 'invoiced_pence', v_inv.invoiced_pence,
                       'old_client_pence', v_cl.client_price_pence, 'new_client_pence', v_new,
                       'due_pence', v_due, 'payment_id', v_payment));

  if v_due > 0 and v_js.contact_email is not null then
    insert into pending_emails (kind, to_email, payload) values ('sq_balance_revised', v_js.contact_email,
      jsonb_build_object(
        'submission_id', v_js.id,
        'client_token', v_js.client_token,
        'contact_name', v_js.contact_name,
        'contractor_business_name',
          (select business_name from contractors where id = v_js.awarded_contractor_id),
        'old_total_pence', v_cl.client_price_pence,
        'total_pence', v_new,
        'paid_pence', v_paid,
        'amount_pence', v_due,
        'reason', v_inv.note,
        'price_basis', v_cl.price_basis));
  end if;

  return jsonb_build_object('ok', true, 'new_client_pence', v_new,
                            'due_pence', greatest(v_due, 0),
                            'refund_pence', greatest(-v_due, 0));
end;
$function$;

CREATE OR REPLACE FUNCTION public.sq_visit_revise(p_submission_id uuid, p_contractor_id uuid, p_contractor_pence integer, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_js     job_submissions%rowtype;
  v_cl     client_quotes%rowtype;
  v_client int;
  v_paid   int;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_name   text;
begin
  select * into v_js from job_submissions where id = p_submission_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_js.awarded_contractor_id is distinct from p_contractor_id then
    return jsonb_build_object('ok', false, 'reason', 'not_yours');
  end if;
  if v_js.visit_status is distinct from 'awaiting_visit'
     or v_js.status not in ('awarded', 'contacted', 'scheduled') then
    return jsonb_build_object('ok', false, 'reason', 'not_awaiting');
  end if;
  if p_contractor_pence is null or p_contractor_pence <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_price');
  end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 1000 then
    return jsonb_build_object('ok', false, 'reason', 'bad_reason');
  end if;

  select * into v_cl from client_quotes where id = v_js.accepted_client_quote_id;
  v_client := sq_client_price(p_contractor_pence, v_cl.markup_rate, v_cl.fee_bales, coalesce(v_cl.fee_cap_pence, 10000), coalesce(v_cl.fee_floor_pence, 2000), coalesce(v_cl.fee_absorbs_card, false));

  -- A price below what the customer has already paid would need part of the
  -- deposit handed back; that is a conversation, not a button.
  select coalesce(sum(amount_pence), 0) into v_paid from job_payments
   where submission_id = v_js.id and kind = 'deposit' and status = 'paid';
  if v_client < v_paid then
    return jsonb_build_object('ok', false, 'reason', 'below_deposit',
      'min_contractor_pence', greatest(1, v_paid - sq_fee_pence(greatest(1, v_paid - 2000), v_cl.markup_rate, v_cl.fee_bales, coalesce(v_cl.fee_cap_pence, 10000), coalesce(v_cl.fee_floor_pence, 2000))::int));
  end if;
  if v_client = v_cl.client_price_pence then
    return jsonb_build_object('ok', false, 'reason', 'same_price');
  end if;

  update job_submissions
     set visit_status = 'revised',
         visit_revised_contractor_pence = p_contractor_pence,
         visit_revised_client_pence = v_client,
         visit_revision_reason = v_reason,
         visit_prev_status = v_js.status,
         status = 'variation_pending'
   where id = v_js.id;
  perform log_job_event(v_js.id, 'status_change', v_js.status, 'variation_pending', 'contractor',
    p_contractor_id, 'price revised after the site visit',
    jsonb_build_object('old_client_pence', v_cl.client_price_pence, 'new_client_pence', v_client,
                       'new_contractor_pence', p_contractor_pence));

  select business_name into v_name from contractors where id = p_contractor_id;
  perform sq_notify_once(v_js.id, coalesce(v_js.contact_email, 'unknown') || ':visit_revised',
    'sq_visit_revised', v_js.contact_email, jsonb_build_object(
      'client_token', v_js.client_token,
      'contact_name', v_js.contact_name,
      'contractor_business_name', v_name,
      'old_pence', v_cl.client_price_pence,
      'new_pence', v_client,
      'reason', v_reason));
  insert into pending_emails (kind, to_email, payload) values ('admin_direct', '__admin__',
    jsonb_build_object(
      'subject', 'Price revised after a site visit: ' || coalesce(v_name, 'contractor'),
      'text', coalesce(v_name, 'The contractor') || ' revised the price on job ' || v_js.id
        || ' after visiting: ' || round(v_cl.client_price_pence / 100.0, 2)
        || ' → ' || round(v_client / 100.0, 2) || E' (customer price, GBP).\n\nReason: '
        || v_reason || E'\n\nThe customer can accept or decline on their job page.'));
  return jsonb_build_object('ok', true, 'new_client_pence', v_client);
end;
$function$;


do $reprice$
declare
  r record;
  v_rate numeric;
  v_floor int := app_config_num('sq_fee_floor_open_pence', 2500)::int;
  v_new int;
  v_ratio numeric;
  n int := 0;
begin
  for r in
    select cl.id, cl.submission_id, cl.client_price_pence, cl.markup_rate, cl.fee_bales, cl.fee_cap_pence,
           cq.contractor_price_pence, cq.rate_value_pence, cq.rate_minimum_pence
      from client_quotes cl
      join contractor_quotes cq on cq.id = cl.contractor_quote_id
      join job_submissions js on js.id = cl.submission_id
     where cl.status = 'active'
       and js.status in ('distributed', 'quotes_receiving')
       and contractor_is_open(cl.contractor_id)
     for update of cl
  loop
    v_rate := least(r.markup_rate, app_config_num('sq_open_markup_rate', 0.03));
    v_new := sq_client_price(r.contractor_price_pence, v_rate, r.fee_bales, coalesce(r.fee_cap_pence, 10000), v_floor, true);
    v_ratio := sq_gross_pence(r.contractor_price_pence, v_rate, r.fee_bales, coalesce(r.fee_cap_pence, 10000), v_floor, true)
               / r.contractor_price_pence::numeric;
    update client_quotes
       set client_price_pence = v_new,
           markup_rate = v_rate,
           fee_cap_pence = coalesce(r.fee_cap_pence, 10000),
           fee_floor_pence = v_floor,
           fee_absorbs_card = true,
           client_rate_value_pence = case when r.rate_value_pence is not null then ceil(r.rate_value_pence * v_ratio)::int end,
           client_rate_minimum_pence = case when r.rate_minimum_pence is not null then ceil(r.rate_minimum_pence * v_ratio)::int end
     where id = r.id;
    if v_new <> r.client_price_pence then
      perform log_job_event(r.submission_id, 'price_repriced', null, null, 'system', null,
        'Premium: 3%, £25 minimum, card costs paid by us',
        jsonb_build_object('client_quote_id', r.id, 'old_client_pence', r.client_price_pence, 'new_client_pence', v_new));
      n := n + 1;
    end if;
  end loop;
  raise notice 'repriced % active prices', n;
end
$reprice$;
