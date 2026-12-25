'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getStripe } from '@/lib/stripe';
import { THREE_DS, THREE_DS_SAVING_CARD } from '@/lib/threeDSecure';
import { isTokenFormat } from '@/lib/sealedQuotes/tokens';
import { cancellationQuote } from '@/lib/sealedQuotes/cancellation';
import { formatGBP } from '@/lib/sealedQuotes/money';
import type { FormState } from '@/lib/form';
import { getSubmissionByClientToken } from '@/lib/sealedQuotes/data';
import { getRecentOwnBodies, getThreadState, markThreadRead } from '@/lib/sealedQuotes/messages';
import { messageRefusal, normaliseMessage, postRefusal } from '@/lib/sealedQuotes/messageText';
import { runVisitOp } from '@/lib/sealedQuotes/visits';
import { readMessagePhotos, removeMessagePhotos, uploadMessagePhotos } from '@/lib/sealedQuotes/messagePhotos';
import { flagOffPlatform, recordRefusal } from '@/lib/sealedQuotes/offPlatformAlert';
import { notifyAdmins } from '@/lib/adminNotify';
import { ukMobile } from '@/lib/sms/ukMobile';

const SITE = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/** `url` only in the app: Checkout to open in the in-app browser. */
export type AcceptActionState = FormState & { url?: string };

/**
 * Accept a price (§27): create the Stripe Checkout session FIRST (a failed
 * Stripe call must never strand the job in accepted_awaiting_payment), then
 * the transactional begin_acceptance RPC; on an RPC conflict the session is
 * expired as cleanup. Award happens only when the payment webhook fires.
 *
 * Retry after an expired link is the same action — one tap, never a fresh
 * decision: the RPC re-accepts the same quote and a fresh session is minted.
 *
 * What the session charges is the DEPOSIT, not the price (terms 7.2). The
 * amount comes from sq_payment_plan() rather than being worked out here:
 * begin_acceptance re-derives it and refuses a mismatch, so a page held open
 * across a rate change cannot open a session for the old split. The card is
 * saved at the same time — the balance is charged to it off-session when the
 * customer signs the job off, and consent for that has to be given here, while
 * they are present.
 */
