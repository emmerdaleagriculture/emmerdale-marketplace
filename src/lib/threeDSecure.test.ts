import { describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import { cardAuthenticated, needsCardholder } from './threeDSecure';

const charge = (details: unknown) => ({ payment_method_details: details }) as unknown as Stripe.Charge;

describe('cardAuthenticated', () => {
  it('is true only for a full 3DS authentication', () => {
    expect(cardAuthenticated(charge({ card: { three_d_secure: { result: 'authenticated' } } }))).toBe(true);
    for (const result of ['attempt_acknowledged', 'exempted', 'failed', 'not_supported', null]) {
      expect(cardAuthenticated(charge({ card: { three_d_secure: { result } } }))).toBe(false);
    }
  });
  it('is false with no 3DS result: wallets, Klarna, an unexpanded or missing charge', () => {
    expect(cardAuthenticated(charge({ card: { three_d_secure: null } }))).toBe(false);
    expect(cardAuthenticated(charge({ type: 'klarna', klarna: {} }))).toBe(false);
    expect(cardAuthenticated('ch_123')).toBe(false);
    expect(cardAuthenticated(null)).toBe(false);
  });
});

describe('needsCardholder', () => {
  it('spots the bank asking for the customer, not other declines', () => {
    expect(needsCardholder({ code: 'authentication_required' })).toBe(true);
    expect(needsCardholder({ code: 'card_declined', decline_code: 'authentication_required' })).toBe(true);
    expect(needsCardholder({ code: 'card_declined', decline_code: 'insufficient_funds' })).toBe(false);
    expect(needsCardholder(new Error('network'))).toBe(false);
    expect(needsCardholder(null)).toBe(false);
  });
});
