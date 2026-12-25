'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { notifyAdmins } from '@/lib/adminNotify';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getUser, isAdminEmail } from '@/lib/auth';
import type { FormState } from '@/lib/form';
import { formatGBP, poundsInputToPence } from '@/lib/sealedQuotes/money';
import { removeJobMessagePhotos } from '@/lib/sealedQuotes/messagePhotos';

async function assertAdmin() {
  const user = await getUser();
  if (!user || !isAdminEmail(user.email)) throw new Error('Not authorised');
  return user;
}

function refresh(id: string) {
  revalidatePath(`/admin/submissions/${id}`);
  revalidatePath('/admin/submissions');
  revalidatePath('/admin/ops');
  revalidatePath('/admin/metrics');
}

/**
 * Operator: classify an unmatched submission and send it out. Distribution
 * only runs from `confirmed`, so this is the unmatched queue's exit.
 */
export async function classifyAndDistributeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const serviceId = Number(formData.get('service_id'));
  if (!id || !Number.isInteger(serviceId) || serviceId <= 0) {
    return { error: 'Pick a service first.' };
  }

  const admin = createServiceRoleClient();
  const { error: upErr } = await admin
    .from('job_submissions')
    .update({ service_id: serviceId })
    .eq('id', id)
    .eq('status', 'confirmed');
  if (upErr) return { error: `Could not classify: ${upErr.message}` };

  const { data, error } = await admin.rpc('distribute_submission', { p_submission_id: id });
  if (error) return { error: `Distribution failed: ${error.message}` };
  refresh(id);
  const res = data as { ok: boolean; invited?: number; status?: string };
  return {
    ok: true,
    message:
      res.invited !== undefined
        ? `Classified and sent to ${res.invited} contractor${res.invited === 1 ? '' : 's'}.`
        : `Classified. Status now ${res.status ?? 'unchanged'}.`,
  };
}

/**
 * Operator: set or correct a job's service at any stage, without sending it
 * anywhere. Classify & distribute only exists for a confirmed job; once a job
 * is out or awarded its label still matters — it is what the contractor's
 * page, the emails and the homepage board call the work — and a customer's
 * first-mentioned word ("Spraying, rotivating, seeding…") is often not it.
 */
export async function setServiceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const serviceId = Number(formData.get('service_id'));
  if (!id || !Number.isInteger(serviceId) || serviceId <= 0) return { error: 'Pick a service.' };

  // Further services the customer also wants (display only, never routing).
  // The primary is never also an "also"; an empty selection clears the list.
  const alsoIds = Array.from(
    new Set(
      formData
        .getAll('also_service_ids')
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0 && n !== serviceId),
    ),
  );

  const admin = createServiceRoleClient();
  const { data: before } = await admin
    .from('job_submissions')
    .select('status, also_service_ids, service:services(name)')
    .eq('id', id)
    .maybeSingle();
  if (!before) return { error: 'Not found.' };
  const alsoBeforeIds = (before.also_service_ids ?? []) as number[];
  const { data: svcRows } = await admin
    .from('services')
    .select('id, name')
    .in('id', [serviceId, ...alsoIds, ...alsoBeforeIds]);
  const nameOf = new Map((svcRows ?? []).map((r) => [r.id, r.name]));
  const svc = nameOf.has(serviceId) ? { name: nameOf.get(serviceId)! } : null;
  if (!svc) return { error: 'Unknown service.' };
  if (alsoIds.some((sid) => !nameOf.has(sid))) return { error: 'Unknown service in “also wanted”.' };
  const alsoNames = alsoIds.map((sid) => nameOf.get(sid)!);
  const alsoBeforeNames = alsoBeforeIds.map((sid) => nameOf.get(sid)).filter((n): n is string => !!n);

  const from = (before.service as { name: string } | null)?.name ?? null;
  const alsoBefore = alsoBeforeIds.join(',');
  if (from === svc.name && alsoBefore === alsoIds.join(',')) return { ok: true, message: 'No change.' };

  const { error } = await admin
    .from('job_submissions')
    .update({ service_id: serviceId, also_service_ids: alsoIds })
    .eq('id', id);
  if (error) return { error: error.message };
  // job_events refuses an operator action without a reason (§29); the change
  // itself is the reason, and it keeps the old label on record.
  // Say what actually changed, and keep the old "also" list on record too.
  const list = (names: string[]) => (names.length ? names.join(', ') : 'none');
  const changes: string[] = [];
  if (from !== svc.name) changes.push(`Service set: ${from ?? '(unclassified)'} → ${svc.name}`);
  if (alsoBefore !== alsoIds.join(','))
    changes.push(`Also wanted: ${list(alsoBeforeNames)} → ${list(alsoNames)}`);
  const alsoText = alsoNames.length ? `; also ${alsoNames.join(', ')}` : '';
  await admin.rpc('log_job_event', {
    p_job_id: id,
    p_event_type: 'service_changed',
    p_from: null,
    p_to: null,
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: changes.join('. '),
    p_metadata: { from, to: svc.name, also_from: alsoBeforeNames, also: alsoNames },
  });
  refresh(id);
  revalidatePath('/');
  return { ok: true, message: `Service set to ${svc.name}${alsoText}.` };
}

