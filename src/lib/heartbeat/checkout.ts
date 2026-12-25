/**
 * The checkout monitor: three heartbeat checks, one for each way taking money
 * goes wrong without anything throwing.
 *
 *   pages open       Stripe still accepts the sessions we ask for (a refused
 *                    option is a dead Pay button)
 *   money recorded   everything paid at Stripe did what it paid for (a broken
 *                    webhook is a customer charged with no job, bales or
 *                    membership), and nothing was paid twice
 *   customers stuck  people are trying to pay and not getting through
 */

import type Stripe from 'stripe';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getStripe, MEMBERSHIP_PLANS, stripeConfigured } from '@/lib/stripe';
import { siteUrl } from '@/lib/site';
import { PACK_KIND } from '@/lib/books/askTokens';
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
  // Any plan's price will do: the option under test is the same for all four.
  const price = prices[0];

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
  if (price) {
    probes.push([
      'membership',
      {
        mode: 'subscription',
        line_items: [{ price: price.id, quantity: 1 }],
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
  // Not a fault: a plan's price is made the first time somebody buys it
  // (membershipPriceId). Said, so a price that vanished can be noticed.
  const note = missing.length ? `; no price in Stripe yet for ${missing.map((p) => p.lookupKey).join(', ')}` : '';
  if (bad.length) return { ok: false, detail: bad.join('; ') + note };
  return { ok: true, detail: `deposit, balance${price ? ', hay and membership' : ' and hay'} pages open${note}` };
}

// ── Money recorded ──────────────────────────────────────────────────────────

type Admin = ReturnType<typeof createServiceRoleClient>;
type Session = Stripe.Checkout.Session;
const idOf = (x: string | { id: string } | null | undefined) => (typeof x === 'string' ? x : (x?.id ?? null));

/** The charge behind a session listed with SESSION_EXPAND. */
export function chargeOf(s: Session): Stripe.Charge | null {
  const pi = typeof s.payment_intent === 'object' ? s.payment_intent : null;
  // invoice.charge is on the API version getStripe pins, not in the SDK's types.
  const invoice = s.invoice as unknown as { charge?: Stripe.Charge | string | null } | string | null;
  const charge = pi?.latest_charge ?? (invoice && typeof invoice === 'object' ? invoice.charge : null);
  return charge && typeof charge === 'object' ? charge : null;
}
const SESSION_EXPAND = ['data.payment_intent.latest_charge', 'data.invoice.charge'];

/**
 * Is this session one to look for in our tables? Not if it was paid in the
 * last five minutes (the webhook may not have landed; the page itself may have
 * been open all day), nor if the money has gone back.
 */
export function needsRecord(s: Session, nowUnix: number): boolean {
  if (s.mode !== 'subscription' && s.payment_status !== 'paid') return false;
  const charge = chargeOf(s);
  if (charge?.refunded) return false;
  return (charge?.created ?? s.created) <= nowUnix - 5 * 60;
}

/** What is wrong with a paid session, or null. 'n/a' where it isn't ours to check (Ask packs have their own). */
async function faultOf(admin: Admin, s: Session): Promise<string | null | 'n/a'> {
  const m = s.metadata ?? {};
  const intent = idOf(s.payment_intent);

  if (s.mode === 'subscription') {
    const customer = idOf(s.customer);
    const sub = idOf(s.subscription);
    if (!customer || !sub) return 'n/a';
    // The same subscription, not just any status: someone rejoining still has
    // the row from last time. One cancelled since still carries its id.
    const { data, error } = await admin
      .from('subscriptions')
      .select('status, stripe_subscription_id')
      .eq('stripe_customer_id', customer)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.stripe_subscription_id === sub && data.status !== 'none' ? null : 'membership not started';
  }

  if (m.kind === 'sq_job_payment') {
    const { data, error } = await admin
      .from('job_payments')
      .select('status, submission_id')
      .eq('stripe_checkout_session_id', s.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || !['paid', 'refunded', 'partially_refunded'].includes(data.status)) return 'deposit not recorded';
    if (data.status !== 'paid') return null;
    // Paid is not booked: award_submission marks the payment first, and a job
    // closed in the meantime leaves the money to be refunded by hand.
    const { data: award, error: awardError } = await admin
      .from('job_events')
      .select('id')
      .eq('job_id', data.submission_id)
      .eq('to_status', 'awarded')
      .contains('metadata', { session_id: s.id })
      .limit(1);
    if (awardError) throw new Error(awardError.message);
    return award?.length ? null : 'deposit taken but no job booked, refund it';
  }

  if (m.kind === 'sq_balance_payment') {
    if (!m.payment_id) return 'balance matches no job';
    const { data, error } = await admin
      .from('job_payments')
      .select('status, stripe_payment_intent_id')
      .eq('id', m.payment_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || !['paid', 'refunded', 'partially_refunded'].includes(data.status)) return 'balance not recorded';
    // Settled by some other payment (a second tab, a bank transfer): this one is extra.
    return data.stripe_payment_intent_id === (intent ?? s.id) ? null : 'balance paid twice, refund one';
  }

  if (m.kind === 'hay_order' && (m.group_id || m.order_id)) {
    const q = admin.from('hay_orders').select('status');
    const { data, error } = await (m.group_id ? q.eq('group_id', m.group_id) : q.eq('id', m.order_id));
    if (error) throw new Error(error.message);
    const ok = data?.length && data.every((r) => !['pending', 'void'].includes(r.status));
    return ok ? null : 'hay order not recorded';
  }
  return 'n/a';
}

async function moneyRecorded(): Promise<Outcome> {
  if (!stripeConfigured()) return NOT_SET_UP;
  // Three days, so a fault on a Friday night is still showing on Monday.
  const sessions = await getStripe()
    .checkout.sessions.list({ status: 'complete', created: { gte: unixAgo(3 * DAY) }, limit: 100, expand: SESSION_EXPAND })
    .autoPagingToArray({ limit: 1000 });
  const admin = createServiceRoleClient();
  const due = sessions.filter((s) => needsRecord(s, unixAgo(0)));
  const faults = await Promise.all(due.map(async (s) => ({ id: s.id, fault: await faultOf(admin, s) })));
  const ours = faults.filter((f) => f.fault !== 'n/a');
  const wrong = ours.filter((f) => f.fault);
  if (wrong.length) {
    return { ok: false, detail: `${wrong.length} paid at Stripe and not right here: ${wrong.map((f) => `${f.fault} (${f.id})`).join(', ')}` };
  }
  return { ok: true, detail: ours.length ? `${ours.length} paid in 3 days, all recorded` : 'nothing paid through checkout in 3 days' };
}

// ── Customers stuck ─────────────────────────────────────────────────────────

type Intent = Stripe.PaymentIntent;
const INTENT_EXPAND = ['data.invoice', 'data.payment_method', 'data.latest_charge'];

/** On the API version getStripe pins, not in the SDK's types. */
function invoiceOf(pi: Intent): { billing_reason?: string | null } | null {
  const inv = (pi as unknown as { invoice?: { billing_reason?: string | null } | string | null }).invoice;
  return inv && typeof inv === 'object' ? inv : null;
}

/**
 * Was a person at a checkout for this? Not for the balance worker's charges,
 * nor the ones Stripe raises itself: renewals, their retries, plan changes.
 */
function atCheckout(pi: Intent): boolean {
  const kind = pi.metadata?.kind;
  if (kind) return kind !== 'sq_balance_charge';
  return invoiceOf(pi)?.billing_reason === 'subscription_create';
}

/** One person paying for one thing, however many tries it takes them. */
function payerKey(pi: Intent): string {
  const m = pi.metadata ?? {};
  const pm = typeof pi.payment_method === 'object' ? pi.payment_method : null;
  const charge = typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
  const email =
    pi.last_payment_error?.payment_method?.billing_details?.email ??
    pm?.billing_details?.email ??
    charge?.billing_details?.email;
  // Hay by email: going back to try again places a new order with a new id.
  const what =
    m.payment_id ?? m.submission_id ?? email?.toLowerCase() ?? idOf(pi.customer) ?? m.group_id ?? m.order_id ?? pi.id;
  return `${m.kind ?? 'membership'}|${what}`;
}

const LABELS: Record<string, string> = {
  sq_job_payment: 'deposit',
  sq_balance_payment: 'balance',
  hay_order: 'hay order',
  [PACK_KIND]: 'Ask tokens',
};

/**
 * Who got through and who didn't. A page opened and never tried counts as
 * neither. A bank check left open for 15 minutes was given up on, and stays
 * counted once its page lapses and Stripe cancels the payment.
 */
export function payers(intents: Intent[], nowUnix: number): { paid: number; stuck: string[] } {
  const paid = new Set<string>();
  const stuck = new Map<string, string>();
  for (const pi of intents) {
    if (!atCheckout(pi)) continue;
    const key = payerKey(pi);
    if (pi.status === 'succeeded') {
      paid.add(key);
      continue;
    }
    const err = pi.last_payment_error;
    const abandoned =
      (pi.status === 'requires_action' && pi.created < nowUnix - 15 * 60) ||
      (pi.status === 'canceled' && Boolean(pi.payment_method));
    if (!err && !abandoned) continue;
    const reason =
      !err || /authentication/.test(`${err.code ?? ''} ${err.decline_code ?? ''}`)
        ? 'bank check (3D Secure) not completed'
        : (err.decline_code ?? err.code ?? 'declined').replaceAll('_', ' ');
    if (!stuck.has(key)) stuck.set(key, `${LABELS[pi.metadata?.kind ?? ''] ?? 'membership'}: ${reason}`);
  }
  for (const key of paid) stuck.delete(key);
  return { paid: paid.size, stuck: [...stuck.values()] };
}

async function customersStuck(): Promise<Outcome> {
  if (!stripeConfigured()) return NOT_SET_UP;
  const intents = await getStripe()
    .paymentIntents.list({ created: { gte: unixAgo(DAY) }, limit: 100, expand: INTENT_EXPAND })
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
