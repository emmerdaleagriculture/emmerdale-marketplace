import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { channelOf, compareChannels } from '@/lib/attribution';
import { LANDING_FLOW_PATHS } from '@/lib/landingPaths';
import { passedStep1, startedByHand, visitsFromSteps } from '@/lib/jobSteps';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';

/**
 * People who began a job on the form and left. No submission is created until
 * step 1 goes through, so the milestone beacon is the only place they exist.
 *
 * Picking a service counts as beginning: details are optional after that, so
 * counting only the typists missed most of them.
 */
export async function StartedNotSent({ cutoff }: { cutoff: string }) {
  const admin = createServiceRoleClient();
  const stepsQ = await fetchAll((from, to) => admin
      .from('page_events')
      .select('session_key, label, utm_source, utm_medium, has_gclid')
      .in('path', [...LANDING_FLOW_PATHS])
      .eq('kind', 'step')
      .gte('created_at', cutoff)
      .order('created_at').order('id')
      .range(from, to), { max: 20000 })
    .then((data) => ({ data, error: null as Error | null }), (error: Error) => ({ data: [], error }));

  // Per visit, not per row. A visit with no attribution on any row is "Not
  // recorded" rather than folded into direct.
  type Row = { session_key: string; label: string | null; utm_source: string | null; utm_medium: string | null; has_gclid: boolean | null };
  const rows = (stepsQ.data ?? []) as Row[];
  const channels = new Map<string, string>();
  for (const r of rows) {
    // First row that carries attribution wins; the rest of the visit agrees.
    if (!channels.has(r.session_key) && (r.utm_source || r.utm_medium || r.has_gclid)) channels.set(r.session_key, channelOf(r));
  }

  const visits = visitsFromSteps(rows);
  const byChannel = new Map<string, { channel: string; auto: number; started: number; gaveUp: number; passed: number; sent: number }>();
  for (const [key, v] of visits) {
    const channel = channels.get(key) ?? 'Not recorded';
    const b = byChannel.get(channel) ?? { channel, auto: 0, started: 0, gaveUp: 0, passed: 0, sent: 0 };
    if (v.has('auto_send')) b.auto += 1;
    if (startedByHand(v)) {
      b.started += 1;
      if (!passedStep1(v)) b.gaveUp += 1;
    }
    if (passedStep1(v)) b.passed += 1;
    if (v.has('sent')) b.sent += 1;
    byChannel.set(channel, b);
  }
  const table = [...byChannel.values()]
    .filter((b) => b.started > 0 || b.passed > 0)
    .sort((a, b) => compareChannels(a.channel, b.channel) || b.started - a.started);
  const unattributed = visits.size - channels.size;
  const started = table.reduce((a, b) => a + b.started, 0);
  const gaveUp = table.reduce((a, b) => a + b.gaveUp, 0);

  return (
    <Section
      id="typed"
      title="Began a job but never sent step 1"
      figure={stepsQ.error ? 'could not be read' : `${gaveUp} of ${started} who filled it in by hand`}
      warn={Boolean(stepsQ.error)}
    >
      {stepsQ.error && <p className={s.blocked}>Could not read these visits: {stepsQ.error.message}</p>}
      <p className={s.metricHint}>
        Began means picked a service or typed. These people never became a job, so no other figure here includes them. Most
        visits arrive with step 1 already answered and it submits itself; they are the second column.
        {unattributed > 0 && ` ${unattributed} of ${visits.size} visits recorded no source and are under “Not recorded”.`}
      </p>
      <AdminTable stack="figures" head={['Source', 'Submitted itself', 'Began by hand', 'Gave up', 'Submitted step 1', 'Sent the job']}>
        {table.map((b) => (
          <tr key={b.channel}>
            <td>{b.channel}</td>
            <td>{b.auto || '—'}</td>
            <td>{b.started || '—'}</td>
            <td>{b.gaveUp || '—'}</td>
            <td>{b.passed || '—'}</td>
            <td>{b.sent || '—'}</td>
          </tr>
        ))}
        {table.length === 0 && (
          <tr><td colSpan={6}>No milestones recorded in this window.</td></tr>
        )}
      </AdminTable>
    </Section>
  );
}