/** Operator: (re-)run distribution for a confirmed submission. */
export async function distributeNowAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('distribute_submission', { p_submission_id: id });
  if (error) return { error: `Distribution failed: ${error.message}` };
  refresh(id);
  const res = data as { ok: boolean; invited?: number; skipped?: boolean; status?: string };
  if (res.skipped) return { error: `Not distributable from status "${res.status}".` };
  return { ok: true, message: `Sent to ${res.invited ?? 0} contractor${res.invited === 1 ? '' : 's'}.` };
}

/** Operator: cancel a job. Reason required and logged (§29). */
export async function cancelJobAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!reason) return { error: 'A reason is required. It goes in the audit log.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('status')
    .eq('id', id)
    .maybeSingle();
  if (!js) return { error: 'Not found.' };
  if (!['confirmed', 'distributed', 'quotes_receiving', 'accepted_awaiting_payment'].includes(js.status)) {
    return { error: `Can’t cancel from status "${js.status}".` };
  }

  const { error: upErr } = await admin
    .from('job_submissions')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', js.status);
  if (upErr) return { error: upErr.message };

  await admin
    .from('job_invitations')
    .update({ status: 'closed_stale' })
    .eq('submission_id', id)
    .in('status', ['sent', 'viewed', 'priced']);
  await admin
    .from('client_quotes')
    .update({ status: 'closed' })
    .eq('submission_id', id)
    .in('status', ['active', 'accepted']);
  await admin.rpc('log_job_event', {
    p_job_id: id,
    p_event_type: 'status_change',
    p_from: js.status,
    p_to: 'cancelled',
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: reason,
    p_metadata: {},
  });
  refresh(id);
  return { ok: true, message: 'Cancelled and logged.' };
}

/**
 * Operator: record first contact on the contractor's behalf (§25).
 *
 * Contact is assumed rather than chased (the ops board no longer flags an
 * awarded job), but the record is still worth having when we learn of it —
 * a contractor who called and never tapped "I've contacted the customer" on
 * /won. This makes the same
 * awarded → contacted move, logged as the operator with the reason — and
 * WITHOUT time_to_first_contact, because the moment we heard about it is not
 * the moment it happened, and the supply-health figures should not pretend
 * otherwise.
 */
export async function markContactedAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!reason) return { error: 'Say how you know. It goes in the audit log.' };

  const admin = createServiceRoleClient();
  const { data: updated, error } = await admin
    .from('job_submissions')
    .update({ status: 'contacted' })
    .eq('id', id)
    .eq('status', 'awarded')
    .select('id');
  if (error) return { error: error.message };
  if (!updated?.length) return { error: 'Only an awarded job can be marked contacted.' };

  await admin.rpc('log_job_event', {
    p_job_id: id,
    p_event_type: 'status_change',
    p_from: 'awarded',
    p_to: 'contacted',
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: reason,
    p_metadata: { recorded_by_operator: true },
  });
  refresh(id);
  return { ok: true, message: 'Marked contacted.' };
}

