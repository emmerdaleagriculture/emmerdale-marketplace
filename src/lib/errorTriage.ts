import type { AdminErrors, EmailFailure, PaymentFailure, Refusal } from './adminErrors';
import type { HeartbeatStatus } from './heartbeat/run';
import type { SentryIssue, SentryIssues } from './sentry/issues';
import { formatGBP } from './sealedQuotes/money';

/**
 * Sorts everything /admin/errors knows into the two piles a person wants:
 * what needs a look, and what is only worth knowing.
 *
 * The page used to print each source as its own table, so an ordinary day was
 * fifty green rows and the same bounce message once per kind of email, with
 * anything that mattered somewhere among them.
 *
 * Pure, so the rules are testable. The page only draws the answer.
 */

export type Source = 'check' | 'crash' | 'payment' | 'refusal' | 'email';

export type Item = {
  id: string;
  source: Source;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string | null;
  /** Codes and breakdowns: useful when digging, noise when scanning. */
  meta: string | null;
  count: number | null;
  last: string | null;
  link: { href: string; label: string } | null;
  external: { href: string; label: string } | null;
  action: { type: 'ack'; section: 'refusal' | 'email' | 'payment'; keys: string[] } | { type: 'resolve'; id: string } | null;
};

export type Ack = { section: string; key: string; acked_at: string };

export type Triage = {
  needsLook: Item[];
  info: Item[];
  /** Sources that could not be read. While any are listed, nothing is "all clear". */
  blind: string[];
  totals: { checksFailing: number; checks: number; crashes: number | null; crashesCapped: boolean; payments: number | null; refused: number | null; emails: number | null };
};

/** The heartbeat runs every 15 minutes; two missed runs means it has stopped. */
export const HEARTBEAT_STALE_MIN = 35;

/** Stored keys are cut to this, so they must be compared cut to it too. */
const KEY_MAX = 500;
export const refusalKey = (r: Pick<Refusal, 'action' | 'outcome' | 'reason'>) => `${r.action}|${r.outcome}|${r.reason}`.slice(0, KEY_MAX);
export const emailKey = (e: Pick<EmailFailure, 'kind' | 'status' | 'detail'>) => `${e.kind}|${e.status}|${e.detail ?? ''}`.slice(0, KEY_MAX);

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── Turned away at /start ───────────────────────────────────────────────────

export function refusalTitle(reason: string): string {
  const [code, a, b] = reason.split(':');
  switch (code) {
    case 'rate_limit': return 'Sent too many in a row';
    case 'outside_uk': return 'Outside the UK';
    case 'email_undeliverable': return 'Email address cannot receive mail';
    case 'draft_missing': return 'Their submission could not be found';
    case 'draft_status': return `Their submission was no longer open (${a ?? 'unknown'})`;
    case 'insert_failed':
    case 'update_failed': return 'We failed to save their submission';
    case 'validation': return `Form not accepted: ${(a ?? 'form').replace(/_/g, ' ')}${b ? ` (${b.replace(/_/g, ' ')})` : ''}`;
    case 'turnstile': return 'Bot check did not pass';
    default: return reason;
  }
}

function refusalItem(r: Refusal): Item {
  const letThrough = r.outcome === 'fallback';
  const ours = /^(insert|update)_failed/.test(r.reason);
  return {
    id: `refusal|${refusalKey(r)}`,
    source: 'refusal',
    severity: letThrough ? 'info' : ours ? 'critical' : 'warning',
    title: `${refusalTitle(r.reason)}${letThrough ? ', let through anyway' : ''}`,
    detail: null,
    meta: `${r.action === 'parse' ? 'Step 1' : 'Step 2'} · ${r.reason}`,
    count: r.count,
    last: r.last,
    link: { href: '/admin/reporting/journey?path=/start', label: 'See the journey' },
    external: null,
    action: { type: 'ack', section: 'refusal', keys: [refusalKey(r)] },
  };
}

// ── Email ───────────────────────────────────────────────────────────────────

type Cause = { key: string; title: string; advice: string; severity: 'warning' | 'info' };

