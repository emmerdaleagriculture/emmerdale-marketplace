import type { SupabaseClient } from '@supabase/supabase-js';
import { nextPriceBreak, type DiscountTier } from './catalog';

export type Upsell = {
  /** The order to offer instead, and how many more bales that is. */
  bales: number;
  more: number;
  /** All in (delivery, fee and card costs included), from hay_price. */
  totalPence: number;
  eachPence: number;
  /** What they'd pay a bale all in for the order they asked for. */
  nowEachPence: number;
};

/**
 * "Buy 3 more and pay £X a bale": the next price break above the order,
 * priced by hay_price like everything else the customer is shown, and
 * offered only when it really is cheaper a bale once delivery, our fee and
 * card costs are in.
 */
export async function upsellFor(
  admin: SupabaseClient,
  o: {
    listingId: string;
    way: 'delivery' | 'collect';
    lat: number;
    lng: number;
    bales: number;
    unitPricePence: number;
    totalPence: number;
    discounts: unknown;
    stock: number;
  },
): Promise<Upsell | null> {
  const tiers = (Array.isArray(o.discounts) ? o.discounts : []) as DiscountTier[];
  const next = nextPriceBreak(tiers, o.bales, o.unitPricePence, o.stock);
  if (!next) return null;
  const { data, error } = await admin.rpc('hay_price', {
    p_listing_id: o.listingId,
    p_bales: next.min_bales,
    p_fulfilment: o.way,
    p_lat: o.lat,
    p_lng: o.lng,
  });
  const p = data as { ok: boolean; total_pence?: number } | null;
  if (error || !p?.ok || !p.total_pence) return null;
  const eachPence = Math.round(p.total_pence / next.min_bales);
  const nowEachPence = Math.round(o.totalPence / o.bales);
  if (eachPence >= nowEachPence) return null;
  return { bales: next.min_bales, more: next.min_bales - o.bales, totalPence: p.total_pence, eachPence, nowEachPence };
}
