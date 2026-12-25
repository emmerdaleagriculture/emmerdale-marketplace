'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getStripe } from '@/lib/stripe';
import { THREE_DS } from '@/lib/threeDSecure';
import { resolveCounty, storedPostcode } from '@/lib/postcodes';
import { notifyAdmins } from '@/lib/adminNotify';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, isBaleSize, isForage, MAX_ORDER_BALES, orderRef } from '@/lib/hay/catalog';
import { hayQueryString } from '@/lib/hay/search.server';
import { loadSplit } from '@/lib/hay/split.server';
import type { FormState } from '@/lib/form';
import type { Database } from '@/lib/database.types';

const SITE = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Unpaid orders one address can hold at once: each reserves stock. */
const MAX_PENDING_PER_EMAIL = 3;

/** `next`: where the app goes when its payment sheet closes. */
export type OrderState = FormState & { url?: string; total?: number; next?: string };

const REFUSED: Record<string, string> = {
  gone: 'Those bales are no longer for sale. Go back and pick another.',
  stock: 'There aren’t that many left now. Go back to see what’s available.',
  too_far: 'You’re outside this supplier’s delivery area. Go back to see who can deliver or collect.',
  below_min: 'That’s fewer bales than this supplier delivers. Go back and choose collection or another supplier.',
  no_delivery: 'This supplier doesn’t deliver. Go back and choose collection.',
  no_collect: 'This supplier doesn’t offer collection. Go back and choose delivery.',
  address: 'Put the address the bales are going to.',
  parts: 'That mix of suppliers isn’t available now. Go back and search again.',
  no_repeat: 'This supplier doesn’t do regular orders. Choose a one-off.',
};

/**
 * Buy the bales: reserve them and write the order at the price the customer
 * was shown (hay_place_order refuses a total that has moved), then send them
 * to Stripe Checkout. Nothing is sold until the webhook says it was paid;
 * an order left unpaid lets its bales go when Checkout lapses.
 */
export async function placeHayOrderAction(_prev: OrderState, fd: FormData): Promise<OrderState> {
  const get = (k: string) => String(fd.get(k) ?? '').trim();
  if (get('website')) return { error: 'Something went wrong. Please try again.' }; // honeypot

  const listingId = get('listing_id');
  const way = get('way');
  const bales = Number(get('bales'));
  const expected = Number(get('expected_total'));
  const pc = get('pc');
  const inApp = get('in_app') === '1';
  const forage = get('forage');
  const size = get('size');

  if (!listingId || (way !== 'delivery' && way !== 'collect') || !isForage(forage) || !isBaleSize(size)) {
    return { error: 'Something went wrong. Go back and pick the bales again.' };
  }
  if (!Number.isInteger(bales) || bales < 1 || bales > MAX_ORDER_BALES || !Number.isInteger(expected)) {
    return { error: 'Something went wrong. Go back and pick the bales again.' };
  }
  const buyer = await readBuyer(get, way, pc);
  if ('error' in buyer) return buyer;

  const repeatRaw = Number(get('repeat_weeks'));
  const repeatWeeks = [1, 2, 4, 8].includes(repeatRaw) ? repeatRaw : null;
  return checkout(
    {
      p_listing_id: listingId,
      p_bales: bales,
      p_fulfilment: way,
      p_expected_total: expected,
      ...buyer.args,
      p_repeat_weeks: repeatWeeks ?? undefined,
      p_sms_ok: repeatWeeks != null && fd.get('sms_ok') === 'on',
    },
    inApp,
  );
}

/**
 * Who is buying and where to, checked: the same for one supplier or several.
 * The postcode is resolved here again rather than trusted from the page: it
 * decides the delivery distance, and so the price.
 */
