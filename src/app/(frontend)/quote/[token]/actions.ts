'use server';

import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { isTokenFormat } from '@/lib/sealedQuotes/tokens';
import { poundsInputToPence } from '@/lib/sealedQuotes/money';
import { CLIENT_NOTE_MAX, MONEY_REFUSAL, clientNoteProblem, hourlyRateProblem } from '@/lib/sealedQuotes/clientNote';
import type { FormState } from '@/lib/form';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getInvitationByToken } from '@/lib/sealedQuotes/data';
import { getRecentOwnBodies, getThreadState, markThreadRead } from '@/lib/sealedQuotes/messages';
import { messageRefusal, MONTHLY_LIMIT_PRICE, normaliseMessage, postRefusal, PAID_ONLY_PRICE } from '@/lib/sealedQuotes/messageText';
import { readMessagePhotos, removeMessagePhotos, uploadMessagePhotos } from '@/lib/sealedQuotes/messagePhotos';
import { flagOffPlatform, holdAfterContactAttempt, recordRefusal } from '@/lib/sealedQuotes/offPlatformAlert';
import { runVisitOp } from '@/lib/sealedQuotes/visits';
import { ownNameAcross, ownNameRefusal } from '@/lib/sealedQuotes/ownName';

export type QuoteActionState = FormState & { closed?: boolean };

/**
 * The contractor's own name in words the customer reads before award
 * (ownName.ts): the refusal to show, or null. Not for an Open member, who
 * deals with the customer directly anyway. No flag either way.
 */
async function ownNameProblem(
  contractorId: string,
  text: string,
  { open, recent = [] }: { open?: boolean; recent?: string[] } = {},
): Promise<string | null> {
  if (!text.trim()) return null;
  const admin = createServiceRoleClient();
  const [{ data: c }, isOpen] = await Promise.all([
    admin.from('contractors').select('business_name, contact_name').eq('id', contractorId).maybeSingle(),
    open ?? admin.rpc('contractor_is_open', { p_contractor_id: contractorId }).then(({ data }) => data === true),
  ]);
  if (!c || isOpen) return null;
  const found = ownNameAcross(text, recent, { businessName: c.business_name, contactName: c.contact_name });
  return found ? ownNameRefusal(found) : null;
}

const QuoteSchema = z.object({
  token: z.string(),
  quote_type: z.enum(['total', 'rate', 'unit']),
  price: z.string().trim().optional().or(z.literal('')),
  rate_value: z.string().trim().optional().or(z.literal('')),
  rate_minimum: z.string().trim().optional().or(z.literal('')),
  unit_label: z.string().trim().max(24).optional().or(z.literal('')),
  unit_quantity: z.string().trim().optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
  // Shown to the customer. Capped generously here so an over-long note gets
  // clientNoteProblem's sentence rather than a bare zod message.
  note_to_client: z.string().trim().max(2000).optional().or(z.literal('')),
  valid_until: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
});

/**
 * Price submission from the tokenised page (§17). One write path: this calls
 * the same submit_contractor_quote RPC that the confirmed email-parse route
 * uses. Late submissions into an awarded job get a calm refusal, never an
 * error state (§22).
 */
