import { averageReachByCounty } from '@/lib/radiusCoverage';
import { BALE_SIZES, FORAGES, hayFeePerBale, type BaleSize, type Forage } from './catalog';
import { hayReach, type HayReachRow } from './coverage';

/** One row of a county page's stock table: a forage in a bale size. */
export type CountyStockLine = {
  forage: Forage;
  size: BaleSize;
  bales: number;
  /** Cheapest listed price a bale plus our fee, before card costs and delivery. */
  fromPence: number;
  delivery: boolean;
  collect: boolean;
};

export type HayStockRow = Omit<HayReachRow, 'hay_listings'> & {
  hay_listings: { stock_bales: number; forage: string; bale_size: string; price_pence: number }[];
};

export type CountyStockRow = {
  county: string;
  lines: CountyStockLine[];
  open: boolean;
  last_in_reach_at: string | null;
};

/** A supplier counts for a county once they reach this share of it, so clipping a corner doesn't. */
const MIN_SHARE = 0.25;
/** Suppliers a typical spot in the county must have in reach for the page to open. */
const OPEN_AT = 1;
/** How long a page stays open after the last bale in reach goes. */
export const STAY_OPEN_DAYS = 60;

/** The bales on sale that can be delivered to, or collected from, each county. */
export function stockByCounty(
  rows: HayStockRow[],
  roadFactor: number,
  collectMaxMiles: number,
): Record<string, CountyStockLine[]> {
  const out: Record<string, Map<string, CountyStockLine>> = {};
  for (const r of rows) {
    const at = (miles: number) =>
      averageReachByCounty([{ lat: Number(r.yard_lat), lng: Number(r.yard_lng), miles: miles / roadFactor }]);
    const delivers = r.delivers ? at(r.delivery_radius_miles ?? 0) : {};
    const collects = r.collect ? at(collectMaxMiles) : {};
    for (const county of new Set([...Object.keys(delivers), ...Object.keys(collects)])) {
      const collect = (collects[county] ?? 0) >= MIN_SHARE;
      for (const l of r.hay_listings) {
        // Below the supplier's minimum there is nothing they would deliver.
        const delivery = (delivers[county] ?? 0) >= MIN_SHARE && l.stock_bales >= (r.delivery_min_bales ?? 1);
        if (l.stock_bales <= 0 || (!delivery && !collect)) continue;
        const lines = (out[county] ??= new Map());
        const key = `${l.forage} ${l.bale_size}`;
        const price = l.price_pence + hayFeePerBale(l.bale_size);
        const seen = lines.get(key);
        lines.set(key, {
          forage: l.forage as Forage,
          size: l.bale_size as BaleSize,
          bales: (seen?.bales ?? 0) + l.stock_bales,
          fromPence: Math.min(seen?.fromPence ?? Infinity, price),
          delivery: delivery || (seen?.delivery ?? false),
          collect: collect || (seen?.collect ?? false),
        });
      }
    }
  }
  const order = FORAGES.flatMap((f) => BALE_SIZES.map((b) => `${f.value} ${b.value}`));
  return Object.fromEntries(
    Object.entries(out).map(([county, lines]) => [
      county,
      order.flatMap((k) => (lines.has(k) ? [lines.get(k)!] : [])),
    ]),
  );
}

// By field: jsonb gives the keys back in its own order.
const signature = (lines: CountyStockLine[]) =>
  lines.map((l) => [l.forage, l.size, l.bales, l.fromPence, l.delivery, l.collect].join(' ')).join('|');

/**
 * Every county's row as it should now stand, and which pages that changes.
 * Counties that have never had a bale in reach get no row.
 */
export function nextCountyStock(
  previous: CountyStockRow[],
  rows: HayStockRow[],
  roadFactor: number,
  collectMaxMiles: number,
  now: Date,
): { rows: CountyStockRow[]; changed: string[]; openChanged: boolean } {
  const reach = averageReachByCounty(hayReach(rows, roadFactor, collectMaxMiles));
  const stock = stockByCounty(rows, roadFactor, collectMaxMiles);
  const before = new Map(previous.map((p) => [p.county, p]));
  const cutoff = now.getTime() - STAY_OPEN_DAYS * 86_400_000;

  const changed: string[] = [];
  let openChanged = false;
  const next = [...new Set([...before.keys(), ...Object.keys(reach), ...Object.keys(stock)])].sort().map((county) => {
    const was = before.get(county);
    const last = (reach[county] ?? 0) >= OPEN_AT ? now.toISOString() : (was?.last_in_reach_at ?? null);
    const row: CountyStockRow = {
      county,
      lines: stock[county] ?? [],
      open: last !== null && new Date(last).getTime() >= cutoff,
      last_in_reach_at: last,
    };
    const flipped = row.open !== (was?.open ?? false);
    if (flipped) openChanged = true;
    if (flipped || signature(row.lines) !== signature(was?.lines ?? [])) changed.push(county);
    return row;
  });
  return { rows: next, changed, openChanged };
}
