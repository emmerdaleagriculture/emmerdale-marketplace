import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { loadAdminErrors } from '@/lib/adminErrors';
import { groupChecks, triage, type Item, type Source } from '@/lib/errorTriage';
import { loadSentryIssues } from '@/lib/sentry/issues';
import { heartbeatStatus } from '@/lib/heartbeat/run';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { ackErrorAction, resolveSentryAction, runHeartbeatAction } from './actions';
import { CronsSection } from './CronsSection';
import { EmailSection } from './EmailSection';
import { ParseFailures } from './ParseFailures';
import { Section } from '../Section';
import { SubmitButton } from './SubmitButton';
import s from '../admin.module.css';
import e from './errors.module.css';
import { AdminTable, ago } from '../ui';

export const metadata: Metadata = { title: 'Errors & health · Admin' };
export const dynamic = 'force-dynamic';
// Run checks now is a server action on this page: same allowance as the cron route.
export const maxDuration = 120;

/**
 * Is anything wrong, and what do I do about it.
 *
 * Three places record trouble: Sentry (what threw), our own tables (what did
 * not throw but still cost somebody: a refusal, a bounce, a failed payment)
 * and the heartbeat (what has stopped working). This page is one list of what
 * needs a look from all three, worst first. Whatever is fine is folded away.
 * The sorting rules are in lib/errorTriage.ts.
 */

const SENTRY_LIMIT = 25;
const SOURCE: Record<Source, string> = { check: 'Check', crash: 'Crash', payment: 'Payment', refusal: 'Turned away', email: 'Email' };

function Row({ item, lastOk }: { item: Item; lastOk?: string | null }) {
  const { action } = item;
  const seen =
    lastOk !== undefined
      ? lastOk ? `last ok ${ago(lastOk)}` : 'not ok once in the last 14 days'
      : [item.count ? `${item.count} ${item.count === 1 ? 'time' : 'times'}` : null, item.last ? `last ${ago(item.last)}` : null].filter(Boolean).join(', ');
  return (
    <li className={`${e.item} ${item.severity === 'critical' ? e.critical : item.severity === 'warning' ? e.warning : ''}`}>
      <div className={e.source}>{SOURCE[item.source]}</div>
      <div>
        <div className={e.title}>{item.title}</div>
        {item.detail && <div className={e.detail}>{item.detail}</div>}
        <div className={e.meta}>{[seen, item.meta].filter(Boolean).join(' · ')}</div>
      </div>
      <div className={e.actions}>
        {item.link && (item.link.href.startsWith('#')
          // A plain anchor, so the browser fires hashchange and the section opens.
          ? <a href={item.link.href}>{item.link.label}</a>
          : <Link href={item.link.href}>{item.link.label}</Link>)}
        {item.external && <a href={item.external.href} target="_blank" rel="noreferrer">{item.external.label}</a>}
        {action?.type === 'resolve' && (
          <form action={resolveSentryAction}>
            <input type="hidden" name="id" value={action.id} />
            <SubmitButton label="Resolve" busy="Resolving…" about={item.title} />
          </form>
        )}
        {action?.type === 'ack' && (
          <form action={ackErrorAction}>
            <input type="hidden" name="section" value={action.section} />
            {action.keys.map((k) => <input key={k} type="hidden" name="key" value={k} />)}
            <SubmitButton label="Clear" busy="Clearing…" about={item.title} />
          </form>
        )}
      </div>
    </li>
  );
}

