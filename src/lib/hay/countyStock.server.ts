import { revalidatePath } from 'next/cache';
import { countySlug } from '@/lib/slug';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { allCountyRefs } from '@/lib/verticals';
import { readHaySuppliers } from './coverage.server';
import { nextCountyStock, type CountyStockLine, type CountyStockRow } from './countyStock';

const COLUMNS = 'county, lines, open, last_in_reach_at';

/** app_config key: the deployment whose pages the last run left up to date. */
const DEPLOYMENT_KEY = 'hay_county_stock_deployment';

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
 *
 * The first run on a new deployment rebuilds every county page. Its pages were
 * rendered at build time, and stock that changed between then and it going
 * live was saved by a run on the deployment before, so it would look unchanged.
 */
export async function syncCountyStock(now = new Date()): Promise<{ changed: number; open: number; newDeployment: boolean }> {
  const admin = createServiceRoleClient();
  const deployment = process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  const [{ rows, roadFactor, collectMaxMiles }, previous, lastDeployment] = await Promise.all([
    readHaySuppliers(),
    admin.from('hay_county_stock').select(COLUMNS),
    admin.from('app_config').select('value').eq('key', DEPLOYMENT_KEY).maybeSingle(),
  ]);
  if (previous.error) throw previous.error;
  if (lastDeployment.error) throw lastDeployment.error;

  const next = nextCountyStock(previous.data as unknown as CountyStockRow[], rows, roadFactor, collectMaxMiles, now);
  if (next.rows.length > 0) {
    const { error } = await admin
      .from('hay_county_stock')
      .upsert(next.rows.map((r) => ({ ...r, updated_at: now.toISOString() })));
    if (error) throw error;
  }
  const newDeployment = deployment !== null && lastDeployment.data?.value !== deployment;
  // One by one: '/hay-bales/[county]' matches nothing here, silently, because
  // the route sits in the (frontend) group.
  const stale = newDeployment ? (await allCountyRefs()).map((c) => c.name) : next.changed;
  for (const county of stale) revalidatePath(`/hay-bales/${countySlug(county)}`);
  if (newDeployment || next.openChanged) revalidatePath('/sitemap.xml');
  if (newDeployment) {
    // Last, so a run that fails before here is made good by the next one.
    const { error } = await admin
      .from('app_config')
      .upsert({ key: DEPLOYMENT_KEY, value: deployment, updated_at: now.toISOString() });
    if (error) throw error;
  }
  return { changed: next.changed.length, open: next.rows.filter((r) => r.open).length, newDeployment };
}
