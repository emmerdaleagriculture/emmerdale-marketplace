import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: number; run_id: string; check_name: string; ok: boolean; detail: string; checked_at: string; ms: number };
const h = vi.hoisted(() => ({ rows: [] as unknown[], results: [] as unknown[], alert: vi.fn() }));
const rows = () => h.rows as Row[];

vi.mock('@sentry/nextjs', () => ({ captureMessage: h.alert }));
vi.mock('./checks', () => ({ runChecks: async () => h.results }));
/** Just enough of the query builder to filter and sort an in-memory table. */
vi.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: () => ({
    from: () => {
      const tests: ((r: Record<string, unknown>) => boolean)[] = [];
      let max = Infinity;
      const get = () => (h.rows as Record<string, unknown>[])
        .filter((r) => tests.every((t) => t(r)))
        .sort((a, b) => String(b.checked_at).localeCompare(String(a.checked_at)))
        .slice(0, max);
      const q = {
        select: () => q, order: () => q, range: () => q,
        limit: (n: number) => { max = n; return q; },
        eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
        gt: (c: string, v: string) => { tests.push((r) => String(r[c]) > v); return q; },
        maybeSingle: async () => ({ data: get()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: get(), error: null }).then(ok),
        insert: async () => ({ error: null }),
        delete: () => ({ lt: async () => ({ error: null }) }),
      };
      return q;
    },
  }),
}));

import { heartbeatStatus, runHeartbeat } from './run';

const at = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();
const row = (check_name: string, ok: boolean, minsAgo: number): Row =>
  ({ id: rows().length, run_id: `run-${minsAgo}`, check_name, ok, detail: 'd', checked_at: at(minsAgo), ms: 1 });
const result = (name: string, ok: boolean) => ({ name, ok, detail: 'd', ms: 1 });

beforeEach(() => { h.rows = []; h.results = []; h.alert.mockClear(); });

describe('runHeartbeat alerts once per change', () => {
  it('alerts when a check goes from ok to failing, and not while it stays failing', async () => {
    h.results = [result('a', false)];
    h.rows = [row('a', true, 15)];
    await runHeartbeat();
    expect(h.alert).toHaveBeenCalledTimes(1);
    h.rows = [row('a', false, 15)];
    await runHeartbeat();
    expect(h.alert).toHaveBeenCalledTimes(1);
  });

  it('does not alert again because one run left the check out', async () => {
    h.results = [result('cron: x', false)];
    h.rows = [row('cron: x', false, 30), row('database', true, 15)];
    await runHeartbeat();
    expect(h.alert).not.toHaveBeenCalled();
  });

  it('alerts for a check that fails the first time it is ever run', async () => {
    h.results = [result('new', false)];
    await runHeartbeat();
    expect(h.alert).toHaveBeenCalledTimes(1);
  });
});

describe('heartbeatStatus', () => {
  it('finds the last ok however long ago, and lists what recovered', async () => {
    h.rows = [row('a', false, 5), row('b', true, 5), row('a', false, 500), row('b', false, 60), row('a', true, 5000)];
    // One run is one insert, so its rows share a timestamp.
    rows()[1].checked_at = rows()[0].checked_at;
    const st = await heartbeatStatus();
    expect(st.checks.find((c) => c.check_name === 'a')?.lastOk).toBe(rows()[4].checked_at);
    expect(st.recovered).toMatchObject([{ check_name: 'b', failures: 1 }]);
  });
});