export async function acceptQuoteAction(
  _prev: AcceptActionState,
  formData: FormData,
): Promise<AcceptActionState> {
  const token = String(formData.get('token') ?? '');
  const quoteId = String(formData.get('client_quote_id') ?? '');
  if (!isTokenFormat(token) || !quoteId) return { error: 'Something went wrong. Refresh and try again.' };
  // The app opens Checkout in the system's in-app browser (Apple Pay and
  // Google Pay work there and not in the WebView), so it wants the URL back
  // rather than a redirect it cannot intercept.
  const inApp = formData.get('in_app') === '1';
  const go = (url: string): AcceptActionState => {
    if (inApp) return { ok: true, url };
    redirect(url);
  };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('id, status, contact_email, accepted_client_quote_id, service:services(name)')
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .maybeSingle();
  if (!js) return { error: 'This link is no longer valid.' };

  // Retry path: a live pending payment for this quote → reuse its link.
  if (js.status === 'accepted_awaiting_payment' && js.accepted_client_quote_id === quoteId) {
    // kind = deposit throughout: a balance row has no Checkout session to
    // reuse or void, and picking one up here would send a customer who is
    // retrying their deposit to the wrong money.
    const { data: pay } = await admin
      .from('job_payments')
      .select('stripe_checkout_session_id, status, expires_at')
      .eq('submission_id', js.id)
      .eq('client_quote_id', quoteId)
      .eq('kind', 'deposit')
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pay?.stripe_checkout_session_id) {
      const stripe = getStripe();
      const session = await stripe.checkout.sessions.retrieve(pay.stripe_checkout_session_id);
      if (session.url) return go(session.url);
    }
    // No live link (expired but sweep hasn't voided yet): void it now so a
    // fresh acceptance can proceed.
    const { data: stale } = await admin
      .from('job_payments')
      .select('stripe_checkout_session_id')
      .eq('submission_id', js.id)
      .eq('kind', 'deposit')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (stale?.stripe_checkout_session_id) {
      await admin.rpc('void_acceptance', { p_session_id: stale.stripe_checkout_session_id });
    }
  }

  const { data: quote } = await admin
    .from('client_quotes')
    .select('id, client_price_pence, contractor_display_label, status, valid_until')
    .eq('id', quoteId)
    .eq('submission_id', js.id)
    .maybeSingle();
  if (!quote) return { error: 'That price is no longer available.' };

  const serviceName = (js.service as { name: string } | null)?.name ?? 'Land work';
  const expiresAt = Math.floor(Date.now() / 1000) + 24 * 3600 - 120; // Stripe caps at exactly 24h

  const { data: planRow, error: planError } = await admin.rpc('sq_payment_plan', {
    p_client_quote_id: quote.id,
  });
  const plan = planRow as
    | { ok: boolean; total_pence: number; deposit_pence: number; balance_pence: number; terms_days: number }
    | null;
  if (planError || !plan?.ok) {
    console.error('[sq] sq_payment_plan failed:', planError, planRow);
    return { error: 'Something went wrong. Nothing was booked. Please try again.' };
  }
  const takingDeposit = plan.balance_pence > 0;

  let stripe;
  try {
    stripe = getStripe();
  } catch (err) {
    console.error('[sq] Stripe not configured:', err);
    return {
      error:
        'Payments aren’t available just now. Nothing was booked. Please try again shortly.',
    };
  }
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        price_data: {
          currency: 'gbp',
          unit_amount: plan.deposit_pence,
          product_data: {
            name: takingDeposit
              ? `Deposit: ${serviceName} (${quote.contractor_display_label})`
              : `${serviceName}: ${quote.contractor_display_label}`,
            description: takingDeposit
              ? `${formatGBP(plan.deposit_pence)} now of ${formatGBP(plan.total_pence)}. ` +
                `The remaining ${formatGBP(plan.balance_pence)} is due once you've confirmed ` +
                `the work is done and your contractor has invoiced` +
                `${plan.terms_days > 0 ? `, within ${plan.terms_days} days of that` : ''}. ` +
                `We'll take it from this card or ask you to pay it then.`
              : undefined,
          },
        },
        quantity: 1,
      },
    ],
    expires_at: expiresAt,
    customer_email: js.contact_email ?? undefined,
    // A Customer and a saved card, or there is nothing to charge the balance
    // to later. Both are no-ops while the deposit is the whole price.
    customer_creation: 'always',
    payment_method_options: takingDeposit ? THREE_DS_SAVING_CARD : THREE_DS,
    metadata: { kind: 'sq_job_payment', submission_id: js.id, client_quote_id: quote.id },
    payment_intent_data: {
      setup_future_usage: takingDeposit ? 'off_session' : undefined,
      metadata: { kind: 'sq_job_payment', submission_id: js.id, client_quote_id: quote.id },
    },
    success_url: `${SITE()}/my/${token}?paid=1`,
    cancel_url: `${SITE()}/my/${token}`,
  });

  const { data, error } = await admin.rpc('begin_acceptance', {
    p_client_token: token,
    p_client_quote_id: quote.id,
    p_session_id: session.id,
    p_session_expires_at: new Date(expiresAt * 1000).toISOString(),
    p_checkout_url: session.url ?? `${SITE()}/my/${token}`,
    p_deposit_pence: plan.deposit_pence,
  });
  if (error || !(data as { ok: boolean }).ok) {
    // Cleanup: never leave a payable session for an acceptance that didn't take.
    try {
      await stripe.checkout.sessions.expire(session.id);
    } catch { /* already expired/paid — the webhook path handles it */ }
    const reason = (data as { reason?: string } | null)?.reason;
    if (reason === 'conflict') {
      return { error: 'This job already has an acceptance in progress. Refresh to see where things stand.' };
    }
    if (reason === 'amount_mismatch') {
      // The split moved under them between reading the plan and committing.
      return { error: 'The payment terms have just changed. Refresh and accept again.' };
    }
    if (reason === 'quote_unavailable') {
      return { error: `That price is no longer available. It may have lapsed. The list below is current.` };
    }
    console.error('[sq] begin_acceptance failed:', error, data);
    return { error: 'Something went wrong. Nothing was booked and no money was taken. Please try again.' };
  }

  return go(session.url ?? `${SITE()}/my/${token}`);
}

