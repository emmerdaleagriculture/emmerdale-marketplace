import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { recordCronRun } from '@/lib/cron/record';
import { cronAuthorised } from '@/lib/cronAuth';
import { takeBacklinkSnapshot } from '@/lib/seoAgent/backlinkSnapshot';

/**
 * /api/cron/backlink-snapshot — Mondays 05:00 UTC: record every page's
 * Search Console position (28 days) beside the links built to it, into
 * seo_backlink_snapshots. The history the Backlinks tab's guessed odds of
 * reaching the top three will be measured from.
 *
 * GET (Vercel cron) and POST (manual) both need the cron secret; a re-run in
 * the same week overwrites that week's rows.
 */

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

async function handle() {
  const summary = await recordCronRun('backlink-snapshot', async () => {
    const s = await takeBacklinkSnapshot(createServiceRoleClient());
    return { result: s, detail: s };
  });
  return NextResponse.json(summary);
}

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  return handle();
}

export async function POST(request: Request) {
  if (!cronAuthorised(request)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  return handle();
}