async function readBuyer(get: (k: string) => string, way: 'delivery' | 'collect', pc: string) {
  const name = get('name');
  const email = get('email').toLowerCase();
  const phone = get('phone');
  const address = get('address');
  if (name.length < 2) return { error: 'Put your name.' };
  if (!EMAIL_RE.test(email)) return { error: 'Put an email address we can send your receipt to.' };
  if (phone.replace(/\D/g, '').length < 10) return { error: 'Put a phone number the supplier can reach you on.' };
  if (way === 'delivery' && address.length < 5) return { error: REFUSED.address };

  const where = await resolveCounty(pc);
  if (where.lat == null || where.lng == null) return { error: 'We couldn’t find your postcode. Go back and check it.' };

  const { data: open } = await createServiceRoleClient()
    .from('hay_orders')
    .select('id, group_id')
    .eq('customer_email', email)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString());
  // An order from several suppliers is one unfinished order, not several.
  if (new Set((open ?? []).map((o) => o.group_id ?? o.id)).size >= MAX_PENDING_PER_EMAIL) {
    return { error: 'You have unfinished orders waiting for payment. Finish one of those, or wait half an hour and try again.' };
  }
  return {
    args: {
      p_lat: where.lat,
      p_lng: where.lng,
      p_postcode: storedPostcode(pc) ?? pc.toUpperCase(),
      p_name: name.slice(0, 120),
      p_email: email,
      p_phone: phone.slice(0, 40),
      p_address: way === 'delivery' ? address.slice(0, 400) : '',
      p_notes: get('notes').slice(0, 800),
    },
  };
}

/**
 * Buy one order made up from several suppliers. The mix is worked out again
 * here and must be the one the customer was shown (`split_key`), at the total
 * they were shown; then every share is reserved, or none (hay_place_split),
 * and one payment covers the lot.
 */
export async function placeSplitOrderAction(_prev: OrderState, fd: FormData): Promise<OrderState> {
  const get = (k: string) => String(fd.get(k) ?? '').trim();
  if (get('website')) return { error: 'Something went wrong. Please try again.' }; // honeypot
  const way = get('way');
  const bales = Number(get('bales'));
  const expected = Number(get('expected_total'));
  const forage = get('forage');
  const size = get('size');
  if (
    (way !== 'delivery' && way !== 'collect') || !isForage(forage) || !isBaleSize(size) ||
    !Number.isInteger(bales) || bales < 2 || bales > MAX_ORDER_BALES || !Number.isInteger(expected)
  ) {
    return { error: 'Something went wrong. Go back and pick the bales again.' };
  }
  const buyer = await readBuyer(get, way, get('pc'));
  if ('error' in buyer) return buyer;

  const admin = createServiceRoleClient();
  const split = await loadSplit(admin, { forage, size, bales, lat: buyer.args.p_lat, lng: buyer.args.p_lng }, way);
  if (!split || split.key !== get('split_key')) return { error: REFUSED.parts };
  const { data, error } = await admin.rpc('hay_place_split', {
    p_parts: split.shares.map((s) => ({ listing_id: s.listingId, bales: s.bales })),
    p_fulfilment: way,
    p_expected_total: expected,
    ...buyer.args,
  });
  const res = data as
    | { ok: true; group_id: string; token: string; total_pence: number }
    | { ok: false; reason: string; total_pence?: number }
    | null;
  if (error || !res) {
    console.error('[hay] hay_place_split failed:', error);
    return { error: 'Something went wrong. Nothing was charged. Please try again.' };
  }
  if (!res.ok) return refusal(res);

  const opened = await openCheckout({
    what: balesPhrase(bales, size, forage),
    way,
    description: `From ${split.shares.length} suppliers. Bales, ${way === 'delivery' ? 'delivery, ' : ''}service and card charges included`,
    ref: orderRef(res.group_id),
    totalPence: res.total_pence,
    email: buyer.args.p_email,
    metadata: { kind: 'hay_order', group_id: res.group_id },
    path: `/hay-bales/orders/split/${res.token}`,
    inApp: get('in_app') === '1',
    attach: async (sessionId, expiresAt) => {
      const { error: e1 } = await admin.from('hay_order_groups').update({ stripe_session_id: sessionId }).eq('id', res.group_id);
      const { error: e2 } = await admin.from('hay_orders').update({ expires_at: expiresAt }).eq('group_id', res.group_id);
      if (e1 || e2) throw e1 ?? e2;
    },
    giveBack: async () => {
      await admin.rpc('hay_void_group', { p_group_id: res.group_id });
    },
  });
  // Not back to this page: with their own bales reserved, it would say the
  // mix is no longer there.
  return opened.url ? { ...opened, next: `/hay-bales/orders/split/${res.token}` } : opened;
}

