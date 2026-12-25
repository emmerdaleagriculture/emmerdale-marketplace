/**
 * The heartbeat: a short, fixed list of "is this still working?" questions,
 * asked every 15 minutes by /api/cron/heartbeat and on demand from
 * /admin/errors. Each answers ok / not ok with one line saying why.
 *
 * It is not a test suite. Each check reads what the system has already done
 * (a cron's last run, a queue's oldest unsent row) or makes one cheap,
 * side-effect-free call (render an invoice PDF in memory, ask Stripe for the
 * balance). Nothing here sends, charges or writes anything but its own row;
 * the checkout monitor opens Stripe payment pages and closes them unused.
 *
 * Adding a feature that runs unattended? Add a check here: that is the whole
 * point of having one list.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { HTTP_CRONS, isLate, neverSeen } from '@/lib/cron/registry';
import { getStripe, stripeConfigured } from '@/lib/stripe';
import { siteUrl } from '@/lib/site';
import { PACK_KIND } from '@/lib/books/askTokens';
import { CHECKOUT_CHECKS } from './checkout';

export type CheckResult = { name: string; ok: boolean; detail: string; ms: number };
type Check = { name: string; run: () => Promise<{ ok: boolean; detail: string }> };

const TIMEOUT_MS = 20_000;
const minutesAgo = (iso: string | null) => (iso ? Math.round((Date.now() - Date.parse(iso)) / 60_000) : null);
const ago = (iso: string | null) => {
  const m = minutesAgo(iso);
  if (m === null) return 'never';
  if (m < 90) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)} days ago`;
};

/**
 * Roughly how often a pg_cron schedule fires, in minutes, for lateness only.
 * Conservative: when in doubt it answers the longer interval, so a check
 * never cries wolf over a schedule it has misread.
 */
