-- When a job is awarded, the customer gets the contractor's details as well as
-- the other way round: contact name, phone and email go into the "Booked"
-- email. Same function as before with three more keys in the sq_award_client
-- payload; an email template that doesn't know them ignores them.
CREATE OR REPLACE FUNCTION public.award_submission(p_session_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_pay job_payments%rowtype;
  v_js job_submissions%rowtype;
  v_q client_quotes%rowtype;
  v_cq contractor_quotes%rowtype;
  v_ct contractors%rowtype;
  v_inv record;
begin
  select * into v_pay from job_payments where stripe_checkout_session_id = p_session_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_session'); end if;
  if v_pay.status = 'paid' then return jsonb_build_object('ok', true, 'idempotent', true); end if;

  select * into v_js from job_submissions where id = v_pay.submission_id for update;

  -- Duplicate webhook deliveries race to this lock: re-read the payment now
  -- that we hold it, so the loser takes the idempotent path rather than
  -- firing a false MANUAL REFUND alert.
  select * into v_pay from job_payments where id = v_pay.id;
  if v_pay.status = 'paid' then return jsonb_build_object('ok', true, 'idempotent', true); end if;

  update job_payments set status = 'paid', paid_at = now() where id = v_pay.id;
  select * into v_q from client_quotes where id = v_pay.client_quote_id;

  if v_js.status = 'accepted_awaiting_payment' and v_js.accepted_client_quote_id = v_pay.client_quote_id then
    null; -- happy path
  elsif v_js.status = 'quotes_receiving' and v_q.status in ('active','accepted') then
    update job_submissions set accepted_client_quote_id = v_q.id where id = v_js.id;
    update client_quotes set status = 'accepted' where id = v_q.id;
  else
    perform sq_notify_once(v_js.id, '__admin__', 'sq_payment_needs_refund', '__admin__',
      jsonb_build_object('submission_id', v_js.id, 'session_id', p_session_id,
                         'amount_pence', v_pay.amount_pence, 'job_status', v_js.status));
    return jsonb_build_object('ok', false, 'reason', 'job_closed_manual_refund');
  end if;

  select * into v_cq from contractor_quotes where id = v_q.contractor_quote_id;
  select * into v_ct from contractors where id = v_q.contractor_id;

  update job_submissions
     set status = 'awarded', awarded_at = now(), awarded_contractor_id = v_q.contractor_id
   where id = v_js.id;
  perform log_job_event(v_js.id, 'status_change', v_js.status, 'awarded', 'system', null, null,
    jsonb_build_object('session_id', p_session_id, 'client_quote_id', v_q.id));
  perform log_job_event(v_js.id, 'payment_cleared', null, null, 'system', null, null,
    jsonb_build_object('amount_pence', v_pay.amount_pence));

  update client_quotes set contractor_real_name = v_ct.business_name, status = 'accepted'
   where id = v_q.id;

  for v_inv in
    select * from job_invitations
     where submission_id = v_js.id and contractor_id <> v_q.contractor_id
       and status in ('sent','viewed','priced')
  loop
    update job_invitations set status = 'closed_awarded' where id = v_inv.id;
    insert into invitation_events (invitation_id, contractor_id, event_type)
    values (v_inv.id, v_inv.contractor_id, 'closed_awarded');
    perform sq_notify_once(v_js.id, v_inv.contractor_id::text, 'sq_award_lost',
      (select email from contractors where id = v_inv.contractor_id),
      jsonb_build_object('service', sq_service_label(v_js.service_id, v_js.service_verbatim),
                         'postcode_district', split_part(v_js.postcode, ' ', 1)));
  end loop;
  update client_quotes set status = 'closed'
   where submission_id = v_js.id and id <> v_q.id and status in ('active','superseded');

  perform log_job_event(v_js.id, 'contact_released', null, null, 'system', null, null,
    jsonb_build_object('contractor_id', v_q.contractor_id,
                       'fields', jsonb_build_array('name','phone','email','postcode','w3w')));

  perform sq_notify_once(v_js.id, v_q.contractor_id::text, 'sq_award_won', v_ct.email,
    jsonb_build_object(
      'submission_id', v_js.id,
      'service', sq_service_label(v_js.service_id, v_js.service_verbatim),
      'contact_name', v_js.contact_name,
      'contact_phone', v_js.contact_phone,
      'contact_email', v_js.contact_email,
      'postcode', v_js.postcode,
      'gate_w3w', v_js.gate_w3w,
      'contractor_price_pence', v_cq.contractor_price_pence,
      'price_basis', v_cq.price_basis));

  perform sq_notify_once(v_js.id, coalesce(v_js.contact_email,'unknown'), 'sq_award_client',
    v_js.contact_email, jsonb_build_object(
      'client_token', v_js.client_token,
      'contractor_business_name', v_ct.business_name,
      'contractor_contact_name', v_ct.contact_name,
      'contractor_phone', v_ct.phone,
      'contractor_email', v_ct.email,
      'contact_name', v_js.contact_name));

  return jsonb_build_object('ok', true, 'awarded_to', v_q.contractor_id);
end;
$function$;
