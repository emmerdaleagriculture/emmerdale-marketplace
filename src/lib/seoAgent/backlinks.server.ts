import { unstable_cache } from 'next/cache';
import { gscQuery, isoDaysAgo } from '@/lib/gsc';
import { servicePageByPath } from '@/lib/services';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { backlinkTargets, type BacklinkTarget } from './backlinks';

/** 90 days ending at Search Console's usual 3-day lag. */
export const BACKLINK_DAYS = 90;

/**
 * The backlink targets for Cheatcode's Backlinks tab. Cached for six hours:
 * the ranking moves slowly and each load would otherwise be a Search Console
 * call.
 */
export const loadBacklinkTargets = unstable_cache(
  async (): Promise<{ targets: BacklinkTarget[]; from: string; to: string }> => {
    const from = isoDaysAgo(BACKLINK_DAYS + 3);
    const to = isoDaysAgo(3);
    const rows = await gscQuery({ startDate: from, endDate: to, dimensions: ['page', 'query'], rowLimit: 25000 });
    const { data: notes } = await createServiceRoleClient().from('notes').select('slug, title').eq('published', true);
    const noteTitles = new Map((notes ?? []).map((n) => [`/notes/${n.slug}`, n.title as string]));
    const targets = backlinkTargets(
      rows.flatMap((r) =>
        r.keys && r.keys.length === 2
          ? [{ page: r.keys[0], query: r.keys[1], impressions: r.impressions, clicks: r.clicks, position: r.position }]
          : [],
      ),
      {
        siteHost: 'www.emmerdaleagriculture.com',
        // More than the tab shows: pages marked done drop out and the next move up.
        limit: 60,
        titleOf: (path) => {
          if (path.startsWith('/notes/')) return noteTitles.get(path);
          if (path.startsWith('/services/')) return servicePageByPath(path.slice('/services/'.length))?.h1;
          return undefined;
        },
      },
    );
    return { targets, from, to };
  },
  ['seo-backlink-targets-v1'],
  { revalidate: 6 * 60 * 60 },
);