export function cronEveryMinutes(schedule: string): number {
  const [min, hour, dom, , dow] = schedule.trim().split(/\s+/);
  if (dow && dow !== '*') return 7 * 24 * 60;
  if (dom && dom !== '*') return 31 * 24 * 60;
  if (hour && hour !== '*') return 24 * 60; // fixed hours or a range: once a day at worst
  if (min === '*') return 1;
  const step = min?.match(/^\*\/(\d+)$/);
  if (step) return Number(step[1]);
  if (min?.includes(',')) return Math.ceil(60 / min.split(',').length);
  return 60;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A schedule pinned to one date ("0 9 23 12 *"): a one-off job, such as an
 * end to a timed suspension, that unschedules itself after it runs. Until its
 * date it has never run, and that is right, not a failure. Answers when it is
 * due, like "23 Dec 09:00 UTC", or null for any repeating schedule.
 */
export function pinnedDate(schedule: string): string | null {
  const [min, hour, dom, mon, dow] = schedule.trim().split(/\s+/);
  if (dow !== '*' || ![min, hour, dom, mon].every((x) => /^\d+$/.test(x ?? ''))) return null;
  const m = Number(mon);
  if (m < 1 || m > 12) return null;
  return `${Number(dom)} ${MONTHS[m - 1]} ${hour.padStart(2, '0')}:${min.padStart(2, '0')} UTC`;
}

/**
 * Whether a pinned job's date passed in the last week without it running:
 * pg_cron was down, or the job broke before it could record a run. Only a
 * week, because the schedule has no year — after that its date is next
 * year's, and "runs once" is all we can say.
 */
export function missedPinnedDate(schedule: string, now = new Date()): boolean {
  const [min, hour, dom, mon] = schedule.trim().split(/\s+/).map(Number);
  if (!pinnedDate(schedule)) return false;
  for (const year of [now.getUTCFullYear(), now.getUTCFullYear() - 1]) {
    const at = Date.UTC(year, mon - 1, dom, hour, min);
    // Ten minutes' grace for pg_cron to start and record the run.
    if (at + 10 * 60_000 < now.getTime() && now.getTime() - at < 7 * 86_400_000) return true;
  }
  return false;
}

function httpCronChecks(): Check[] {
  return HTTP_CRONS.map((job) => ({
    name: `cron: ${job.name}`,
    run: async () => {
      const { data, error } = await createServiceRoleClient()
        .from('cron_runs')
        .select('started_at, finished_at, ok, error')
        .eq('name', job.name)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return { ok: false, detail: `could not read cron_runs: ${error.message}` };
      if (!data) return neverSeen(job);
      if (data.ok === false) return { ok: false, detail: `last run failed ${ago(data.started_at)}: ${data.error ?? 'no message'}` };
      if (!data.finished_at && (minutesAgo(data.started_at) ?? 0) > 30) return { ok: false, detail: `started ${ago(data.started_at)} and never finished` };
      if (isLate(job, data.started_at)) return { ok: false, detail: `no run since ${ago(data.started_at)}` };
      return { ok: true, detail: `last ran ${ago(data.started_at)}` };
    },
  }));
}

type PgJob = { jobname: string; schedule: string; active: boolean; last_status: string | null; last_start: string | null; last_message: string | null; failures_24h: number };

/** One check per pg_cron job, read in one query and shared. */
async function pgCronChecks(): Promise<Check[]> {
  const { data, error } = await createServiceRoleClient().rpc('cron_jobs_health');
  if (error) return [{ name: 'cron: database jobs', run: async () => ({ ok: false, detail: `could not read pg_cron: ${error.message}` }) }];
  return ((data ?? []) as PgJob[]).map((j) => ({
    name: `cron: ${j.jobname}`,
    run: async () => {
      if (!j.active) return { ok: false, detail: 'switched off' };
      if (!j.last_start) {
        const due = pinnedDate(j.schedule);
        if (due && missedPinnedDate(j.schedule)) return { ok: false, detail: `was due once, on ${due}, and has not run` };
        return due ? { ok: true, detail: `runs once, on ${due}` } : { ok: false, detail: 'has never run' };
      }
      if (j.last_status === 'failed') return { ok: false, detail: `last run failed ${ago(j.last_start)}: ${(j.last_message ?? '').slice(0, 200)}` };
      if (j.failures_24h > 0) return { ok: false, detail: `${j.failures_24h} failed run${j.failures_24h === 1 ? '' : 's'} in 24h` };
      const every = cronEveryMinutes(j.schedule);
      if ((minutesAgo(j.last_start) ?? 0) > every * 3 + 5) return { ok: false, detail: `no run since ${ago(j.last_start)}` };
      return { ok: true, detail: `last ran ${ago(j.last_start)}` };
    },
  }));
}

/**
 * Texts and non-urgent pushes go out 08:00–20:59 UK time only (FIRST_HOUR /
 * LAST_HOUR in supabase/functions/send-emails/sms.ts and push.ts); anything
 * queued outside that waits for 08:00 on purpose. Keep these in step.
 */
const QUIET_FROM = 21 * 60;
const QUIET_UNTIL = 8 * 60;

/** Minutes past midnight, UK time. */
function londonMinute(now: Date): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(now)
    .split(':')
    .map(Number);
  return h * 60 + m;
}

/**
 * The newest created_at a held (quiet-hours) row may have and still count as
 * stuck. In the day, plain `stuckAfter` minutes. From 21:00 until `stuckAfter`
 * minutes after 08:00, only rows queued `stuckAfter` minutes before 21:00 —
 * those should have gone out before the window closed; anything later is
 * waiting for the morning by design. (Off by an hour on the two nights the
 * clocks change; it errs towards quiet.)
 */
export function quietHoursCutoff(now: Date, stuckAfter: number): Date {
  const minute = londonMinute(now);
  const quiet = minute >= QUIET_FROM || minute < QUIET_UNTIL + stuckAfter;
  if (!quiet) return new Date(now.getTime() - stuckAfter * 60_000);
  const sinceWindowEnd = (((minute - (QUIET_FROM - stuckAfter)) % 1440) + 1440) % 1440;
  return new Date(now.getTime() - sinceWindowEnd * 60_000);
}

