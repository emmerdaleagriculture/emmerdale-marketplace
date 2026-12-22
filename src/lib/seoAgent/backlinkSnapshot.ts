import type { SupabaseClient } from '@supabase/supabase-js';
import { gscQuery, isoDaysAgo } from '@/lib/gsc';
import type { Database, Json } from '@/lib/database.types';
import { gscPageQueryRows, pagePositions, type PagePosition } from './backlinks';

/** Search Console window each snapshot measures: 28 days ending at its 3-day lag. */
export const SNAPSHOT_DAYS = 28;

/** The Monday (UTC) of the week a date falls in, as YYYY-MM-DD. */
export function weekOf(d: Date): string {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

type Counts = { path: string; brand: number; url: number; partial: number; exact: number };
type SnapshotRow = Database['public']['Tables']['seo_backlink_snapshots']['Insert'];

/**
 * One week's rows: every page Search Console has (pagePositions) plus every
 * page with link counts or marked done, so a page that climbed past the
 * tab's range, or dropped out of Search Console, still gets a row. Pure.
 */
export function snapshotRows(
  week: string,
  pages: PagePosition[],
  counts: Counts[],
  done: { path: string; done_at: string }[],
): SnapshotRow[] {
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const countsOf = new Map(counts.map((c) => [c.path, c]));
  const doneAt = new Map(done.map((d) => [d.path, d.done_at]));
  const paths = new Set([...byPath.keys(), ...countsOf.keys(), ...doneAt.keys()]);
  return [...paths].map((path) => {
    const p = byPath.get(path);
    const c = countsOf.get(path);
    return {
      week,
      path,
      impressions: p?.impressions ?? 0,
      clicks: p?.clicks ?? 0,
      position: p ? Math.round(p.position * 100) / 100 : null,
      queries: (p?.queries ?? []) as unknown as Json,
      links_brand: c?.brand ?? 0,
      links_url: c?.url ?? 0,
      links_partial: c?.partial ?? 0,
      links_exact: c?.exact ?? 0,
      done_at: doneAt.get(path) ?? null,
    };
  });
}

/** Take this week's snapshot. Re-running in the same week overwrites it. */
export async function takeBacklinkSnapshot(db: SupabaseClient<Database>, now = new Date()) {
  const week = weekOf(now);
  const [gsc, countsRes, doneRes] = await Promise.all([
    gscQuery({
      startDate: isoDaysAgo(SNAPSHOT_DAYS + 3),
      endDate: isoDaysAgo(3),
      dimensions: ['page', 'query'],
      rowLimit: 25000,
    }),
    db.from('seo_backlink_counts').select('path, brand, url, partial, exact'),
    db.from('seo_backlinks_done').select('path, done_at'),
  ]);
  if (countsRes.error) throw new Error(`seo_backlink_counts: ${countsRes.error.message}`);
  if (doneRes.error) throw new Error(`seo_backlinks_done: ${doneRes.error.message}`);
  const pages = pagePositions(gscPageQueryRows(gsc));
  if (pages.length === 0) throw new Error('Search Console returned no pages');
  const rows = snapshotRows(week, pages, countsRes.data ?? [], doneRes.data ?? []);
  const { error } = await db.from('seo_backlink_snapshots').upsert(rows, { onConflict: 'week,path' });
  if (error) throw new Error(`seo_backlink_snapshots: ${error.message}`);
  return { week, rows: rows.length, withPosition: rows.filter((r) => r.position !== null).length };
}
