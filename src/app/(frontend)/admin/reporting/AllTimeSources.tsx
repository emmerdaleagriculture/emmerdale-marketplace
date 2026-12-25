import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import {
  groupOf, jobSources, SOURCE_GROUPS,
  type LandingView, type ParseEvent, type SourceSub,
} from '@/lib/jobSources';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Fold, PieCard, type PieSlice } from '../Pie';
import { Section } from '../Section';

const n = (v: number) => v.toLocaleString('en-GB');

/**
 * Every job ever sent, by where the customer came from. Read row by row: the
 * tables are small, and the early jobs need the IP join in jobSources to say
 * anything at all.
 */
export async function AllTimeSources() {
  const admin = createServiceRoleClient();
  let failed = false;
  const page = <T,>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) =>
    fetchAll(q).catch(() => {
      failed = true;
      return [] as T[];
    });
  const [sourceSubs, parses, views] = await Promise.all([
    page<SourceSub>((from, to) =>
      admin
        .from('job_submissions')
        .select('id, created_at, utm_source, utm_medium, gclid, referrer')
        .not('confirmed_at', 'is', null)
        // Hidden = test runs and duplicates, already out of the dashboard.
        .is('hidden_at', null)
        .order('created_at').order('id')
        .range(from, to),
    ),
    page<ParseEvent>((from, to) =>
      admin.from('job_parse_events').select('ip, created_at').eq('action', 'parse').order('id').range(from, to),
    ),
    page<LandingView>((from, to) =>
      admin
        .from('landing_views')
        .select('ip, created_at, utm_source, utm_medium, gclid, referrer')
        .order('id')
        .range(from, to),
    ),
  ]);

  // Where confirmed jobs came from, all time, grouped coarse enough for a
  // donut. The fine channel stays in the folded table underneath.
  const sources = jobSources(sourceSubs, parses, views);
  const since30d = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
  const sourceSlices: PieSlice[] = SOURCE_GROUPS.map((g) => ({
    label: g,
    value: sources.filter((j) => groupOf(j.channel) === g).length,
  }));
  const recovered = sources.filter((j) => j.recovered).length;
  const byChannel = new Map<string, { all: number; d30: number; recovered: number }>();
  for (const j of sources) {
    const row = byChannel.get(j.channel) ?? { all: 0, d30: 0, recovered: 0 };
    row.all += 1;
    if (j.created_at >= since30d) row.d30 += 1;
    if (j.recovered) row.recovered += 1;
    byChannel.set(j.channel, row);
  }
  const channelRows = [...byChannel.entries()].sort((a, b) => b[1].all - a[1].all);

  return (
    <Section
      id="all-time"
      title="Where jobs came from, all time"
      figure={failed ? 'could not be read' : `${n(sources.length)} jobs · ${channelRows.length} channels`}
      warn={failed}
    >
      {failed && <p className={s.blocked}>Some of this could not be read, so the figures are too low.</p>}
      <PieCard title="Jobs sent, by where the customer came from" slices={sourceSlices} centre="jobs sent" empty="No jobs sent yet." />
      <Fold summary={`By channel, in a table (${channelRows.length} channels)`}>
        <AdminTable stack="figures" head={['Channel', 'Jobs', '30d', 'Traced by IP']}>
          {channelRows.map(([channel, r]) => (
            <tr key={channel}>
              <td>{channel}<span className={s.metricHint}> {groupOf(channel)}</span></td>
              <td>{n(r.all)}</td>
              <td>{r.d30 > 0 ? n(r.d30) : '—'}</td>
              <td>{r.recovered > 0 ? n(r.recovered) : '—'}</td>
            </tr>
          ))}
        </AdminTable>
      </Fold>
      <p className={s.metricHint}>
        {n(recovered)} of {n(sources.length)} jobs carried no usable source of their own (mostly
        before 26 Sept, when the homepage hand-off overwrote it) and were traced through the
        visitor&rsquo;s earlier landing views. &ldquo;Unknown&rdquo; is what that could not
        recover, including everything before 13 Sept, when landing views start.
      </p>
    </Section>
  );
}
