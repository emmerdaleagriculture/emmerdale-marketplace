-- The invoice asks reach contractors by text and app notification, not only
-- email: sign-off (sq_completion_confirmed, "the customer has confirmed the
-- job is done, send your invoice"), paid in full (sq_invoice_request) and the
-- chase (sq_invoice_chase). Nothing is paid until the invoice is in, and an
-- emailed-only ask sat unanswered for 6 days in Dec 2026.
--
-- Deploy send-emails FIRST (it renders these kinds); until then a queued
-- text fails "nothing to render" and a push is skipped.

drop trigger if exists pending_emails_queue_push on public.pending_emails;
create trigger pending_emails_queue_push
  after insert on public.pending_emails
  for each row
  when (new.kind = any (array[
    'sq_invitation', 'sq_award_won', 'sq_message_to_contractor', 'sq_payout_sent',
    'application_approved',
    'sq_completion_confirmed', 'sq_invoice_request', 'sq_invoice_chase',
    'sq_first_quote', 'sq_new_quotes', 'sq_message_to_client', 'sq_completion_confirm',
    'sq_quotes_nudge_1', 'sq_quotes_nudge_2']))
  execute function public.queue_push();

drop trigger if exists pending_emails_queue_sms on public.pending_emails;
create trigger pending_emails_queue_sms
  after insert on public.pending_emails
  for each row
  when (new.kind = any (array[
    'sq_invitation', 'sq_award_won', 'sq_message_to_contractor',
    'sq_completion_confirmed', 'sq_invoice_request', 'sq_invoice_chase',
    'sq_first_quote', 'sq_new_quotes', 'sq_message_to_client']))
  execute function public.queue_contractor_sms();
