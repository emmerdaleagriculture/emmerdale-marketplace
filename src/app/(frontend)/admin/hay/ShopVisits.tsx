import { createServiceRoleClient } from '@/lib/supabase/server';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { HAY_SHOP_PATHS } from '@/lib/landingPaths';
import { currentForage, forageLabel } from '@/lib/hay/catalog';
import h from '@/components/hay/hay.module.css';

const DAYS = 30;

type Row = { session_key: string; label: string | null; country: string | null; created_at: string };

/**
 * How far shop visits got, from the page beacon's milestones (PageTracker on
 * /hay-bales/buy and its checkout page). Visits, not events: each count is
 * distinct tab sessions that reached that step at least once.
 *
 * UK visits only. A country the beacon could not read (local, unknown) is
 * kept; one it read as abroad is not — those are overwhelmingly crawlers, and
 * the shop sells to UK postcodes only.
 */
export async function ShopVisits({ paidOrders }: { paidOrders: number }) {
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const admin = createServiceRoleClient();
  let rows: Row[] = [];
  try {
    rows = await fetchAll<Row>((from, to) =>
      admin
        .from('page_events')
        .select('session_key, label, country, created_at')
        .in('path', [...HAY_SHOP_PATHS])
        .eq('kind', 'step')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
  } catch (err) {
    console.error('[admin/hay] page_events read failed:', err);
  }
  const uk = rows.filter((r) => !r.country || r.country === 'GB');

  const reached = (test: (label: string) => boolean) =>
    new Set(uk.filter((r) => r.label && test(r.label)).map((r) => r.session_key)).size;

  const funnel: [string, number][] = [
    ['Searched', reached((l) => l === 'search:offers' || l === 'search:none')],
    ['Found something to buy', reached((l) => l === 'search:offers')],
    ['…only in another bale size', reached((l) => l === 'search:other_sizes_only')],
    ['…only as a substitute (haylage for hay)', reached((l) => l === 'search:substitute_only')],
    ['Offered a mix of suppliers', reached((l) => l === 'search:split')],
    ['Found nothing', reached((l) => l === 'search:none')],
    ['Bad postcode', reached((l) => l === 'search:bad_postcode')],
    ['Opened checkout', reached((l) => l === 'checkout:delivery' || l === 'checkout:collect')],
    ['Sent to card payment', reached((l) => l === 'checkout:to_stripe')],
  ];

  // "asked TD3 hay small 40 = 0": what was searched for, newest first.
  const asked = uk
    .filter((r) => r.label?.startsWith('asked '))
    .map((r) => {
      const m = /^asked (\S+) (\S+) (\S+) (\d+) = (\d+)$/.exec(r.label!);
      return m && { at: r.created_at, district: m[1], forage: currentForage(m[2]), size: m[3], bales: Number(m[4]), offers: Number(m[5]) };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const when = (iso: string) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

  return (
    <section>
      <h2>Shop visits (last {DAYS} days)</h2>
      <p className={h.small}>
        UK visits that reached each step at least once. Recorded from 23 Dec 2026; earlier visits were not tracked.
      </p>
      <table className={h.table}>
        <tbody>
          {funnel.map(([label, n]) => (
            <tr key={label}>
              <td>{label}</td>
              <td>{n}</td>
            </tr>
          ))}
          <tr>
            <td>Paid (all time, from orders)</td>
            <td>{paidOrders}</td>
          </tr>
        </tbody>
      </table>

      {asked.length > 0 && (
        <>
          <h3 style={{ marginTop: 20 }}>What people searched for</h3>
          <table className={h.table}>
            <thead>
              <tr>
                <th>When</th>
                <th>District</th>
                <th>Wanted</th>
                <th>Ways to buy</th>
              </tr>
            </thead>
            <tbody>
              {asked.slice(0, 50).map((a, i) => (
                <tr key={i}>
                  <td>{when(a.at)}</td>
                  <td>{a.district}</td>
                  <td>
                    {a.bales} {a.size.replace('_', ' ')} {forageLabel(a.forage).toLowerCase()}
                  </td>
                  <td>{a.offers === 0 ? <strong>None</strong> : a.offers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
