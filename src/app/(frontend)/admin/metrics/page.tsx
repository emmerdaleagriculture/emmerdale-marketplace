import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { formatGBP } from '@/lib/sealedQuotes/money';
import s from '../admin.module.css';
import { AdminTable, Tile, Tiles } from '../ui';
import { Fold, Pie, PieCard, type PieSlice } from '../Pie';
import { fetchAll } from '@/lib/supabase/fetchAll';
import { Section } from '../Section';
import { CommissionTest } from './CommissionTest';
import { MessagesSection } from './MessagesSection';
import { WaitingJobs, loadWaitingJobs } from './WaitingJobs';
import { TOKEN_PACK } from '@/lib/books/askTokens';
import { MEMBERSHIP_NAMES } from '@/lib/membership';

export const metadata: Metadata = { title: 'Overview · Admin' };
export const dynamic = 'force-dynamic';

/**
 * The dashboard for the model the site runs now.
 *
 * The previous one counted the old board — jobs posted, jobs open, contact
 * opens — none of which is how work moves any more. Everything here comes
 * from one round trip to admin_dashboard(): the funnel from a landing view to
 * a confirmed completion, what is stuck and needs a person, the money in
 * flight, both sides of the marketplace, and where in the country all of it
 * is happening.
 *
 * Reads top to bottom in the order an operator asks: what needs me, how is
 * the funnel, where is the money, who is on the platform, where are they.
 */

type Dashboard = {
  funnel: Record<string, number>;
  pipeline: Record<string, number>;
  attention: Record<string, number>;
  money: Record<string, number>;
  customers: Record<string, number>;
  contractors: Record<string, number | null>;
  response: Record<string, number | null>;
  counties: {
    id: number; name: string; region: string;
    jobs: number; jobs_30d: number; no_matches: number; paid_pence: number;
    contractors: number; customers: number;
  }[];
  unplaced_jobs: number;
  weekly: { week: string; jobs: number; paid: number }[];
  email: Record<string, number>;
  legacy: Record<string, number>;
  generated_at: string;
};

type PrioritySummary = {
  computed_on: string | null;
  standing: Record<string, number>;
  flags_30d: number;
  shadow: Record<string, number | null>;
  visits: Record<string, number>;
};

type AskSummary = {
  askers_30d: number;
  answered_30d: number;
  failed_30d: number;
  cost_usd_30d: number;
  answered_all: number;
  cost_usd_all: number;
  packs_30d: number;
  packs_all: number;
  free_left: number;
  kept_left: number;
};
type PremiumSummary = {
  paid: number;
  monthly: number;
  annual: number;
  /** Paying Open members (20261019120000), a subset of `paid`. */
  open: number;
  open_comped: number;
  reveals_30d: { reveals: number; jobs: number; members: number };
  past_due: number;
  cancelling: number;
  comped: number;
  new_30d: number;
  at_signup_30d: number;
  awaiting_approval: number;
  ended_30d: number;
  mrr_pence: number;
  windows_30d: { jobs: number; premium_priced: number; premium_booked: number };
  prices_30d: { prices: number; booked: number; margin_pence: number };
  members: {
    id: string;
    name: string;
    kind: 'monthly' | 'annual' | 'comped' | null;
    tier: 'premium' | 'open' | null;
    status: string;
    since: string | null;
    until: string | null;
    cancelling: boolean;
    offered_30d: number;
    revealed_30d: number;
    priced_30d: number;
    won_30d: number;
  }[];
};

type PassSummary = {
  passes: number;
  undone: number;
  prices: number;
  jobs_with_pass: number;
  reasons: Record<string, number>;
  revised: number;
  revised_booked: number;
  passed_then_booked_other: number;
  median_hours_to_pass: number | null;
  avg_passed_pence: number | null;
  avg_price_pence: number | null;
  all_passed_open: number;
  contractors: { id: string; business_name: string; passes: number; too_expensive: number; prices: number }[];
};

const PASS_REASON_LABEL: Record<string, string> = {
  too_expensive: 'More than they wanted to pay',
  too_far: 'Too far away',
  visit_first: 'Wanted a site visit first',
  terms: 'Price or note didn’t suit',
  other: 'Something else',
};