/**
 * Change an unpaid order from several suppliers: close its payment link, put
 * the bales back and return to the search. The link goes first; if Stripe
 * won't close it the customer has just paid, and nothing is given back.
 */
export async function restartSplitAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') ?? '');
  if (!/^[0-9a-f]{36}$/.test(token)) return { error: 'This link is no longer valid.' };
  const admin = createServiceRoleClient();
  const { data: g } = await admin.from('hay_order_groups').select('id, bales, stripe_session_id').eq('token', token).maybeSingle();
  if (!g) return { error: 'This link is no longer valid.' };
  const { data: share } = await admin
    .from('hay_orders')
    .select('postcode, forage, bale_size')
    .eq('group_id', g.id)
    .eq('status', 'pending')
    .limit(1)
    .maybeSingle();
  if (!share || !isForage(share.forage) || !isBaleSize(share.bale_size)) {
    return { error: 'This order isn’t waiting for payment any more. Refresh the page.' };
  }
  if (g.stripe_session_id) {
    try {
      await getStripe().checkout.sessions.expire(g.stripe_session_id);
    } catch (err) {
      console.error('[hay] could not close the payment link:', err);
      return { error: 'We couldn’t cancel this one: it may have just been paid. Refresh the page to check.' };
    }
  }
  const { error } = await admin.rpc('hay_void_group', { p_group_id: g.id });
  if (error) return { error: 'Something went wrong. Please try again.' };
  redirect(`/hay-bales/buy?${hayQueryString({ postcode: share.postcode, forage: share.forage, size: share.bale_size, bales: g.bales })}`);
}

function refusal(res: { reason: string; total_pence?: number }): OrderState {
  if (res.reason === 'changed' && res.total_pence) {
    return {
      error: `The price has changed to ${formatGBP(res.total_pence)} since this page loaded. Check it and press Pay again.`,
      total: res.total_pence,
    };
  }
  return { error: REFUSED[res.reason] ?? 'Those bales can’t be bought just now. Go back and try again.' };
}

type PlaceArgs = Database['public']['Functions']['hay_place_order']['Args'];

/**
 * Reserve and write the order (hay_place_order), then open Stripe Checkout
 * for it. Shared by a first order and each delivery of a regular one. If
 * Stripe can't be reached the order is voided at once, so the bales go
 * straight back on sale.
 */
async function checkout(args: PlaceArgs, inApp: boolean): Promise<OrderState> {
  const admin = createServiceRoleClient();
  const { data: placed, error: placeError } = await admin.rpc('hay_place_order', args);
  const res = placed as
    | { ok: true; order_id: string; token: string; total_pence: number; forage: string; bale_size: string; goods_pence: number; delivery_pence: number; fee_pence: number }
    | { ok: false; reason: string; total_pence?: number }
    | null;
  if (placeError || !res) {
    console.error('[hay] hay_place_order failed:', placeError);
    return { error: 'Something went wrong. Nothing was charged. Please try again.' };
  }
  if (!res.ok) return refusal(res);

  return openCheckout({
    what: balesPhrase(args.p_bales, res.bale_size, res.forage),
    way: args.p_fulfilment as 'delivery' | 'collect',
    description:
      `Bales ${formatGBP(res.goods_pence)}` +
      (res.delivery_pence ? ` · delivery ${formatGBP(res.delivery_pence)}` : '') +
      ` · service and card ${formatGBP(res.fee_pence)}`,
    ref: orderRef(res.order_id),
    totalPence: res.total_pence,
    email: args.p_email,
    metadata: { kind: 'hay_order', order_id: res.order_id },
    path: `/hay-bales/orders/${res.token}`,
    inApp,
    attach: async (sessionId, expiresAt) => {
      const { error } = await admin
        .from('hay_orders')
        .update({ stripe_session_id: sessionId, expires_at: expiresAt })
        .eq('id', res.order_id);
      if (error) throw error;
    },
    giveBack: async () => {
      await admin.rpc('hay_void_order', { p_order_id: res.order_id });
    },
  });
}

