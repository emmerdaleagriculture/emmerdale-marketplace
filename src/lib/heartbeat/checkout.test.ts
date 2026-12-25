import { describe, expect, it } from 'vitest';
import { payers, whatWasPaid } from './checkout';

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
    const t = { status: 'requires_payment_method', customer: 'cus_1', last_payment_error: { code: 'card_declined' } };
    expect(payers([pi({ ...t, id: 'pi_1' }), pi({ ...t, id: 'pi_2' })], NOW).stuck).toEqual(['membership or other: card declined']);
  });
  it('names 3D Secure, failed or walked away from', () => {
    const said = 'deposit: bank check (3D Secure) not completed';
    expect(payers([pi({ status: 'requires_payment_method', metadata: job('a'), last_payment_error: { code: 'payment_intent_authentication_failure' } })], NOW).stuck).toEqual([said]);
    expect(payers([pi({ status: 'requires_action', metadata: job('a') })], NOW).stuck).toEqual([said]);
    expect(payers([pi({ status: 'requires_action', metadata: job('a'), created: NOW - 60 })], NOW).stuck).toEqual([]);
  });
  it('ignores pages never tried and the balance worker', () => {
    expect(payers([pi({ status: 'requires_payment_method' }), pi({ status: 'requires_payment_method', metadata: { kind: 'sq_balance_charge' }, last_payment_error: { code: 'authentication_required' } })], NOW)).toEqual({ paid: 0, stuck: [] });
  });
});

describe('whatWasPaid', () => {
  type S = Parameters<typeof whatWasPaid>[0];
  const s = (o: Record<string, unknown>) => ({ id: 'cs_1', mode: 'payment', payment_status: 'paid', metadata: {}, customer: null, ...o }) as unknown as S;
  it('points each kind at the row it should have changed', () => {
    expect(whatWasPaid(s({ metadata: { kind: 'sq_job_payment' } }))).toMatchObject({ table: 'job', column: 'stripe_checkout_session_id', value: 'cs_1' });
    expect(whatWasPaid(s({ metadata: { kind: 'sq_balance_payment', payment_id: 'p1' } }))).toMatchObject({ table: 'job', column: 'id', value: 'p1' });
    expect(whatWasPaid(s({ metadata: { kind: 'hay_order', group_id: 'g1' } }))).toMatchObject({ table: 'hay', column: 'group_id', value: 'g1' });
    expect(whatWasPaid(s({ metadata: { kind: 'hay_order', order_id: 'o1' } }))).toMatchObject({ table: 'hay', column: 'id', value: 'o1' });
    expect(whatWasPaid(s({ mode: 'subscription', customer: 'cus_1' }))).toMatchObject({ table: 'member', value: 'cus_1' });
  });
  it('leaves alone what is unpaid or not ours to check', () => {
    expect(whatWasPaid(s({ payment_status: 'unpaid', metadata: { kind: 'sq_job_payment' } }))).toBeNull();
    expect(whatWasPaid(s({ metadata: { kind: 'checkout_probe' } }))).toBeNull();
    expect(whatWasPaid(s({ metadata: null }))).toBeNull();
  });
});
