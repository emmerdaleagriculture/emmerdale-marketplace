import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { channelOf, compareChannels } from '@/lib/attribution';
import { LANDING_FLOW_PATHS } from '@/lib/landingPaths';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';

/**
 * People who typed a job and left. No submission is created until Send is
 * pressed, so the milestone beacon is the only place they exist.
 */
export async function TypedNotSent({ cutoff }: { cutoff: string }) {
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

  /**
   * The behavioural funnel, per channel — the only view of people who typed and
   * left, since they create no submission row.
   *
   * Counted per session, not per row: one tab is one visit. A session with no
   * attribution on any row is "Not recorded" rather than folded into direct.
   */
  type StepRow = {
    session_key: string;
    label: string | null;
    utm_source: string | null;
    utm_medium: string | null;
    has_gclid: boolean | null;
  };
  const steps = (stepsQ.data ?? []) as StepRow[];

  const sessions = new Map<string, { channel: string | null; labels: Set<string> }>();
  for (const e of steps) {
    const entry = sessions.get(e.session_key) ?? { channel: null, labels: new Set<string>() };
    if (e.label) entry.labels.add(e.label);
    // First row that carries attribution wins; the rest of the session agrees.
    if (entry.channel === null && (e.utm_source || e.utm_medium || e.has_gclid)) {
      entry.channel = channelOf(e);
    }
    sessions.set(e.session_key, entry);
  }

  const NOT_RECORDED = 'Not recorded';
  const behaviourMap = new Map<string, { channel: string; typed: number; send: number; sent: number }>();
  for (const entry of sessions.values()) {
    const key = entry.channel ?? NOT_RECORDED;
    const b = behaviourMap.get(key) ?? { channel: key, typed: 0, send: 0, sent: 0 };
    if (entry.labels.has('typed')) b.typed += 1;
    if (entry.labels.has('send')) b.send += 1;
    if (entry.labels.has('sent')) b.sent += 1;
    behaviourMap.set(key, b);
  }
  const behaviour = [...behaviourMap.values()]
    .filter((b) => b.typed > 0 || b.send > 0 || b.sent > 0)
    .sort((a, b) => compareChannels(a.channel, b.channel) || b.typed - a.typed);
  const behaviourSessions = sessions.size;
  const behaviourUnattributed = [...sessions.values()].filter((e) => e.channel === null).length;

  const typed = behaviour.reduce((a, b) => a + b.typed, 0);
  const gaveUp = behaviour.reduce((a, b) => a + Math.max(0, b.typed - b.send), 0);

  return (
    <Section
      id="typed"
      title="Typed a job but never sent it"
      figure={stepsQ.error ? 'could not be read' : `${gaveUp} of ${typed} visits that started typing`}
      warn={Boolean(stepsQ.error)}
    >
      {stepsQ.error && <p className={s.blocked}>Could not read these visits: {stepsQ.error.message}</p>}
      <p className={s.metricHint}>
        These people never became a job, so no other figure here includes them.
        {behaviourUnattributed > 0 && ` ${behaviourUnattributed} of ${behaviourSessions} visits recorded no source and are under “Not recorded”.`}
      </p>
      <AdminTable stack="figures" head={['Source', 'Typed', 'Pressed send', 'Finished', 'Gave up after typing']}>
        {behaviour.map((b) => (
          <tr key={b.channel}>
            <td>{b.channel}</td>
            <td>{b.typed || '—'}</td>
            <td>{b.send || '—'}</td>
            <td>{b.sent || '—'}</td>
            <td>{b.typed - b.send > 0 ? b.typed - b.send : '—'}</td>
          </tr>
        ))}
        {behaviour.length === 0 && (
          <tr><td colSpan={5}>No milestones recorded in this window.</td></tr>
        )}
      </AdminTable>

    </Section>
  );
}