/**
 * Operator: record that the contractor has been paid for this job.
 *
 * Payouts go by bank transfer, by hand; this is the record of one, so the
 * money page stops counting the job as owed. Amount and day are the
 * operator's — what was actually sent and when — defaulting on the form to
 * the contractor's price and today. One per job; a mistake is undone with
 * removePayoutAction and recorded again.
 */
export async function recordPayoutAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const amount = poundsInputToPence(String(formData.get('amount') ?? ''));
  const paidOn = String(formData.get('paid_on') ?? '');
  const note = String(formData.get('note') ?? '').trim() || null;
  if (!amount) return { error: 'Enter the amount sent, e.g. 250 or 250.00.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return { error: 'Pick the day it was paid.' };

  const admin = createServiceRoleClient();
  const { data: sub } = await admin
    .from('job_submissions')
    .select('awarded_contractor_id, status, contact_name, service_verbatim, service:services(name)')
    .eq('id', id)
    .maybeSingle();
  if (!sub?.awarded_contractor_id) return { error: 'This job has no contractor to pay.' };

  const { error } = await admin.from('contractor_payouts').insert({
    submission_id: id,
    contractor_id: sub.awarded_contractor_id,
    amount_pence: amount,
    paid_on: paidOn,
    note,
    recorded_by: user.id,
  });
  if (error) {
    return { error: error.code === '23505' ? 'A payout is already recorded for this job.' : error.message };
  }

  await admin.rpc('log_job_event', {
    p_job_id: id,
    p_event_type: 'contractor_paid',
    p_from: sub.status,
    p_to: sub.status,
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: `Payout of ${formatGBP(amount)} sent ${paidOn}`,
    p_metadata: { amount_pence: amount, paid_on: paidOn },
  });
  // The note sq_invoice_received promised: the money has gone. Recording the
  // payout is the only moment anyone knows that, so this is where it is sent.
  const { data: contractor } = await admin
    .from('contractors')
    .select('email')
    .eq('id', sub.awarded_contractor_id)
    .maybeSingle();
  if (contractor?.email) {
    const paidOnLabel = new Date(`${paidOn}T12:00:00Z`).toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Europe/London',
    });
    const { error: mailErr } = await admin.from('pending_emails').insert({
      kind: 'sq_payout_sent',
      to_email: contractor.email,
      payload: {
        submission_id: id,
        contact_name: sub.contact_name,
        service: (sub.service as { name: string } | null)?.name ?? sub.service_verbatim ?? null,
        amount_pence: amount,
        paid_on: paidOnLabel,
      },
    });
    if (mailErr) console.error('[sq] payout-sent email not queued:', mailErr);
  }

  refresh(id);
  revalidatePath('/admin/money');
  return { ok: true, message: `Recorded ${formatGBP(amount)} paid. ${contractor?.email ? 'The contractor has been told' : 'No contractor email to tell'}.` };
}

/** Operator: take back a payout recorded by mistake. */
export async function removePayoutAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');

  const admin = createServiceRoleClient();
  const { data: removed, error } = await admin
    .from('contractor_payouts')
    .delete()
    .eq('submission_id', id)
    .select('amount_pence, paid_on');
  if (error) return { error: error.message };
  if (!removed?.length) return { error: 'No payout recorded on this job.' };

  const { data: sub } = await admin.from('job_submissions').select('status').eq('id', id).maybeSingle();
  await admin.rpc('log_job_event', {
    p_job_id: id,
    p_event_type: 'contractor_payout_removed',
    p_from: sub?.status ?? null,
    p_to: sub?.status ?? null,
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: `Removed payout record of ${formatGBP(removed[0].amount_pence)} (${removed[0].paid_on})`,
    p_metadata: {},
  });
  refresh(id);
  revalidatePath('/admin/money');
  return { ok: true, message: 'Payout record removed.' };
}

/** Operator: mark the work complete → triggers the rating request. */
export async function markCompletedAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!reason) return { error: 'A reason is required. It goes in the audit log.' };

  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('mark_submission_completed', {
    p_submission_id: id,
    p_operator_id: user.id,
    p_reason: reason,
  });
  if (error) return { error: error.message };
  const res = data as { ok: boolean; reason?: string; status?: string };
  if (!res.ok) return { error: `Can’t complete from status "${res.status ?? res.reason}".` };
  refresh(id);
  return { ok: true, message: 'Marked complete. The customer gets a rating request.' };
}

