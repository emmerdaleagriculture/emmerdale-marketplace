import { describe, expect, it } from 'vitest';
import { needsRecord, payers } from './checkout';

const NOW = 1_800_000_000;
type Intents = Parameters<typeof payers>[0];
const pi = (o: Record<string, unknown>) =>
  ({ id: 'pi_x', created: NOW - 3600, status: 'succeeded', metadata: {}, customer: null, last_payment_error: null, ...o }) as unknown as Intents[number];
const job = (id: string) => ({ kind: 'sq_job_payment', submission_id: id });

describe('payers', () => {
  it('counts someone who got through on a later try as paid', () => {
    const declined = pi({ status: 'requires_payment_method', metadata: job('a'), last_payment_error: { code: 'card_declined', decline_code: 'insufficient_funds' } });
    expect(payers([declined, pi({ metadata: job('a') })], NOW)).toEqual({ paid: 1, stuck: [] });
    expect(payers([declined], NOW)).toEqual({ paid: 0, stuck: ['deposit: insufficient funds'] });
  });
  it('counts one person once, however many tries', () => {
    const t = { status: 'requires_payment_method', customer: 'cus_1', invoice: { billing_reason: 'subscription_create' }, last_payment_error: { code: 'card_declined' } };
    expect(payers([pi({ ...t, id: 'pi_1' }), pi({ ...t, id: 'pi_2' })], NOW).stuck).toEqual(['membership: card declined']);
  });
  it('names 3D Secure, failed or walked away from', () => {
    const said = 'deposit: bank check (3D Secure) not completed';
    expect(payers([pi({ status: 'requires_payment_method', metadata: job('a'), last_payment_error: { code: 'payment_intent_authentication_failure' } })], NOW).stuck).toEqual([said]);
    expect(payers([pi({ status: 'requires_action', metadata: job('a') })], NOW).stuck).toEqual([said]);
    expect(payers([pi({ status: 'requires_action', metadata: job('a'), created: NOW - 60 })], NOW).stuck).toEqual([]);
  });
  it('follows a hay buyer across new orders by email', () => {
    const hay = (order_id: string, o: Record<string, unknown>) => pi({ metadata: { kind: 'hay_order', order_id }, ...o });
    const pm = { billing_details: { email: 'A@b.co' } };
    const fail = { status: 'requires_payment_method', last_payment_error: { code: 'card_declined', payment_method: pm } };
    expect(payers([hay('1', fail), hay('2', fail)], NOW).stuck).toEqual(['hay order: card declined']);
    expect(payers([hay('1', fail), hay('2', { payment_method: { billing_details: { email: 'a@b.co' } } })], NOW)).toEqual({ paid: 1, stuck: [] });
  });
  it('leaves out what Stripe charges by itself, paid or not', () => {
    const renewal = { customer: 'cus_1', invoice: { billing_reason: 'subscription_cycle' } };
    expect(payers([pi(renewal), pi({ ...renewal, status: 'requires_payment_method', last_payment_error: { code: 'card_declined' } })], NOW)).toEqual({ paid: 0, stuck: [] });
  });
  it('keeps a bank check given up on after its page lapses', () => {
    expect(payers([pi({ status: 'canceled', metadata: job('a'), payment_method: { id: 'pm_1' } })], NOW).stuck).toHaveLength(1);
    expect(payers([pi({ status: 'canceled', metadata: job('a'), payment_method: null })], NOW).stuck).toEqual([]);
  });
  it('ignores pages never tried and the balance worker', () => {
    expect(payers([pi({ status: 'requires_payment_method' }), pi({ status: 'requires_payment_method', metadata: { kind: 'sq_balance_charge' }, last_payment_error: { code: 'authentication_required' } })], NOW)).toEqual({ paid: 0, stuck: [] });
  });
});

describe('needsRecord', () => {
  type S = Parameters<typeof needsRecord>[0];
  const s = (o: Record<string, unknown>, charge?: Record<string, unknown>) =>
    ({ mode: 'payment', payment_status: 'paid', created: NOW - 7200, payment_intent: charge ? { id: 'pi_1', latest_charge: charge } : 'pi_1', invoice: null, ...o }) as unknown as S;
  it('gives the webhook five minutes from the payment, not from opening the page', () => {
    expect(needsRecord(s({}, { created: NOW - 60, refunded: false }), NOW)).toBe(false);
    expect(needsRecord(s({}, { created: NOW - 600, refunded: false }), NOW)).toBe(true);
    expect(needsRecord(s({}), NOW)).toBe(true);
  });
  it('skips money given back, and pages not paid', () => {
    expect(needsRecord(s({}, { created: NOW - 600, refunded: true }), NOW)).toBe(false);
    expect(needsRecord(s({ mode: 'subscription', payment_intent: null, invoice: { charge: { created: NOW - 600, refunded: true } } }), NOW)).toBe(false);
    expect(needsRecord(s({ payment_status: 'unpaid' }), NOW)).toBe(false);
  });
});
