import { formatGBP } from '@/lib/sealedQuotes/money';
import s from '../admin.module.css';
import { AdminTable } from '../ui';
import { Section } from '../Section';
import { refreshAbTestsAction } from './actions';
import {
  bookingRatePValue,
  emptyArm,
  getMarkupTest,
  type MarkupArm,
} from './abTests';

const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('en-GB'));
const gbp = (pence: number | null | undefined) => (pence == null ? '—' : formatGBP(pence));
const pct = (num: number, den: number) => (den > 0 ? `${Math.round((100 * num) / den)}%` : '—');

/** The commission split test, read through a one-hour cache (abTests.ts). */
export async function CommissionTest() {
  const [markupR] = await Promise.allSettled([getMarkupTest()]);
  const failures = [markupR]
    .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
  const mt = markupR.status === 'fulfilled' ? markupR.value.data : null;
  // The oldest reading on the page is the one worth stating.
  const ats = [markupR].flatMap((r) => (r.status === 'fulfilled' ? [r.value.at] : [])).sort();
  const asOf = ats.length
    ? new Date(ats[0]).toLocaleString('en-GB', {
        timeZone: 'Europe/London',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <Section
      id="commission"
      title="Commission test"
      figure={failures.length ? 'could not be read' : !mt || !(mt.enabled || mt.arms.a || mt.arms.b) ? 'no test running' : mt.enabled ? 'running' : 'paused'}
      warn={failures.length > 0}
    >
      <form action={refreshAbTestsAction}>
        <p className={s.sub}>
          {asOf ? `Figures as of ${asOf}, kept for an hour. ` : ''}
          <button
            type="submit"
            style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
          >
            Refresh now
          </button>
        </p>
      </form>
      {failures.map((f) => (
        <div key={f} className={s.empty}>Could not load a test: {f}.</div>
      ))}
      {mt && !(mt.enabled || mt.arms.a || mt.arms.b) && <div className={s.empty}>No tests running.</div>}

      {/* ── Commission split test ────────────────────────────────────── */}
      {mt && (mt.enabled || mt.arms.a || mt.arms.b) && (() => {
        const a = mt.arms.a ?? (mt.rates.a != null ? emptyArm(mt.rates.a) : undefined);
        const b = mt.arms.b ?? (mt.rates.b != null ? emptyArm(mt.rates.b) : undefined);
        const arms = [a, b].filter((x): x is MarkupArm => Boolean(x));
        const rate = (x: MarkupArm) => pct(x.booked, x.priced);
        const pv = a && b ? bookingRatePValue(a, b) : null;
        const row = (label: string, f: (x: MarkupArm) => React.ReactNode) => (
          <tr key={label}>
            <td>{label}</td>
            {arms.map((x) => <td key={x.rate}>{f(x)}</td>)}
          </tr>
        );
        return (
          <>
            <div className={s.sectionLabel}>
              Commission split test{mt.enabled ? '' : ' (paused)'}
              {mt.since ? ` · since ${new Date(mt.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}
            </div>
            <p className={s.sub}>
              Each job is put in an arm when its first price is published, and every price on it carries that rate.
              Extra work and repeats inherit the parent job&rsquo;s arm. Jobs priced before the test stay at 10% and are not counted.
              {pv != null
                ? ` On booking rate, the chance the arms are really the same is ${pv < 0.001 ? 'under 0.1%' : `${Math.round(pv * 100)}%`}${pv < 0.05 ? ', a difference you can act on' : ', not enough to call yet'}.`
                : ' A reading on booking rate needs at least five priced jobs in each arm.'}
              {Object.keys(mt.passes_30d ?? {}).length > 0 && (
                <>
                  {' '}Prices passed on in 30 days, all jobs:{' '}
                  {Object.entries(mt.passes_30d)
                    .sort((x, y) => y[1] - x[1])
                    .map(([r, c]) => `${c} ${r.replace(/_/g, ' ')}`)
                    .join(', ')}
                  .
                </>
              )}
            </p>
            <AdminTable head={['', ...arms.map((x) => `${Math.round(x.rate * 100)}% commission`)]}>
              {row('Jobs in the arm', (x) => n(x.jobs))}
              {row('Priced', (x) => `${n(x.priced)} (${n(x.prices)} prices)`)}
              {row('Passed on', (x) => (x.prices ? `${n(x.passes)} of ${n(x.prices)} prices (${n(x.passes_price)} as too expensive)` : '0'))}
              {row('Booked', (x) => (x.priced ? `${n(x.booked)} (${rate(x)} of priced)` : '0'))}
              {row('Completed', (x) => n(x.completed))}
              {row('Cancelled / lapsed', (x) => `${n(x.cancelled)} / ${n(x.lapsed)}`)}
              {row('Average booked price (customer)', (x) => gbp(x.avg_client_pence))}
              {row('Average booked price (contractor)', (x) => gbp(x.avg_contractor_pence))}
              {row('Our margin on bookings', (x) => gbp(x.margin_pence))}
              {row('Median days from first price to booking', (x) => (x.median_days_to_book == null ? '—' : `${x.median_days_to_book}`))}
            </AdminTable>
          </>
        );
      })()}
    </Section>
  );
}