/**
 * Operator: retract a contractor's note from the customer's price card.
 *
 * Nothing reviews a note between the contractor writing it and the customer
 * reading it (submit_contractor_quote publishes in the same transaction), so
 * this is the only control over one that shouldn't have gone out. It clears
 * the published copy on client_quotes; what the contractor actually wrote
 * stays on contractor_quotes, because the log of a complaint is the thing you
 * need when you take it up with them.
 */
export async function clearClientNoteAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  const clientQuoteId = String(formData.get('client_quote_id') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!submissionId || !clientQuoteId) return { error: 'Missing the quote.' };
  // job_events carries `check (actor_type <> 'operator' or reason is not
  // null)` — "an unlogged manual change is indefensible (§29)". A Clear
  // button with no reason is exactly what that constraint is for.
  if (!reason) return { error: 'Say why you are pulling it.' };

  const admin = createServiceRoleClient();
  const { data: before } = await admin
    .from('client_quotes')
    .select('contractor_note')
    .eq('id', clientQuoteId)
    .maybeSingle();

  // Log BEFORE clearing, and refuse to clear if the log fails. The other
  // order leaves the customer-visible change made and unrecorded, which is
  // the state the constraint exists to prevent.
  const { error: logError } = await admin.rpc('log_job_event', {
    p_job_id: submissionId,
    p_event_type: 'note_retracted',
    p_from: null,
    p_to: null,
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: reason,
    p_metadata: { client_quote_id: clientQuoteId, note: before?.contractor_note ?? null },
  });
  if (logError) {
    console.error('[admin] log_job_event note_retracted failed:', logError);
    return { error: 'Could not record the retraction, so nothing was changed.' };
  }

  const { error } = await admin.rpc('sq_clear_client_note', { p_client_quote_id: clientQuoteId });
  if (error) {
    console.error('[admin] sq_clear_client_note failed:', error);
    return { error: 'Could not clear that note. Try again.' };
  }

  refresh(submissionId);
  return { ok: true, message: 'Note cleared.' };
}

/**
 * Operator: take a whole price off the customer's list — an hourly rate
 * sent as a job price (CGS Ltd, 21 Oct 2026), or anything else that should
 * never have stood. sq_withdraw_client_quote does it in one transaction:
 * the price closed and marked withdrawn (so the admin list's range leaves
 * it out), the contractor's quote no longer standing (position, market
 * data), their invitation back to 'viewed' so they can price again, and
 * the reason logged and, unless no_notify is ticked, sent to the
 * contractor in their admin messages and by email (sq_price_withdrawn).
 */
export async function withdrawClientQuoteAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  const clientQuoteId = String(formData.get('client_quote_id') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!submissionId || !clientQuoteId) return { error: 'Missing the price.' };
  if (!reason) return { error: 'Say why you are withdrawing it.' };
  const notify = formData.get('no_notify') !== '1';

  const { data, error } = await createServiceRoleClient().rpc('sq_withdraw_client_quote', {
    p_submission_id: submissionId,
    p_client_quote_id: clientQuoteId,
    p_actor_id: user.id,
    p_reason: reason,
    p_notify: notify,
  });
  if (error) {
    console.error('[admin] sq_withdraw_client_quote failed:', error);
    return { error: 'Could not withdraw that price, so nothing was changed. Try again.' };
  }
  const result = data as { ok: boolean; reason?: string; told?: boolean; emailed?: boolean } | null;
  if (!result?.ok) {
    return {
      error:
        result?.reason === 'not_found'
          ? 'That price is not on this job.'
          : `That price is ${result?.reason ?? 'no longer live'}, so there is nothing to withdraw. Reload and check.`,
    };
  }

  refresh(submissionId);
  return {
    ok: true,
    message: !result.told
      ? 'withdrawn, contractor not told'
      : result.emailed
        ? 'withdrawn, contractor messaged and emailed'
        : 'withdrawn, contractor messaged on the site (no email address)',
  };
}

