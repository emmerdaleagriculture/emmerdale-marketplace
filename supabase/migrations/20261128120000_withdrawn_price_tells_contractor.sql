-- Withdrawing a price now tells the contractor, with the admin's reason
-- (until now the admin had to write to them by hand, and the reason stayed in
-- the job log). sq_price_withdrawn, once per price, with the link back to the
-- job: their invitation is back to 'viewed', so they can send a fresh price.
-- p_notify = false is for the times the admin has already told them (a phone
-- call) or the contractor is a test account.
--
-- The new argument changes the signature, so the old function is dropped
-- first: an overload with a defaulted fifth argument would make PostgREST's
-- four-argument call ambiguous.
--
-- Deploy send-emails first (it must know sq_price_withdrawn), then this.
-- The app passes p_notify only after this is applied.

drop function if exists public.sq_withdraw_client_quote(uuid, uuid, uuid, text);

create or replace function public.sq_withdraw_client_quote(
  p_submission_id uuid,
  p_client_quote_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_notify boolean default true
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cq client_quotes%rowtype;
  v_js job_submissions%rowtype;
  v_ct contractors%rowtype;
  v_inv uuid;
  v_token text;
  v_told boolean := false;
begin
  if coalesce(trim(p_reason), '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'no_reason');
  end if;

  select * into v_cq from client_quotes
   where id = p_client_quote_id and submission_id = p_submission_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  -- An accepted price has a deposit behind it: that is a cancellation.
  if v_cq.status <> 'active' then
    return jsonb_build_object('ok', false, 'reason', v_cq.status);
  end if;

  update client_quotes
     set status = 'closed', withdrawn_at = now()
   where id = v_cq.id;

  update contractor_quotes
     set superseded_by = id
   where id = v_cq.contractor_quote_id and superseded_by is null
  returning invitation_id into v_inv;

  update job_invitations set status = 'viewed'
   where id = v_inv and status = 'priced';

  if p_notify then
    select * into v_js from job_submissions where id = v_cq.submission_id;
    select * into v_ct from contractors where id = v_cq.contractor_id;
    select token into v_token from job_invitations
     where submission_id = v_cq.submission_id and contractor_id = v_cq.contractor_id;
    if v_ct.email is not null then
      v_told := sq_notify_once(v_cq.submission_id, v_cq.contractor_id::text || ':withdrawn:' || v_cq.id,
        'sq_price_withdrawn', v_ct.email, jsonb_build_object(
          'service', sq_service_label(v_js.service_id, v_js.service_verbatim),
          'postcode_district', split_part(v_js.postcode, ' ', 1),
          'reason', trim(p_reason),
          'job_open', v_js.status = 'quotes_receiving',
          'token', v_token));
    end if;
  end if;

  perform log_job_event(
    v_cq.submission_id, 'price_withdrawn', null, null, 'operator', p_actor_id, trim(p_reason),
    jsonb_build_object(
      'client_quote_id', v_cq.id,
      'contractor_id', v_cq.contractor_id,
      'client_price_pence', v_cq.client_price_pence,
      'contractor_told', v_told
    )
  );

  return jsonb_build_object('ok', true, 'told', v_told);
end;
$function$;

-- Admin only, through the service role (see 20260922 PostgREST exposure:
-- anon/authenticated get EXECUTE by default privileges, so revoke by name).
revoke all on function public.sq_withdraw_client_quote(uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.sq_withdraw_client_quote(uuid, uuid, uuid, text, boolean) to service_role;
