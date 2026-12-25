import type Stripe from 'stripe';

/**
 * 3D Secure on Checkout.
 *
 * Left alone, Stripe only runs 3DS when the bank or its own risk engine asks.
 * We ask every time. Cards that don't support it, and wallets (Apple Pay and
 * Google Pay do their own check), still go through as before.
 */

/**
 * Where the card is being saved to charge later (the deposit, a membership): ask for the
 * full challenge, the approval in the banking app or the texted code. A later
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
 * Did the cardholder really pass 3DS on this charge? Only a full
 * 'authenticated' counts: 'attempt_acknowledged', 'exempted' and the rest mean
 * the bank never checked. Klarna and wallets carry no 3DS result, so no.
 */
export function cardAuthenticated(charge: Stripe.Charge | string | null | undefined): boolean {
  if (!charge || typeof charge === 'string') return false;
  return charge.payment_method_details?.card?.three_d_secure?.result === 'authenticated';
}

/**
 * The bank wants the cardholder present. Trying the same card again unattended
 * gets the same answer, so the balance worker hands over at once.
 */
export function needsCardholder(err: unknown): boolean {
  const e = err as { code?: string; decline_code?: string } | null;
  return e?.code === 'authentication_required' || e?.decline_code === 'authentication_required';
}