/**
 * Paying the balance by hand (terms 7.2), for when the off-session charge has
 * given up. Minted on demand from the job page rather than emailed: a hosted
 * link in an email lapses after 24 hours and then the customer has nothing,
 * whereas the page they already hold can always make a fresh one.
 *
 * Carries the payment row id in the session metadata so the webhook settles
 * the SAME row the worker gave up on, never a second one.
 *
 * Only a 'requested' balance (the customer's to pay) or a 'failed' one (the
 * worker has stopped trying). A 'due' row may be charged by the worker at any
 * moment, and letting the customer pay it too is how one balance gets taken
 * twice.
 */
export async function payBalanceAction(
  _prev: AcceptActionState,
  formData: FormData,
): Promise<AcceptActionState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is no longer valid.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('id, contact_email, service:services(name)')
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .maybeSingle();
  if (!js) return { error: 'This link is no longer valid.' };

  const { data: bal } = await admin
    .from('job_payments')
    .select('id, amount_pence, stripe_customer_id')
    .eq('submission_id', js.id)
    .eq('kind', 'balance')
    .in('status', ['requested', 'failed'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!bal) {
    return { error: 'There\u2019s no balance waiting to be paid by hand on this job. We\u2019re still collecting it from your card.' };
  }

  let stripe;
  try {
    stripe = getStripe();
  } catch (err) {
    console.error('[sq] Stripe not configured:', err);
    return { error: 'Payments aren\u2019t available just now. Please try again shortly.' };
  }
  const serviceName = (js.service as { name: string } | null)?.name ?? 'Land work';
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        price_data: {
          currency: 'gbp',
          unit_amount: bal.amount_pence,
          product_data: { name: `Balance: ${serviceName}` },
        },
        quantity: 1,
      },
    ],
    // The Customer from the deposit when we have one, so the payment lands on
    // the same Stripe record; otherwise just their email.
    customer: bal.stripe_customer_id ?? undefined,
    customer_email: bal.stripe_customer_id ? undefined : (js.contact_email ?? undefined),
    payment_method_options: THREE_DS,
    metadata: { kind: 'sq_balance_payment', payment_id: bal.id, submission_id: js.id },
    payment_intent_data: {
      metadata: { kind: 'sq_balance_payment', payment_id: bal.id, submission_id: js.id },
    },
    success_url: `${SITE()}/my/${token}?paid=1`,
    cancel_url: `${SITE()}/my/${token}`,
  });

  redirect(session.url ?? `${SITE()}/my/${token}`);
}

export async function submitRatingAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  const stars = Number(formData.get('stars'));
  const comment = String(formData.get('comment') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is no longer valid.' };
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return { error: 'Pick a star rating first.' };
  }

  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('submit_client_rating', {
    p_client_token: token,
    p_stars: stars,
    p_comment: comment.slice(0, 1000),
  });
  if (error) {
    console.error('[sq] submit_client_rating failed:', error);
    return { error: 'That didn’t go through. Please try again.' };
  }
  const res = data as { ok: boolean; reason?: string };
  if (!res.ok) {
    if (res.reason === 'already_rated') return { ok: true, message: 'You’ve already rated this job. Thank you.' };
    if (res.reason === 'not_completed') return { error: 'You can rate once the work is done.' };
    return { error: 'This link is no longer valid.' };
  }
  return { ok: true, message: 'Thank you. Your rating helps the next customer choose.' };
}

/**
 * The customer's half of completion (§25). Only valid from
 * completed_by_contractor — confirming means agreeing with the contractor's
 * claim, so there has to be one. The admin override remains for a customer
 * who never comes back, so a contractor is never stranded by silence.
 */
