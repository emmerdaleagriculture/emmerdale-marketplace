import { unstable_cache } from 'next/cache';
import { averageReachByCounty } from '@/lib/radiusCoverage';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { hayReach } from './coverage';
import type { HayStockRow } from './countyStock';

/**
 * Who a customer could buy from now, with what they have, by hay_offers'
 * rules: the shop is on, the supplier is approved and not paused, and has
 * something for sale and in stock. No rows while the shop is off.
 */
export async function readHaySuppliers(): Promise<{
  rows: HayStockRow[];
  roadFactor: number;
  collectMaxMiles: number;
}> {
  const admin = createServiceRoleClient();
  const [suppliers, config] = await Promise.all([
    admin
      .from('hay_suppliers')
      .select(
        'yard_lat, yard_lng, collect, delivers, delivery_radius_miles, delivery_min_bales, contractors!inner(status), hay_listings!inner(stock_bales, forage, bale_size, price_pence)',
      )
      .eq('paused', false)
      .eq('contractors.status', 'approved')
      .eq('hay_listings.active', true)
      .gt('hay_listings.stock_bales', 0),
    admin
      .from('app_config')
      .select('key, value')
      .in('key', ['hay_shop_enabled', 'hay_road_factor', 'hay_collect_max_miles']),
  ]);
  if (suppliers.error) throw suppliers.error;
  if (config.error) throw config.error;

  const setting = (key: string, fallback: number) => {
    const raw = config.data.find((c) => c.key === key)?.value;
    const n = raw == null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    // The generated types don't know these joins; the query above is the shape.
    rows: setting('hay_shop_enabled', 1) === 0 ? [] : (suppliers.data as unknown as HayStockRow[]),
    roadFactor: setting('hay_road_factor', 1.2) || 1.2,
    collectMaxMiles: setting('hay_collect_max_miles', 60),
  };
}

/**
 * Suppliers in reach per county, for the public hay map.
 *
 * Throws on a failed read, so a bad hour is never cached as "no suppliers".
 */
export const getHayCoverage = unstable_cache(
  async (): Promise<Record<string, number>> => {
    const { rows, roadFactor, collectMaxMiles } = await readHaySuppliers();
    return averageReachByCounty(hayReach(rows, roadFactor, collectMaxMiles));
  },
  ['hay-coverage'],
  { revalidate: 3600 },
);
