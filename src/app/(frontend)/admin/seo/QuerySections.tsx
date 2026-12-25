import type { GscRow } from '@/lib/gsc';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';
import { fmtNumber, fmtPct, fmtPosition, Moved } from './format';
import { missedClicks, movements } from '@/lib/searchQueries';

const nameOf = (r: GscRow) => r.keys?.[0] ?? '—';

/** What people searched: the ones worth work first, then every one. */
export function QuerySections({ now, prev, days }: { now: GscRow[] | null; prev: GscRow[] | null; days: number }) {
  if (!now) return <Section id="queries" title="Searches" figure="could not be read" warn />;

  const almost = now
    .filter((r) => r.position >= 4 && r.position <= 10 && r.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 30);
  const missed = missedClicks(now);
  const { up, down } = movements(now, prev ?? []);
  const all = [...now].sort((a, b) => b.clicks - a.clicks);

  return (
    <>
      <Section id="almost" title="Nearly in the top three" figure={`${almost.length} searches at positions 4 to 10`}>
        <p className={s.metricHint}>
          Most shown first, up to 30. A better title, more links from our own pages or more depth can lift these to where
          most people click.
        </p>
        <QueryTable rows={almost} empty="Nothing in this range yet." />
      </Section>

      <Section
        id="missed"
        title="Shown but not clicked"
        figure={`${missed.length} page-one ${missed.length === 1 ? 'search' : 'searches'} short of clicks`}
      >
        <p className={s.metricHint}>
          On page one, but clicked well under what that place usually gets. Most missed first, up to 30. Look at the title
          and description first. Usual clicks are a rule of thumb, so treat small numbers with care.
        </p>
        {missed.length === 0 ? (
          <div className={s.empty}>None.</div>
        ) : (
          <AdminTable stack="figures" head={['Search', 'Position', 'Shown', 'Clicks', 'Usual clicks']}>
            {missed.map(({ row, expected }) => (
              <tr key={nameOf(row)}>
                <td>{nameOf(row)}</td>
                <td>{fmtPosition(row.position)}</td>
                <td>{fmtNumber(row.impressions)}</td>
                <td>{fmtNumber(row.clicks)}</td>
                <td>{fmtNumber(Math.round(expected))}</td>
              </tr>
            ))}
          </AdminTable>
        )}
      </Section>

      <Section
        id="moved"
        title="Moved up and down"
        figure={prev ? `${up.length} up · ${down.length} down` : 'could not be read'}
        warn={!prev}
      >
        <p className={s.metricHint}>
          Searches with a click that moved a place or more against the {days} days before. Up to 15 each way.
        </p>
        {([['Up', up], ['Down', down]] as const).map(([label, list]) => (
          <div key={label}>
            <div className={s.sectionLabel}>{label}</div>
            {list.length === 0 ? (
              <div className={s.empty}>No movement.</div>
            ) : (
              <AdminTable head={['Search', 'Was', 'Now', 'Change']}>
                {list.map((m) => (
                  <tr key={m.key}>
                    <td>{m.key}</td>
                    <td>{fmtPosition(m.was)}</td>
                    <td>{fmtPosition(m.now)}</td>
                    <td><Moved by={m.by} /></td>
                  </tr>
                ))}
              </AdminTable>
            )}
          </div>
        ))}
      </Section>

      <Section id="queries" title="All searches" figure={`${fmtNumber(all.length)}, by clicks`}>
        <p className={s.metricHint}>
          Google hides rare searches for privacy. Their clicks are in the totals above but they are never listed.
        </p>
        <QueryTable rows={all} empty="None yet." />
      </Section>
    </>
  );
}

function QueryTable({ rows, empty }: { rows: GscRow[]; empty: string }) {
  if (rows.length === 0) return <div className={s.empty}>{empty}</div>;
  return (
    <AdminTable head={['Search', 'Clicks', 'Shown', 'Rate', 'Position']}>
      {rows.map((r) => (
        <tr key={nameOf(r)}>
          <td>{nameOf(r)}</td>
          <td>{fmtNumber(r.clicks)}</td>
          <td>{fmtNumber(r.impressions)}</td>
          <td>{fmtPct(r.ctr)}</td>
          <td>{fmtPosition(r.position)}</td>
        </tr>
      ))}
    </AdminTable>
  );
}
