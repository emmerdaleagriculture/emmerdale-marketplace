import Link from 'next/link';
import type { GscRow } from '@/lib/gsc';
import { fetchGa4PageMetrics, isGa4Configured, listGa4Properties, configuredGa4PropertyId } from '@/lib/ga4';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';
import { fmtNumber, fmtPct, fmtPosition, fmtSeconds, Moved, pathOf } from './format';

const TOP = 100;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Every page Google showed, and every page visited however people arrived. */
export async function PageSections({
  rows,
  prev,
  startDate,
  endDate,
  days,
}: {
  rows: GscRow[] | null;
  prev: GscRow[] | null;
  startDate: string;
  endDate: string;
  days: number;
}) {
  let ga4: Awaited<ReturnType<typeof fetchGa4PageMetrics>> = new Map();
  let ga4Err: string | null = null;
  if (isGa4Configured()) {
    try {
      ga4 = await fetchGa4PageMetrics(startDate, endDate);
    } catch (err) {
      ga4Err = messageOf(err);
    }
  }
  const hasGa4 = ga4.size > 0;
  const before = new Map((prev ?? []).map((r) => [r.keys?.[0] ?? '', r.position]));
  const sorted = [...(rows ?? [])].sort((a, b) => b.clicks - a.clicks);
  const visited = [...ga4.entries()].sort((a, b) => b[1].sessions - a[1].sessions);

  return (
    <>
      <Section
        id="pages"
        title="All pages"
        figure={rows ? `${fmtNumber(sorted.length)} shown by Google` : 'could not be read'}
        warn={!rows}
      >
        <p className={s.metricHint}>
          By clicks from Google. Moved is places against the {days} days before; a minus is an improvement.
          {hasGa4 && ' Visits, engaged and time are from Google Analytics and count every visit.'}
        </p>
        <AdminTable
          stack="figures"
          head={['Page', 'Clicks', 'Shown', 'Rate', 'Position', 'Moved', ...(hasGa4 ? ['Visits', 'Engaged', 'Average time'] : [])]}
        >
          {sorted.map((r) => {
            const url = r.keys?.[0] ?? '';
            const was = before.get(url);
            const g = ga4.get(pathOf(url));
            return (
              <tr key={url}>
                <td><a href={url} target="_blank" rel="noopener">{pathOf(url)}</a></td>
                <td>{fmtNumber(r.clicks)}</td>
                <td>{fmtNumber(r.impressions)}</td>
                <td>{fmtPct(r.ctr)}</td>
                <td>{fmtPosition(r.position)}</td>
                <td><Moved by={was === undefined ? null : r.position - was} /></td>
                {hasGa4 && (
                  <>
                    <td>{g ? fmtNumber(g.sessions) : '—'}</td>
                    <td>{g ? fmtNumber(g.engagedSessions) : '—'}</td>
                    <td>{g ? fmtSeconds(g.avgSessionDuration) : '—'}</td>
                  </>
                )}
              </tr>
            );
          })}
        </AdminTable>
      </Section>

      {hasGa4 ? (
        <Section id="visits" title="All visits, by page" figure={`${fmtNumber(ga4.size)} pages visited`}>
          <p className={s.metricHint}>
            From Google Analytics, {startDate} → {endDate}. Every visit, not only those from search.
            {ga4.size > TOP && ` The ${TOP} most visited.`}
          </p>
          <AdminTable stack="figures" head={['Page', 'Visits', 'Engaged', 'Average time']}>
            {visited.slice(0, TOP).map(([path, g]) => (
              <tr key={path}>
                <td>{path}</td>
                <td>{fmtNumber(g.sessions)}</td>
                <td>{fmtNumber(g.engagedSessions)}</td>
                <td>{fmtSeconds(g.avgSessionDuration)}</td>
              </tr>
            ))}
          </AdminTable>
        </Section>
      ) : (
        <Ga4Setup error={ga4Err} startDate={startDate} endDate={endDate} />
      )}
    </>
  );
}

/** Analytics gave us nothing: say why, and list the properties we could be pointed at. */
async function Ga4Setup({ error, startDate, endDate }: { error: string | null; startDate: string; endDate: string }) {
  const configured = isGa4Configured();
  const current = configuredGa4PropertyId();
  let properties: Awaited<ReturnType<typeof listGa4Properties>> = [];
  let listErr: string | null = null;
  try {
    properties = await listGa4Properties();
  } catch (err) {
    listErr = messageOf(err);
  }
  const problem = `${error ?? ''} ${listErr ?? ''}`;

  return (
    <Section
      id="visits"
      title="All visits, by page"
      figure={error ? 'Analytics could not be read' : configured ? 'Analytics has no data' : 'Analytics is not set up'}
      warn
    >
      {error && <p className={s.blocked}>{error}</p>}
      {configured ? (
        <p className={s.sub}>
          {error ? 'The property may be wrong, or this account may not have access to it.' : `Nothing was recorded for ${startDate} → ${endDate}.`}{' '}
          <code>GA4_PROPERTY_ID</code> is <code>{current || '(empty)'}</code>. It should be the property behind the{' '}
          <code>G-</code> tag on the site.
        </p>
      ) : (
        <p className={s.sub}>
          Set <code>GA4_PROPERTY_ID</code> (the numeric id from GA4 → Admin → Property settings) in the environment, then
          redeploy.
        </p>
      )}
      {/(has not been used|SERVICE_DISABLED|is disabled|not been used in project|accessNotConfigured)/i.test(problem) && (
        <p className={s.sub}>
          Turn on the Google Analytics Admin API and Data API in the Google Cloud project (APIs &amp; Services → Library), then
          reload.
        </p>
      )}
      {/insufficient.*scope|ACCESS_TOKEN_SCOPE|invalid_scope/i.test(problem) && (
        <p className={s.sub}>
          The connection doesn&rsquo;t include Analytics: <Link href="/admin/seo/auth/connect" prefetch={false}>re-connect to Google</Link> and grant
          it.
        </p>
      )}
      {properties.length > 0 ? (
        <>
          <p className={s.metricHint}>Properties this account can see:</p>
          <ul>
            {properties.map((p) => (
              <li key={p.id}>
                <code>{p.id}</code> · {p.name}
                {p.account ? ` (${p.account})` : ''}
                {p.id === current ? ' ← in use' : ''}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={s.metricHint}>
          {listErr
            ? `Properties could not be listed: ${listErr}`
            : 'This Google account can see no Analytics properties. Add it as a Viewer in GA4 → Admin → Property Access.'}
        </p>
      )}
    </Section>
  );
}