/** Pushes that ignore quiet hours (the night-time filter in push.ts). */
const URGENT_PUSH =
  'kind.in.(sq_message_to_client,sq_message_to_contractor,sq_award_won),' +
  'and(kind.eq.sq_invitation,payload->>premium.eq.true),' +
  'and(kind.eq.sq_invitation,payload->>first_refusal.eq.true)';

/**
 * A queue is healthy while nothing has sat unsent for longer than `stuckAfter`
 * minutes past the moment it was due. A row is not due while the sender is
 * holding it on purpose: an email retry waits for `send_after`, a text for
 * `hold_until` (its push gets a head start) and for quiet hours, a non-urgent
 * push for quiet hours. Counting those as stuck raised a false alarm every
 * night something was queued after 21:00.
 */
function queueCheck(name: string, table: 'pending_emails' | 'pending_sms' | 'pending_push', stuckAfter: number): Check {
  return {
    name,
    run: async () => {
      // pending_sms / pending_push are not in the generated types; the columns
      // read here (status, created_at) are common to all three queues.
      const admin = createServiceRoleClient() as unknown as SupabaseClient;
      const now = new Date();
      const cutoff = new Date(now.getTime() - stuckAfter * 60_000).toISOString();
      const quietCutoff = quietHoursCutoff(now, stuckAfter).toISOString();
      let stuckQuery = admin
        .from(table)
        .select('created_at', { count: 'exact' })
        .eq('status', 'pending')
        .lt('created_at', cutoff);
      if (table === 'pending_emails') stuckQuery = stuckQuery.or(`send_after.is.null,send_after.lt.${cutoff}`);
      if (table === 'pending_sms') {
        stuckQuery = stuckQuery.lt('created_at', quietCutoff).or(`hold_until.is.null,hold_until.lt.${cutoff}`);
      }
      if (table === 'pending_push') stuckQuery = stuckQuery.or(`created_at.lt.${quietCutoff},${URGENT_PUSH}`);
      const [stuck, failed] = await Promise.all([
        stuckQuery.order('created_at').limit(1),
        admin.from(table).select('id', { count: 'exact', head: true }).eq('status', 'failed').gt('created_at', new Date(Date.now() - 3600_000).toISOString()),
      ]);
      if (stuck.error) return { ok: false, detail: stuck.error.message };
      if ((stuck.count ?? 0) > 0) return { ok: false, detail: `${stuck.count} waiting longer than ${stuckAfter} min (oldest ${ago(stuck.data?.[0]?.created_at ?? null)})` };
      const f = failed.count ?? 0;
      // A handful of failures an hour is ordinary (bad numbers, dead addresses);
      // a burst means the provider or the sender is broken.
      if (f >= 10) return { ok: false, detail: `${f} failed in the last hour` };
      return { ok: true, detail: f ? `flowing; ${f} failed in the last hour` : 'flowing' };
    },
  };
}