/** Why a message did not arrive, in words, from what the provider said. */
export function emailCause(e: Pick<EmailFailure, 'status' | 'detail'>): Cause {
  const d = e.detail ?? '';
  // Resend refuses made-up addresses (example.com and the like) outright.
  if (/testing email address/i.test(d)) return { key: 'test', title: 'Sent to a made-up test address', advice: 'Nobody real missed anything.', severity: 'info' };
  // The provider is still trying; if it gives up, this turns into a bounce.
  if (e.status === 'delayed' || /delivery_delayed/.test(d)) return { key: 'delayed', title: 'Delayed, still being tried', advice: 'It may yet arrive. If it does not, it moves up as a bounce.', severity: 'info' };
  if (/MailboxFull/i.test(d)) return { key: 'full', title: 'Their inbox is full', advice: 'Try another way of reaching them.', severity: 'warning' };
  if (/^Permanent/i.test(d)) return { key: 'permanent', title: 'The address does not work', advice: 'It will never arrive. Ask them for another address.', severity: 'warning' };
  if (/^Transient/i.test(d)) return { key: 'transient', title: 'Bounced by their email provider', advice: 'No attempt has got through.', severity: 'warning' };
  if (e.status === 'suppressed') return { key: 'suppressed', title: 'Blocked by Resend', advice: 'The address bounced or complained before, so Resend will not send to it.', severity: 'warning' };
  return { key: `other|${e.status}|${d}`, title: e.status === 'failed' ? 'We could not send it' : `Email ${e.status}`, advice: d || 'No reason was recorded.', severity: 'warning' };
}

function emailItems(emails: EmailFailure[]): Item[] {
  const groups = new Map<string, { cause: Cause; rows: EmailFailure[] }>();
  for (const e of emails) {
    const cause = emailCause(e);
    const g = groups.get(cause.key);
    if (g) g.rows.push(e);
    else groups.set(cause.key, { cause, rows: [e] });
  }
  return [...groups.values()].map(({ cause, rows }) => {
    const kinds = new Map<string, number>();
    for (const r of rows) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + r.count);
    return {
      id: `email|${cause.key}`,
      source: 'email' as const,
      severity: cause.severity,
      title: cause.title,
      detail: cause.advice,
      meta: [...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(', '),
      count: rows.reduce((n, r) => n + r.count, 0),
      last: rows.reduce((m, r) => (r.last > m ? r.last : m), ''),
      link: { href: '/admin/email', label: 'See who' },
      external: null,
      action: { type: 'ack' as const, section: 'email' as const, keys: rows.map(emailKey) },
    };
  });
}

// ── Payments, crashes, checks ───────────────────────────────────────────────

function paymentItem(p: PaymentFailure): Item {
  return {
    id: `payment|${p.id}`,
    source: 'payment',
    severity: p.status === 'failed' ? 'critical' : 'warning',
    title: `${formatGBP(p.amount_pence)} ${p.kind ?? 'payment'} ${p.status === 'failed' ? 'failed' : `not taken yet (${p.status})`}`,
    detail: p.last_error,
    meta: plural(p.attempts ?? 0, 'try', 'tries'),
    count: null,
    last: p.last_attempt_at,
    link: { href: '/admin/money', label: 'Money' },
    external: null,
    action: { type: 'ack', section: 'payment', keys: [String(p.id)] },
  };
}

function crashItem(i: SentryIssue): Item {
  return {
    id: `crash|${i.id}`,
    source: 'crash',
    severity: 'critical',
    title: i.title,
    // Sentry's title usually ends with the value already.
    detail: i.value && !i.title.includes(i.value) ? i.value : null,
    meta: [i.culprit, i.userCount ? plural(i.userCount, 'person', 'people') : null].filter(Boolean).join(' · ') || null,
    count: i.count,
    last: i.lastSeen,
    link: { href: `/admin/errors/${i.id}`, label: 'Details' },
    external: i.permalink ? { href: i.permalink, label: 'Sentry ↗' } : null,
    action: { type: 'resolve', id: i.id },
  };
}

function checkLink(name: string): Item['link'] {
  if (name.startsWith('cron: ')) return { href: '/admin/crons', label: 'Scheduled jobs' };
  if (name.startsWith('email queue')) return { href: '/admin/email', label: 'Email' };
  if (name.startsWith('checkout: ')) return { href: '/admin/money', label: 'Money' };
  if (name.startsWith('hay: ')) return { href: '/admin/hay', label: 'Hay shop' };
  return null;
}

/** The check a "Heartbeat: … failing" Sentry issue was raised for, if it is one. */
const heartbeatIssueCheck = (title: string) => title.match(/^Heartbeat: (.+) failing$/)?.[1] ?? null;

const CHECK_GROUPS: [string, (n: string) => boolean][] = [
  ['Checkout', (n) => n.startsWith('checkout: ')],
  ['Books, Ask and hay', (n) => /^(books|ask|hay): /.test(n)],
  ['Scheduled jobs', (n) => n.startsWith('cron: ')],
  ['Site, queues and keys', () => true],
];

/** Every check under a heading, headings in a fixed order. */
export function groupChecks<T extends { check_name: string }>(checks: T[]): { name: string; checks: T[] }[] {
  const out = CHECK_GROUPS.map(([name]) => ({ name, checks: [] as T[] }));
  for (const c of checks) out[CHECK_GROUPS.findIndex(([, is]) => is(c.check_name))].checks.push(c);
  for (const g of out) g.checks.sort((a, b) => a.check_name.localeCompare(b.check_name));
  return out.filter((g) => g.checks.length > 0);
}