/** One source's count. Muted at zero, red when not, a dash when it can't be read. */
function Count({ value, label, bad }: { value: React.ReactNode; label: string; bad: boolean }) {
  return (
    <span className={`${s.attentionItem} ${bad ? s.attentionHot : ''}`}>
      <strong>{value}</strong> {label}
    </span>
  );
}

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const [db, sentry, heartbeat, acksQ] = await Promise.all([
    // One unreadable source must not hide the others; triage reports it as blind.
    loadAdminErrors().catch((err) => {
      console.error('[admin/errors] could not read our tables:', err);
      return null;
    }),
    loadSentryIssues(SENTRY_LIMIT),
    heartbeatStatus(),
    createServiceRoleClient().from('admin_error_acks').select('section, key, acked_at').order('acked_at', { ascending: false }).limit(1000),
  ]);
  if (acksQ.error) console.error('[admin/errors] could not read cleared rows:', acksQ.error.message);
  const t = triage({ db, sentry, sentryLimit: SENTRY_LIMIT, heartbeat, acks: acksQ.data ?? [] });
  const { totals } = t;
  const lastOk = new Map(heartbeat.checks.filter((c) => !c.ok).map((c) => [`check|${c.check_name}`, c.lastOk]));
  const n = t.needsLook.length;
  const crashes = totals.crashes === null ? '—' : `${totals.crashes}${totals.crashesCapped ? '+' : ''}`;

  return (
    <div>
      <h1 className={s.h1}>Errors &amp; health</h1>

      {msg && <div className={s.empty} role="status">{msg}</div>}

      <div className={`${e.verdict} ${n ? e.verdictBad : t.blind.length ? e.verdictBlind : ''}`}>
        <div>
          <div className={e.verdictTitle}>
            {n ? `${n} ${n === 1 ? 'thing needs' : 'things need'} a look` : t.blind.length ? 'Nothing found, but not everything could be checked' : 'Nothing needs a look'}
          </div>
          <div className={e.verdictSub}>
            {heartbeat.at ? `Checks last ran ${ago(heartbeat.at)}. ` : ''}Crashes from the last 14 days, everything else from the last 30.
          </div>
        </div>
        <form action={runHeartbeatAction}>
          <SubmitButton label="Run checks now" busy="Running checks…" />
        </form>
      </div>

      {t.blind.map((b) => <p key={b} className={s.blocked}>{b}</p>)}
      {totals.crashes === null && (
        <p className={s.metricHint}>
          <a href="https://emmerdale-agriculture-ltd.sentry.io/issues/" target="_blank" rel="noreferrer">Look in Sentry directly ↗</a>
        </p>
      )}

      <div className={s.attention}>
        <Count value={totals.checks ? totals.checksFailing : '—'} label={totals.checks ? `of ${totals.checks} checks failing` : 'checks'} bad={totals.checksFailing > 0} />
        <Count value={crashes} label="crashes" bad={!!totals.crashes} />
        <Count value={totals.payments ?? '—'} label="payments failed" bad={!!totals.payments} />
        <Count value={totals.refused ?? '—'} label="turned away" bad={!!totals.refused} />
        <Count value={totals.emails ?? '—'} label="emails lost" bad={!!totals.emails} />
      </div>

      {n > 0 && (
        <>
          <h2 className={s.sectionLabel}>Needs a look</h2>
          <ul className={e.list}>
            {t.needsLook.map((i) => <Row key={i.id} item={i} lastOk={lastOk.get(i.id)} />)}
          </ul>
          <p className={s.metricHint}>Clear hides a line until it happens again. A failing check goes by itself once it passes.</p>
        </>
      )}

      <div className={e.folds}>
        {t.info.length > 0 && (
          <Section id="good-to-know" title="Good to know, nothing to do" figure={t.info.length}>
            <ul className={e.list}>
              {t.info.map((i) => <Row key={i.id} item={i} />)}
            </ul>
          </Section>
        )}
        {heartbeat.checks.length > 0 && (
          <Section id="checks" title="All checks" figure={totals.checksFailing ? `${totals.checksFailing} of ${heartbeat.checks.length} failing` : `${heartbeat.checks.length}, all ok`} warn={totals.checksFailing > 0}>
            {groupChecks(heartbeat.checks).map((g) => (
              <div key={g.name}>
                <h3 className={e.groupName}>{g.name}</h3>
                <AdminTable stack="fields" head={['Check', 'State', 'Detail']}>
                  {g.checks.map((c) => (
                    <tr key={c.check_name}>
                      <td>{c.check_name}</td>
                      <td style={{ color: c.ok ? '#2f6b2f' : '#a02a2a', fontWeight: 600 }}>{c.ok ? 'ok' : 'failing'}</td>
                      <td>{c.detail ?? '—'}</td>
                    </tr>
                  ))}
                </AdminTable>
              </div>
            ))}
          </Section>
        )}
        <Suspense fallback={<Section id="email-loading" title="Email" figure="Loading…" />}><EmailSection /></Suspense>
        <Suspense fallback={<Section id="scheduled-loading" title="Scheduled jobs" figure="Loading…" />}><CronsSection /></Suspense>
        <Suspense fallback={<Section id="parsing-loading" title="Job descriptions we could not read" figure="Loading…" />}><ParseFailures /></Suspense>
      </div>
    </div>
  );
}