export async function confirmCompletionAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is no longer valid.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('id')
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .maybeSingle();
  if (!js) return { error: 'This link is no longer valid.' };

  const { data, error } = await admin.rpc('confirm_completion_by_client', {
    p_submission_id: js.id,
  });
  if (error) {
    console.error('[sq] confirm_completion_by_client failed:', error);
    return { error: 'That didn\u2019t go through. Please try again.' };
  }
  const res = data as { ok: boolean; reason?: string };
  if (!res.ok) return { error: 'This job has moved on. Refresh to see where it is.' };

  revalidatePath(`/my/${token}`);
  return { ok: true, message: 'Confirmed. Thank you. Your contractor will be paid.' };
}

/**
 * Cancelling before work starts (terms 9.1, 9.2).
 *
 * The deposit is the cancellation fee, so in the normal case there is nothing
 * to send back and the cancellation is a single state change. When there IS a
 * refund — a payment above the deposit — it goes FIRST: cancelling the job and
 * then failing to return the money is the one order of operations that leaves
 * them worse off than doing nothing, and it is the state nobody would notice.
 *
 * Cancelling after work has started is 9.3 and needs someone to value the work
 * done, so it is not offered here.
 */
export async function cancelJobAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is no longer valid.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('id, status')
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .maybeSingle();
  if (!js) return { error: 'This link is no longer valid.' };
  if (!['awarded', 'contacted', 'scheduled'].includes(js.status)) {
    return {
      error:
        'This job has moved on. Once work has started we settle it with you directly. Reply to any email from us and we\u2019ll sort it.',
    };
  }

  const quote = await cancellationQuote(js.id);
  if (!quote) {
    return { error: 'We couldn\u2019t find the payment for this job. Please contact us and we\u2019ll cancel it by hand.' };
  }
  const { fee, refund, paymentIntentId } = quote;

  if (refund > 0 && paymentIntentId) {
    try {
      await getStripe().refunds.create({
        payment_intent: paymentIntentId,
        amount: refund,
        reason: 'requested_by_customer',
        metadata: { submission_id: js.id, kind: 'sq_client_cancellation' },
      });
    } catch (err) {
      console.error('[sq] refund failed:', err);
      return {
        error:
          'We couldn\u2019t process the refund just now, so nothing has been cancelled. Try again shortly, or contact us and we\u2019ll do it by hand.',
      };
    }
  }

  const { data, error } = await admin.rpc('cancel_job_by_client', {
    p_submission_id: js.id,
    p_refund_pence: refund,
    p_fee_pence: fee,
  });
  if (error) {
    // The money is already back with them, so this is an operator problem, not
    // a customer one — say so plainly rather than asking them to try again.
    console.error('[sq] cancel_job_by_client failed AFTER refund:', error);
    return {
      error:
        'Your refund has been sent, but something went wrong finishing the cancellation. We\u2019ve been alerted and will confirm shortly.',
    };
  }
  const res = data as { ok: boolean };
  if (!res.ok) return { error: 'This job has moved on. Refresh to see where it is.' };

  revalidatePath(`/my/${token}`);
  return {
    ok: true,
    message:
      refund > 0
        ? `Cancelled. ${formatGBP(refund)} is on its way back to your card, usually within 5 working days. We've kept the ${formatGBP(fee)} deposit.`
        : `Cancelled. The ${formatGBP(fee)} deposit isn't refundable, and nothing further will be taken.`,
  };
}

/**
 * A repeat offered to the previous contractor first, opened to everyone who
 * covers the area at the customer's request — the same step the 48-hour clock
 * takes on its own (open_submission_to_market). No email: they're on the page.
 */
export async function openToMarketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is no longer valid.' };

  const admin = createServiceRoleClient();
  const { data: js } = await admin
    .from('job_submissions')
    .select('id')
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .maybeSingle();
  if (!js) return { error: 'This link is no longer valid.' };

  const { data, error } = await admin.rpc('open_submission_to_market', {
    p_submission_id: js.id,
    p_reason: 'customer',
  });
  if (error) {
    console.error('[sq] open_submission_to_market failed:', error);
    return { error: 'That didn’t go through. Please try again.' };
  }
  const res = data as { ok: boolean; reason?: string; invited?: number };
  if (!res.ok) {
    return {
      error:
        res.reason === 'not_direct'
          ? 'This job is already with every contractor who covers your area.'
          : 'This job has moved on. Refresh to see where it is.',
    };
  }

  revalidatePath(`/my/${token}`);
  const n = res.invited ?? 0;
  return {
    ok: true,
    message: n
      ? `Sent to ${n} more contractor${n === 1 ? '' : 's'}. Their prices will appear here as they come in.`
      : 'Done, but no other contractors cover your area just now. We’ll keep it open.',
  };
}