// ── All of it ───────────────────────────────────────────────────────────────

const RANK = { critical: 0, warning: 1, info: 2 };
const order = (a: Item, b: Item) => RANK[a.severity] - RANK[b.severity] || (b.last ?? '').localeCompare(a.last ?? '');

export function triage(input: {
  /** null when our own tables could not be read. */
  db: AdminErrors | null;
  sentry: SentryIssues;
  sentryLimit: number;
  heartbeat: HeartbeatStatus;
  acks: Ack[];
  now?: number;
}): Triage {
  const { db, sentry, heartbeat, now = Date.now() } = input;
  const acked = new Map(input.acks.map((a) => [`${a.section}|${a.key}`, a.acked_at]));
  // Rows someone has cleared stay hidden until they happen again.
  const live = (section: string, key: string, last: string | null) => {
    const at = acked.get(`${section}|${key}`);
    return !at || (last !== null && Date.parse(last) > Date.parse(at));
  };

  const blind: string[] = [];
  if (!db) blind.push('Payments, email and refusals could not be read from the database.');
  if (!sentry.configured) blind.push('Crashes: this page has no Sentry token (SENTRY_READ_TOKEN), so it cannot list them. The app still reports to Sentry.');
  else if (!sentry.ok) blind.push(`Crashes could not be read from Sentry: ${sentry.error}. The app still reports to it.`);
  if (heartbeat.error) blind.push(`Checks could not be read: ${heartbeat.error}.`);
  else if (!heartbeat.at) blind.push('The checks have not run yet.');
  else {
    const mins = Math.round((now - Date.parse(heartbeat.at)) / 60_000);
    if (mins > HEARTBEAT_STALE_MIN) blind.push(`The checks have stopped: last run ${mins < 120 ? `${mins} minutes` : `${Math.round(mins / 60)} hours`} ago, and they should run every 15 minutes.`);
  }

  const failing = heartbeat.checks.filter((c) => !c.ok);
  const byName = new Map(heartbeat.checks.map((c) => [c.check_name, c]));
  const items: Item[] = failing.map((c) => ({
    id: `check|${c.check_name}`,
    source: 'check',
    severity: 'critical',
    title: c.check_name,
    detail: c.detail,
    meta: null,
    count: null,
    last: c.checked_at,
    link: checkLink(c.check_name),
    external: null,
    action: null,
  }));

  let crashes = 0;
  if (sentry.configured && sentry.ok) {
    for (const i of sentry.issues) {
      const check = heartbeatIssueCheck(i.title);
      const state = check ? byName.get(check) : undefined;
      // The heartbeat reports a failing check to Sentry as well. While it is
      // failing it is already on the list; once it is ok again the leftover
      // issue only needs resolving.
      if (state && !state.ok) continue;
      if (state) items.push({ ...crashItem(i), source: 'check', severity: 'info', title: `${check} failed and is ok again`, detail: 'Still open in Sentry.' });
      else {
        crashes++;
        items.push(crashItem(i));
      }
    }
  }

  // A check that failed and came back, unless Sentry's leftover already says so.
  const said = new Set(items.map((i) => i.title));
  for (const r of heartbeat.recovered) {
    const title = `${r.check_name} failed and is ok again`;
    if (said.has(title)) continue;
    items.push({
      id: `recovered|${r.check_name}`, source: 'check', severity: 'info', title, detail: r.detail,
      meta: 'in the last 24 hours', count: r.failures, last: r.last, link: checkLink(r.check_name), external: null, action: null,
    });
  }

  const refusals = (db?.refusals ?? []).filter((r) => live('refusal', refusalKey(r), r.last));
  const emails = emailItems((db?.emails ?? []).filter((e) => live('email', emailKey(e), e.last)));
  const payments = (db?.payments ?? []).filter((p) => live('payment', String(p.id), p.last_attempt_at));
  items.push(...payments.map(paymentItem), ...refusals.map(refusalItem), ...emails);

  return {
    needsLook: items.filter((i) => i.severity !== 'info').sort(order),
    info: items.filter((i) => i.severity === 'info').sort(order),
    blind,
    totals: {
      checksFailing: failing.length,
      checks: heartbeat.checks.length,
      crashes: sentry.configured && sentry.ok ? crashes : null,
      crashesCapped: sentry.configured && sentry.ok && sentry.issues.length >= input.sentryLimit,
      payments: db ? payments.length : null,
      // Only people actually turned away: a fallback was let through.
      refused: db ? refusals.filter((r) => r.outcome !== 'fallback').reduce((n, r) => n + r.count, 0) : null,
      emails: db ? emails.filter((e) => e.severity !== 'info').reduce((n, e) => n + (e.count ?? 0), 0) : null,
    },
  };
}