/** Stripe Checkout for bales already reserved. Can't be opened → they go back. */
async function openCheckout(o: {
  what: string;
  way: 'delivery' | 'collect';
  description: string;
  ref: string;
  totalPence: number;
  email: string;
  metadata: Record<string, string>;
  /** The customer's order page. */
  path: string;
  inApp: boolean;
  attach: (sessionId: string, expiresAt: string) => Promise<void>;
  giveBack: () => Promise<void>;
}): Promise<OrderState> {
  let url: string | null = null;
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: 'payment',
      customer_email: o.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'gbp',
            unit_amount: o.totalPence,
            product_data: {
              name: `${o.what[0].toUpperCase()}${o.what.slice(1)}, ${o.way === 'delivery' ? 'delivered' : 'for collection'}`,
              description: o.description,
            },
          },
        },
      ],
      payment_method_options: THREE_DS,
      metadata: o.metadata,
      payment_intent_data: { description: `${o.ref} ${o.what}`, metadata: o.metadata },
      // Stripe's shortest; the order's own expiry is a few minutes later so
      // the sweep never gives the bales back under a link that still works.
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${SITE()}${o.path}?paid=1`,
      cancel_url: `${SITE()}${o.path}?cancelled=1`,
    });
    await o.attach(session.id, new Date((session.expires_at + 300) * 1000).toISOString());
    url = session.url;
  } catch (err) {
    console.error('[hay] checkout failed, giving the bales back:', err);
    await o.giveBack();
    return { error: 'Payments aren’t available just now. Nothing was charged. Please try again shortly.' };
  }
  if (!url) return { error: 'Something went wrong. Nothing was charged. Please try again.' };
  if (o.inApp) return { ok: true, url };
  redirect(url);
}

/** A regular order's schedule by its customer token, or null. */
async function scheduleByToken(token: string) {
  if (!/^[0-9a-f]{36}$/.test(token)) return null;
  const { data } = await createServiceRoleClient().from('hay_schedules').select('*').eq('token', token).maybeSingle();
  return data;
}

/**
 * Pay for the next delivery of a regular order: the same bales from the same
 * listing, at today's price (the page showed it; a moved total is refused).
 * A link made when pressed can't lapse, which is why the reminder points at
 * the page rather than at Stripe.
 */
export async function payRegularAction(_prev: OrderState, fd: FormData): Promise<OrderState> {
  const token = String(fd.get('token') ?? '');
  const expected = Number(fd.get('expected_total'));
  const sched = await scheduleByToken(token);
  if (!sched || sched.status !== 'active') return { error: 'This regular order isn’t active.' };
  if (!Number.isInteger(expected)) return { error: 'Something went wrong. Refresh the page and try again.' };
  const admin = createServiceRoleClient();
  // One unpaid attempt at a time: a second tap reuses nothing, it just waits.
  const { count } = await admin
    .from('hay_orders')
    .select('id', { count: 'exact', head: true })
    .eq('schedule_id', sched.id)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString());
  if ((count ?? 0) > 0) return { error: 'A payment for this delivery is already open. Finish it, or try again in half an hour.' };
  return checkout(
    {
      p_listing_id: sched.listing_id,
      p_bales: sched.bales,
      p_fulfilment: sched.fulfilment,
      p_lat: Number(sched.lat),
      p_lng: Number(sched.lng),
      p_postcode: sched.postcode,
      p_expected_total: expected,
      p_name: sched.customer_name,
      p_email: sched.customer_email,
      p_phone: sched.customer_phone,
      p_address: sched.address ?? '',
      p_notes: sched.notes ?? '',
      p_sms_ok: sched.sms_ok,
      p_schedule_id: sched.id,
    },
    String(fd.get('in_app') ?? '') === '1',
  );
}

/** Pause, restart or stop a regular order. */
export async function setRegularStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') ?? '');
  const to = String(fd.get('to') ?? '');
  if (!['active', 'paused', 'cancelled'].includes(to)) return { error: 'Something went wrong.' };
  const sched = await scheduleByToken(token);
  if (!sched || sched.status === 'cancelled') return { error: 'This regular order has ended.' };
  const patch: Database['public']['Tables']['hay_schedules']['Update'] = { status: to, updated_at: new Date().toISOString() };
  // Restarting after a pause: the next one is due a cycle from today, not
  // on whatever date passed while it was paused.
  if (to === 'active' && sched.status === 'paused' && sched.next_due < new Date().toISOString().slice(0, 10)) {
    patch.next_due = new Date(Date.now() + sched.every_weeks * 7 * 86_400_000).toISOString().slice(0, 10);
  }
  if (fd.get('sms_ok') != null) patch.sms_ok = fd.get('sms_ok') === '1';
  const { error } = await createServiceRoleClient().from('hay_schedules').update(patch).eq('id', sched.id);
  if (error) return { error: 'That didn’t save. Please try again.' };
  revalidatePath(`/hay-bales/regular/${token}`);
  return {
    ok: true,
    message: to === 'cancelled' ? 'Stopped. No more pay links will be sent.' : to === 'paused' ? 'Paused.' : 'Restarted.',
  };
}

/** Load an order by its customer token, or null. */
async function orderByToken(token: string) {
  if (!/^[0-9a-f]{36}$/.test(token)) return null;
  const { data } = await createServiceRoleClient()
    .from('hay_orders')
    .select('id, status, bales, forage, bale_size, customer_name, postcode, contractor_id')
    .eq('token', token)
    .maybeSingle();
  return data;
}

/** "They arrived": the order is complete and the supplier's payout is owed. */
export async function confirmHayReceivedAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') ?? '');
  const order = await orderByToken(token);
  if (!order) return { error: 'This link is no longer valid.' };
  const { data, error } = await createServiceRoleClient().rpc('hay_confirm', { p_order_id: order.id, p_by: 'customer' });
  if (error || !(data as { ok?: boolean })?.ok) return { error: 'That didn’t go through. Refresh the page and try again.' };
  revalidatePath(`/hay-bales/orders/${token}`);
  return { ok: true, message: 'Thanks. We’ve marked your order complete.' };
}

/** Something went wrong: the payout is held and we're told. */
export async function reportHayProblemAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') ?? '');
  const text = String(fd.get('problem') ?? '').trim();
  if (text.length < 5) return { error: 'Tell us what went wrong, in a few words.' };
  const order = await orderByToken(token);
  if (!order) return { error: 'This link is no longer valid.' };
  const admin = createServiceRoleClient();
  const { data, error } = await admin.rpc('hay_report_problem', { p_order_id: order.id, p_text: text });
  if (error || !(data as { ok?: boolean })?.ok) return { error: 'That didn’t go through. Refresh the page and try again.' };
  await notifyAdmins(
    `Hay order problem: ${orderRef(order.id)}`,
    `${order.customer_name} (${order.postcode}) reported a problem with ${balesPhrase(order.bales, order.bale_size, order.forage)}:\n\n` +
      `${text}\n\nThe supplier's payout is held. Resolve it on ${SITE()}/admin/hay`,
  );
  revalidatePath(`/hay-bales/orders/${token}`);
  return { ok: true, message: 'Thanks. We’ve held the supplier’s payment and we’ll be in touch.' };
}
