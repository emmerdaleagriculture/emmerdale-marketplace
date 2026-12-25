import { describe, expect, it } from 'vitest';
import { emailKey, groupChecks, refusalKey, triage } from './errorTriage';
import type { AdminErrors } from './adminErrors';
import type { HeartbeatStatus } from './heartbeat/run';
import type { SentryIssue, SentryIssues } from './sentry/issues';

const NOW = Date.parse('2026-12-25T10:05:00Z');
const AT = '2026-12-25T10:00:00+00:00';
const noDb: AdminErrors = { days: 30, refusals: [], emails: [], payments: [] };
const check = (check_name: string, ok = true) => ({ check_name, ok, detail: ok ? 'fine' : 'broken', checked_at: AT, ms: 1, lastOk: ok ? AT : null });
const beat = (over: Partial<HeartbeatStatus> = {}): HeartbeatStatus => ({ at: AT, error: null, checks: [check('database'), check('cron: balances')], recovered: [], ...over });
const issue = (id: string, title: string): SentryIssue => ({ id, shortId: id, title, culprit: null, type: null, value: null, level: 'error', count: 3, userCount: 0, firstSeen: AT, lastSeen: AT, permalink: null });
const sentry = (...issues: SentryIssue[]): SentryIssues => ({ configured: true, ok: true, issues });
const run = (over: Partial<Parameters<typeof triage>[0]> = {}) =>
  triage({ db: noDb, sentry: sentry(), sentryLimit: 25, heartbeat: beat(), acks: [], now: NOW, ...over });

const GENERAL = "Transient · General · The recipient's email provider sent a general bounce message.";
const bounce = (kind: string, count = 1, last = AT) => ({ kind, status: 'bounced', detail: GENERAL, count, last });

describe('triage', () => {
  it('is empty when everything is fine and readable', () => {
    const t = run();
    expect([t.needsLook, t.info, t.blind]).toEqual([[], [], []]);
  });

  it('does not count someone who was let through as turned away', () => {
    const t = run({ db: { ...noDb, refusals: [{ action: 'parse', outcome: 'fallback', reason: 'turnstile:missing-token', count: 5, last: AT }] } });
    expect(t.totals.refused).toBe(0);
    expect(t.needsLook).toHaveLength(0);
    expect(t.info[0].title).toBe('Bot check did not pass, let through anyway');
  });

  it('puts our own failure to save a submission above an ordinary refusal', () => {
    const r = (reason: string) => ({ action: 'parse', outcome: 'rejected', reason, count: 1, last: AT });
    const t = run({ db: { ...noDb, refusals: [r('rate_limit'), r('insert_failed:23514')] } });
    expect(t.needsLook.map((i) => i.severity)).toEqual(['critical', 'warning']);
    expect(t.totals.refused).toBe(2);
  });

  it('makes one line of one cause, whatever kinds of email it hit, and clears them all', () => {
    const emails = [bounce('sq_invitation', 3), bounce('admin_direct', 7)];
    const t = run({ db: { ...noDb, emails } });
    expect(t.needsLook).toHaveLength(1);
    expect(t.needsLook[0].count).toBe(10);
    expect(t.needsLook[0].meta).toBe('admin_direct ×7, sq_invitation ×3');
    expect(t.needsLook[0].action).toEqual({ type: 'ack', section: 'email', keys: emails.map(emailKey) });
  });

  it('keeps mail to made-up addresses out of the lost count', () => {
    const t = run({ db: { ...noDb, emails: [{ kind: 'x', status: 'failed', detail: 'send rejected (HTTP 422): {"message":"Invalid `to` field. Please use our testing email address instead of domains like example.com"}', count: 11, last: AT }] } });
    expect(t.totals.emails).toBe(0);
    expect(t.info).toHaveLength(1);
  });

  it('does not call a delayed email lost while it is still being tried', () => {
    const t = run({ db: { ...noDb, emails: [{ kind: 'x', status: 'delayed', detail: 'email.delivery_delayed', count: 7, last: AT }] } });
    expect(t.totals.emails).toBe(0);
    expect(t.info[0].title).toBe('Delayed, still being tried');
  });

  it('hides a cleared row until it happens again', () => {
    const e = bounce('sq_invitation');
    const at = (acked_at: string) => run({ db: { ...noDb, emails: [e] }, acks: [{ section: 'email', key: emailKey(e), acked_at }] });
    expect(at('2026-12-25T10:01:00+00:00').needsLook).toHaveLength(0);
    expect(at('2026-12-25T09:59:00+00:00').needsLook).toHaveLength(1);
  });

  it('matches a cleared row whose key was cut to fit', () => {
    const r = { action: 'parse', outcome: 'rejected', reason: 'x'.repeat(900) };
    expect(refusalKey(r)).toHaveLength(500);
  });

  it('lists a failing check once, not again as the Sentry issue it raised', () => {
    const t = run({ heartbeat: beat({ checks: [check('email queue', false)] }), sentry: sentry(issue('1', 'Heartbeat: email queue failing')) });
    expect(t.needsLook.map((i) => i.id)).toEqual(['check|email queue']);
    expect(t.totals.crashes).toBe(0);
  });

  it('offers to resolve the Sentry issue of a check that is ok again, once', () => {
    const t = run({
      heartbeat: beat({ checks: [check('email queue')], recovered: [{ check_name: 'email queue', failures: 4, last: AT, detail: 'stuck' }] }),
      sentry: sentry(issue('1', 'Heartbeat: email queue failing')),
    });
    expect(t.needsLook).toHaveLength(0);
    expect(t.info.map((i) => i.action)).toEqual([{ type: 'resolve', id: '1' }]);
  });

  it('still lists a heartbeat issue for a check it does not know', () => {
    expect(run({ sentry: sentry(issue('1', 'Heartbeat: gone failing')) }).totals.crashes).toBe(1);
  });

  it('never gives an all-clear on a source it could not read', () => {
    expect(run({ db: null }).blind).toHaveLength(1);
    expect(run({ db: null }).totals.payments).toBeNull();
    expect(run({ sentry: { configured: false } }).blind).toHaveLength(1);
    expect(run({ sentry: { configured: true, ok: false, error: 'x' } }).totals.crashes).toBeNull();
    expect(run({ heartbeat: beat({ at: null, error: 'x', checks: [] }) }).blind).toHaveLength(1);
    expect(run({ heartbeat: beat({ at: null, checks: [] }) }).blind).toHaveLength(1);
  });

  it('says so when the heartbeat itself has stopped', () => {
    expect(run({ now: Date.parse(AT) + 30 * 60_000 }).blind).toHaveLength(0);
    expect(run({ now: Date.parse(AT) + 36 * 60_000 }).blind[0]).toMatch(/have stopped/);
  });
});

it('groups every check exactly once', () => {
  const names = ['database', 'cron: balances', 'checkout: money recorded', 'hay: overdue refunds', 'something new'];
  const g = groupChecks(names.map((n) => check(n)));
  expect(g.flatMap((x) => x.checks.map((c) => c.check_name)).sort()).toEqual([...names].sort());
});