/**
 * The thread on this job with that id, or null. The job token proves who the
 * customer is; the invitation must belong to their job — otherwise someone
 * holding their own link could read or write anyone's thread.
 */
async function clientThread(token: string, invitationId: string) {
  if (!isTokenFormat(token)) return null;
  const js = await getSubmissionByClientToken(token);
  if (!js) return null;
  const { data: inv } = await createServiceRoleClient()
    .from('job_invitations')
    .select('id, submission_id')
    .eq('id', invitationId)
    .eq('submission_id', js.id)
    .maybeSingle();
  return inv;
}

/** A message from the customer to one contractor. Refusals hand the words back. */
export async function sendClientMessageAction(
  _prev: FormState & { body?: string },
  formData: FormData,
): Promise<FormState & { body?: string }> {
  const token = String(formData.get('token') ?? '');
  const body = normaliseMessage(String(formData.get('body') ?? ''));
  const inv = await clientThread(token, String(formData.get('invitation_id') ?? ''));
  if (!inv) return { error: 'This link is no longer valid.', body };

  const state = await getThreadState(inv.id);
  if (state === 'closed') return { error: postRefusal('closed'), body };
  const photos = readMessagePhotos(formData);
  if ('error' in photos) return { error: photos.error, body };
  const recent = state === 'pre_award' ? await getRecentOwnBodies(inv.id, 'client') : [];
  const refusal = messageRefusal(body, 'client', state, photos.files.length > 0, recent);
  if (refusal) {
    // Recorded against the job, never a contractor's standing: it is the
    // customer's doing.
    if (refusal.flag === 'off_platform') {
      await flagOffPlatform({ text: body, where: 'message', sender: 'customer', submissionId: inv.submission_id });
    } else if (refusal.flag) {
      await recordRefusal({ rule: refusal.flag, surface: 'message', sender: 'customer', submissionId: inv.submission_id });
    }
    return { error: refusal.text, body };
  }

  const submissionId = inv.submission_id;
  if (!submissionId) return { error: postRefusal(undefined), body };
  const photoPaths = await uploadMessagePhotos(submissionId, photos.files);
  if (!photoPaths) return { error: 'The photos didn’t upload. Please try again.', body };

  const { data, error } = await createServiceRoleClient().rpc('sq_post_message', {
    p_invitation_id: inv.id,
    p_sender: 'client',
    p_body: body,
    p_checked_as: state,
    p_photo_paths: photoPaths,
  });
  const res = data as { ok: boolean; reason?: string } | null;
  if (error || !res?.ok) {
    if (error) console.error('[sq] client message failed:', error.message);
    await removeMessagePhotos(photoPaths);
    return { error: postRefusal(res?.reason), body };
  }
  revalidatePath(`/my/${token}`);
  return { ok: true };
}

/** The customer has this thread open in a browser. */
export async function markClientThreadReadAction(
  token: string,
  invitationId: string,
): Promise<void> {
  const inv = await clientThread(token, invitationId);
  if (inv) await markThreadRead(inv.id, 'client');
}

/**
 * The customer's answer to a price revised after a site visit
 * (20260930160000_site_visit_booking). Accepting changes the price and puts
 * the job back where it was; the balance follows the new price.
 */
export async function acceptRevisedPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  const js = await getSubmissionByClientToken(token);
  if (!js) return { error: 'This link is no longer valid.' };

  const { data, error } = await createServiceRoleClient().rpc('sq_visit_accept', { p_submission_id: js.id });
  if (error || !(data as { ok: boolean } | null)?.ok) {
    if (error) console.error('[sq] sq_visit_accept failed:', error.message);
    return { error: 'This has already been decided. Refresh to see where the job is.' };
  }
  revalidatePath(`/my/${token}`);
  return { ok: true, message: 'Accepted. The job goes ahead at the new price.' };
}