/**
 * Operator: delete a job outright — for test jobs and junk, where cancelling
 * would leave a fake customer in the boards forever.
 *
 * admin_delete_submission does the work in one transaction and refuses
 * anything that has reached payment or award: those are financial records,
 * and cancelling is the tool for them. The job's own audit log goes with it,
 * so the record of the delete is an email to the admins instead.
 */
export async function deleteJobAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!id) return { error: 'Missing the job.' };
  if (!reason) return { error: 'Say why. It goes in the email that records the delete.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('status, raw_text, postcode, contact_name, contact_email, created_at')
    .eq('id', id)
    .maybeSingle();
  if (!js) return { error: 'Not found. It may already be deleted.' };

  const { data, error } = await admin.rpc('admin_delete_submission', { p_submission_id: id });
  if (error) return { error: `Could not delete: ${error.message}` };
  const res = data as { ok: boolean; reason?: string; status?: string; photo_paths?: string[] };
  if (!res.ok) {
    if (res.reason === 'payments' || res.reason === 'status') {
      return {
        error: `Can’t delete a job at "${res.status}": it involves money or an award. Cancel it instead.`,
      };
    }
    return { error: 'Not found. It may already be deleted.' };
  }

  // Photos live in storage, outside the transaction. A failure here leaves
  // orphaned files, never a half-deleted job, so it is logged and not fatal.
  if (res.photo_paths?.length) {
    const { error: rmError } = await admin.storage.from('job-photos').remove(res.photo_paths);
    if (rmError) console.error('[admin] job photo removal failed:', rmError.message);
  }
  // And anything sent in the messages, which the delete cascade took with it.
  await removeJobMessagePhotos(id);

  await notifyAdmins(
    `Job deleted: ${id.slice(0, 8)}`,
    `${user.email} deleted a job.\n\n` +
      `Reason:   ${reason}\n` +
      `Status:   ${js.status}\n` +
      `Created:  ${js.created_at}\n` +
      `Postcode: ${js.postcode ?? '—'}\n` +
      `Contact:  ${js.contact_name ?? '—'} ${js.contact_email ? `<${js.contact_email}>` : ''}\n\n` +
      `Their words:\n${js.raw_text ?? '—'}\n\nSubmission id: ${id}`,
  );

  revalidatePath('/admin/submissions');
  revalidatePath('/admin/ops');
  revalidatePath('/admin/metrics');
  revalidatePath('/');
  redirect('/admin/submissions');
}

/**
 * Operator: the customer asked their contractor for more, and the contractor
 * has priced it to us. admin_add_extra_work books it as a job of its own,
 * held for that contractor with their price already on it, and the customer
 * is emailed the price to accept and pay a deposit on — the normal checkout,
 * so balance, payout and invoice need nothing new.
 */
export async function addExtraWorkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const id = String(formData.get('submission_id') ?? '');
  const description = String(formData.get('description') ?? '').trim();
  const basis = String(formData.get('price_basis') ?? 'unspecified');
  const reason = String(formData.get('reason') ?? '').trim();
  const pence = poundsInputToPence(String(formData.get('price') ?? ''));
  if (!id) return { error: 'Missing the job.' };
  if (description.length < 3) return { error: 'Say what the extra work is.' };
  if (pence === null) return { error: 'Enter the contractor’s price in pounds, e.g. 1760.' };
  if (!reason) return { error: 'Say where the price came from, e.g. “Nick’s email of 25 Sept”.' };

  const { data, error } = await createServiceRoleClient().rpc('admin_add_extra_work', {
    p_submission_id: id,
    p_description: description,
    p_contractor_price_pence: pence,
    p_price_basis: basis,
    p_actor_id: user.id,
    p_reason: reason,
  });
  const res = data as { ok: boolean; reason?: string; id?: string; client_price_pence?: number } | null;
  if (error || !res?.ok) {
    if (error) console.error('[admin] admin_add_extra_work failed:', error.message);
    const why: Record<string, string> = {
      not_booked: 'Extra work can only be added to a booked job.',
      bad_description: 'Keep the description between 3 and 200 characters.',
      bad_price: 'Enter a price above zero.',
      bad_basis: 'Pick a VAT option.',
    };
    return { error: why[res?.reason ?? ''] ?? 'That didn’t go through. Nothing was sent.' };
  }
  refresh(id);
  if (res.id) refresh(res.id);
  return {
    ok: true,
    message: `Sent to the customer at ${formatGBP(res.client_price_pence ?? 0)}. They accept and pay the deposit on their job page.`,
  };
}

