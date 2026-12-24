import type { createServiceRoleClient } from '@/lib/supabase/server';
import type { DiscountTier } from './catalog';
import type { HayQuery } from './search.server';
import { planSplit, splitKey } from './split';

export type PricedShare = {
  listingId: string;
  bales: number;
  yardPlace: string | null;
  miles: number | null;
  unitPricePence: number;
  goodsPence: number;
  deliveryPence: number;
  feePence: number;
  totalPence: number;
};
export type SplitOffer = { way: 'delivery' | 'collect'; shares: PricedShare[]; totalPence: number; key: string };

/**
 * The order made up from several suppliers, priced by
 * hay_split_price. Null when it can't be done or a lookup failed: the customer
 * then sees the shop as it is without it.
 */
export async function loadSplit(
  admin: ReturnType<typeof createServiceRoleClient>,
  q: Pick<HayQuery, 'forage' | 'size' | 'bales' | 'lat' | 'lng'>,
  way: 'delivery' | 'collect',
): Promise<SplitOffer | null> {
  const { data, error } = await admin.rpc('hay_split_candidates', {
    p_lat: q.lat,
    p_lng: q.lng,
    p_forage: q.forage,
    p_bale_size: q.size,
    p_fulfilment: way,
  });
  if (error) {
    console.error('[hay] hay_split_candidates failed:', error);
    return null;
  }
  const found = data ?? [];
  const plan = planSplit(
    found.map((c) => ({
      listingId: c.listing_id,
      supplierId: c.contractor_id,
      stock: c.stock_bales,
      pricePence: c.price_pence,
      discounts: (Array.isArray(c.discounts) ? c.discounts : []) as DiscountTier[],
      min: c.min_bales,
      deliveryPence: c.delivery_pence,
    })),
    q.bales,
  );
  if (!plan) return null;

  const { data: priced, error: priceError } = await admin.rpc('hay_split_price', {
    p_parts: plan.map((s) => ({ listing_id: s.listingId, bales: s.bales })),
    p_fulfilment: way,
    p_lat: q.lat,
    p_lng: q.lng,
  });
  if (priceError) console.error('[hay] hay_split_price failed:', priceError);
  const p = priced as
    | {
        ok: true;
        total_pence: number;
        shares: {
          listing_id: string; bales: number; miles: number | null; unit_price_pence: number;
          goods_pence: number; delivery_pence: number; fee_pence: number; total_pence: number;
        }[];
      }
    | { ok: false }
    | null;
  if (!p?.ok) return null;
  return {
    way,
    totalPence: p.total_pence,
    key: splitKey(plan),
    shares: p.shares.map((s) => ({
      listingId: s.listing_id,
      bales: s.bales,
      yardPlace: found.find((c) => c.listing_id === s.listing_id)?.yard_place ?? null,
      miles: s.miles,
      unitPricePence: s.unit_price_pence,
      goodsPence: s.goods_pence,
      deliveryPence: s.delivery_pence,
      feePence: s.fee_pence,
      totalPence: s.total_pence,
    })),
  };
}
