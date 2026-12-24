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
 * The order made up from several suppliers, priced share by share by
 * hay_price. Null when it can't be done or a lookup failed: the customer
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
      stock: c.stock_bales,
      pricePence: c.price_pence,
      discounts: (Array.isArray(c.discounts) ? c.discounts : []) as DiscountTier[],
      min: c.min_bales,
      deliveryPence: c.delivery_pence,
    })),
    q.bales,
  );
  if (!plan) return null;

  const shares = await Promise.all(
    plan.map(async (s): Promise<PricedShare | null> => {
      const { data: priced } = await admin.rpc('hay_price', {
        p_listing_id: s.listingId,
        p_bales: s.bales,
        p_fulfilment: way,
        p_lat: q.lat,
        p_lng: q.lng,
      });
      const p = priced as {
        ok: boolean; miles: number | null; unit_price_pence: number; goods_pence: number;
        delivery_pence: number; fee_pence: number; total_pence: number;
      } | null;
      if (!p?.ok) return null;
      return {
        ...s,
        yardPlace: found.find((c) => c.listing_id === s.listingId)?.yard_place ?? null,
        miles: p.miles,
        unitPricePence: p.unit_price_pence,
        goodsPence: p.goods_pence,
        deliveryPence: p.delivery_pence,
        feePence: p.fee_pence,
        totalPence: p.total_pence,
      };
    }),
  );
  if (shares.some((s) => !s)) return null;
  const ok = shares as PricedShare[];
  return { way, shares: ok, totalPence: ok.reduce((n, s) => n + s.totalPence, 0), key: splitKey(plan) };
}
