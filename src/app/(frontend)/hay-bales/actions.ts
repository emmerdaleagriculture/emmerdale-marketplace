'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getStripe } from '@/lib/stripe';
import { resolveCounty, storedPostcode } from '@/lib/postcodes';
import { notifyAdmins } from '@/lib/adminNotify';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { balesPhrase, isBaleSize, isForage, MAX_ORDER_BALES, orderRef } from '@/lib/hay/catalog';
import type { FormState } from '@/lib/form';
import type { Database } from '@/lib/database.types';

const SITE = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Unpaid orders one address can hold at once: each reserves stock. */
const MAX_PENDING_PER_EMAIL = 3;

export type OrderState = FormState & { url?: string; total?: number };

const REFUSED: Record<string, string> = {
  gone: 'Those bales are no longer for sale. Go back and pick another.',
  stock: 'There aren’t that many left now. Go back to see what’s available.',
  too_far: 'You’re outside this supplier’s delivery area. Go back to see who can deliver or collect.',
  below_min: 'That’s fewer bales than this supplier delivers. Go back and choose collection or another supplier.',
  no_delivery: 'This supplier doesn’t deliver. Go back and choose collection.',
  no_collect: 'This supplier doesn’t offer collection. Go back and choose delivery.',
  address: 'Put the address the bales are going to.',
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
  const name = get('name');
  const email = get('email').toLowerCase();
  const phone = get('phone');
  const address = get('address');
  const notes = get('notes').slice(0, 800);
  const inApp = get('in_app') === '1';
  const forage = get('forage');
  const size = get('size');

  if (!listingId || (way !== 'delivery' && way !== 'collect') || !isForage(forage) || !isBaleSize(size)) {
    return { error: 'Something went wrong. Go back and pick the bales again.' };
  }
  if (!Number.isInteger(bales) || bales < 1 || bales > MAX_ORDER_BALES || !Number.isInteger(expected)) {
    return { error: 'Something went wrong. Go back and pick the bales again.' };
  }
  if (name.length < 2) return { error: 'Put your name.' };
  if (!EMAIL_RE.test(email)) return { error: 'Put an email address we can send your receipt to.' };
  if (phone.replace(/\D/g, '').length < 10) return { error: 'Put a phone number the supplier can reach you on.' };
  if (way === 'delivery' && address.length < 5) return { error: REFUSED.address };

  // The postcode is resolved here again rather than trusted from the page:
  // it decides the delivery distance, and so the price.
  const where = await resolveCounty(pc);
  if (where.lat == null || where.lng == null) return { error: 'We couldn’t find your postcode. Go back and check it.' };

  const admin = createServiceRoleClient();
  const { count } = await admin
    .from('hay_orders')
    .select('id', { count: 'exact', head: true })
    .eq('customer_email', email)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString());
  if ((count ?? 0) >= MAX_PENDING_PER_EMAIL) {
    return { error: 'You have unfinished orders waiting for payment. Finish one of those, or wait half an hour and try again.' };
  }

  const repeatRaw = Number(get('repeat_weeks'));
  const repeatWeeks = [1, 2, 4, 8].includes(repeatRaw) ? repeatRaw : null;
  return checkout(
    {
      p_listing_id: listingId,
      p_bales: bales,
      p_fulfilment: way,
      p_lat: where.lat,
      p_lng: where.lng,
      p_postcode: storedPostcode(pc) ?? pc.toUpperCase(),
      p_expected_total: expected,
      p_name: name.slice(0, 120),
      p_email: email,
      p_phone: phone.slice(0, 40),
      p_address: way === 'delivery' ? address.slice(0, 400) : '',
      p_notes: notes,
      p_repeat_weeks: repeatWeeks ?? undefined,
      p_sms_ok: repeatWeeks != null && fd.get('sms_ok') === 'on',
    },
    inApp,
  );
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
  if (!res.ok) {
    if (res.reason === 'changed' && res.total_pence) {
      return {
        error: `The price has changed to ${formatGBP(res.total_pence)} since this page loaded. Check it and press Pay again.`,
        total: res.total_pence,
      };
    }
    return { error: REFUSED[res.reason] ?? 'Those bales can’t be bought just now. Go back and try again.' };
  }

  const what = balesPhrase(args.p_bales, res.bale_size, res.forage);
  const way = args.p_fulfilment;
  let url: string | null = null;
  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: args.p_email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'gbp',
            unit_amount: res.total_pence,
            product_data: {
              name: `${what[0].toUpperCase()}${what.slice(1)}, ${way === 'delivery' ? 'delivered' : 'for collection'}`,
              description:
                `Bales ${formatGBP(res.goods_pence)}` +
                (res.delivery_pence ? ` · delivery ${formatGBP(res.delivery_pence)}` : '') +
                ` · service and card ${formatGBP(res.fee_pence)}`,
            },
          },
        },
      ],
      metadata: { kind: 'hay_order', order_id: res.order_id },
      payment_intent_data: {
        description: `${orderRef(res.order_id)} ${what}`,
        metadata: { kind: 'hay_order', order_id: res.order_id },
      },
      // Stripe's shortest; the order's own expiry is a few minutes later so
      // the sweep never gives the bales back under a link that still works.
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${SITE()}/hay-bales/orders/${res.token}?paid=1`,
      cancel_url: `${SITE()}/hay-bales/orders/${res.token}?cancelled=1`,
    });
    const { error: attachError } = await admin
      .from('hay_orders')
      .update({ stripe_session_id: session.id, expires_at: new Date((session.expires_at + 300) * 1000).toISOString() })
      .eq('id', res.order_id);
    if (attachError) throw attachError;
    url = session.url;
  } catch (err) {
    console.error('[hay] checkout failed, giving the bales back:', err);
    await admin.rpc('hay_void_order', { p_order_id: res.order_id });
    return { error: 'Payments aren’t available just now. Nothing was charged. Please try again shortly.' };
  }
  if (!url) return { error: 'Something went wrong. Nothing was charged. Please try again.' };
  if (inApp) return { ok: true, url };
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
