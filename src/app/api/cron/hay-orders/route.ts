import { NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { recordCronRun } from '@/lib/cron/record';
import { cronAuthorised } from '@/lib/cronAuth';
import { notifyAdmins } from '@/lib/adminNotify';
import { refundHayOrder } from '@/lib/hay/refund.server';
import { orderRef } from '@/lib/hay/catalog';
import { syncCountyStock } from '@/lib/hay/countyStock.server';
import type { Json } from '@/lib/database.types';

/**
 * POST|GET /api/cron/hay-orders — the hay shop's clock, hourly.
 *
 * hay_orders_tick() does the database side: unpaid orders past their link
 * give their bales back, a paid order untouched for 2 days nudges the
 * supplier, and a delivered order unanswered for 3 days confirms itself (the
 * payout is then owed). What SQL can't do is refund, so orders paid 7 days
 * ago and still not delivered or collected are refunded here, in full.
 *
 * Last, the county pages' stock figures. A failure there is reported but never
 * fails the job: the orders matter more.
 */
async function run(): Promise<Json> {
  const admin = createServiceRoleClient();
  const { data: tick, error } = await admin.rpc('hay_orders_tick');
  if (error) throw error;

  const { data: due, error: dueError } = await admin.rpc('hay_refunds_due');
  if (dueError) throw dueError;
  const refunded: string[] = [];
  const failed: string[] = [];
  for (const o of due ?? []) {
    const res = await refundHayOrder(o.id, 'Not delivered or collected within 7 days of payment', false);
    if (res.ok) refunded.push(orderRef(o.id));
    else {
      failed.push(orderRef(o.id));
      Sentry.captureMessage(`hay refund failed: ${res.error}`, { level: 'error', tags: { cron: 'hay-orders' } });
    }
  }
  if (refunded.length || failed.length) {
    await notifyAdmins(
      `Hay orders refunded automatically: ${refunded.length}${failed.length ? `, ${failed.length} FAILED` : ''}`,
      `Not fulfilled within 7 days of payment, so refunded in full: ${refunded.join(', ') || 'none'}.` +
        (failed.length ? `\n\nThese could NOT be refunded and need a human on /admin/hay: ${failed.join(', ')}.` : ''),
    );
  }
  const counties = await syncCountyStock().catch((err: unknown) => {
    Sentry.captureException(err, { tags: { cron: 'hay-orders', step: 'county-stock' } });
    return 'failed' as const;
  });
  return { tick: tick as Json, refunded, failed, counties };
}

async function handle(request: Request) {
  if (!cronAuthorised(request)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  const summary = await recordCronRun('hay-orders', async () => {
    const detail = await run();
    return { result: detail, detail };
  });
  return NextResponse.json(summary);
}

export const GET = handle;
export const POST = handle;