/**
 * A moderator's decision on a held message (20260930140000_message_moderation).
 * Approving delivers it and sends the email posting it would have;
 * rejecting leaves it with its sender, marked as not delivered.
 */
export async function moderateMessageAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  const messageId = String(formData.get('message_id') ?? '');
  const approve = formData.get('decision') === 'approve';
  if (!submissionId || !messageId) return { error: 'Missing the message.' };

  const { data, error } = await createServiceRoleClient().rpc('sq_moderate_message', {
    p_message_id: messageId,
    p_approve: approve,
  });
  const res = data as { ok: boolean; reason?: string } | null;
  if (error || !res?.ok) {
    if (error) console.error('[admin] moderate message failed:', error.message);
    return { error: res?.reason === 'not_held' ? 'Already decided.' : 'That didn’t go through. Try again.' };
  }
  revalidatePath(`/admin/submissions/${submissionId}`);
  return { ok: true };
}

/**
 * Operator: the balance arrived by bank transfer. Settles it the same way a
 * card settlement would (job to 'paid', paid email, invoice request, payout
 * due) with no Stripe intent on the row. Allowed while the balance is 'due'
 * as well as 'failed' — settling a due row is what stops the worker charging
 * the card for money that is already in the bank.
 */
export async function markBalanceTransferredAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  const paymentId = String(formData.get('payment_id') ?? '');
  const note = String(formData.get('note') ?? '').trim() || null;
  if (!submissionId || !paymentId) return { error: 'Missing payment.' };

  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('sq_mark_balance_transferred', {
    p_payment_id: paymentId,
    p_actor: user.id,
    p_note: note,
  });
  if (error) return { error: error.message };
  const res = data as { ok?: boolean; reason?: string } | null;
  if (!res?.ok) {
    return { error: res?.reason === 'not_a_balance' ? 'Only a balance can be marked this way.' : `Couldn’t mark it (${res?.reason ?? 'unknown'}).` };
  }
  refresh(submissionId);
  revalidatePath('/admin/money');
  return { ok: true };
}

/**
 * Operator keys in the contractor's invoice figure: an invoice that came by
 * email, or one uploaded before the contractor's own form existed. Same
 * function as that form (sq_record_invoice_amount), with the operator named
 * so the job's record never says the contractor confirmed something they
 * did not type. A matching figure asks the customer for the quoted balance
 * now; a different one waits for apply or decline. Only ever starts a
 * record: the SQL refuses where a figure is already pending or decided.
 */
export async function recordInvoiceAmountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  const invoicedPence = poundsInputToPence(String(formData.get('invoiced') ?? ''));
  const note = String(formData.get('note') ?? '').trim().slice(0, 1000) || null;
  if (!submissionId) return { error: 'Missing job.' };
  if (invoicedPence === null) return { error: 'Enter the invoice total in pounds.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('awarded_contractor_id')
    .eq('id', submissionId)
    .maybeSingle();
  if (!js?.awarded_contractor_id) return { error: 'No awarded contractor on this job.' };

  const { data, error } = await admin.rpc('sq_record_invoice_amount', {
    p_submission_id: submissionId,
    p_contractor_id: js.awarded_contractor_id,
    p_invoiced_pence: invoicedPence,
    p_note: note,
    p_operator_id: user.id,
  });
  if (error) return { error: error.message };
  const res = data as
    | { ok?: boolean; reason?: string; status?: string; quoted_pence?: number; balance_opened_pence?: number }
    | null;
  if (!res?.ok) {
    if (res?.reason === 'no_reason') return { error: 'It differs from the quote, so say why in the note.' };
    if (res?.reason === 'no_quote') return { error: 'This job has no accepted quote to compare with.' };
    if (res?.reason?.startsWith('already_')) return { error: 'A figure is already recorded for this job. Refresh the page.' };
    return { error: `Couldn’t record that (${res?.reason ?? 'unknown'}).` };
  }
  refresh(submissionId);
  revalidatePath('/admin/money');
  if (res.status === 'applied') {
    return { ok: true, message: 'That figure is already the applied price. Nothing changed.' };
  }
  if (res.status === 'matches') {
    return {
      ok: true,
      message: res.balance_opened_pence
        ? `Recorded as matching the quote. The customer has been asked for the ${formatGBP(res.balance_opened_pence)} balance.`
        : 'Recorded as matching the quote. The customer already has, or has paid, their balance.',
    };
  }
  return { ok: true, message: `Recorded: ${formatGBP(invoicedPence)} against a ${formatGBP(res.quoted_pence ?? 0)} quote.` };
}

