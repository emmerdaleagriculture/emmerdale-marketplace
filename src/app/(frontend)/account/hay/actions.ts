'use server';

import { revalidatePath } from 'next/cache';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { resolveCounty, storedPostcode } from '@/lib/postcodes';
import { messageRefusal } from '@/lib/sealedQuotes/messageText';
import { BALE_SIZES, isBaleSize, isForage, parseTiers, poundsToPence } from '@/lib/hay/catalog';
import { formatGBP } from '@/lib/sealedQuotes/money';
import type { FormState } from '@/lib/form';

/** The signed-in contractor's id, or null. Every write below is scoped to it. */
async function me(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from('contractors').select('id').eq('id', user.id).maybeSingle();
  return data?.id ?? null;
}

const whole = (raw: FormDataEntryValue | null): number | null => {
  const t = String(raw ?? '').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
};

/**
 * The yard's place name for customers: the parish ("Hursley"), or the
 * district where there's no parish ("Winchester"). resolveCounty's town is
 * the electoral ward first, which reads badly ("Badger Farm and Oliver's
 * Battery") and isn't where anyone says they are.
 */
async function placeName(postcode: string, fallback: string | null): Promise<string | null> {
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return fallback;
    const r = (await res.json()).result as { parish?: string | null; admin_district?: string | null } | null;
    const parish = r?.parish && !/unparished/i.test(r.parish) ? r.parish : null;
    return parish ?? r?.admin_district ?? fallback;
  } catch {
    return fallback;
  }
}

/** Where the bales are and how they reach the customer. */
export async function saveHaySupplierAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = await me();
  if (!id) return { error: 'Sign in again to save.' };

  const postcode = String(fd.get('yard_postcode') ?? '').trim();
  const collect = fd.get('collect') === 'on';
  const delivers = fd.get('delivers') === 'on';
  const collectNotes = String(fd.get('collect_notes') ?? '').trim().slice(0, 300);
  const minBales = whole(fd.get('delivery_min_bales'));
  const radius = whole(fd.get('delivery_radius_miles'));
  const feeRaw = String(fd.get('delivery_fee') ?? '').trim();
  const perMileRaw = String(fd.get('delivery_per_mile') ?? '').trim();
  const fee = feeRaw ? poundsToPence(feeRaw) : 0;
  const perMile = perMileRaw ? poundsToPence(perMileRaw) : 0;

  if (!collect && !delivers) return { error: 'Tick collection, delivery or both, so customers can get the bales.' };
  if (delivers) {
    if (!minBales || Number.isNaN(minBales) || minBales < 1) return { error: 'Put the smallest number of bales you’ll deliver.' };
    if (!radius || Number.isNaN(radius) || radius < 1 || radius > 1000) return { error: 'Put how many miles you’ll deliver, 1 to 1000.' };
    if (fee == null || perMile == null) return { error: 'Delivery charges should be amounts in pounds, like 25 or 1.50. Leave one blank for none.' };
  }
  if (collectNotes) {
    const refusal = messageRefusal(collectNotes, 'contractor', 'pre_award');
    if (refusal) return { error: `Collection notes: ${refusal.text}` };
  }

  const where = await resolveCounty(postcode);
  if (where.lat == null || where.lng == null) return { error: 'We couldn’t find that yard postcode. Check it and try again.' };

  const { error } = await createServiceRoleClient()
    .from('hay_suppliers')
    .upsert({
      contractor_id: id,
      yard_postcode: storedPostcode(postcode) ?? postcode.toUpperCase(),
      yard_place: await placeName(storedPostcode(postcode) ?? postcode, where.town ?? null),
      yard_lat: where.lat,
      yard_lng: where.lng,
      collect,
      collect_notes: collect ? collectNotes || null : null,
      delivers,
      delivery_min_bales: delivers ? minBales : null,
      delivery_radius_miles: delivers ? radius : null,
      delivery_fee_pence: delivers ? (fee ?? 0) : 0,
      delivery_per_mile_pence: delivers ? (perMile ?? 0) : 0,
      repeat_offered: fd.get('repeat_offered') === 'on',
      paused: fd.get('paused') === 'on',
      updated_at: new Date().toISOString(),
    });
  if (error) {
    console.error('[hay] supplier save failed:', error);
    return { error: 'That didn’t save. Please try again.' };
  }
  revalidatePath('/account/hay');
  return { ok: true, message: 'Saved.' };
}

/**
 * `listingId`: the listing just added, so the form can scroll to it.
 * `duplicate`: they already list this forage in this bale size; the form
 * offers "Add anyway" (confirm_duplicate=1) beside Edit on the existing one.
 */
export type ListingFormState = FormState & { listingId?: string; duplicate?: boolean };

