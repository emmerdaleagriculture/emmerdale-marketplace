-- Free accounts: 4 jobs a calendar month, priced OR messaged (2026-11-29).
-- One allowance, not two: message 3 customers and price 1 job and the month
-- is used. A job counts in the UK month the contractor first priced it,
-- wrote to the customer on it, or suggested a visit; after that, pricing,
-- revising and messaging on that job are free for good.
-- Replaces the price-only count from 20261129130000. Members, and
-- sq_free_monthly_job_limit <= 0, have no limit (unchanged).

-- Every job this contractor has touched, with when they first did.
create or replace function public.sq_free_job_firsts(p_contractor_id uuid)
 returns table (submission_id uuid, first_at timestamptz)
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select t.submission_id, min(t.at) from (
    select cq.submission_id, cq.created_at as at
      from contractor_quotes cq
     where cq.contractor_id = p_contractor_id and cq.confirmed_by_contractor
    union all
    select jm.submission_id, jm.created_at
      from job_messages jm
      join job_invitations ji on ji.id = jm.invitation_id
     where ji.contractor_id = p_contractor_id and jm.sender = 'contractor'
    union all
    select tv.submission_id, tv.created_at
      from thread_visits tv
      join job_invitations ji on ji.id = tv.invitation_id
     where ji.contractor_id = p_contractor_id and tv.proposed_by = 'contractor'
  ) t
  group by t.submission_id;
$function$;

-- Jobs this contractor first priced or messaged this UK calendar month.
create or replace function public.sq_free_jobs_this_month(p_contractor_id uuid)
 returns integer
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  select count(*)::int from sq_free_job_firsts(p_contractor_id)
   where first_at >= (date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London');
$function$;

-- Whether pricing or messaging on this job would take a free account over
-- the limit. A job they've already priced or messaged on never does.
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
  if exists (select 1 from sq_free_job_firsts(p_contractor_id) f
              where f.submission_id = p_submission_id) then
    return false;
  end if;
  return sq_free_jobs_this_month(p_contractor_id) >= v_limit;
end;
$function$;

revoke all on function public.sq_free_job_firsts(uuid) from public, anon, authenticated;
grant execute on function public.sq_free_job_firsts(uuid) to service_role;

-- sq_post_message: a free contractor's message on a job they haven't touched
-- is refused at the limit (reason monthly_limit), and otherwise uses one of
-- the month's jobs by being sent.
CREATE OR REPLACE FUNCTION public.sq_post_message(p_invitation_id uuid, p_sender text, p_body text, p_checked_as text, p_photo_paths text[] DEFAULT '{}'::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_inv    job_invitations%rowtype;
  v_js     job_submissions%rowtype;
  v_ct     contractors%rowtype;
  v_state  text;
  v_label  text;
  v_id     uuid;
  v_body   text := btrim(coalesce(p_body, ''));
  v_photos text[] := coalesce(p_photo_paths, '{}');
  v_held   boolean;
begin
  if p_sender not in ('client', 'contractor') then
    return jsonb_build_object('ok', false, 'reason', 'bad_sender');
  end if;
  if char_length(v_body) > 2000
     or (char_length(v_body) = 0 and cardinality(v_photos) = 0) then
    return jsonb_build_object('ok', false, 'reason', 'bad_length');
  end if;
  if cardinality(v_photos) > 4 then
    return jsonb_build_object('ok', false, 'reason', 'too_many_photos');
  end if;

  select * into v_inv from job_invitations where id = p_invitation_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  -- A photo must sit in this job's folder: the caller uploaded it there, and
  -- a path into another job's folder would show that job's pictures here.
  if exists (select 1 from unnest(v_photos) p
              where p not like v_inv.submission_id::text || '/%') then
    return jsonb_build_object('ok', false, 'reason', 'bad_photo');
  end if;
  -- Before anything else, and before the label lock: see sq_invitation_label.
  select * into v_js from job_submissions where id = v_inv.submission_id for key share;
  select * into v_ct from contractors where id = v_inv.contractor_id;
  -- A suspended contractor's threads are closed both ways (20261005200000).
  if v_ct.status = 'suspended' then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;

  v_state := sq_thread_state(p_invitation_id);
  if v_state = 'closed' then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if v_state is distinct from p_checked_as then
    return jsonb_build_object('ok', false, 'reason', 'state_changed', 'state', v_state);
  end if;
  -- A second contact attempt: before a job is theirs, writing to the
  -- customer needs a paid membership. A job they hold is not cut off.
  if p_sender = 'contractor' and v_state = 'pre_award' and contractor_paid_only(v_ct.id) then
    return jsonb_build_object('ok', false, 'reason', 'upgrade_required');
  end if;
  -- Free accounts: a message on a new job is one of the month's jobs.
  if p_sender = 'contractor' and v_state = 'pre_award'
     and sq_free_job_limit_reached(v_ct.id, v_js.id) then
    return jsonb_build_object('ok', false, 'reason', 'monthly_limit');
  end if;

  if p_sender = 'client' and v_state = 'pre_award' and v_inv.display_label is null
     and not exists (select 1 from client_quotes
                      where submission_id = v_js.id and contractor_id = v_inv.contractor_id) then
    return jsonb_build_object('ok', false, 'reason', 'no_thread');
  end if;
  v_label := sq_invitation_label(p_invitation_id);

  -- A person typing does not send twenty messages an hour.
  if (select count(*) from job_messages
       where invitation_id = p_invitation_id and sender = p_sender
         and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'reason', 'too_many');
  end if;

  v_held := v_state = 'pre_award' and v_ct.messages_moderated_until > now();

  insert into job_messages (submission_id, invitation_id, sender, body, phase, photo_paths, moderation)
  values (v_js.id, p_invitation_id, p_sender, v_body, v_state, v_photos,
          case when v_held then 'held' end)
  returning id into v_id;

  if v_held then
    insert into pending_emails (kind, to_email, payload)
    values ('admin_direct', '__admin__', jsonb_build_object(
      'subject', 'Message waiting for approval: ' || coalesce(v_ct.business_name, 'contractor'),
      'text',
        case when p_sender = 'client' then 'The customer' else coalesce(v_ct.business_name, 'The contractor') end
        || ' wrote to '
        || case when p_sender = 'client' then coalesce(v_ct.business_name, 'the contractor') else 'the customer' end
        || E' on a job still being priced. It is held until you approve it.\n\n'
        || coalesce(nullif(v_body, ''), '(no words)')
        || case when cardinality(v_photos) > 0
                then E'\n\n[' || cardinality(v_photos) || ' photo(s): look before approving]' else '' end
        || E'\n\nApprove or reject: ' || coalesce(nullif(current_setting('app.site_url', true), ''), 'https://www.emmerdaleagriculture.com')
        || '/admin/submissions/' || v_js.id || '#messages'));
    return jsonb_build_object('ok', true, 'id', v_id, 'held', true);
  end if;

  perform sq_message_alert(v_id);
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$function$;