/**
 * Operator: the contractor's invoice came to a different figure from the
 * quote. "apply" makes it the price (sq_apply_invoice_amount: re-prices at
 * the quote's own markup, replaces any open balance request, asks the
 * customer for what the new total leaves unpaid); "decline" pays the quote.
 */
export async function decideInvoiceAmountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  const decision = String(formData.get('decision') ?? '');
  const note = String(formData.get('note') ?? '').trim().slice(0, 1000) || null;
  if (!submissionId) return { error: 'Missing job.' };
  if (decision !== 'apply' && decision !== 'decline') return { error: 'Pick one.' };

  const { data, error } = await createServiceRoleClient().rpc(
    decision === 'apply' ? 'sq_apply_invoice_amount' : 'sq_decline_invoice_amount',
    { p_submission_id: submissionId, p_actor: user.id, p_note: note },
  );
  if (error) return { error: error.message };
  const res = data as
    | { ok?: boolean; reason?: string; due_pence?: number; refund_pence?: number; balance_opened_pence?: number }
    | null;
  if (!res?.ok) {
    if (res?.reason === 'not_pending') return { error: 'This has already been decided. Refresh the page.' };
    if (res?.reason === 'paid_out') return { error: 'The payout has already been recorded, so the price can’t change now.' };
    return { error: `Couldn’t do that (${res?.reason ?? 'unknown'}).` };
  }
  refresh(submissionId);
  revalidatePath('/admin/money');
  if (decision === 'decline') {
    return {
      ok: true,
      message: res.balance_opened_pence
        ? `Done. The payout stays at the quoted amount, and the customer has been asked for ${formatGBP(res.balance_opened_pence)}.`
        : 'Done. The payout stays at the quoted amount. The customer already has, or has paid, their balance.',
    };
  }
  if (res.refund_pence) {
    return {
      ok: true,
      message: `Done. The customer has paid ${formatGBP(res.refund_pence)} more than the new total: refund it by hand.`,
    };
  }
  return {
    ok: true,
    message: res.due_pence
      ? `Done. The customer has been asked for ${formatGBP(res.due_pence)}.`
      : 'Done. The new total is already covered by what the customer has paid.',
  };
}

/**
 * Operator: ask the customer for the balance now, at the quoted price,
 * without waiting for the contractor's invoice (sq_open_balance; a no-op
 * when one is already open or settled).
 */
export async function requestBalanceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const submissionId = String(formData.get('submission_id') ?? '');
  if (!submissionId) return { error: 'Missing job.' };

  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('sq_open_balance', { p_submission_id: submissionId });
  if (error) return { error: error.message };
  const pence = Number(data ?? 0);
  if (!pence) return { error: 'Nothing was opened: a balance is already open or settled, or the job has no accepted price.' };
  // The customer has been emailed for money: that must be on the record.
  const { error: logErr } = await admin.rpc('log_job_event', {
    p_job_id: submissionId,
    p_event_type: 'balance_requested_by_operator',
    p_from: null,
    p_to: null,
    p_actor_type: 'operator',
    p_actor_id: user.id,
    p_reason: 'balance requested without waiting for the invoice',
    p_metadata: { amount_pence: pence },
  });
  if (logErr) {
    console.error('[sq] balance request not logged:', logErr.message);
    refresh(submissionId);
    return { error: `The customer has been asked for ${formatGBP(pence)}, but it couldn’t be logged. Tell Tom.` };
  }
  refresh(submissionId);
  revalidatePath('/admin/money');
  return { ok: true, message: `Done. The customer has been asked for ${formatGBP(pence)}.` };
}