/**
 * Declining the revised price: the whole deposit goes back (the visit is the
 * contractor's cost), and the job is cancelled. Refund FIRST, then record it,
 * for the reason cancelJobAction gives: cancelling and then failing to return
 * the money is the one order that leaves the customer worse off.
 */
export async function declineRevisedPriceAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  const js = await getSubmissionByClientToken(token);
  if (!js) return { error: 'This link is no longer valid.' };
  if (js.status !== 'variation_pending' || js.visit_status !== 'revised') {
    return { error: 'This has already been decided. Refresh to see where the job is.' };
  }

  const admin = createServiceRoleClient();
  const { data: deposit } = await admin
    .from('job_payments')
    .select('amount_pence, stripe_payment_intent_id')
    .eq('submission_id', js.id)
    .eq('kind', 'deposit')
    .eq('status', 'paid')
    .order('paid_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!deposit?.stripe_payment_intent_id) {
    return { error: 'We couldn’t find your deposit payment. Please contact us and we’ll refund it by hand.' };
  }

  try {
    await getStripe().refunds.create(
      {
        payment_intent: deposit.stripe_payment_intent_id,
        amount: deposit.amount_pence,
        reason: 'requested_by_customer',
        metadata: { submission_id: js.id, kind: 'sq_visit_declined' },
      },
      // A double click must not become a second refund attempt.
      { idempotencyKey: `sq_visit_declined:${js.id}` },
    );
  } catch (err) {
    console.error('[sq] visit decline refund failed:', err);
    return {
      error:
        'We couldn’t process the refund just now, so nothing has changed. Try again shortly, or contact us and we’ll do it by hand.',
    };
  }

  const { data, error } = await admin.rpc('sq_visit_declined', {
    p_submission_id: js.id,
    p_refund_pence: deposit.amount_pence,
  });
  if (error || !(data as { ok: boolean } | null)?.ok) {
    console.error('[sq] sq_visit_declined failed AFTER refund:', error ?? data);
    await notifyAdmins(
      'MANUAL FIX: visit decline refunded but not recorded',
      `Job ${js.id}: the deposit of ${formatGBP(deposit.amount_pence)} was refunded in Stripe, but the job could not be marked cancelled.`,
    );
    return {
      error: 'Your deposit has been refunded, but something went wrong finishing the cancellation. We’ve been alerted and will confirm shortly.',
    };
  }
  revalidatePath(`/my/${token}`);
  return {
    ok: true,
    message: `Cancelled. Your ${formatGBP(deposit.amount_pence)} deposit is on its way back to your card, usually within 5 working days.`,
  };
}

/** A site visit suggested, answered or called off in one thread (lib/sealedQuotes/visits.ts). */
export async function clientVisitAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  const inv = await clientThread(token, String(formData.get('invitation_id') ?? ''));
  if (!inv) return { error: 'This link is no longer valid.' };

  const res = await runVisitOp(inv.id, 'client', formData);
  if (res.ok) revalidatePath(`/my/${token}`);
  return res;
}

/**
 * Turn texts on or off for this job. On needs a UK mobile, which is kept in
 * sms_phone and used for our texts only: unlike contact_phone it is never
 * passed to the contractor.
 */
export async function setTextAlertsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get('token') ?? '');
  if (!isTokenFormat(token)) return { error: 'This link is no longer valid.' };
  const on = formData.get('on') === '1';

  let phone: string | null = null;
  if (on) {
    phone = ukMobile(String(formData.get('phone') ?? ''));
    if (!phone) return { error: 'That doesn’t look like a UK mobile number. It should start 07.' };
  }

  const { data, error } = await createServiceRoleClient()
    .from('job_submissions')
    .update(on ? { notify_sms: true, sms_phone: phone } : { notify_sms: false })
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .select('id');
  if (error) {
    console.error('[sq] setTextAlerts failed:', error);
    return { error: 'That didn’t save. Please try again.' };
  }
  if (!data?.length) return { error: 'This link is no longer valid.' };

  revalidatePath(`/my/${token}`);
  return { ok: true, message: on ? 'Texts are on.' : 'Texts are off.' };
}
