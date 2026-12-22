import { unstable_cache } from 'next/cache';
import { gscQuery, isoDaysAgo } from '@/lib/gsc';
import { isGa4Configured, runGa4Report } from '@/lib/ga4';
import { servicePageByPath } from '@/lib/services';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { backlinkTargets, gscPageQueryRows, leadRater, type BacklinkTarget, type LandingStat } from './backlinks';

/** 90 days ending at Search Console's usual 3-day lag. */
export const BACKLINK_DAYS = 90;

/** The GA4 event the job flow's thank-you page fires (start/complete/CompleteTracker). */
export const LEAD_EVENT = 'generate_lead';

const organic = { filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { value: 'Organic Search' } } };

/**
 * Search visits and leads by landing page from GA4, over the same window as
 * the Search Console figures. A lead counts against the page its session
 * landed on, so only leads made in that same visit are seen.
 */
export async function loadLandingStats(startDate: string, endDate: string): Promise<LandingStat[]> {
  const [sessions, leads] = await Promise.all([
    runGa4Report({
      startDate,
      endDate,
      dimensions: ['landingPage'],
      metrics: ['sessions'],
      dimensionFilter: organic,
      rowLimit: 5000,
    }),
    runGa4Report({
      startDate,
      endDate,
      dimensions: ['landingPage'],
      metrics: ['eventCount'],
      dimensionFilter: {
        andGroup: {
          expressions: [organic, { filter: { fieldName: 'eventName', stringFilter: { value: LEAD_EVENT } } }],
        },
      },
      rowLimit: 5000,
    }),
  ]);
  const byPath = new Map<string, LandingStat>();
  const at = (path: string) => byPath.get(path) ?? byPath.set(path, { path, sessions: 0, leads: 0 }).get(path)!;
  for (const r of sessions) {
    const path = r.dimensionValues[0]?.value ?? '';
    if (path.startsWith('/')) at(path).sessions += Number(r.metricValues[0]?.value ?? 0);
  }
  for (const r of leads) {
    const path = r.dimensionValues[0]?.value ?? '';
    if (path.startsWith('/')) at(path).leads += Number(r.metricValues[0]?.value ?? 0);
  }
  return [...byPath.values()];
}

export type BacklinkData = {
  targets: BacklinkTarget[];
  from: string;
  to: string;
  /** Search visits and leads the lead rates came from, or why there are none. */
  leads: { sessions: number; leads: number } | { error: string };
};

/**
 * The backlink targets for Cheatcode's Backlinks tab. Cached for six hours:
 * the ranking moves slowly and each load would otherwise be a Search Console
 * and two GA4 calls. If GA4 can't be read the pages are still ranked, on
 * likely clicks, and the tab says why.
 */
export const loadBacklinkTargets = unstable_cache(
  async (): Promise<BacklinkData> => {
    const from = isoDaysAgo(BACKLINK_DAYS + 3);
    const to = isoDaysAgo(3);
    const [rows, notesRes, landing] = await Promise.all([
      gscQuery({ startDate: from, endDate: to, dimensions: ['page', 'query'], rowLimit: 25000 }),
      createServiceRoleClient().from('notes').select('slug, title').eq('published', true),
      (async (): Promise<LandingStat[] | { error: string }> => {
        if (!isGa4Configured()) return { error: 'GA4_PROPERTY_ID is not set' };
        try {
          const stats = await loadLandingStats(from, to);
          // No leads at all means the tag or the event broke, not that every page is worthless.
          if (!stats.some((s) => s.leads > 0)) return { error: `GA4 recorded no ${LEAD_EVENT} events from search visits` };
          return stats;
        } catch (err) {
          return { error: err instanceof Error ? err.message.slice(0, 300) : String(err) };
        }
      })(),
    ]);
    const noteTitles = new Map((notesRes.data ?? []).map((n) => [`/notes/${n.slug}`, n.title as string]));
    const targets = backlinkTargets(gscPageQueryRows(rows), {
      siteHost: 'www.emmerdaleagriculture.com',
      // More than the tab shows: pages marked done drop out and the next move up.
      limit: 60,
      titleOf: (path) => {
        if (path.startsWith('/notes/')) return noteTitles.get(path);
        if (path.startsWith('/services/')) return servicePageByPath(path.slice('/services/'.length))?.h1;
        return undefined;
      },
      leadRateOf: Array.isArray(landing) ? leadRater(landing) : undefined,
    });
    const leads = Array.isArray(landing)
      ? { sessions: landing.reduce((n, s) => n + s.sessions, 0), leads: landing.reduce((n, s) => n + s.leads, 0) }
      : landing;
    return { targets, from, to, leads };
  },
  ['seo-backlink-targets-v3'],
  { revalidate: 6 * 60 * 60 },
);
