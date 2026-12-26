import { revalidatePath } from 'next/cache';
import { countySlug } from '@/lib/slug';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { readHaySuppliers } from './coverage.server';
import { nextCountyStock, type CountyStockLine, type CountyStockRow } from './countyStock';

const COLUMNS = 'county, lines, open, last_in_reach_at';

/** PostgREST's "no such table": the app is out ahead of its migration. */
const NO_TABLE = 'PGRST205';

/**
 * Every county's hay stock, as the hourly job last left it. Any failure but a
 * missing table throws: the page and the sitemap then keep the copy they
 * have, rather than telling Google that pages have gone.
 */
export async function getCountyStock(): Promise<Record<string, CountyStockRow>> {
  const { data, error } = await createServiceRoleClient().from('hay_county_stock').select(COLUMNS);
  if (error) {
    if (error.code === NO_TABLE) return {};
    throw error;
  }
  return Object.fromEntries(data.map((r) => [r.county, { ...r, lines: r.lines as CountyStockLine[] }]));
}

/**
 * Hourly: work out what is in reach of each county, save it, and rebuild only
 * the pages it changes. This is what opens a held-back county page to Google
 * once bales are in reach (see countyIndexing.ts).
 */
export async function syncCountyStock(now = new Date()): Promise<{ changed: number; open: number }> {
  const admin = createServiceRoleClient();
  const [{ rows, roadFactor, collectMaxMiles }, previous] = await Promise.all([
    readHaySuppliers(),
    admin.from('hay_county_stock').select(COLUMNS),
  ]);
  if (previous.error) throw previous.error;

  const next = nextCountyStock(previous.data as unknown as CountyStockRow[], rows, roadFactor, collectMaxMiles, now);
  if (next.rows.length > 0) {
    const { error } = await admin
      .from('hay_county_stock')
      .upsert(next.rows.map((r) => ({ ...r, updated_at: now.toISOString() })));
    if (error) throw error;
  }
  for (const county of next.changed) revalidatePath(`/hay-bales/${countySlug(county)}`);
  if (next.openChanged) revalidatePath('/sitemap.xml');
  return { changed: next.changed.length, open: next.rows.filter((r) => r.open).length };
}
