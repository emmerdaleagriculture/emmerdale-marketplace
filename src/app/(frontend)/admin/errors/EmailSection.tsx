import { createServiceRoleClient } from '@/lib/supabase/server';
import { timeAgo } from '@/lib/time';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';

const GIVE_UP_AT = 5; // send-emails stops retrying here
const PROBLEM = new Set(['bounced', 'complained', 'failed', 'suppressed']);

/**
 * The email queue. Every notification in the funnel — invitations, quote
 * digests, payment links, completion confirmations — is queued into
 * pending_emails by database functions and drained by the send-emails Edge
 * Function on a one-minute pg_cron schedule.
 *
 * Nothing surfaced any of it: whether mail was flowing could only be answered
 * with psql. An empty queue looks the same whether the drain is healthy or
 * dead, so the drain reports separately from the queue — that distinction is
 * the whole point of this section.
 *
 * Delivery is a third thing again. `status` says Resend accepted the message;
 * `delivery_status`, filled in by the webhook at /api/email-events, says
 * whether it reached anyone. A job once went to a domain that did not exist
 * and showed two green rows here while the customer waited.
 */
export async function EmailSection() {
  const admin = createServiceRoleClient();

  const [counts, recent, stuck, undelivered, drain, week] = await Promise.all([
    // Counted in SQL. Reading the rows to count them here stopped being
    // honest when the table passed the API's 1000-row cap.
    admin.rpc('email_queue_counts'),
    admin
      .from('pending_emails')
      .select('id, kind, to_email, status, attempts, created_at, sent_at, delivery_status')
      .order('created_at', { ascending: false })
      .limit(30),
    admin
      .from('pending_emails')
      .select('id, kind, to_email, attempts, created_at')
      .neq('status', 'sent')
      .gte('attempts', GIVE_UP_AT)
      .order('created_at', { ascending: true })
      .limit(50),
    // Accepted by Resend and then rejected by the recipient. The row reads
    // "sent" either way, which is exactly how a customer at a domain that does
    // not exist went unnoticed.
    admin
      .from('pending_emails')
      .select('id, kind, to_email, delivery_status, delivery_detail, delivery_at')
      .in('delivery_status', ['bounced', 'complained', 'failed', 'suppressed'])
      .order('delivery_at', { ascending: false })
      // Over-fetched: rows that were retried are dropped below.
      .limit(75),
    admin.rpc('email_drain_health', { p_limit: 5 }),
    // Only for the week's delivery split, which nothing else counts.
    admin.rpc('admin_dashboard'),
  ]);

  // One line per message, at its newest attempt. A delivery retry is a new
  // row cloning the one that bounced, so listing every row showed the same
  // message two or three times — and a bounce whose retry is still queued
  // or has since arrived as "did not arrive". Same rule as the board's counts
  // (count_email_chains_once).
  const bounced = undelivered.data ?? [];
  const { data: retries } = bounced.length
    ? await admin.from('pending_emails').select('retry_of').in('retry_of', bounced.map((r) => r.id))
    : { data: [] as { retry_of: string | null }[] };
  const retried = new Set((retries ?? []).map((r) => r.retry_of));
  const notArrived = bounced.filter((r) => !retried.has(r.id)).slice(0, 25);

  // A row held back by send_after is a delivery retry waiting out its delay —
  // deliberately parked, not stuck. Counting it as pending would put "Oldest
  // waiting: 4 hours ago" on a perfectly healthy drain, which is precisely
  // the reading this page exists to make trustworthy. The split is made in
  // email_queue_counts.
  const q = (counts.data ?? {}) as {
    pending?: number; held?: number; failed?: number; sent_week?: number; oldest_pending?: string | null;
  };
  const pending = q.pending ?? 0;
  const held = q.held ?? 0;
  const failed = q.failed ?? 0;
  const sentWeek = q.sent_week ?? 0;
  const oldestPending = q.oldest_pending ?? null;

  const ticks = (drain.data ?? []) as { status_code: number; body: string; called_at: string }[];
  const lastTick = ticks[0];
  // Cron runs every minute; more than five without a call means it isn't running.
  const drainStale =
    !lastTick || Date.now() - new Date(lastTick.called_at).getTime() > 5 * 60 * 1000;
  const wk = (week.data as { email?: Record<string, number> } | null)?.email ?? null;
  const readError = [counts, recent, stuck, undelivered, drain].find((r) => r.error)?.error?.message ?? null;
  const drainBad = drainStale || ticks.some((t) => t.status_code >= 300);

  return (
    <Section
      id="email"
      title="Email"
      figure={readError ? 'could not be read' : drainBad ? 'sending has a problem' : `sending normally · ${sentWeek} sent in 7 days · ${pending} waiting`}
      warn={Boolean(readError) || drainBad}
    >
      {readError && <p className={s.blocked}>Some of this could not be read: {readError}</p>}
      {wk && (
        <p className={s.metricHint}>
          Last 7 days: {wk.sent_7d} sent, {wk.delivered_7d} delivered, {wk.bounced_7d} bounced or failed,{' '}
          {Math.max(0, wk.sent_7d - wk.delivered_7d - wk.bounced_7d)} with no verdict yet.
        </p>
      )}
      <div className={s.sectionLabel}>The drain</div>
      <div className={s.empty} style={{ borderLeft: `3px solid ${drainBad ? '#a02a2a' : '#2e6b4f'}` }}>
        {!lastTick ? (
          <>No record of the drain ever running. Mail will queue and never send.</>
        ) : (
          <>
            Last ran <strong>{timeAgo(lastTick.called_at)}</strong>, returned{' '}
            <strong>{lastTick.status_code}</strong>.{' '}
            {drainStale
              ? 'That is more than five minutes ago. The schedule is not running.'
              : ticks.some((t) => t.status_code >= 300)
                ? 'Recent calls have failed. Check the function secrets and the Vault cron_secret.'
                : 'Healthy.'}
          </>
        )}
      </div>

      <div className={s.sectionLabel}>Queue</div>
      <AdminTable head={['Waiting', 'Given up', 'Failed', 'Sent, last 7 days', 'Oldest waiting']}>
        <tr>
          <td>{pending}</td>
          <td>{stuck.data?.length ?? 0}</td>
          <td>{failed}</td>
          <td>{sentWeek}</td>
          <td>
            {oldestPending ? timeAgo(oldestPending) : '—'}
            {held > 0 && (
              <div className={s.metricHint}>
                +{held} held for a later retry
              </div>
            )}
          </td>
        </tr>
      </AdminTable>

      {(stuck.data ?? []).length > 0 && (
        <>
          <div className={s.sectionLabel}>
            Given up: {GIVE_UP_AT} attempts reached, these will never send
          </div>
          <AdminTable stack="fields" head={['Kind', 'To', 'Attempts', 'Age']}>
            {(stuck.data ?? []).map((r) => (
              <tr key={r.id}>
                <td>{r.kind}</td>
                <td>{r.to_email ?? '—'}</td>
                <td>{r.attempts}</td>
                <td>{timeAgo(r.created_at)}</td>
              </tr>
            ))}
          </AdminTable>
        </>
      )}

      {notArrived.length > 0 && (
        <>
          <div className={s.sectionLabel}>
            Did not arrive: accepted by Resend, then rejected by the recipient
          </div>
          <AdminTable stack="fields" head={['Kind', 'To', 'What happened', 'Reason', 'When']}>
            {notArrived.map((r) => (
              <tr key={r.id}>
                <td>{r.kind}</td>
                <td>{r.to_email ?? '—'}</td>
                <td>{r.delivery_status}</td>
                <td>{r.delivery_detail ?? '—'}</td>
                <td>{r.delivery_at ? timeAgo(r.delivery_at) : '—'}</td>
              </tr>
            ))}
          </AdminTable>
        </>
      )}

      <div className={s.sectionLabel}>Recent messages</div>
      {(recent.data ?? []).length === 0 ? (
        <div className={s.empty}>Nothing queued yet.</div>
      ) : (
        <AdminTable stack="fields" head={['Kind', 'To', 'Status', 'Delivery', 'Attempts', 'Queued', 'Sent']}>
          {(recent.data ?? []).map((r) => (
            <tr key={r.id}>
              <td>{r.kind}</td>
              <td>{r.to_email ?? '—'}</td>
              <td>{r.status}</td>
              <td style={PROBLEM.has(r.delivery_status ?? '') ? { color: '#a02a2a', fontWeight: 600 } : undefined}>
                {r.status === 'sent' ? (r.delivery_status ?? 'no report yet') : '—'}
              </td>
              <td>{r.attempts}</td>
              <td>{timeAgo(r.created_at)}</td>
              <td>{r.sent_at ? timeAgo(r.sent_at) : '—'}</td>
            </tr>
          ))}
        </AdminTable>
      )}
    </Section>
  );
}
