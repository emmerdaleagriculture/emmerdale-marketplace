import { describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import { cardAuthenticated, needsCardholder, rejected3dsOption, renewalsAskFor3ds } from './threeDSecure';

const charge = (details: unknown) => ({ payment_method_details: details }) as unknown as Stripe.Charge;

describe('cardAuthenticated', () => {
  it('is true only for a 3DS challenge the cardholder passed', () => {
    const tds = (result: string | null, authentication_flow: string | null) =>
      cardAuthenticated(charge({ card: { three_d_secure: { result, authentication_flow } } }));
    expect(tds('authenticated', 'challenge')).toBe(true);
    expect(tds('authenticated', 'frictionless')).toBe(false);
    expect(tds('authenticated', null)).toBe(false);
    for (const result of ['attempt_acknowledged', 'exempted', 'failed', 'not_supported', null]) {
      expect(tds(result, 'challenge')).toBe(false);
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

describe('renewalsAskFor3ds', () => {
  const sub = (v: unknown) =>
    ({ payment_settings: { payment_method_options: { card: { request_three_d_secure: v } } } }) as unknown as Stripe.Subscription;
  it('is true only where the request reached the subscription', () => {
    expect(renewalsAskFor3ds(sub('challenge'))).toBe(true);
    expect(renewalsAskFor3ds(sub('any'))).toBe(true);
    expect(renewalsAskFor3ds(sub('automatic'))).toBe(false);
    expect(renewalsAskFor3ds(sub(null))).toBe(false);
    expect(renewalsAskFor3ds({ payment_settings: null } as unknown as Stripe.Subscription)).toBe(false);
  });
});

describe('rejected3dsOption', () => {
  it('is only Stripe refusing the option itself', () => {
    const type = 'StripeInvalidRequestError';
    expect(rejected3dsOption({ type, param: 'payment_method_options[card][request_three_d_secure]' })).toBe(true);
    expect(rejected3dsOption({ type, param: 'line_items[0][price]' })).toBe(false);
    expect(rejected3dsOption({ type })).toBe(false);
    expect(rejected3dsOption(new Error('network'))).toBe(false);
  });
});
