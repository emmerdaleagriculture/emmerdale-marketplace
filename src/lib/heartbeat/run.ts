import { randomUUID } from 'node:crypto';
import * as Sentry from '@sentry/nextjs';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { runChecks, type CheckResult } from './checks';

export type HeartbeatRow = { check_name: string; ok: boolean; detail: string | null; checked_at: string; ms: number | null };

/**
 * Run every check, keep the results, and tell Sentry about any check that
 * has just gone from ok to not ok (once per change, not every 15 minutes,
 * so a broken thing is one alert and not a hundred). It is then open in
 * Sentry; /admin/errors lists it once, as the failing check.
 */
export async function runHeartbeat(): Promise<{ checks: number; failing: string[] }> {
  const admin = createServiceRoleClient();
  const results = await runChecks();
  const before = await previous(results);
  const runId = randomUUID();
  const { error } = await admin
    .from('heartbeat_results')
    .insert(results.map((r) => ({ run_id: runId, check_name: r.name, ok: r.ok, detail: r.detail, ms: r.ms })));
  if (error) console.error('[heartbeat] could not save results:', error.message);

  for (const r of results) {
    const prev = before.get(r.name);
    if (!r.ok && (!prev || prev.ok)) alert(r);
  }
  await admin.from('heartbeat_results').delete().lt('checked_at', new Date(Date.now() - 14 * 24 * 3600_000).toISOString());
  return { checks: results.length, failing: results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.detail}`) };
}

function alert(r: CheckResult) {
  Sentry.captureMessage(`Heartbeat: ${r.name} failing`, {
    level: 'error',
    fingerprint: ['heartbeat', r.name],
    tags: { area: 'heartbeat', check: r.name },
    extra: { detail: r.detail },
  });
}

/** Every check as of the newest run. A check that no longer exists drops out with it. */
async function newestRun(): Promise<{ at: string | null; checks: HeartbeatRow[]; error: string | null }> {
  const admin = createServiceRoleClient();
  const newest = await admin
    .from('heartbeat_results')
    .select('run_id, checked_at')
    .order('checked_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (newest.error) return { at: null, checks: [], error: newest.error.message };
  if (!newest.data) return { at: null, checks: [], error: null };
  const { run_id, checked_at } = newest.data;
  const { data, error } = await admin
    .from('heartbeat_results')
    .select('check_name, ok, detail, checked_at, ms')
    // One insert, so one timestamp; it is also the indexed column.
    .eq('checked_at', checked_at)
    .eq('run_id', run_id);
  return { at: checked_at, checks: data ?? [], error: error?.message ?? null };
}

/**
 * The result before this one for every check, by name. Normally the newest
 * run has them all, but a run that could not list the database jobs leaves
 * them out, so a failing check missing from it is looked up by itself:
 * otherwise a job that was already failing would alert a second time.
 */
async function previous(results: CheckResult[]): Promise<Map<string, { ok: boolean }>> {
  const { checks, error } = await newestRun();
  if (error) console.error('[heartbeat] could not read heartbeat_results:', error);
  const out = new Map<string, { ok: boolean }>(checks.map((c) => [c.check_name, c]));
  await Promise.all(
    results
      .filter((r) => !r.ok && !out.has(r.name))
      .map(async (r) => {
        const { data } = await createServiceRoleClient()
          .from('heartbeat_results')
          .select('ok')
          .eq('check_name', r.name)
          .order('checked_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) out.set(r.name, data);
      }),
  );
  return out;
}

export type HeartbeatStatus = {
  /** When the newest run was; null if there has never been one. */
  at: string | null;
  error: string | null;
  /** lastOk is only looked up for a failing check; null means not once in the 14 days kept. */
  checks: (HeartbeatRow & { lastOk: string | null })[];
  /** Ok now, but failed at some point in the last 24 hours. */
  recovered: { check_name: string; failures: number; last: string; detail: string | null }[];
};

/**
 * What /admin/errors shows. Never throws: the page has other things to say,
 * and prints `error` rather than an all-clear.
 *
 * It used to read three days of rows with a limit of 1000. At 50-odd checks
 * every 15 minutes that was about five hours, so a check that had been
 * failing for longer said "not in 3 days".
 */
export async function heartbeatStatus(): Promise<HeartbeatStatus> {
  try {
    const run = await newestRun();
    if (run.error || !run.at) return { at: run.at, error: run.error, checks: [], recovered: [] };
    const admin = createServiceRoleClient();
    const day = new Date(Date.now() - 24 * 3600_000).toISOString();
    const [checks, failures] = await Promise.all([
      Promise.all(
        run.checks.map(async (c) => {
          if (c.ok) return { ...c, lastOk: c.checked_at };
          const { data, error } = await admin
            .from('heartbeat_results')
            .select('checked_at')
            .eq('check_name', c.check_name)
            .eq('ok', true)
            .order('checked_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (error) throw new Error(error.message);
          return { ...c, lastOk: data?.checked_at ?? null };
        }),
      ),
      fetchAll((lo, hi) =>
        admin
          .from('heartbeat_results')
          .select('check_name, detail, checked_at')
          .eq('ok', false)
          .gt('checked_at', day)
          .order('checked_at', { ascending: false })
          .order('id', { ascending: false })
          .range(lo, hi),
      ),
    ]);
    const okNow = new Set(checks.filter((c) => c.ok).map((c) => c.check_name));
    const recovered = new Map<string, HeartbeatStatus['recovered'][number]>();
    for (const f of failures) {
      if (!okNow.has(f.check_name)) continue;
      const cur = recovered.get(f.check_name);
      if (cur) cur.failures++;
      else recovered.set(f.check_name, { check_name: f.check_name, failures: 1, last: f.checked_at, detail: f.detail });
    }
    return { at: run.at, error: null, checks, recovered: [...recovered.values()] };
  } catch (err) {
    return { at: null, error: err instanceof Error ? err.message : String(err), checks: [], recovered: [] };
  }
}
