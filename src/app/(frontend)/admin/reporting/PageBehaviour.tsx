import Link from 'next/link';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { HeatOverlay } from './HeatOverlay';
import { LANDING_FLOW_PATHS } from '@/lib/landingPaths';
import { deepestPerVisit } from '@/lib/visitDepths';
import { finishByRoute, visitsFromSteps, type Route } from '@/lib/jobSteps';
import s from '../admin.module.css';
import { AdminTable } from '../ui';

const PATHS = [
  { path: '/', label: 'Home' },
  { path: '/start', label: 'Job creation' },
  { path: '/paddock-care', label: 'Paddock contractors' },
];

const ROUTE_LABEL: Record<Route, string> = {
  auto: 'Submitted itself, from the home or a service page',
  hand: 'Filled in by hand',
  unknown: 'Not recorded',
};

/**
 * How people move through a page, as opposed to whether they arrived: clicks
 * drawn over the live page, and how far down anyone actually got.
 *
 * Aggregated per visit, not per person. A "visit" is one tab's random session
 * key, which means nothing outside that tab — there is no identity here to
 * follow, by design.
 */
export function isJourneyPath(path: string | undefined): path is string {
  return PATHS.some((p) => p.path === path);
}

/** The choice of page. Nothing is read until one is picked: it is the heaviest read in the admin. */
export function PageChoice({ path }: { path?: string }) {
  return (
    <div className={s.attention}>
      {PATHS.map((p) => (
        <Link
          key={p.path}
          href={`/admin/reporting?path=${encodeURIComponent(p.path)}#page`}
          className={s.attentionItem}
          aria-current={p.path === path ? 'true' : undefined}
          style={p.path === path ? { borderColor: 'var(--jd-green)', fontWeight: 600 } : undefined}
        >
          {p.label}
        </Link>
      ))}
    </div>
  );
}