const PIPELINE_LABEL: Record<string, string> = {
  confirmed: 'Confirmed, not yet sent',
  distributed: 'Out to contractors',
  quotes_receiving: 'Prices coming in',
  accepted_awaiting_payment: 'Accepted, awaiting deposit',
  awarded: 'Deposit paid & awarded',
  contacted: 'Contractor in touch',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed_by_contractor: 'Awaiting customer confirmation',
  variation_pending: 'Variation pending',
};

const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('en-GB'));
const gbp = (pence: number | null | undefined) => (pence == null ? '—' : formatGBP(pence));
const pct = (num: number, den: number) => (den > 0 ? `${Math.round((100 * num) / den)}%` : '—');
const nz = (v: number | null | undefined) => Math.max(0, v ?? 0);

/** A null count could not be read: a dash, never a reassuring zero. */
function Attention({ count, label, href }: { count: number | null; label: string; href: string }) {
  const className = `${s.attentionItem} ${count === null || count > 0 ? s.attentionHot : ''}`;
  const inner = <><strong>{count ?? '—'}</strong> {label}{count === null ? ' (could not be read)' : ''}</>;
  // A plain anchor on this page, so the browser fires hashchange and the section opens.
  return href.startsWith('#') ? <a href={href} className={className}>{inner}</a> : <Link href={href} className={className}>{inner}</Link>;
}

