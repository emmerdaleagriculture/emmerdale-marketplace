import type Stripe from 'stripe';

/**
 * 3D Secure on Checkout.
 *
 * Left alone, Stripe only runs 3DS when the bank or its own risk engine asks.
 * We ask every time. Cards that don't support it, and wallets (Apple Pay and
 * Google Pay do their own check), still go through as before.
 */

/**
 * Where the card is being saved to charge later (the deposit, a membership):
 * ask for the full challenge, the approval in the banking app or the texted
 * code. The bank can still wave it through without one. A later
 * charge with the customer away can only be exempt from the bank's check if
 * the card was authenticated when it was saved. Not a guarantee: the bank may
 * still refuse.
 */
export const THREE_DS_SAVING_CARD = {
  card: { request_three_d_secure: 'challenge' },
} as const satisfies Stripe.Checkout.SessionCreateParams.PaymentMethodOptions;

/** A one-off payment: 3DS, with no extra step where the bank is content without. */
export const THREE_DS = {
  card: { request_three_d_secure: 'any' },
} as const satisfies Stripe.Checkout.SessionCreateParams.PaymentMethodOptions;

/**
 * Did the cardholder really approve this charge with their bank? Only
 * 'authenticated' through a challenge counts: a frictionless pass, an
 * 'attempt_acknowledged' or an exemption means nobody was asked. Klarna and
 * wallets carry no 3DS result, so no.
 */
export function cardAuthenticated(charge: Stripe.Charge | string | null | undefined): boolean {
  if (!charge || typeof charge === 'string') return false;
  const tds = charge.payment_method_details?.card?.three_d_secure;
  return tds?.result === 'authenticated' && tds.authentication_flow === 'challenge';
}

/**
 * Has Checkout's 3DS request been carried onto the subscription? There it would
 * apply to renewals, which would then wait for an approval nobody is there to
 * give. Stripe doesn't document whether it is copied, so the webhook looks.
 */
export function renewalsAskFor3ds(sub: Stripe.Subscription): boolean {
  const asked = sub.payment_settings?.payment_method_options?.card?.request_three_d_secure;
  return Boolean(asked) && asked !== 'automatic';
}

/** Stripe turning down the 3DS option itself, not anything else about the session. */
export function rejected3dsOption(err: unknown): boolean {
  const e = err as { type?: string; param?: string } | null;
  return e?.type === 'StripeInvalidRequestError' && Boolean(e.param?.startsWith('payment_method_options'));
}

/**
 * The bank wants the cardholder present. Trying the same card again unattended
 * gets the same answer, so the balance worker hands over at once.
 */
export function needsCardholder(err: unknown): boolean {
  const e = err as { code?: string; decline_code?: string } | null;
  return e?.code === 'authentication_required' || e?.decline_code === 'authentication_required';
}