export async function PageBehaviour({ path }: { path: string }) {
  const admin = createServiceRoleClient();

  // Paged (see fetchAll): the API returns 1000 rows per call at most, and
  // this table is several thousand a week. Newest first, id as tiebreak.
  const [clicksQ, depthsQ, stepsQ, refusalsQ] = await Promise.all([
    fetchAll((from, to) => admin
      .from('page_events')
      .select('x_pct, y_pct, label, viewport_w')
      .eq('path', path)
      .eq('kind', 'click')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to), { max: 3000 }),
    fetchAll((from, to) => admin
      .from('page_events')
      .select('depth_pct, session_key, viewport_w')
      .eq('path', path)
      .eq('kind', 'depth')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to), { max: 5000 }),
    fetchAll((from, to) => admin
      .from('page_events')
      .select('label, session_key, seconds')
      .eq('path', path)
      .eq('kind', 'step')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to), { max: 10000 }),
    // The error milestones say only that a step errored. This says which —
    // recorded server-side by refuse() as the message is returned, so it does
    // not depend on the tab surviving long enough to flush a beacon.
    fetchAll((from, to) => admin
      .from('job_parse_events')
      .select('action, outcome, reason, created_at')
      .in('outcome', ['rejected', 'fallback'])
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to), { max: 2000 }),
  ]);

  const clicks = clicksQ.filter(
    (c): c is { x_pct: number; y_pct: number; label: string | null; viewport_w: number | null } =>
      c.x_pct !== null && c.y_pct !== null,
  );
  // One row per visit from here on, so every share is of visits.
  const depths = deepestPerVisit(depthsQ);
  const visits = depths.length;

  // The overlay draws on a desktop render of the page. A phone click at x=0.5
  // of a 390px viewport is not at 640px of a 1280px layout — the element it hit
  // may not even be in the same place — so plotting both together would draw a
  // heat map of two different pages.
  const DESKTOP_MIN = 700;
  const desktopClicks = clicks.filter((c) => (c.viewport_w ?? DESKTOP_MIN) >= DESKTOP_MIN);
  const phoneClicks = clicks.length - desktopClicks.length;

  // How many visits reached at least this far — a retention curve down the
  // page. The last band that holds up is where the page stops earning
  // attention.
  const bands = [10, 25, 50, 75, 90, 100].map((mark) => ({
    mark,
    reached: depths.filter((d) => (d.depth_pct ?? 0) >= mark).length,
  }));

  const byLabel = new Map<string, number>();
  for (const c of clicks) {
    const key = c.label?.trim() || '(no label)';
    byLabel.set(key, (byLabel.get(key) ?? 0) + 1);
  }
  const topLabels = [...byLabel.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);

  const phones = depths.filter((d) => (d.viewport_w ?? 0) > 0 && (d.viewport_w ?? 0) < 700).length;

  // Milestones, each counted once per visit and ordered the way the flow
  // runs. The first three are ways in, not steps one after another, and some
  // later ones are optional, so only those with `after` are a share of another.
  const MILESTONES: { key: string; label: string; after?: string }[] = [
    { key: 'auto_send', label: 'Step 1 submitted itself (from the home or a service page)' },
    { key: 'picked', label: 'Picked a service here' },
    { key: 'typed', label: 'Typed details here' },
    { key: 'send', label: 'Submitted step 1' },
    { key: 'parsed', label: 'Saw step 2', after: 'send' },
    { key: 'map_drawn', label: 'Drew the field' },
    { key: 'contact', label: 'Started contact details', after: 'parsed' },
    { key: 'send_bar_shown', label: 'Saw the pinned Send bar' },
    { key: 'send_bar_pressed', label: 'Pressed the pinned Send', after: 'send_bar_shown' },
    { key: 'sent', label: 'Sent the job', after: 'contact' },
  ];
  const ERRORS: { key: string; label: string }[] = [
    { key: 'parse_error', label: 'Step 1 came back with an error' },
    { key: 'confirm_error', label: 'Step 2 came back with an error' },
  ];
  const stepVisits = visitsFromSteps(stepsQ);
  const allVisits = new Set([...depths.map((d) => d.session_key), ...stepVisits.keys()]).size;
  const median = (xs: number[]) => {
    if (xs.length === 0) return null;
    const a = [...xs].sort((x, y) => x - y);
    return a[Math.floor(a.length / 2)];
  };
  const milestone = (key: string) => {
    const reached = [...stepVisits.values()].filter((v) => v.has(key));
    return {
      visits: reached.length,
      seconds: median(reached.map((v) => v.get(key) ?? null).filter((x): x is number => x !== null)),
    };
  };
  const routes = finishByRoute(stepVisits.values());
  const fmtSecs = (sec: number | null) =>
    sec === null ? '—' : sec < 90 ? `${sec}s` : `${Math.round(sec / 60)}m`;

  // Refusals by reason, commonest first. 'fallback' is a check that could not
  // be made and was let through rather than costing the click — worth seeing,
  // but it is not a customer who was stopped.
  const refusalCounts = new Map<string, { n: number; last: string }>();
  for (const r of refusalsQ) {
    const key = `${r.action}|${r.outcome}|${r.reason ?? '(unrecorded)'}`;
    const cur = refusalCounts.get(key);
    if (cur) cur.n += 1;
    else refusalCounts.set(key, { n: 1, last: r.created_at });
  }
  const refusals = [...refusalCounts.entries()]
    .map(([key, v]) => {
      const [action, outcome, reason] = key.split('|');
      return { action, outcome, reason, ...v };
    })
    .sort((a, b) => b.n - a.n);

  return (
    <div>
      <p className={s.metricHint}>
        {visits} visit{visits === 1 ? '' : 's'} · {clicks.length} clicks ·{' '}
        {visits > 0 ? Math.round((100 * phones) / visits) : 0}% on a phone. A visit is one browser
        tab; nothing here identifies anyone.
      </p>

      {visits === 0 ? (
        <div className={s.empty}>
          Nothing recorded for this page yet. The beacon sends when a tab is hidden or
          closed, so the first numbers appear after real visits end, not while you are
          looking at the page yourself.
        </div>
      ) : (
        <>
          {(LANDING_FLOW_PATHS as readonly string[]).includes(path) && (
            <>
              <div className={s.sectionLabel}>How far through the job people got</div>
              {stepVisits.size === 0 ? (
                <div className={s.empty}>
                  No milestones yet. They are recorded from visits that started after this
                  was added; the first rows appear once those visits end.
                </div>
              ) : (
                <AdminTable head={['Milestone', 'Visits', 'Of all visits', 'Of the step before', 'Median time in']}>
                  {MILESTONES.map((m) => {
                    const cur = milestone(m.key);
                    const prev = m.after ? milestone(m.after).visits : 0;
                    return (
                      <tr key={m.key}>
                        <td>{m.label}</td>
                        <td>{cur.visits}</td>
                        <td>{allVisits > 0 ? `${Math.round((100 * cur.visits) / allVisits)}%` : '—'}</td>
                        <td>{prev > 0 ? `${Math.round((100 * cur.visits) / prev)}%` : '—'}</td>
                        <td>{fmtSecs(cur.seconds)}</td>
                      </tr>
                    );
                  })}
                  {ERRORS.map((m) => {
                    const cur = milestone(m.key);
                    return cur.visits === 0 ? null : (
                      <tr key={m.key}>
                        <td style={{ color: '#a02a2a' }}>{m.label}</td>
                        <td>{cur.visits}</td>
                        <td>{allVisits > 0 ? `${Math.round((100 * cur.visits) / allVisits)}%` : '—'}</td>
                        <td>—</td>
                        <td>{fmtSecs(cur.seconds)}</td>
                      </tr>
                    );
                  })}
                </AdminTable>
              )}

              {routes.some((r) => r.submitted > 0) && (
                <>
                  <div className={s.sectionLabel}>Who finished, by how step 1 was done</div>
                  <AdminTable stack="figures" head={['Step 1', 'Submitted step 1', 'Started contact details', 'Sent the job', 'Finished']}>
                    {routes.map((r) => (
                      <tr key={r.route}>
                        <td>{ROUTE_LABEL[r.route]}</td>
                        <td>{r.submitted}</td>
                        <td>{r.contact}</td>
                        <td>{r.sent}</td>
                        <td>{r.submitted > 0 ? `${Math.round((100 * r.sent) / r.submitted)}%` : '—'}</td>
                      </tr>
                    ))}
                  </AdminTable>
                </>
              )}

              <div className={s.sectionLabel}>Why those errors happened</div>
              {refusals.length === 0 ? (
                <div className={s.empty}>
                  Nothing refused yet. Every error either step can show is recorded with
                  its reason as it is returned, so an error row above is never again the
                  only trace of one.
                </div>
              ) : (
                <AdminTable stack="fields" head={['Step', 'Reason', 'Times', 'Most recent']}>
                  {refusals.map((r) => (
                    <tr key={`${r.action}-${r.outcome}-${r.reason}`}>
                      <td>{r.action === 'parse' ? 'Step 1' : 'Step 2'}</td>
                      <td style={{ color: r.outcome === 'fallback' ? '#8a6d1f' : '#a02a2a' }}>
                        <code>{r.reason}</code>
                        {r.outcome === 'fallback' && ' · let through'}
                      </td>
                      <td>{r.n}</td>
                      <td>
                        {new Date(r.last).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </td>
                    </tr>
                  ))}
                </AdminTable>
              )}
            </>
          )}

          <div className={s.sectionLabel}>How far down people got</div>
          <AdminTable head={['Reached', 'Visits', 'Share', '']}>
            {bands.map((b) => {
              const share = visits > 0 ? (100 * b.reached) / visits : 0;
              return (
                <tr key={b.mark}>
                  <td>{b.mark}% down the page</td>
                  <td>{b.reached}</td>
                  <td>{share.toFixed(0)}%</td>
                  <td style={{ width: '45%' }}>
                    <span
                      style={{
                        display: 'block',
                        height: 8,
                        width: `${share}%`,
                        background: 'var(--fill-green-deep)',
                        minWidth: share > 0 ? 2 : 0,
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </AdminTable>

          <div className={s.sectionLabel}>Most clicked</div>
          {topLabels.length === 0 ? (
            <div className={s.empty}>No clicks recorded yet.</div>
          ) : (
            <AdminTable head={['What was clicked', 'Clicks', 'Per visit']}>
              {topLabels.map(([label, n]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{n}</td>
                  <td>{(n / visits).toFixed(2)}</td>
                </tr>
              ))}
            </AdminTable>
          )}

          <div className={s.sectionLabel}>Click heat, over the live page</div>
          <p className={s.sub} style={{ marginTop: -8 }}>
            The page as it is now, not a screenshot. So if the layout has changed since
            these clicks, they sit where the old layout put them.
          </p>
          <p className={s.metricHint} style={{ marginBottom: 8 }}>
            {desktopClicks.length} desktop click{desktopClicks.length === 1 ? '' : 's'} shown.
            {phoneClicks > 0
              ? ` ${phoneClicks} from narrow screens are left out: they were made on a different layout, so they'd land in the wrong place here.`
              : ''}
          </p>
          {/* Wider than a phone: it scrolls in its own box. */}
          <div style={{ overflowX: 'auto' }}>
            <HeatOverlay
            path={path}
            points={desktopClicks.map((c) => ({ x: c.x_pct, y: c.y_pct }))}
            />
          </div>
        </>
      )}
    </div>
  );
}