export default async function AdminDashboard() {
  const admin = createServiceRoleClient();
  const [{ data, error }, invitations, waiting, reportsQ, priorityQ, passQ, premiumQ, askQ] = await Promise.all([
    admin.rpc('admin_dashboard'),
    // Every invitation of the last 30 days, for the response donut: the RPC
    // carries rates, not the split. Paged; the month is past 600 already.
    fetchAll((from, to) =>
      admin
        .from('job_invitations')
        .select('status, opened_at')
        .gte('sent_at', new Date(Date.now() - 30 * 86400 * 1000).toISOString())
        .order('sent_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    ).catch(() => [] as { status: string; opened_at: string | null }[]),
    loadWaitingJobs(),
    admin.from('feedback').select('id', { count: 'exact', head: true }).is('handled_at', null),
    // Priority Access in the shadows (20261001160000): one jsonb, like the
    // dashboard itself. Its absence must not take the page down.
    admin.rpc('admin_priority_summary').then((r) => r, () => ({ data: null })),
    // Prices passed on (20261002170000): why, and what happened next.
    admin.rpc('admin_pass_summary').then((r) => r, () => ({ data: null })),
    // Premium membership (20261003170000).
    admin.rpc('admin_premium_summary').then((r) => r, () => ({ data: null })),
    // Ask: questions, what they cost us, packs sold (20261124150000).
    admin.rpc('admin_ask_summary').then((r) => r, () => ({ data: null })),
  ]);
  const { unmatched, expiring, error: waitingError } = waiting;
  const openReports = reportsQ.error ? null : (reportsQ.count ?? 0);
  const ask = (askQ?.data ?? null) as AskSummary | null;
  const pm = (premiumQ?.data ?? null) as PremiumSummary | null;
  const pr = (priorityQ?.data ?? null) as PrioritySummary | null;
  const ps = (passQ?.data ?? null) as PassSummary | null;
  if (error || !data) {
    return (
      <div>
        <h1 className={s.h1}>Overview</h1>
        <div className={s.empty}>Could not load the dashboard: {error?.message ?? 'no data'}.</div>
      </div>
    );
  }
  const d = data as unknown as Dashboard;
  const { funnel: fu, money: mo, customers: cu, contractors: co, response: re, attention: at, email: em } = d;

  // The funnel as steps, each with its conversion from the one before. The
  // first step is page views, which the beacon only counts for humans.
  // Each step opens what it counts: views by source, or the jobs themselves.
  const steps: { key: string; label: string; href: string }[] = [
    { key: 'landing_views_30d', label: 'Landing views', href: '/admin/reporting' },
    { key: 'started_30d', label: 'Started a job', href: '/admin/submissions?filter=started' },
    { key: 'confirmed_30d', label: 'Sent it', href: '/admin/submissions?filter=sent' },
    { key: 'distributed_30d', label: 'Reached contractors', href: '/admin/submissions?filter=reached' },
    { key: 'priced_30d', label: 'Got a price', href: '/admin/submissions?filter=priced' },
    { key: 'paid_30d', label: 'Paid', href: '/admin/submissions?filter=paid' },
    { key: 'completed_30d', label: 'Completed', href: '/admin/submissions?filter=completed' },
  ];
  const top = fu[steps[0].key] || 0;

  const pipeline = Object.entries(d.pipeline).sort(
    (a, b) => Object.keys(PIPELINE_LABEL).indexOf(a[0]) - Object.keys(PIPELINE_LABEL).indexOf(b[0]),
  );

  const weeklyMax = Math.max(1, ...d.weekly.map((w) => w.jobs));

  const contractorSlices: PieSlice[] = [
    { label: 'Approved & vetted', value: nz(co.vetted) },
    { label: 'Approved, not vetted', value: nz(co.approved) - nz(co.vetted) },
    { label: 'Awaiting approval', value: nz(co.pending) },
    { label: 'Suspended', value: nz(co.suspended) },
    { label: 'Other', value: nz(co.total) - nz(co.approved) - nz(co.pending) - nz(co.suspended) },
  ];
  const inv = { priced: 0, declined: 0, opened: 0, unopened: 0, closed: 0 };
  for (const i of invitations) {
    if (i.status === 'priced') inv.priced += 1;
    else if (i.status === 'declined') inv.declined += 1;
    else if (i.status === 'viewed') inv.opened += 1;
    else if (i.status === 'sent') inv.unopened += 1;
    else inv.closed += 1;
  }
  const responseSlices: PieSlice[] = [
    { label: 'Priced', value: inv.priced },
    { label: 'Passed', value: inv.declined },
    { label: 'Opened, no answer', value: inv.opened },
    { label: 'Not opened', value: inv.unopened },
    { label: 'Job closed before they answered', value: inv.closed },
  ];
  const weeklyPaid = d.weekly.reduce((a, w) => a + nz(w.paid), 0);
  const weeklyJobs = d.weekly.reduce((a, w) => a + nz(w.jobs), 0);
  // Jobs by region, the biggest six named and the rest folded together so
  // the ring never needs a ninth colour.
  const byRegion = new Map<string, number>();
  for (const c of d.counties) byRegion.set(c.region, (byRegion.get(c.region) ?? 0) + nz(c.jobs));
  const regions = [...byRegion.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const regionSlices: PieSlice[] = [
    ...regions.slice(0, 6).map(([label, value]) => ({ label, value })),
    ...(regions.length > 6
      ? [{ label: 'Other regions', value: regions.slice(6).reduce((a, [, v]) => a + v, 0) }]
      : []),
  ];
  return (
    <div>
      <h1 className={s.h1}>Overview</h1>
      <p className={s.sub}>
        The sealed-price funnel, end to end. Last 30 days unless it says otherwise.
      </p>

      {/* ── Needs a person ────────────────────────────────────────────── */}
      <div className={s.sectionLabel}>Needs attention</div>
      <div className={s.attention}>
        <Attention count={at.invoices_to_pay} label="invoices to pay" href="/admin/money" />
        <Attention count={at.awaiting_customer_confirm} label="awaiting customer confirmation" href="/admin/submissions?filter=awaiting_confirm" />
        <Attention count={at.awaiting_payment} label="accepted, deposit not paid" href="/admin/submissions?filter=awaiting_payment" />
        <Attention count={at.no_quotes_48h} label="no price after 48h" href="/admin/submissions?filter=no_quotes_48h" />
        <Attention count={at.no_matches} label="no contractor covered it" href="/admin/submissions?filter=no_matches" />
        <Attention count={at.awaiting_invoice} label="finished, no invoice yet" href="/admin/money" />
        <Attention count={co.pending ?? 0} label="contractors awaiting approval" href="/admin/contractors" />
        <Attention count={em.failed} label="emails failed to send" href="/admin/errors#email" />
        <Attention count={waitingError ? null : unmatched.length} label="jobs need a service" href="#waiting" />
        <Attention count={waitingError ? null : expiring.length} label="jobs expiring within 24h" href="#waiting" />
        <Attention count={openReports} label="problem reports" href="/admin/feedback" />
      </div>

      {/* ── Funnel ────────────────────────────────────────────────────── */}
      <div className={s.sectionLabel}>Funnel, last 30 days</div>
      <div className={s.funnel}>
        {steps.map((st, i) => {
          const v = fu[st.key] || 0;
          const prev = i === 0 ? v : fu[steps[i - 1].key] || 0;
          return (
            <Link key={st.key} href={st.href} className={s.funnelStep}>
              <div className={s.funnelValue}>{n(v)}</div>
              <div className={s.funnelLabel}>{st.label}</div>
              <div className={s.funnelRate}>{i === 0 ? ' ' : `${pct(v, prev)} of previous`}</div>
              <div className={s.funnelBar}>
                <span style={{ width: top > 0 ? `${Math.max(2, (100 * v) / top)}%` : '0%' }} />
              </div>
            </Link>
          );
        })}
      </div>
      <Tiles>
        <Tile value={n(fu.confirmed_all)} label="Jobs sent, all time" />
        <Tile value={n(fu.paid_all)} label="Jobs booked, all time" hint={`deposit paid · ${pct(fu.paid_all, fu.confirmed_all)} of jobs sent`} />
        <Tile value={n(fu.completed_all)} label="Jobs completed, all time" />
        <Tile value={n(d.unplaced_jobs)} label="Jobs with no county" hint="Could not be routed" />
      </Tiles>

      {/* ── Trend ─────────────────────────────────────────────────────── */}
      <div className={s.sectionLabel}>Jobs per week, last 12 weeks</div>
      <div className={s.weeks}>
        {d.weekly.map((w) => {
          const date = new Date(w.week);
          return (
            <div key={w.week} className={s.week} title={`w/c ${date.toLocaleDateString('en-GB')}: ${w.jobs} sent, ${w.paid} paid`}>
              <span className={s.weekJobs} style={{ height: `${(100 * w.jobs) / weeklyMax}%` }} />
              <span className={s.weekPaid} style={{ height: `${(100 * w.paid) / weeklyMax}%` }} />
              <div className={s.weekLabel}>{date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>
            </div>
          );
        })}
      </div>
      <div className={s.legend}>
        <span style={{ ['--swatch' as string]: 'var(--jd-green-pale)' }}>Sent ({n(weeklyJobs)})</span>
        <span style={{ ['--swatch' as string]: 'var(--jd-green-dark)' }}>Paid ({n(weeklyPaid)})</span>
      </div>

      {/* ── Live pipeline ─────────────────────────────────────────────── */}
      <div className={s.sectionLabel}>In flight right now</div>
      {pipeline.length === 0 ? (
        <div className={s.empty}>Nothing in progress.</div>
      ) : (
        <Tiles>
          {pipeline.map(([status, count]) => (
            <Tile key={status} value={n(count)} label={PIPELINE_LABEL[status] ?? status} />
          ))}
      </Tiles>
      )}

      {/* ── Money ─────────────────────────────────────────────────────── */}
      {/* Taken, "Collected on live jobs" and "Balances outstanding" were the
          same three figures under the same labels as /admin/money. Only what
          that page does not carry stays here. */}
      <div className={s.sectionLabel}>Money</div>
      <Tiles>
        <Tile value={gbp(mo.gross_pence_30d)} label="Taken, 30 days" hint={`${gbp(nz(mo.gross_pence_30d) - nz(mo.margin_pence_30d))} of it the contractors’`} />
        <Tile value={gbp(mo.margin_pence_30d)} label="Our margin, 30 days" hint={`${gbp(mo.margin_pence_all)} all time`} />
        <Tile value={gbp(mo.payouts_owed_pence)} label="Payouts owed" hint="Complete, waiting on us" />
        <Tile value={gbp(mo.avg_job_pence)} label="Average job" />
        <Tile value={gbp(mo.refunded_pence_all)} label="Refunded, all time" />
      </Tiles>
      <p className={s.metricHint}>
        Taken, held and outstanding are on the <Link href="/admin/money">money page</Link>,
        with every payment behind them.
      </p>

      {/* ── Everything else, folded with its figure on the line ───────── */}
      <div className={s.sectionLabel}>More detail</div>
      <WaitingJobs unmatched={unmatched} expiring={expiring} error={waitingError} />

      <Section id="contractors" title="Contractors" figure={`${n(co.vetted)} vetted · ${n(co.new_30d)} joined in 30 days`}>
          <Tiles>
            <Tile value={n(co.vetted)} label="Approved & vetted" hint={`${n(co.approved)} approved · ${n(co.total)} registered`} />
            <Tile value={n(co.pending)} label="Awaiting approval" hint={co.suspended ? `${n(co.suspended)} suspended` : undefined} />
            <Tile value={n(co.new_30d)} label="Joined in 30 days" />
            <Tile value={`${n(co.priced_30d)} / ${n(co.invited_30d)}`} label="Priced / invited, 30 days" hint={`${n(co.won_30d)} won a job`} />
            <Tile value={co.rating_avg == null ? '—' : `${co.rating_avg} ★`} label="Average rating" hint={`${n(co.ratings)} ratings`} />
          </Tiles>
          <PieCard title="Registered contractors, by standing" slices={contractorSlices} centre="registered" />
      </Section>
      <Section id="customers" title="Customers" figure={`${n(cu.total)} accounts · ${n(cu.new_30d)} new in 30 days`}>
          <Tiles>
            <Tile value={n(cu.total)} label="Accounts" hint={`${n(cu.new_30d)} new in 30 days`} />
            <Tile value={n(cu.with_a_job)} label="With a job saved" />
            <Tile value={n(cu.repeat)} label="Booked more than once" />
            <Tile value={n(cu.schedules_active)} label="Repeat schedules running" />
            <Tile value={n(cu.unclaimed_jobs)} label="Jobs not on an account" hint="Customer has the link only" />
          </Tiles>
      </Section>

      {/* ── Response ──────────────────────────────────────────────────── */}
      <Section id="response" title="How contractors respond" figure={`${re.invite_to_first_price_median_hours == null ? '—' : `${re.invite_to_first_price_median_hours}h`} to the first price · ${n(re.prices_per_job)} prices a job`}>
      <Tiles>
        <Tile value={re.invite_to_first_price_median_hours == null ? '—' : `${re.invite_to_first_price_median_hours}h`} label="Invite → first price" hint="Median" />
        <Tile value={n(re.invites_per_job)} label="Contractors invited per job" />
        <Tile value={n(re.prices_per_job)} label="Prices per job" />
        <Tile value={re.decline_rate_pct == null ? '—' : `${re.decline_rate_pct}%`} label="Invitations declined" />
      </Tiles>
      <PieCard title="Invitations sent in the last 30 days, by outcome" slices={responseSlices} centre="invitations" empty="No invitations in the last 30 days." />
      </Section>

      {/* ── Passed prices ────────────────────────────────────────────── */}
      {ps && (
        <Section id="passed" title="Prices customers passed on" figure={`${pct(nz(ps.passes), nz(ps.prices))} of prices in 30 days`}>
          <p className={s.sub}>
            A customer passing on a price says why, in a word; the contractor is told the category and can send a
            revised price, which comes back to the customer as new. Passes close nothing and never count against a
            contractor&rsquo;s standing.
          </p>
          <Tiles>
            <Tile
              value={pct(nz(ps.passes), nz(ps.prices))}
              label="Prices passed on"
              hint={`${n(ps.passes)} of ${n(ps.prices)} prices, on ${n(ps.jobs_with_pass)} jobs · ${n(ps.undone)} taken back`}
            />
            <Tile
              value={nz(ps.passes) ? `${n(ps.revised)} · ${pct(nz(ps.revised), nz(ps.passes))}` : '—'}
              label="Followed by a revised price"
              hint={`${n(ps.revised_booked)} of those revisions were booked`}
            />
            <Tile
              value={n(ps.passed_then_booked_other)}
              label="Jobs where a pass preceded booking someone else"
              hint="the pass was a choice, not a drop-out"
            />
            <Tile
              value={n(ps.all_passed_open)}
              label="Open jobs with every price passed"
              hint="waiting for more, or about to withdraw"
              warn={nz(ps.all_passed_open) > 0}
            />
            <Tile
              value={ps.avg_passed_pence != null ? gbp(ps.avg_passed_pence) : '—'}
              label="Average passed price"
              hint={ps.avg_price_pence != null ? `average price overall ${gbp(ps.avg_price_pence)}` : undefined}
            />
            <Tile
              value={ps.median_hours_to_pass != null ? `${ps.median_hours_to_pass}h` : '—'}
              label="Price shown → passed"
              hint="median"
            />
          </Tiles>
          {Object.keys(ps.reasons ?? {}).length > 0 && (
            <AdminTable head={['Why', 'Passes', 'Share']}>
              {Object.entries(ps.reasons)
                .sort((x, y) => y[1] - x[1])
                .map(([r, c]) => (
                  <tr key={r}>
                    <td>{PASS_REASON_LABEL[r] ?? r}</td>
                    <td>{n(c)}</td>
                    <td>{pct(c, nz(ps.passes))}</td>
                  </tr>
                ))}
            </AdminTable>
          )}
          {ps.contractors.length > 0 && (
            <>
              <div className={s.sectionLabel}>Passed on most: two or more passes in 30 days</div>
              <AdminTable stack="figures" head={['Contractor', 'Passes', 'As too expensive', 'Prices sent', 'Pass rate']}>
                {ps.contractors.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/admin/contractors/${c.id}`}>{c.business_name}</Link>
                    </td>
                    <td>{n(c.passes)}</td>
                    <td>{n(c.too_expensive)}</td>
                    <td>{n(c.prices)}</td>
                    <td>{pct(c.passes, c.prices)}</td>
                  </tr>
                ))}
              </AdminTable>
            </>
          )}
        </Section>
      )}

      <Suspense fallback={<Section id="messages-loading" title="Messages between customers and contractors" figure="Loading…" />}>
        <MessagesSection />
      </Suspense>

      {/* ── Premium membership ───────────────────────────────────────── */}
      {pm && (
        <Section id="membership" title="Membership" figure={`${n(pm.paid + pm.comped)} members · ${gbp(pm.mrr_pence)} a month${pm.past_due ? ` · ${n(pm.past_due)} failed payment${pm.past_due === 1 ? '' : 's'}` : ''}`} warn={pm.past_due > 0}>
          <Tiles>
            <Tile
              value={n(pm.paid + pm.comped)}
              label="Members"
              hint={`${n(pm.monthly)} monthly · ${n(pm.annual)} yearly${pm.comped ? ` · ${n(pm.comped)} comped` : ''}`}
            />
            <Tile
              value={n((pm.open ?? 0) + (pm.open_comped ?? 0))}
              label="Premium members"
              hint={`${n(pm.open ?? 0)} paying${pm.open_comped ? ` · ${n(pm.open_comped)} comped` : ''} · see customer details on every job`}
            />
            <Tile
              value={n(pm.reveals_30d?.reveals ?? 0)}
              label="Customer details shown, 30 days"
              hint={`${n(pm.reveals_30d?.jobs ?? 0)} jobs · ${n(pm.reveals_30d?.members ?? 0)} Premium members`}
            />
            <Tile value={gbp(pm.mrr_pence)} label="Monthly recurring" hint="Yearly plans spread over 12 months" />
            <Tile
              value={n(pm.new_30d)}
              label="Signed up, 30 days"
              hint={`${n(pm.at_signup_30d)} when applying · ${n(pm.ended_30d)} ended${pm.cancelling ? ` · ${n(pm.cancelling)} cancelling` : ''}`}
            />
            <Tile
              value={n(pm.windows_30d.jobs)}
              label="Jobs held for members, 30 days"
              hint={`${n(pm.windows_30d.premium_priced)} priced by a member · ${n(pm.windows_30d.premium_booked)} booked`}
            />
            <Tile
              value={`${n(pm.prices_30d.booked)} / ${n(pm.prices_30d.prices)}`}
              label="Pro prices booked, 30 days"
              hint={`${gbp(pm.prices_30d.margin_pence)} our margin at 5%`}
            />
          </Tiles>
          {pm.awaiting_approval > 0 && (
            <p className={s.sub}>
              {n(pm.awaiting_approval)} paid at sign-up and {pm.awaiting_approval === 1 ? 'is' : 'are'} waiting for
              approval. <Link href="/admin/contractors">Review applications</Link>. Rejecting one refunds them
              automatically.
            </p>
          )}
          {pm.past_due > 0 && (
            <p className={s.sub}>
              {n(pm.past_due)} member{pm.past_due === 1 ? '' : 's'} with a failed payment. Stripe is retrying;
              they keep their membership for 3 days past the period end.
            </p>
          )}
          {pm.members.length > 0 ? (
            <AdminTable stack="figures" head={['Member', 'Plan', 'Since', 'Renews / ends', 'Offered first, 30d', 'Details seen, 30d', 'Priced, 30d', 'Won, 30d']}>
              {pm.members.map((m) => (
                <tr key={m.id}>
                  <td>
                    <Link href={`/admin/contractors/${m.id}`}>{m.name}</Link>
                  </td>
                  <td>
                    {m.tier ? `${MEMBERSHIP_NAMES[m.tier]} · ` : ''}
                    {m.kind === 'annual' ? 'Yearly' : m.kind === 'comped' ? 'Comped' : 'Monthly'}
                    {m.status === 'past_due' ? ' · payment failed' : ''}
                  </td>
                  <td>{m.since ? new Date(m.since).toLocaleDateString('en-GB') : '—'}</td>
                  <td>
                    {m.until ? new Date(m.until).toLocaleDateString('en-GB') : '—'}
                    {m.cancelling ? ' (cancelling)' : ''}
                  </td>
                  <td>{n(m.offered_30d)}</td>
                  <td>{m.tier === 'open' ? n(m.revealed_30d ?? 0) : '—'}</td>
                  <td>{n(m.priced_30d)}</td>
                  <td>{n(m.won_30d)}</td>
                </tr>
              ))}
            </AdminTable>
          ) : (
            <p className={s.sub}>No members yet.</p>
          )}
        </Section>
      )}

      {/* ── Ask: questions, AI cost, packs ───────────────────────────── */}
      {ask && (ask.answered_all > 0 || ask.packs_all > 0) && (
        <Section id="ask" title="Ask" figure={`${n(ask.answered_30d)} questions in 30 days`}>
          <Tiles>
            <Tile
              value={n(ask.answered_30d)}
              label="Questions answered, 30 days"
              hint={`${n(ask.askers_30d)} member${ask.askers_30d === 1 ? '' : 's'} asking${ask.failed_30d ? ` · ${n(ask.failed_30d)} failed and refunded` : ''}`}
            />
            <Tile
              value={`$${Number(ask.cost_usd_30d).toFixed(2)}`}
              label="AI cost, 30 days"
              hint={
                ask.answered_30d
                  ? `$${(Number(ask.cost_usd_30d) / ask.answered_30d).toFixed(3)} a question · $${Number(ask.cost_usd_all).toFixed(2)} all time`
                  : 'No questions yet'
              }
            />
            <Tile
              value={gbp(ask.packs_30d * TOKEN_PACK.pence)}
              label="Token packs sold, 30 days"
              hint={`${n(ask.packs_30d)} pack${ask.packs_30d === 1 ? '' : 's'} · ${n(ask.packs_all)} all time`}
            />
            <Tile value={n(ask.free_left + ask.kept_left)} label="Tokens unspent" hint={`${n(ask.free_left)} free · ${n(ask.kept_left)} bought or given`} />
          </Tiles>
        </Section>
      )}

      <Suspense fallback={<Section id="commission-loading" title="Commission test" figure="Loading…" />}>
        <CommissionTest />
      </Suspense>

      {/* ── Priority Access, in the shadows ──────────────────────────── */}
      {pr && (
        <Section id="priority" title="Priority Access (shadow run)" figure={`${n(pr.standing.priority)} priority · ${n(pr.standing.responsive)} responsive · ${n(pr.standing.standard)} standard`}>
          <p className={s.metricHint}><Link href="/admin/priority">The full picture →</Link></p>
          <Tiles>
            <Tile
              value={`${n(pr.standing.priority)} / ${n(pr.standing.responsive)} / ${n(pr.standing.standard)}`}
              label="Priority / Responsive / Standard"
              hint={pr.computed_on ? `standing as of ${pr.computed_on}` : 'not computed yet'}
            />
            <Tile value={n(pr.standing.watch)} label="On watch" hint={`contact without bookings · ${n(pr.standing.contacting)} contractors in contact`} warn={nz(pr.standing.watch) > 0} />
            <Tile value={n(pr.standing.unclean)} label="Standing lost" hint={`${n(pr.flags_30d)} refused messages or notes in 30 days`} warn={nz(pr.standing.unclean) > 0} />
            <Tile
              value={pct(nz(pr.shadow.with_priority), nz(pr.shadow.jobs))}
              label="Jobs with a Priority contractor in range"
              hint={`${n(pr.shadow.jobs)} jobs in 30 days · ${pct(nz(pr.shadow.with_any), nz(pr.shadow.jobs))} with Priority or Responsive`}
            />
            <Tile
              value={pct(nz(pr.shadow.held_back), nz(pr.shadow.priced))}
              label="First prices the window would hold back"
              hint={pr.shadow.avg_delay_h != null ? `by ${pr.shadow.avg_delay_h}h on average · ${pct(nz(pr.shadow.standard_only), nz(pr.shadow.priced))} priced by Standard only` : undefined}
              warn={nz(pr.shadow.held_back) > nz(pr.shadow.priced) / 2}
            />
            <Tile
              value={nz(pr.shadow.booked) ? `${n(pr.shadow.booked_from_tier)} of ${n(pr.shadow.booked)}` : '—'}
              label="Bookings from Priority or Responsive"
              hint={`${pct(nz(pr.shadow.first_from_tier), nz(pr.shadow.priced))} of first prices came from them`}
            />
            <Tile
              value={`${n(pr.visits.agreed)} / ${n(pr.visits.proposed)}`}
              label="Site visits agreed / suggested, 30 days"
              hint={`${n(pr.visits.upcoming)} upcoming · ${n(pr.visits.held)} took place · ${n(pr.visits.declined)} declined · ${n(pr.visits.called_off)} called off`}
            />
            <Tile
              value={nz(pr.visits.held) ? `${n(pr.visits.held_then_booked)} of ${n(pr.visits.held)}` : '—'}
              label="Visits that became a booking"
              hint="took place, then booked with that contractor"
            />
          </Tiles>
        </Section>
      )}

      {/* ── Locations ─────────────────────────────────────────────────── */}
      <Section id="counties" title="Where the work is" figure={`${d.counties.filter((c) => c.jobs > 0).length} counties have had a job`}>
      {/* The choropleth moved to /admin/coverage, which now draws all three
          views. This page linked to a third map on the contractors page and
          called it "coverage map" — a fourth name for the same idea. The
          table stays: it is the only place these columns appear. */}
      <div className={s.mapCard}>
        <div className={s.mapHead}>
          <span className={s.mapTitle}>Jobs by county</span>
          <span className={s.mapStat}>
            {d.counties.filter((c) => c.jobs > 0).length} counties have had a job ·{' '}
            {d.counties.filter((c) => c.contractors > 0).length} have a vetted contractor ·{' '}
            <Link href="/admin/coverage?view=jobs">on the map</Link>
          </span>
        </div>
        <Pie slices={regionSlices} centre="jobs, by region" empty="No jobs yet." />
        {/* The table folds: it is 25 rows and the donut above says the shape. */}
        <Fold summary={`${d.counties.length > 25 ? 'Top 25 counties' : `All ${d.counties.length} counties`}, in a table`}>
        <div className={s.mapRow}>
          <div>
            <AdminTable stack="figures" head={['County', 'Jobs', '30d', 'Customers', 'Contractors', 'Unmatched', 'Taken']}>
              {d.counties.slice(0, 25).map((c) => {
                // Demand with nobody to send it to is the row to act on.
                const gap = c.jobs > 0 && c.contractors === 0;
                return (
                  <tr key={c.id} className={gap ? s.gapRow : undefined}>
                    <td>{c.name}<span className={s.metricHint}> {c.region}</span></td>
                    <td>{n(c.jobs)}</td>
                    <td>{n(c.jobs_30d)}</td>
                    <td>{n(c.customers)}</td>
                    <td>{n(c.contractors)}</td>
                    <td>{c.no_matches > 0 ? n(c.no_matches) : '—'}</td>
                    <td>{c.paid_pence > 0 ? gbp(c.paid_pence) : '—'}</td>
                  </tr>
                );
              })}
            </AdminTable>
            {/* The caption sits outside the scroll box, so it stays put
                while the table scrolls sideways. */}
            {d.counties.length > 25 && (
              <div className={s.metricHint}>Top 25 by jobs, then by contractors. {d.counties.length} counties have either.</div>
            )}
          </div>
        </div>
        </Fold>
      </div>
      </Section>

      {/* ── Legacy ────────────────────────────────────────────────────── */}
      <Section id="old-board" title="The old board" figure={`${n(d.legacy.board_jobs_open)} still open`}>
      <div className={s.empty}>
        {n(d.legacy.board_jobs_open)} open of {n(d.legacy.board_jobs_total)} ever posted. Being retired:{' '}
        <Link href="/admin/jobs">see them</Link>.
      </div>
      </Section>

      <p className={s.metricHint} style={{ marginTop: 24 }}>
        Generated {new Date(d.generated_at).toLocaleString('en-GB')}.
      </p>
    </div>
  );
}
