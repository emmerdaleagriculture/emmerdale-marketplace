import { MAP_YELLOWS } from '@/lib/mapPalette';

/**
 * The hay shop's coverage map: which suppliers count, how far each reaches,
 * and the shading. `n` is the number of suppliers a typical spot in the
 * county can buy from (averageReachByCounty), so it is rarely a whole number.
 */
export const HAY_COVERAGE_BINS = [
  { min: 5, fill: MAP_YELLOWS[3], label: 'Plenty of suppliers' },
  { min: 3, fill: MAP_YELLOWS[2], label: 'Several suppliers' },
  { min: 1, fill: MAP_YELLOWS[1], label: 'One or two suppliers' },
  { min: Number.MIN_VALUE, fill: MAP_YELLOWS[0], label: 'Parts of the county' },
  // Darker than MAP_NEUTRAL, which vanishes into the page when it is half the map.
  { min: 0, fill: '#d9ddd2', label: 'No supplier yet' },
] as const;

/** What the map calls a county with suppliers, and one without. */
export const HAY_COVERAGE_WORDS = { covered: 'hay suppliers in reach', none: 'no hay supplier yet' };

export type HayReachRow = {
  yard_lat: number;
  yard_lng: number;
  collect: boolean;
  delivers: boolean;
  delivery_radius_miles: number | null;
  delivery_min_bales: number | null;
  /** What they have on sale now. */
  hay_listings: { stock_bales: number }[];
};

/**
 * Each yard with the straight-line miles it serves: the further of how far it
 * delivers and how far the shop will send a customer to collect. Both settings
 * are road miles, which the shop reckons as straight line × roadFactor
 * (hay_road_miles, hay_offers), hence the division. Delivery counts only while
 * some listing has enough stock to meet the supplier's minimum: hay_price
 * refuses it otherwise.
 */
export function hayReach(rows: HayReachRow[], roadFactor: number, collectMaxMiles: number) {
  return rows.map((r) => {
    const canDeliver =
      r.delivers && r.hay_listings.some((l) => l.stock_bales >= (r.delivery_min_bales ?? 1));
    return {
      lat: Number(r.yard_lat),
      lng: Number(r.yard_lng),
      miles:
        Math.max(r.collect ? collectMaxMiles : 0, canDeliver ? (r.delivery_radius_miles ?? 0) : 0) /
        roadFactor,
    };
  });
}