const CHECKS_STATIC: Check[] = [
  {
    name: 'database',
    run: async () => {
      const { error } = await createServiceRoleClient().from('app_config').select('key').limit(1);
      return error ? { ok: false, detail: error.message } : { ok: true, detail: 'reachable' };
    },
  },
  {
    name: 'site: home and contractor pages',
    run: async () => {
      const base = siteUrl();
      const paths = ['/', '/agriculturalcontractors', '/notes'];
      const bad: string[] = [];
      for (const p of paths) {
        try {
          const r = await fetch(`${base}${p}`, { cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(10_000) });
          if (r.status !== 200) bad.push(`${p} ${r.status}`);
        } catch (err) {
          bad.push(`${p} ${err instanceof Error ? err.message : 'failed'}`);
        }
      }
      return bad.length ? { ok: false, detail: bad.join(', ') } : { ok: true, detail: `${paths.length} pages answer 200` };
    },
  },
  queueCheck('email queue', 'pending_emails', 10),
  queueCheck('sms queue', 'pending_sms', 15),
  queueCheck('app push queue', 'pending_push', 15),
  {
    name: 'books: receipts reading',
    run: async () => {
      const admin = createServiceRoleClient();
      const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
      const day = new Date(Date.now() - 24 * 3600_000).toISOString();
      const [stuck, failed] = await Promise.all([
        admin.from('books_receipts').select('id', { count: 'exact', head: true }).eq('status', 'processing').lt('updated_at', cutoff),
        admin.from('books_receipts').select('id', { count: 'exact', head: true }).eq('status', 'failed').gt('updated_at', day),
      ]);
      if (stuck.error) return { ok: false, detail: stuck.error.message };
      if ((stuck.count ?? 0) > 0) return { ok: false, detail: `${stuck.count} receipt(s) stuck reading for over 30 min` };
      if ((failed.count ?? 0) >= 3) return { ok: false, detail: `${failed.count} receipts failed to read in 24h` };
      return { ok: true, detail: failed.count ? `${failed.count} failed in 24h` : 'nothing stuck' };
    },
  },
  {
    name: 'books: invoice PDF',
    run: async () => {
      // In memory only: the same renderer and fonts a sent invoice uses. This
      // is the check that would have caught the missing pdfkit fonts on Vercel.
      const { renderSamplePdf } = await import('./samplePdf');
      const bytes = await renderSamplePdf();
      return bytes > 1000 ? { ok: true, detail: `renders (${Math.round(bytes / 1024)} KB)` } : { ok: false, detail: `only ${bytes} bytes` };
    },
  },
  {
    // The hourly clock refunds paid hay orders left unfulfilled for 7 days.
    // One still paid at 8 days means a refund keeps failing, and the
    // customer has neither bales nor money.
    name: 'hay: overdue refunds',
    run: async () => {
      const cutoff = new Date(Date.now() - 8 * 24 * 3600_000).toISOString();
      const { count, error } = await createServiceRoleClient()
        .from('hay_orders')
        .select('id', { head: true, count: 'exact' })
        .eq('status', 'paid')
        .lt('paid_at', cutoff);
      if (error) return { ok: false, detail: error.message };
      return count
        ? { ok: false, detail: `${count} paid order${count === 1 ? '' : 's'} unfulfilled for 8+ days and not refunded; see /admin/hay` }
        : { ok: true, detail: 'none overdue' };
    },
  },
  {
    name: 'books: sharing table',
    run: async () => {
      const { error } = await createServiceRoleClient().from('books_viewers').select('id', { head: true, count: 'exact' });
      return error ? { ok: false, detail: error.message } : { ok: true, detail: 'readable' };
    },
  },
  {
    name: 'ask: questions',
    run: async () => {
      const admin = createServiceRoleClient();
      const stuckBefore = new Date(Date.now() - 15 * 60_000).toISOString();
      const day = new Date(Date.now() - 24 * 3600_000).toISOString();
      const [stuck, failed, answered] = await Promise.all([
        admin.from('ask_questions').select('id', { count: 'exact', head: true }).eq('status', 'running').lt('created_at', stuckBefore),
        admin.from('ask_questions').select('id', { count: 'exact', head: true }).eq('status', 'failed').gt('created_at', day),
        admin.from('ask_questions').select('id', { count: 'exact', head: true }).eq('status', 'answered').gt('created_at', day),
      ]);
      if (stuck.error) return { ok: false, detail: stuck.error.message };
      // A stuck question is holding a token; it is given back when its owner next asks.
      if ((stuck.count ?? 0) > 0) return { ok: false, detail: `${stuck.count} question(s) unanswered after 15 min, tokens held` };
      const f = failed.count ?? 0;
      const a = answered.count ?? 0;
      if (f >= 3 && f > a) return { ok: false, detail: `${f} failed against ${a} answered in 24h` };
      return { ok: true, detail: `${a} answered, ${f} failed in 24h` };
    },
  },
  {
    name: 'ask: paid packs granted',
    run: async () => {
      if (!stripeConfigured()) return { ok: true, detail: 'Stripe not set up here' };
      // Every token pack paid for in the last day should have its tokens.
      const since = Math.floor(Date.now() / 1000) - 24 * 3600;
      // Up to five minutes old is left alone: the webhook or the buyer's return may not have landed yet.
      const settled = Math.floor(Date.now() / 1000) - 5 * 60;
      const sessions = await getStripe().checkout.sessions.list({ status: 'complete', created: { gte: since, lte: settled }, limit: 100 }).autoPagingToArray({ limit: 2000 });
      const paid = sessions.filter((x) => x.mode === 'payment' && x.metadata?.kind === PACK_KIND && x.payment_status === 'paid');
      if (!paid.length) return { ok: true, detail: 'no packs bought in 24h' };
      const { data, error } = await createServiceRoleClient()
        .from('ask_token_lots')
        .select('stripe_session_id')
        .in('stripe_session_id', paid.map((x) => x.id));
      if (error) return { ok: false, detail: error.message };
      const have = new Set((data ?? []).map((r) => r.stripe_session_id));
      const missing = paid.filter((x) => !have.has(x.id));
      return missing.length
        ? { ok: false, detail: `${missing.length} pack(s) paid for with no tokens granted: ${missing.map((x) => x.id).join(', ')}` }
        : { ok: true, detail: `${paid.length} pack(s) bought in 24h, all granted` };
    },
  },
  {
    name: 'stripe',
    run: async () => {
      if (!stripeConfigured()) return { ok: false, detail: 'STRIPE_SECRET_KEY not set' };
      const b = await getStripe().balance.retrieve();
      return { ok: true, detail: `key works (${b.livemode ? 'live' : 'test'} mode)` };
    },
  },
  {
    name: 'resend (email sending)',
    run: async () => {
      const key = process.env.RESEND_API_KEY;
      if (!key) return { ok: false, detail: 'RESEND_API_KEY not set' };
      const r = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
      // A sending-only key answers 401 "restricted" here, which still proves it is a live key.
      if (r.ok) return { ok: true, detail: 'key works' };
      const body = await r.text();
      if (r.status === 401 && /restricted/i.test(body)) return { ok: true, detail: 'sending key is live' };
      return { ok: false, detail: `Resend answered ${r.status}` };
    },
  },
  {
    name: 'config: keys present',
    run: async () => {
      const need = ['ANTHROPIC_API_KEY', 'CRON_SECRET', 'NEXT_PUBLIC_SENTRY_DSN', 'SUPABASE_SERVICE_ROLE_KEY'];
      const missing = need.filter((k) => !process.env[k]);
      return missing.length ? { ok: false, detail: `missing: ${missing.join(', ')}` } : { ok: true, detail: `${need.length} present` };
    },
  },
];

async function timed(c: Check): Promise<CheckResult> {
  const t = Date.now();
  try {
    const r = await Promise.race([
      c.run(),
      new Promise<{ ok: boolean; detail: string }>((resolve) => setTimeout(() => resolve({ ok: false, detail: `no answer in ${TIMEOUT_MS / 1000}s` }), TIMEOUT_MS)),
    ]);
    return { name: c.name, ok: r.ok, detail: r.detail.slice(0, 500), ms: Date.now() - t };
  } catch (err) {
    return { name: c.name, ok: false, detail: (err instanceof Error ? err.message : String(err)).slice(0, 500), ms: Date.now() - t };
  }
}

export async function runChecks(): Promise<CheckResult[]> {
  const checks = [...CHECKS_STATIC, ...CHECKOUT_CHECKS, ...httpCronChecks(), ...(await pgCronChecks())];
  return Promise.all(checks.map(timed));
}