/** Add a listing, or change one of theirs. */
export async function saveHayListingAction(_prev: ListingFormState, fd: FormData): Promise<ListingFormState> {
  const id = await me();
  if (!id) return { error: 'Sign in again to save.' };
  const admin = createServiceRoleClient();
  const { data: supplier } = await admin.from('hay_suppliers').select('contractor_id').eq('contractor_id', id).maybeSingle();
  if (!supplier) return { error: 'Save your yard and delivery details first.' };

  const listingId = String(fd.get('listing_id') ?? '').trim();
  const forage = String(fd.get('forage') ?? '');
  const size = String(fd.get('bale_size') ?? '');
  const stock = whole(fd.get('stock_bales'));
  const price = poundsToPence(String(fd.get('price') ?? ''));
  const description = String(fd.get('description') ?? '').trim().slice(0, 500);
  const active = fd.get('active') === 'on';

  if (!isForage(forage) || !isBaleSize(size)) return { error: 'Pick what it is and the bale size.' };
  if (stock == null || Number.isNaN(stock) || stock > 100000) return { error: 'Put how many bales you have to sell.' };
  if (price == null || price > 100000) return { error: 'Put your price per bale in pounds, like 4.50.' };
  const tiers = parseTiers(fd, price);
  if ('error' in tiers) return { error: tiers.error };
  if (description) {
    const refusal = messageRefusal(description, 'contractor', 'pre_award');
    if (refusal) return { error: `Description: ${refusal.text}` };
  }

  // A second listing of the same forage and bale size is nearly always the
  // first one entered again (one supplier listed the same hay four times in
  // 76 seconds on 2026-12-17). Ask before adding it; a genuinely separate lot
  // (another cut, another barn) goes through on "Add anyway".
  if (!listingId && fd.get('confirm_duplicate') !== '1') {
    const { data: same } = await admin
      .from('hay_listings')
      .select('stock_bales, price_pence')
      .eq('contractor_id', id)
      .eq('forage', forage)
      .eq('bale_size', size)
      .is('closed_at', null)
      .order('created_at')
      .limit(1)
      .maybeSingle();
    if (same) {
      const short = BALE_SIZES.find((b) => b.value === size)?.short ?? size;
      return {
        duplicate: true,
        error: `You already list ${forage}, ${short} bales: ${same.stock_bales} at ${formatGBP(same.price_pence)} each. To change that one, press Edit on it above. If this is a separate lot, add it anyway.`,
      };
    }
  }

  const row = {
    contractor_id: id,
    forage,
    bale_size: size,
    stock_bales: stock,
    price_pence: price,
    discounts: tiers.tiers,
    description: description || null,
    active,
    updated_at: new Date().toISOString(),
  };
  const { data: saved, error } = listingId
    ? await admin.from('hay_listings').update(row).eq('id', listingId).eq('contractor_id', id).is('closed_at', null).select('id').maybeSingle()
    : await admin.from('hay_listings').insert(row).select('id').single();
  if (error || !saved) {
    console.error('[hay] listing save failed:', error);
    return { error: 'That didn’t save. Please try again.' };
  }
  revalidatePath('/account/hay');
  return listingId ? { ok: true, message: 'Listing updated.' } : { ok: true, message: 'Listing added.', listingId: saved.id };
}

/**
 * Remove one of their listings. Never ordered: deleted. Orders or a regular
 * order behind it (foreign keys, on delete restrict): closed instead, so the
 * history stays; off sale for good and out of their list. A customer on a
 * regular order gets "no longer available" in their next reminder, as for
 * any listing taken off sale.
 */
export async function removeHayListingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = await me();
  if (!id) return { error: 'Sign in again to remove it.' };
  const listingId = String(fd.get('listing_id') ?? '').trim();
  if (!listingId) return { error: 'That listing wasn’t found.' };
  const admin = createServiceRoleClient();

  const { data: gone, error } = await admin.from('hay_listings').delete().eq('id', listingId).eq('contractor_id', id).select('id');
  if (error && error.code !== '23503') {
    console.error('[hay] listing delete failed:', error);
    return { error: 'That didn’t work. Please try again.' };
  }
  if (!gone?.length) {
    const { data: closed, error: closeError } = await admin
      .from('hay_listings')
      .update({ active: false, closed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', listingId)
      .eq('contractor_id', id)
      .is('closed_at', null)
      .select('id');
    if (closeError || !closed?.length) {
      if (closeError) console.error('[hay] listing close failed:', closeError);
      return { error: 'That didn’t work. Please try again.' };
    }
  }
  revalidatePath('/account/hay');
  revalidatePath('/admin/hay');
  return { ok: true, message: 'Listing removed.' };
}

/** "Delivered" / "Collected": the customer is told and has 3 days to say otherwise. */
export async function markHayFulfilledAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = await me();
  if (!id) return { error: 'Sign in again.' };
  const orderId = String(fd.get('order_id') ?? '');
  const { data, error } = await createServiceRoleClient().rpc('hay_mark_fulfilled', { p_order_id: orderId, p_contractor_id: id });
  if (error || !(data as { ok?: boolean })?.ok) return { error: 'That didn’t go through. Refresh and try again.' };
  revalidatePath('/account/hay');
  return { ok: true, message: 'Marked done. The customer has been told.' };
}
