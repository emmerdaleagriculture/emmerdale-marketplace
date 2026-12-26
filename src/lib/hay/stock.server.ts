import { unstable_cache } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/server';

/**
 * Bales for sale across the whole hay shop, for the home page. Counts what a
 * customer could buy now, by hay_offers' rules: the shop is on, the supplier
 * is approved and not paused, and the listing is for sale. /admin/hay shows
 * the same total, by forage and size.
 *
 * Throws on a failed read, so a bad hour is never cached as "no bales".
 */
export const getHayStock = unstable_cache(
  async (): Promise<number> => {
    const admin = createServiceRoleClient();
    const [suppliers, config] = await Promise.all([
      admin
        .from('hay_suppliers')
        .select('contractors!inner(status), hay_listings!inner(stock_bales)')
        .eq('paused', false)
        .eq('contractors.status', 'approved')
        .eq('hay_listings.active', true),
      admin.from('app_config').select('value').eq('key', 'hay_shop_enabled').maybeSingle(),
    ]);
    if (suppliers.error) throw suppliers.error;
    if (config.error) throw config.error;
    if (config.data?.value != null && Number(config.data.value) === 0) return 0;

    // The generated types don't know these joins; the query above is the shape.
    const rows = suppliers.data as unknown as { hay_listings: { stock_bales: number }[] }[];
    return rows.flatMap((r) => r.hay_listings).reduce((n, l) => n + l.stock_bales, 0);
  },
  ['hay-stock'],
  { revalidate: 3600 },
);
