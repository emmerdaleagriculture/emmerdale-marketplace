-- Free accounts can price at most 4 jobs a calendar month (2026-11-29).
-- A job counts in the UK month its first confirmed price was sent; revising
-- it later is free. Pro and Premium (contractor_is_premium) have no limit.
-- The number is app_config sq_free_monthly_job_limit; 0 or less = no limit.

insert into public.app_config (key, value)
values ('sq_free_monthly_job_limit', '4'::jsonb)
on conflict (key) do nothing;

-- Jobs this contractor first priced this UK calendar month.
create or replace function public.sq_free_jobs_this_month(p_contractor_id uuid)
 returns integer
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select count(*)::int from (
    select submission_id
      from contractor_quotes
     where contractor_id = p_contractor_id and confirmed_by_contractor
     group by submission_id
    having min(created_at) >= (date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London')
  ) j;
$function$;

-- Whether pricing this job would take a free account over the limit.
create or replace function public.sq_free_job_limit_reached(p_contractor_id uuid, p_submission_id uuid)
 returns boolean
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
declare
  v_limit int := coalesce(app_config_num('sq_free_monthly_job_limit', 4), 4)::int;
begin
  if v_limit <= 0 or contractor_is_premium(p_contractor_id) then return false; end if;
  if exists (select 1 from contractor_quotes
              where contractor_id = p_contractor_id and submission_id = p_submission_id
                and confirmed_by_contractor) then
    return false;
  end if;
  return sq_free_jobs_this_month(p_contractor_id) >= v_limit;
end;
$function$;

revoke all on function public.sq_free_jobs_this_month(uuid) from public, anon, authenticated;
revoke all on function public.sq_free_job_limit_reached(uuid, uuid) from public, anon, authenticated;
grant execute on function public.sq_free_jobs_this_month(uuid) to service_role;
grant execute on function public.sq_free_job_limit_reached(uuid, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.submit_contractor_quote(p_token text, p_quote_type text, p_price_pence integer, p_rate_value_pence integer, p_rate_minimum_pence integer, p_site_visit boolean, p_notes text, p_valid_until date, p_source text, p_confirmed boolean, p_price_basis text DEFAULT 'unspecified'::text, p_note_to_client text DEFAULT NULL::text, p_unit_label text DEFAULT NULL::text, p_unit_quantity numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_inv job_invitations%rowtype;
  v_js job_submissions%rowtype;
  v_prior contractor_quotes%rowtype;
  v_prior_cq_status text;
  v_acres numeric;
  v_price int;
  v_new_id uuid;
  v_confirm_token text;
  v_note text;
  v_unit text;
begin
  select * into v_inv from job_invitations where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  select * into v_js from job_submissions where id = v_inv.submission_id for update;

  if v_js.status not in ('distributed','quotes_receiving','accepted_awaiting_payment') then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if v_inv.status in ('declined','closed_awarded','closed_stale') then
    return jsonb_build_object('ok', false, 'reason', 'declined');
  end if;
  -- Old invitation links still work as links; a suspended contractor cannot price.
  if exists (select 1 from contractors where id = v_inv.contractor_id and status = 'suspended') then
    return jsonb_build_object('ok', false, 'reason', 'suspended');
  end if;
  -- A second contact attempt: jobs still arrive, pricing needs a paid membership.
  if contractor_paid_only(v_inv.contractor_id) then
    return jsonb_build_object('ok', false, 'reason', 'upgrade_required');
  end if;
  -- Free accounts price up to sq_free_monthly_job_limit jobs a calendar month
  -- (UK time). Revising a job already priced never counts again.
  if sq_free_job_limit_reached(v_inv.contractor_id, v_js.id) then
    return jsonb_build_object('ok', false, 'reason', 'monthly_limit');
  end if;
  if p_quote_type not in ('total','rate','unit') then
    return jsonb_build_object('ok', false, 'reason', 'bad_type');
  end if;
  if coalesce(p_price_basis, 'unspecified') not in ('unspecified','inc_vat','no_vat') then
    return jsonb_build_object('ok', false, 'reason', 'bad_basis');
  end if;

  v_note := nullif(left(trim(coalesce(p_note_to_client, '')), 200), '');
  v_unit := nullif(left(trim(coalesce(p_unit_label, '')), 24), '');

  if p_quote_type = 'rate' then
    if p_rate_value_pence is null or p_rate_value_pence <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'bad_rate');
    end if;
    v_acres := coalesce(v_js.area_mapped_value,
                        case when v_js.area_unit = 'acres' then v_js.area_value end);
    if v_acres is null or v_acres <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'rate_needs_area');
    end if;
    v_price := greatest(round(p_rate_value_pence * v_acres)::int,
                        coalesce(p_rate_minimum_pence, 0));
  elsif p_quote_type = 'unit' then
    -- Both halves, or it is not a price the customer can accept.
    if p_rate_value_pence is null or p_rate_value_pence <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'bad_rate');
    end if;
    if p_unit_quantity is null or p_unit_quantity <= 0 or v_unit is null then
      return jsonb_build_object('ok', false, 'reason', 'unit_needs_quantity');
    end if;
    v_price := greatest(round(p_rate_value_pence * p_unit_quantity)::int,
                        coalesce(p_rate_minimum_pence, 0));
  else
    if p_price_pence is null or p_price_pence <= 0 then
      return jsonb_build_object('ok', false, 'reason', 'bad_price');
    end if;
    v_price := p_price_pence;
  end if;

  if p_valid_until is not null and v_js.expires_at is not null
     and p_valid_until > v_js.expires_at::date then
    p_valid_until := v_js.expires_at::date;
  end if;

  select * into v_prior from contractor_quotes
   where submission_id = v_js.id and contractor_id = v_inv.contractor_id
     and superseded_by is null and confirmed_by_contractor
   order by created_at desc limit 1;

  if v_prior.id is not null then
    select status into v_prior_cq_status
      from client_quotes where contractor_quote_id = v_prior.id;
    if v_prior_cq_status = 'accepted' then
      return jsonb_build_object('ok', false, 'reason', 'accepted_pending_payment');
    end if;
  end if;

  if p_confirmed = false then v_confirm_token := sq_token(); end if;

  if coalesce(p_confirmed, true) and v_prior.id is not null then
    update contractor_quotes set superseded_by = v_prior.id where id = v_prior.id;
  end if;

  insert into contractor_quotes (
    submission_id, contractor_id, invitation_id, quote_type,
    contractor_price_pence, rate_value_pence, rate_minimum_pence,
    notes_internal, site_visit_required, valid_until,
    source, confirmed_by_contractor, confirm_token, price_basis,
    note_to_client, unit_label, unit_quantity
  ) values (
    v_js.id, v_inv.contractor_id, v_inv.id, p_quote_type,
    v_price, p_rate_value_pence, p_rate_minimum_pence,
    nullif(trim(coalesce(p_notes,'')), ''), coalesce(p_site_visit, false),
    coalesce(p_valid_until, coalesce(v_js.expires_at::date, current_date + 7)),
    p_source, coalesce(p_confirmed, true), v_confirm_token,
    coalesce(p_price_basis, 'unspecified'),
    v_note,
    case when p_quote_type = 'unit' then v_unit end,
    case when p_quote_type = 'unit' then p_unit_quantity end
  ) returning id into v_new_id;

  if coalesce(p_confirmed, true) and v_prior.id is not null then
    update contractor_quotes set superseded_by = v_new_id where id = v_prior.id;
    update client_quotes set status = 'superseded'
     where contractor_quote_id = v_prior.id and status = 'active';
    insert into invitation_events (invitation_id, contractor_id, event_type)
    values (v_inv.id, v_inv.contractor_id, 'revised');
  else
    insert into invitation_events (invitation_id, contractor_id, event_type, metadata)
    values (v_inv.id, v_inv.contractor_id,
            case when coalesce(p_confirmed, true) then 'priced' else 'confirm_pending' end,
            jsonb_build_object('time_to_price_seconds',
              extract(epoch from now() - v_inv.sent_at)::int));
  end if;

  if coalesce(p_confirmed, true) then
    perform sq_publish_quote(v_new_id);
    return jsonb_build_object('ok', true, 'quote_id', v_new_id);
  end if;

  insert into pending_emails (kind, to_email, payload)
  select 'sq_quote_confirm', ct.email, jsonb_build_object(
    'confirm_token', v_confirm_token,
    'amount_pence', v_price,
    'service', sq_service_label(v_js.service_id, v_js.service_verbatim),
    'postcode_district', split_part(v_js.postcode, ' ', 1))
  from contractors ct where ct.id = v_inv.contractor_id;
  return jsonb_build_object('ok', true, 'quote_id', v_new_id, 'pending_confirm', true);
end;
$function$;
