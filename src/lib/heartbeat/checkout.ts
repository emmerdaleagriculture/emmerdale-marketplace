/**
 * The checkout monitor: three heartbeat checks, one for each way taking money
 * goes wrong without anything throwing.
 *
 *   pages open       Stripe still accepts the sessions we ask for (a refused
 *                    option or a missing price is a dead Pay button)
 *   money recorded   everything paid at Stripe is paid here (a broken webhook
 *                    is a customer charged with no job, bales or membership)
 *   customers stuck  people are trying to pay and not getting through
 */

import type Stripe from 'stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getStripe, MEMBERSHIP_PLANS, stripeConfigured } from '@/lib/stripe';
import { siteUrl } from '@/lib/site';
import { rejected3dsOption, THREE_DS, THREE_DS_SAVING_CARD } from '@/lib/threeDSecure';

type Outcome = { ok: boolean; detail: string };
type Check = { name: string; run: () => Promise<Outcome> };

const NOT_SET_UP: Outcome = { ok: true, detail: 'Stripe not set up here' };
const unixAgo = (minutes: number) => Math.floor(Date.now() / 1000) - minutes * 60;
const DAY = 24 * 60;

// ── Pages open ──────────────────────────────────────────────────────────────

/**
 * Open a session and close it straight away. Nobody is sent to it and nothing
 * is charged. Its kind is one the webhook ignores when Stripe reports it expired.
 */
async function probe(stripe: Stripe, params: Stripe.Checkout.SessionCreateParams): Promise<void> {
  const base = siteUrl();
  const session = await stripe.checkout.sessions.create({
    ...params,
    metadata: { kind: 'checkout_probe' },
    // Should closing it fail, it lapses by itself; Stripe's shortest is 30 min.
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: base,
    cancel_url: base,
  });
  try {
    if (!session.url) throw new Error('opened without a page address');
  } finally {
    await stripe.checkout.sessions.expire(session.id).catch((err) => {
      console.error('[heartbeat] could not close a checkout probe:', err);
    });
  }
}

const oneOff = (name: string): Stripe.Checkout.SessionCreateParams => ({
  mode: 'payment',
  line_items: [{ quantity: 1, price_data: { currency: 'gbp', unit_amount: 1000, product_data: { name } } }],
});

/** Keep these in step with the sessions the site opens: what they set is what is tested. */
async function pagesOpen(): Promise<Outcome> {
  if (!stripeConfigured()) return NOT_SET_UP;
  const stripe = getStripe();

  const plans = Object.values(MEMBERSHIP_PLANS).flatMap((t) => [t.monthly, t.annual]);
  const { data: prices } = await stripe.prices.list({
    lookup_keys: plans.map((p) => p.lookupKey),
    active: true,
    limit: 10,
  });
  const missing = plans.filter((p) => !prices.some((x) => x.lookup_key === p.lookupKey));
  const pro = prices.find((p) => p.lookup_key === MEMBERSHIP_PLANS.premium.monthly.lookupKey);

  const probes: [string, Stripe.Checkout.SessionCreateParams][] = [
    [
      'job deposit',
      {
        ...oneOff('Deposit (checkout monitor)'),
        customer_creation: 'always',
        payment_method_options: THREE_DS_SAVING_CARD,
        payment_intent_data: { setup_future_usage: 'off_session' },
      },
    ],
    ['balance and hay', { ...oneOff('Payment (checkout monitor)'), payment_method_options: THREE_DS }],
  ];
  if (pro) {
    probes.push([
      'membership',
      {
        mode: 'subscription',
        line_items: [{ price: pro.id, quantity: 1 }],
        allow_promotion_codes: true,
        payment_method_options: THREE_DS_SAVING_CARD,
      },
    ]);
  }

  const results = await Promise.allSettled(probes.map(([, params]) => probe(stripe, params)));
  const bad = results.flatMap((r, i) => {
    if (r.status === 'fulfilled') return [];
    const why = r.reason instanceof Error ? r.reason.message : String(r.reason);
    // premiumCheckoutUrl opens without 3DS in this case, so joining still works.
    if (probes[i][0] === 'membership' && rejected3dsOption(r.reason)) {
      return [`membership: Stripe refuses 3D Secure, so people join without it (${why})`];
    }
    return [`${probes[i][0]}: ${why}`];
  });
  // Made again on the next join, but a price that vanished was somebody's doing.
  if (missing.length) bad.push(`membership prices not active in Stripe: ${missing.map((p) => p.lookupKey).join(', ')}`);
  return bad.length
    ? { ok: false, detail: bad.join('; ') }
    : { ok: true, detail: 'deposit, balance, hay and membership pages open' };
}

// ── Money recorded ──────────────────────────────────────────────────────────

const RECORDED = {
  job: ['paid', 'refunded', 'partially_refunded'],
  hay: ['paid', 'fulfilled', 'confirmed', 'problem', 'refunded'],
};

type PaidSession = Pick<
  Stripe.Checkout.Session,
  'id' | 'mode' | 'payment_status' | 'metadata' | 'customer' | 'amount_total'
>;

/** What each paid session should have changed here. Ask packs have their own check. */
export function whatWasPaid(s: PaidSession): { what: string; table: 'job' | 'hay' | 'member'; column: string; value: string } | null {
  const m = s.metadata ?? {};
  if (s.mode === 'subscription') {
    const customer = typeof s.customer === 'string' ? s.customer : s.customer?.id;
    return customer ? { what: 'membership', table: 'member', column: 'stripe_customer_id', value: customer } : null;
  }
  if (s.payment_status !== 'paid') return null;
  if (m.kind === 'sq_job_payment') return { what: 'deposit', table: 'job', column: 'stripe_checkout_session_id', value: s.id };
  if (m.kind === 'sq_balance_payment') return m.payment_id ? { what: 'balance', table: 'job', column: 'id', value: m.payment_id } : null;
  if (m.kind === 'hay_order') {
    if (m.group_id) return { what: 'hay order', table: 'hay', column: 'group_id', value: m.group_id };
    if (m.order_id) return { what: 'hay order', table: 'hay', column: 'id', value: m.order_id };
  }
  return null;
}