export async function submitQuoteAction(
  _prev: QuoteActionState,
  formData: FormData,
): Promise<QuoteActionState> {
  const parsed = QuoteSchema.safeParse({
    token: formData.get('token'),
    quote_type: formData.get('quote_type'),
    price: formData.get('price') ?? '',
    rate_value: formData.get('rate_value') ?? '',
    rate_minimum: formData.get('rate_minimum') ?? '',
    unit_label: formData.get('unit_label') ?? '',
    unit_quantity: formData.get('unit_quantity') ?? '',
    notes: formData.get('notes') ?? '',
    note_to_client: formData.get('note_to_client') ?? '',
    valid_until: formData.get('valid_until') ?? '',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please check the form.' };
  }
  const d = parsed.data;
  if (!isTokenFormat(d.token)) return { error: 'This link is not valid.' };

  // Checked before the price is even converted: nothing reviews this note
  // between here and the customer reading it. Contact details and payment
  // offers are flagged to admin whatever else the note says.
  const note = d.note_to_client ?? '';
  const noteProblem = clientNoteProblem(note);
  // A price, not a rate: an hourly figure beside a total leaves the customer
  // not knowing what the job costs. Not on a "£ per unit" price, where hours
  // × rate is already the total the customer sees.
  const hourly = d.quote_type === 'unit' ? null : hourlyRateProblem(note);
  if (noteProblem || hourly) {
    if (noteProblem) {
      const invitation = await getInvitationByToken(d.token);
      await flagOffPlatform({
        text: note,
        where: 'quote note',
        sender: 'contractor',
        submissionId: invitation?.submission?.id,
        contractorId: invitation?.contractor_id,
      });
    }
    // "£40 per hour" is told to price the job, not only to drop the figure;
    // a phone number, a link or a payment offer is still the one named.
    return { error: (hourly && (!noteProblem || noteProblem === MONEY_REFUSAL) ? hourly : noteProblem) ?? undefined };
  }
  // Their name in the note: the customer sees a letter until they accept.
  if (note.trim()) {
    const invitation = await getInvitationByToken(d.token);
    const named = invitation ? await ownNameProblem(invitation.contractor_id, note) : null;
    if (named) return { error: named };
  }
  const noteToClient = (d.note_to_client ?? '').trim().slice(0, CLIENT_NOTE_MAX);

  let pricePence: number | null = null;
  let rateValuePence: number | null = null;
  let rateMinimumPence: number | null = null;

  let unitQuantity: number | null = null;

  if (d.quote_type === 'unit') {
    // Rate and quantity both, because the customer accepts one figure and
    // pays a deposit against it — a rate alone is not something to accept.
    rateValuePence = poundsInputToPence(d.rate_value ?? '');
    if (rateValuePence === null) return { error: 'Enter your price per unit, e.g. 12.' };
    if (!d.unit_label) return { error: 'Say what one unit is: a bale, a day, a load.' };
    const qty = Number(d.unit_quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return { error: 'Enter how many, e.g. 20.' };
    }
    unitQuantity = qty;
  } else if (d.quote_type === 'total') {
    pricePence = poundsInputToPence(d.price ?? '');
    if (pricePence === null) return { error: 'Enter your price in pounds, e.g. 450.' };
  } else {
    rateValuePence = poundsInputToPence(d.rate_value ?? '');
    if (rateValuePence === null) return { error: 'Enter your rate per acre, e.g. 90.' };
    if (d.rate_minimum) {
      rateMinimumPence = poundsInputToPence(d.rate_minimum);
      if (rateMinimumPence === null) return { error: 'The minimum needs to be an amount, e.g. 250.' };
    }
  }

  const admin = createServiceRoleClient();
  // Generated RPC types can't express nullable args; the SQL accepts null.
  const { data, error } = await admin.rpc('submit_contractor_quote', {
    p_token: d.token,
    p_quote_type: d.quote_type,
    p_price_pence: pricePence as number,
    p_rate_value_pence: rateValuePence as number,
    p_rate_minimum_pence: rateMinimumPence as number,
    p_site_visit: formData.get('site_visit') === 'on',
    p_notes: (d.notes || null) as string,
    p_valid_until: (d.valid_until || null) as string,
    p_source: 'form',
    p_confirmed: true,
    // Tick = VAT is in the figure, untick = there is none in it. 'unspecified'
    // is reserved for prices that arrived by email parse, where nobody asked.
    p_price_basis: formData.get('includes_vat') === 'on' ? 'inc_vat' : 'no_vat',
    p_note_to_client: (noteToClient || null) as string,
    p_unit_label: (d.unit_label || null) as string,
    p_unit_quantity: unitQuantity as number,
  });
  if (error) {
    console.error('[sq] submit_contractor_quote failed:', error);
    return { error: 'Something went wrong sending your price. Please try again.' };
  }
  const res = data as { ok: boolean; reason?: string };
  if (!res.ok) {
    switch (res.reason) {
      case 'closed':
        return {
          closed: true,
          message:
            'This one’s been taken. The customer accepted another price before yours came in. It happens with first-come jobs; nothing else is needed from you.',
        };
      case 'unit_needs_quantity':
        return { error: 'A per-unit price needs the unit and how many.' };
      case 'rate_needs_area':
        return { error: 'This job has no usable acreage for a per-acre rate. Give a total price instead.' };
      case 'declined':
        return { error: 'You’ve passed on this job. If that’s changed, get in touch and we’ll re-open it.' };
      case 'suspended':
        return { error: 'Your account is no longer active, so this price can’t be sent.' };
      case 'upgrade_required':
        return { error: PAID_ONLY_PRICE };
      case 'monthly_limit':
        return { error: MONTHLY_LIMIT_PRICE };
      case 'not_found':
        return { error: 'This link is not valid.' };
      default:
        return { error: 'That didn’t go through. Please check the form and try again.' };
    }
  }
  return { ok: true, message: 'Price sent. You can revise it any time until the job is taken.' };
}

export async function declineInvitationAction(
  _prev: QuoteActionState,
  formData: FormData,
): Promise<QuoteActionState> {
  const token = String(formData.get('token') ?? '');
  const reason = String(formData.get('reason') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is not valid.' };

  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('decline_invitation', {
    p_token: token,
    p_reason: reason,
  });
  if (error) {
    console.error('[sq] decline_invitation failed:', error);
    return { error: 'That didn’t go through. Please try again.' };
  }
  const res = data as { ok: boolean; reason?: string };
  if (!res.ok) {
    if (res.reason === 'already_priced') {
      return { error: 'You’ve already priced this job. A decline would withdraw it, which needs a word with us first.' };
    }
    return { error: 'This job has already closed.' };
  }
  return { ok: true, message: 'Noted, thanks for the quick answer. It helps us send you the right jobs.' };
}

/**
 * Reverses a pass. The email's pass link records on arrival, so a slipped
 * thumb (or a link scanner) must be one tap to undo. Lands on the pricing
 * page, which is what "I didn't mean to pass" wants next.
 */
export async function undoDeclineAction(
  _prev: QuoteActionState,
  formData: FormData,
): Promise<QuoteActionState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is not valid.' };

  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('undo_decline_invitation', { p_token: token });
  if (error) {
    console.error('[sq] undo_decline_invitation failed:', error);
    return { error: 'That didn’t go through. Please try again.' };
  }
  const res = data as { ok: boolean; reason?: string };
  if (!res.ok) return { error: 'This job has already closed, so there is nothing to reopen.' };
  redirect(`/quote/${token}`);
}

export type MessageActionState = FormState & { body?: string };

/**
 * A message to the customer from the pricing page. The page's token is the
 * thread — one per invitation — so there is nothing else to choose. A refusal
 * hands the words back so they can be reworded rather than retyped.
 */
export async function sendContractorMessageAction(
  _prev: MessageActionState,
  formData: FormData,
): Promise<MessageActionState> {
  const token = String(formData.get('token') ?? '');
  const body = normaliseMessage(String(formData.get('body') ?? ''));
  if (!isTokenFormat(token)) return { error: 'This link is not valid.', body };

  const invitation = await getInvitationByToken(token);
  if (!invitation) return { error: 'This link is not valid.', body };

  const state = await getThreadState(invitation.id);
  if (state === 'closed') return { error: postRefusal('closed'), body };
  const photos = readMessagePhotos(formData);
  if ('error' in photos) return { error: photos.error, body };
  const recent = state === 'pre_award' ? await getRecentOwnBodies(invitation.id, 'contractor') : [];
  // An Open member has the customer's details on the page already; the
  // contact rules would only make them ring instead of write.
  const { data: openMember } = await createServiceRoleClient().rpc('contractor_is_open', {
    p_contractor_id: invitation.contractor_id,
  });
  const refusal = messageRefusal(
    body, 'contractor', state, photos.files.length > 0, recent, openMember === true,
  );
  if (refusal) {
    // Paying some other way is emailed to admin as well as recorded; a
    // phone number before award is recorded against the standing only.
    if (refusal.flag === 'off_platform') {
      await flagOffPlatform({
        text: body,
        where: 'message',
        sender: 'contractor',
        submissionId: invitation.submission?.id,
        contractorId: invitation.contractor_id,
      });
    } else if (refusal.flag) {
      await recordRefusal({
        rule: refusal.flag,
        surface: 'message',
        sender: 'contractor',
        submissionId: invitation.submission?.id,
        contractorId: invitation.contractor_id,
      });
      // A contact detail or another channel: one attempt and their messages
      // before award wait for an admin, so a reworded second try is caught.
      const { paidOnly } = await holdAfterContactAttempt({
        rule: refusal.flag,
        body,
        submissionId: invitation.submission?.id,
        contractorId: invitation.contractor_id,
      });
      if (paidOnly) revalidatePath(`/quote/${token}`);
      return {
        error: paidOnly
          ? `${refusal.text} This is the second time, so from now on you need a paid membership to price jobs or message customers. We’ve emailed you the details.`
          : `${refusal.text} Your messages will now be checked by us before they are passed on.`,
        body,
      };
    }
    return { error: refusal.text, body };
  }
  if (state === 'pre_award') {
    const named = await ownNameProblem(invitation.contractor_id, body, { open: openMember === true, recent });
    if (named) return { error: named, body };
  }

  const submissionId = invitation.submission?.id;
  if (!submissionId) return { error: postRefusal(undefined), body };
  const photoPaths = await uploadMessagePhotos(submissionId, photos.files);
  if (!photoPaths) return { error: 'The photos didn’t upload. Please try again.', body };

  const { data, error } = await createServiceRoleClient().rpc('sq_post_message', {
    p_invitation_id: invitation.id,
    p_sender: 'contractor',
    p_body: body,
    p_checked_as: state,
    p_photo_paths: photoPaths,
  });
  const res = data as { ok: boolean; reason?: string } | null;
  if (error || !res?.ok) {
    if (error) console.error('[sq] contractor message failed:', error.message);
    await removeMessagePhotos(photoPaths);
    return { error: postRefusal(res?.reason), body };
  }
  revalidatePath(`/quote/${token}`);
  return { ok: true };
}

/** The contractor has the thread open in a browser. */
export async function markContractorThreadReadAction(token: string): Promise<void> {
  if (!isTokenFormat(token)) return;
  const invitation = await getInvitationByToken(token);
  if (invitation) await markThreadRead(invitation.id, 'contractor');
}

/** A site visit suggested, answered or called off in the thread (lib/sealedQuotes/visits.ts). */
export async function contractorVisitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is not valid.' };
  const invitation = await getInvitationByToken(token);
  if (!invitation) return { error: 'This link is not valid.' };

  // Proposing or answering a visit before award is writing to the customer.
  if ((await getThreadState(invitation.id)) === 'pre_award') {
    const { data: paidOnly } = await createServiceRoleClient().rpc('contractor_paid_only', {
      p_contractor_id: invitation.contractor_id,
    });
    if (paidOnly === true) return { error: postRefusal('upgrade_required') };
    // At the free monthly limit, only on a job they've already priced or messaged on (as sq_post_message).
    const submissionId = invitation.submission?.id;
    const { data: atLimit } = submissionId
      ? await createServiceRoleClient().rpc('sq_free_job_limit_reached', {
          p_contractor_id: invitation.contractor_id,
          p_submission_id: submissionId,
        })
      : { data: false };
    if (atLimit === true) return { error: postRefusal('monthly_limit') };
  }
  const res = await runVisitOp(invitation.id, 'contractor', formData);
  if (res.ok) revalidatePath(`/quote/${token}`);
  return res;
}
