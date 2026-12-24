-- ============================================================================
-- Hay, straw and haylage are never held back.
--
-- A new job can be held for one contractor (the 24h first refusal by
-- separate agreement) and then for members (the members' first look: Premium
-- 12h ahead of Pro, up to 7 days, 24h if nobody answers) before the market
-- sees it. For hay that buys nothing: the fee is a flat sum a bale whatever
-- the order and whatever the supplier's tier (20261129120000), and a customer
-- who wants 20 bales this week, often to collect, is not helped by a
-- supplier 144 miles away having it first (job 56de4d25, 24 Dec 2026).
--
-- services.members_first (default true) says whether a service's new jobs
-- may be held. Hay (16) is false: its jobs go to every supplier in reach at
-- once. Both holds check it: the first refusal in distribute_submission and
-- sq_start_premium_window (which open_submission_to_market also goes
-- through, so a held job's fallback can't start a members' hold either).
-- A repeat sent to the customer's own named contractor is the customer's
-- choice and is unchanged.
-- ============================================================================

alter table public.services
  add column if not exists members_first boolean not null default true;
comment on column public.services.members_first is
  'False: new jobs for this service go to the whole market at once, with no first refusal and no members'' first look (hay, 2026-12-24).';

update public.services set members_first = false where id = 16;

create or replace function public.sq_service_members_first(p_service_id integer)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((select s.members_first from services s where s.id = p_service_id), true);
$$;
revoke execute on function public.sq_service_members_first(integer) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.distribute_submission(p_submission_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_js         job_submissions%rowtype;
  v_allowlist  jsonb;
  v_match      record;
  v_invited    int := 0;
  v_too_far    int := 0;
  v_direct     contractors%rowtype;
  v_opens      timestamptz;
  v_last_price int;
  v_last_at    timestamptz;
  v_unavailable boolean := false;
  v_fr_id      text;
  v_first      boolean := false;
  v_premium    boolean := false;
begin
  select * into v_js from job_submissions where id = p_submission_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_js.status <> 'confirmed' then
    return jsonb_build_object('ok', true, 'skipped', true, 'status', v_js.status);
  end if;

  if v_js.client_token is null then
    update job_submissions set client_token = sq_token() where id = v_js.id
      returning client_token into v_js.client_token;
  end if;

  v_allowlist := coalesce(
    (select value from app_config where key = 'sq_test_contractor_allowlist'), '[]'::jsonb);

  -- Same contractor: offered to them alone, if they are still someone we send
  -- work to. County coverage is not re-checked — they did this job before.
  if v_js.preferred_contractor_id is not null then
    select ct.* into v_direct
      from contractors ct
     where ct.id = v_js.preferred_contractor_id
       and ct.status = 'approved'
       and ct.vetted_at is not null
       -- Their email bounces: they would never see the offer, and the
       -- customer would wait out the whole window for nobody.
       and not email_undeliverable(ct.email)
       and (jsonb_array_length(v_allowlist) = 0
            or ct.email in (select jsonb_array_elements_text(v_allowlist)));

    if v_direct.id is null then
      v_unavailable := true;
      update job_submissions set preferred_contractor_id = null where id = v_js.id;
    else
      v_opens := now() + make_interval(hours => app_config_num('sq_direct_window_hours', 48)::int);
      select cq.contractor_price_pence, prev.awarded_at
        into v_last_price, v_last_at
        from job_submissions prev
        join client_quotes clq    on clq.id = prev.accepted_client_quote_id
        join contractor_quotes cq on cq.id = clq.contractor_quote_id
       where prev.id = v_js.repeat_of
         and prev.awarded_contractor_id = v_direct.id;
      perform sq_invite_contractor(v_js.id, v_direct.id, jsonb_build_object(
        'direct', true,
        'market_opens_at', v_opens,
        'last_price_pence', v_last_price,
        'last_job_at', v_last_at));
      v_invited := 1;
    end if;

  -- First refusal: a new (non-repeat) job in the contractor's counties.
  -- Not for a service that is never held (services.members_first false: hay).
  elsif v_js.repeat_of is null and sq_service_members_first(v_js.service_id) then
    v_fr_id := (select value #>> '{}' from app_config where key = 'sq_first_refusal_contractor_id');
    if v_fr_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select ct.* into v_direct
        from contractors ct
        join contractor_counties cc
          on cc.contractor_id = ct.id and cc.county_id = v_js.county_id
       where ct.id = v_fr_id::uuid
         -- Only within the contractor's reach: HPM's counties run 80+ miles
         -- from its base, and an out-of-range offer is a decline and a delay.
         and sq_in_invite_range(v_js.lat, v_js.lng, ct.base_lat, ct.base_lng, sq_invite_radius(ct.invite_radius_miles, v_js.service_id))
         and ct.status = 'approved'
         and ct.vetted_at is not null
         and not email_undeliverable(ct.email)
         and (jsonb_array_length(v_allowlist) = 0
              or ct.email in (select jsonb_array_elements_text(v_allowlist)));

      if v_direct.id is not null then
        v_first := true;
        v_opens := now() + make_interval(hours => app_config_num('sq_first_refusal_window_hours', 24)::int);
        update job_submissions
           set preferred_contractor_id = v_direct.id, first_refusal = true
         where id = v_js.id;
        perform sq_invite_contractor(v_js.id, v_direct.id, jsonb_build_object(
          'direct', true,
          'first_refusal', true,
          'market_opens_at', v_opens));
        v_invited := 1;
      end if;
    end if;
  end if;

  -- Premium members in range get it before the market: up to
  -- sq_premium_window_hours, or until every one of them has priced or passed.
  if v_direct.id is null and v_js.repeat_of is null then
    v_invited := sq_start_premium_window(v_js.id);
    if v_invited > 0 then
      v_premium := true;
      select market_opens_at into v_opens from job_submissions where id = v_js.id;
    end if;
  end if;

  if v_direct.id is null and not v_premium then
    for v_match in
      select ct.id,
             sq_in_invite_range(v_js.lat, v_js.lng, ct.base_lat, ct.base_lng, sq_invite_radius(ct.invite_radius_miles, v_js.service_id)) as near
        from contractors ct
        join contractor_counties cc on cc.contractor_id = ct.id
       where cc.county_id = v_js.county_id
         and ct.status = 'approved'
         and ct.vetted_at is not null
         and sq_contractor_wants_job(ct, v_js)
         and (jsonb_array_length(v_allowlist) = 0
              or ct.email in (select jsonb_array_elements_text(v_allowlist)))
    loop
      if not v_match.near then
        v_too_far := v_too_far + 1;
      elsif sq_invite_contractor(v_js.id, v_match.id) then
        v_invited := v_invited + 1;
      end if;
    end loop;
  end if;

  if v_invited = 0 then
    update job_submissions set status = 'no_matches' where id = v_js.id;
    perform log_job_event(v_js.id, 'status_change', 'confirmed', 'no_matches', 'system', null, null,
      jsonb_build_object('county_id', v_js.county_id, 'service_id', v_js.service_id,
                         'too_far', v_too_far));
    perform sq_notify_once(v_js.id, coalesce(v_js.contact_email, 'unknown'), 'sq_no_matches',
      v_js.contact_email, sq_job_facts(v_js.id) || jsonb_build_object('contact_name', v_js.contact_name));
    perform sq_notify_once(v_js.id, '__admin__', 'sq_no_matches', '__admin__',
      sq_job_facts(v_js.id) || jsonb_build_object('supply_gap', true, 'too_far', v_too_far));
    return jsonb_build_object('ok', true, 'invited', 0, 'status', 'no_matches', 'too_far', v_too_far);
  end if;

  update job_submissions
     set status = 'distributed',
         distributed_at = now(),
         expires_at = greatest(coalesce(v_opens, now()), now())
                      + make_interval(days => app_config_num('sq_job_expiry_days', 7)::int),
         market_opens_at = v_opens
   where id = v_js.id;
  perform log_job_event(v_js.id, 'status_change', 'confirmed', 'distributed', 'system', null, null,
    jsonb_build_object('invited_count', v_invited, 'direct_contractor_id', v_direct.id,
                       'direct_unavailable', v_unavailable, 'first_refusal', v_first,
                       'premium_window', v_premium, 'too_far', v_too_far));

  -- A first-refusal or premium-window job reads to the customer as an
  -- ordinary one: no name, no date.
  perform sq_notify_once(v_js.id, coalesce(v_js.contact_email,'unknown'), 'sq_portal_link',
    v_js.contact_email, jsonb_build_object(
      'client_token', v_js.client_token, 'contact_name', v_js.contact_name,
      'direct_contractor', case when v_first or v_premium then null else v_direct.business_name end,
      'market_opens_at', case when v_first or v_premium then null else v_opens end,
      'direct_unavailable', v_unavailable));

  return jsonb_build_object('ok', true, 'invited', v_invited, 'too_far', v_too_far,
                            'direct', v_direct.id is not null, 'first_refusal', v_first,
                            'premium_window', v_premium);
end;
$function$;

CREATE OR REPLACE FUNCTION public.sq_start_premium_window(p_submission_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_js      job_submissions%rowtype;
  v_id      uuid;
  v_open    uuid[] := '{}';
  v_waiting uuid[] := '{}';
  v_n       int := 0;
  v_hours   int := app_config_num('sq_premium_window_hours', 168)::int;
  v_reply   int := app_config_num('sq_premium_reply_hours', 24)::int;
  v_head    int := app_config_num('sq_open_first_hours', 2)::int;
  v_staged  boolean := false;
  v_opens   timestamptz;
  v_extra   jsonb;
begin
  select * into v_js from job_submissions where id = p_submission_id;
  if not found or v_js.premium_window or v_js.repeat_of is not null
     or v_js.extra_work_of is not null or v_hours <= 0
     or not sq_service_members_first(v_js.service_id) then
    return 0;
  end if;

  v_opens := now() + make_interval(hours => v_hours);
  -- The deadline the no-reply rule works to, said in the invitation.
  v_extra := jsonb_build_object('premium', true, 'market_opens_at', v_opens,
                                'reply_by', now() + make_interval(hours => v_reply));

  -- The candidates, read once and sorted by tier.
  select coalesce(array_agg(c.contractor_id) filter (where c.is_open), '{}'),
         coalesce(array_agg(c.contractor_id) filter (where not c.is_open), '{}')
    into v_open, v_waiting
    from sq_premium_candidates(v_js.id) c;

  -- A head start only when there is someone to have it and someone to wait.
  v_staged := v_head > 0 and cardinality(v_open) > 0 and cardinality(v_waiting) > 0;

  if v_staged then
    foreach v_id in array v_open loop
      if sq_invite_contractor(v_js.id, v_id,
           v_extra || jsonb_build_object('open_first', true, 'open_first_hours', v_head)) then
        update job_invitations set premium_offer = true, open_first = true
         where submission_id = v_js.id and contractor_id = v_id;
        v_n := v_n + 1;
      end if;
    end loop;
    -- Every Open member turned out unreachable: no head start after all.
    if v_n = 0 then v_staged := false; end if;
  end if;

  if not v_staged then
    foreach v_id in array (v_open || v_waiting) loop
      if sq_invite_contractor(v_js.id, v_id, v_extra) then
        update job_invitations set premium_offer = true
         where submission_id = v_js.id and contractor_id = v_id;
        v_n := v_n + 1;
      end if;
    end loop;
  end if;

  if v_n > 0 then
    update job_submissions
       set premium_window = true,
           premium_started_at = now(),
           market_opens_at = v_opens,
           open_first_until = case when v_staged
                                   then now() + make_interval(hours => v_head) end,
           expires_at = greatest(coalesce(expires_at, now()),
             v_opens + make_interval(days => app_config_num('sq_job_expiry_days', 7)::int))
     where id = v_js.id;
    perform log_job_event(v_js.id, 'premium_window', null, null, 'system', null, null,
      jsonb_build_object('invited', v_n, 'market_opens_at', v_opens,
                         'open_first', v_staged, 'premium_waiting',
                         case when v_staged then cardinality(v_waiting) else 0 end));
  end if;
  return v_n;
end;
$function$;