async function moneyRecorded(): Promise<Outcome> {
  if (!stripeConfigured()) return NOT_SET_UP;
  // Three days, so a fault on a Friday night is still showing on Monday. The
  // last five minutes are left alone: the webhook may not have landed yet.
  const sessions = await getStripe()
    .checkout.sessions.list({ status: 'complete', created: { gte: unixAgo(3 * DAY), lte: unixAgo(5) }, limit: 100 })
    .autoPagingToArray({ limit: 1000 });
  const paid = sessions.flatMap((s) => {
    const w = whatWasPaid(s);
    return w ? [{ ...w, session: s.id }] : [];
  });
  if (!paid.length) return { ok: true, detail: 'nothing paid through checkout in 3 days' };

  const admin = createServiceRoleClient();
  const lost: string[] = [];
  for (const p of paid) {
    const { data, error } =
      p.table === 'job'
        ? await admin.from('job_payments').select('status').eq(p.column as 'id', p.value)
        : p.table === 'hay'
          ? await admin.from('hay_orders').select('status').eq(p.column as 'id', p.value)
          : await admin.from('subscriptions').select('status').eq('stripe_customer_id', p.value);
    if (error) return { ok: false, detail: `could not read ${p.what}: ${error.message}` };
    const rows = data ?? [];
    const done =
      rows.length > 0 &&
      rows.every((r) => (p.table === 'member' ? r.status !== 'none' : RECORDED[p.table].includes(r.status)));
    if (!done) lost.push(`${p.what} ${p.session}`);
  }
  return lost.length
    ? { ok: false, detail: `${lost.length} paid at Stripe but not recorded here: ${lost.join(', ')}` }
    : { ok: true, detail: `${paid.length} paid in 3 days, all recorded` };
}

// ── Customers stuck ─────────────────────────────────────────────────────────

type Intent = Pick<Stripe.PaymentIntent, 'id' | 'created' | 'status' | 'metadata' | 'customer' | 'last_payment_error'>;

/** One person paying for one thing, however many tries it takes them. */
function payerKey(pi: Intent): string {
  const m = pi.metadata ?? {};
  const customer = typeof pi.customer === 'string' ? pi.customer : pi.customer?.id;
  const what = m.payment_id ?? m.submission_id ?? m.group_id ?? m.order_id ?? customer ?? pi.id;
  return `${m.kind ?? 'membership'}|${what}`;
}

const LABELS: Record<string, string> = {
  sq_job_payment: 'deposit',
  sq_balance_payment: 'balance',
  hay_order: 'hay order',
};

/**
 * Who got through and who didn't. A page opened and never tried counts as
 * neither. A bank check still open after 15 minutes was given up on.
 * The balance worker's own charges (sq_balance_charge) are not a customer at a
 * checkout; they are followed on /admin/errors as payments.
 */
export function payers(intents: Intent[], nowUnix: number): { paid: number; stuck: string[] } {
  const paid = new Set<string>();
  const stuck = new Map<string, string>();
  for (const pi of intents) {
    if (pi.metadata?.kind === 'sq_balance_charge') continue;
    const key = payerKey(pi);
    if (pi.status === 'succeeded') {
      paid.add(key);
      continue;
    }
    const err = pi.last_payment_error;
    const abandoned = pi.status === 'requires_action' && pi.created < nowUnix - 15 * 60;
    if (!err && !abandoned) continue;
    const reason =
      abandoned || /authentication/.test(`${err?.code ?? ''} ${err?.decline_code ?? ''}`)
        ? 'bank check (3D Secure) not completed'
        : (err?.decline_code ?? err?.code ?? 'declined').replaceAll('_', ' ');
    const label = LABELS[pi.metadata?.kind ?? ''] ?? 'membership or other';
    if (!stuck.has(key)) stuck.set(key, `${label}: ${reason}`);
  }
  for (const key of paid) stuck.delete(key);
  return { paid: paid.size, stuck: [...stuck.values()] };
}

async function customersStuck(): Promise<Outcome> {
  if (!stripeConfigured()) return NOT_SET_UP;
  const intents = await getStripe()
    .paymentIntents.list({ created: { gte: unixAgo(DAY) }, limit: 100 })
    .autoPagingToArray({ limit: 500 });
  const { paid, stuck } = payers(intents, unixAgo(0));
  const list = stuck.join('; ');
  // One declined card is ordinary, and is named in the detail. Several people
  // stuck, and more than got through, is the checkout.
  if (stuck.length >= 2 && stuck.length > paid) {
    return { ok: false, detail: `${stuck.length} could not pay against ${paid} who did in 24h: ${list}` };
  }
  if (stuck.length) return { ok: true, detail: `${paid} paid, ${stuck.length} could not in 24h: ${list}` };
  return { ok: true, detail: paid ? `${paid} paid in 24h, nobody stuck` : 'nobody tried to pay in 24h' };
}

export const CHECKOUT_CHECKS: Check[] = [
  { name: 'checkout: payment pages open', run: pagesOpen },
  { name: 'checkout: money recorded', run: moneyRecorded },
  { name: 'checkout: customers stuck', run: customersStuck },
];
