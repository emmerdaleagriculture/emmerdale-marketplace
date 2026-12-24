import type { DiscountTier } from './catalog';

/** Most suppliers one order is made up from: each is a delivery to take in, or a yard to drive to. */
export const MAX_SPLIT_SUPPLIERS = 4;
/** Suppliers considered, fullest first: enough to choose from, few enough to try every mix. */
const MAX_CANDIDATES = 14;

export type SplitCandidate = {
  listingId: string;
  stock: number;
  pricePence: number;
  discounts: DiscountTier[];
  /** Fewest bales this supplier will take an order for. */
  min: number;
  deliveryPence: number;
};
export type SplitShare = { listingId: string; bales: number };

const unitPrice = (c: SplitCandidate, bales: number) =>
  Math.min(c.pricePence, ...c.discounts.filter((t) => t.min_bales <= bales).map((t) => t.price_pence));

/**
 * Make up an order no single supplier can fill: the fewest suppliers that can
 * do it, and the cheapest mix of that many (bales and delivery). Everyone
 * gets at least their minimum; the rest goes to the cheapest bales first.
 * Null when it takes more than MAX_SPLIT_SUPPLIERS, or can't be done.
 *
 * This only CHOOSES the mix. What the customer pays is hay_price's.
 */
export function planSplit(candidates: SplitCandidate[], bales: number): SplitShare[] | null {
  const pool = candidates
    .filter((c) => c.stock >= c.min && c.min <= bales)
    .sort((a, b) => b.stock - a.stock || a.listingId.localeCompare(b.listingId))
    .slice(0, MAX_CANDIDATES);

  for (let size = 2; size <= Math.min(MAX_SPLIT_SUPPLIERS, pool.length); size++) {
    let best: { cost: number; shares: SplitShare[] } | null = null;
    const pick = (from: number, chosen: SplitCandidate[]) => {
      if (chosen.length === size) {
        const mix = share(chosen, bales);
        if (mix && (!best || mix.cost < best.cost)) best = mix;
        return;
      }
      for (let i = from; i < pool.length; i++) pick(i + 1, [...chosen, pool[i]]);
    };
    pick(0, []);
    if (best) return (best as { shares: SplitShare[] }).shares;
  }
  return null;
}

function share(chosen: SplitCandidate[], bales: number): { cost: number; shares: SplitShare[] } | null {
  let left = bales - chosen.reduce((n, c) => n + c.min, 0);
  if (left < 0 || chosen.reduce((n, c) => n + c.stock, 0) < bales) return null;
  const cheapest = [...chosen].sort((a, b) => a.pricePence - b.pricePence);
  let cost = 0;
  const shares = cheapest.map((c) => {
    const extra = Math.min(left, c.stock - c.min);
    left -= extra;
    const n = c.min + extra;
    cost += unitPrice(c, n) * n + c.deliveryPence;
    return { listingId: c.listingId, bales: n };
  });
  return { cost, shares };
}

/** The mix as one string: the page sends it back, so a mix that has changed since is never paid for unseen. */
export const splitKey = (shares: SplitShare[]) =>
  shares
    .map((s) => `${s.listingId}:${s.bales}`)
    .sort()
    .join(',');
