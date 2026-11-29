import type { Metadata } from 'next';
import { tokenBalance } from '@/lib/books/askTokens.server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import {
  coverWholeCountry,
  sendContractorWarning,
  setContractorStatus,
  setPremiumComp,
  giveAskTokens,
  setPaidOnly, setServicesOnly,
} from '../actions';
import { warningDraft } from '@/lib/sealedQuotes/contractorWarning';
import { formatDateTime } from '@/lib/time';
import { AdminTable } from '../../ui';
import { DeleteContractorButton } from '../DeleteContractorButton';
import s from '../../admin.module.css';
import { StatusPill } from '../../ui';

export const metadata: Metadata = { title: 'Contractor · Admin' };

export default async function ContractorDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { blocked, warn, warned } = await searchParams;
  const warnJobId = typeof warn === 'string' && /^[0-9a-f-]{36}$/i.test(warn) ? warn : null;
  const admin = createServiceRoleClient();

  const { data: c } = await admin.from('contractors').select('*').eq('id', id).maybeSingle();
  if (!c) notFound();

  const [{ data: ccRows }, { count: countyTotal }, { data: serviceRows }] = await Promise.all([
    admin.from('contractor_counties').select('counties(name, region)').eq('contractor_id', id),
    admin.from('counties').select('id', { count: 'exact', head: true }),
    admin.from('services').select('id, name').in('id', c.services ?? []).order('name'),
  ]);

  const [{ data: sub }, { data: isPremium }, { data: tierRes }, { count: revealCount }] = await Promise.all([
    admin
      .from('subscriptions')
      .select('status, plan, tier, current_period_end, cancel_at_period_end, stripe_customer_id')
      .eq('contractor_id', id)
      .maybeSingle(),
    admin.rpc('contractor_is_premium', { p_contractor_id: id }),
    admin.rpc('contractor_tier', { p_contractor_id: id }),
    // Jobs whose customer details this contractor has been shown as an Open
    // member — the answer to "who has my number?".
    admin
      .from('job_invitations')
      .select('id', { count: 'exact', head: true })
      .eq('contractor_id', id)
      .not('contact_revealed_at', 'is', null),
  ]);
  const tier = tierRes === 'open' ? 'open' : isPremium ? 'premium' : null;
  // Warnings sent before, and the job a "Warn" link on a submission came from.
  const [{ data: warningRows }, { data: warnJob }] = await Promise.all([
    admin
      .from('pending_emails')
      .select('id, created_at, status, delivery_status, payload')
      .eq('kind', 'admin_direct')
      .eq('payload->>warning_contractor_id', id)
      .order('created_at', { ascending: false }),
    warnJobId
      ? admin.from('job_submissions').select('id, postcode, service:services(name)').eq('id', warnJobId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const warnings = warningRows ?? [];
  const jobName = warnJob
    ? [
        `${((warnJob.service as { name: string } | null)?.name ?? 'recent').toLowerCase()} job`,
        warnJob.postcode && `in ${warnJob.postcode.trim().split(/\s+/)[0].toUpperCase()}`,
      ]
        .filter(Boolean)
        .join(' ')
    : null;

  // Ask tokens. Null until the tokens migration is in.
  const askTokens = await tokenBalance(id).catch(() => null);

  const compedUntil = c.premium_comped_until && new Date(c.premium_comped_until) > new Date()
    ? c.premium_comped_until
    : null;
  const openCompedUntil = c.open_comped_until && new Date(c.open_comped_until) > new Date()
    ? c.open_comped_until
    : null;
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB');

  const countyNames = (ccRows ?? [])
    .map((r) => (r.counties as { name: string } | null)?.name)
    .filter(Boolean) as string[];
  const wholeCountry = countyTotal != null && countyNames.length >= countyTotal;
  const serviceNames = (serviceRows ?? []).map((r) => r.name);

  return (
    <div>
      <Link href="/admin/contractors" className={s.back}>
        ← All contractors
      </Link>
      <h1 className={s.h1}>
        {c.business_name}
        {tier && (
          <span style={{ color: '#8a6d00', fontSize: '0.6em', marginLeft: 10 }}>
            {tier === 'open' ? '◆ Premium' : '★ Pro'}
          </span>
        )}
      </h1>
      <p className={s.sub}>
        <StatusPill status={c.status} />
        {' · '}
        <Link href={`/admin/messages/${c.id}`}>Message them</Link>
      </p>

      <div className={s.detailGrid}>
        <div>
          <div className={s.dLabel}>Contact name</div>
          <div className={s.dValue}>{c.contact_name}</div>
        </div>
        <div>
          <div className={s.dLabel}>Email</div>
          <div className={s.dValue}>{c.email}</div>
        </div>
        <div>
          <div className={s.dLabel}>Phone</div>
          <div className={s.dValue}>{c.phone}</div>
        </div>
        <div>
          <div className={s.dLabel}>Base postcode</div>
          <div className={s.dValue}>{c.base_postcode}</div>
        </div>
        <div>
          <div className={s.dLabel}>Notify on new jobs</div>
          <div className={s.dValue}>{c.notify_new_jobs ? 'Yes' : 'No'}</div>
        </div>
        <div>
          <div className={s.dLabel}>Texts</div>
          <div className={s.dValue}>{c.notify_sms ? 'Yes' : 'No'}</div>
        </div>
        <div>
          <div className={s.dLabel}>Registered</div>
          <div className={s.dValue}>{new Date(c.created_at).toLocaleDateString('en-GB')}</div>
        </div>
      </div>

      <div className={s.sectionLabel}>
        Counties covered ({countyNames.length}){wholeCountry ? ' · the whole country' : ''}
      </div>
      <div className={s.tags}>
        {countyNames.length ? (
          countyNames.map((n) => (
            <span key={n} className={s.tag}>
              {n}
            </span>
          ))
        ) : (
          <span className={s.dValue}>None selected</span>
        )}
      </div>

      {/* What they are invited to: county + distance + the services ticked
          (20261105120000). services_only makes it strict: jobs that can't be
          matched to a service are skipped too. */}
      <div className={s.sectionLabel}>Work wanted</div>
      <p className={s.dValue}>
        {c.services_only ? (
          <>
            <b>Strict</b>: only jobs for the services ticked. A job that can&rsquo;t be matched to a service isn&rsquo;t sent to them either.
          </>
        ) : (
          <>Jobs for the services ticked, in their counties within range. A job that can&rsquo;t be matched to a service is sent to them too.</>
        )}
      </p>
      <p className={s.dValue}>
        Services ticked ({serviceNames.length}): {serviceNames.length ? serviceNames.join(', ') : 'none'}
      </p>
      <p className={s.dValue}>
        Distance limit:{' '}
        {c.invite_radius_miles == null
          ? 'the default (40 miles from base)'
          : c.invite_radius_miles >= 1000
            ? 'none (nationwide)'
            : `${c.invite_radius_miles} miles from base`}
        . Hay, straw &amp; haylage jobs are offered nationwide whatever the limit: it is delivered, not driven to.
      </p>
      <div className={s.actions}>
        <form action={setServicesOnly}>
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="services_only" value={c.services_only ? '0' : '1'} />
          <button type="submit" className={c.services_only ? s.btnSuspend : s.btnApprove}>
            {c.services_only ? 'Also send jobs with no matched service' : 'Strict: skip jobs with no matched service'}
          </button>
        </form>
        {/* Only offered once the service filter is on: without it, this
            would invite them to every open job in the country at once. */}
        {!wholeCountry && c.services_only && (
          <form action={coverWholeCountry}>
            <input type="hidden" name="id" value={c.id} />
            <button type="submit" className={s.btnApprove}>
              Cover the whole country
            </button>
          </form>
        )}
      </div>
      {!wholeCountry && (
        <p className={s.dValue}>
          {c.services_only
            ? 'Covering the whole country ticks every county and removes the distance limit, and invites them at once to every open job of the services ticked.'
            : 'To cover the whole country, switch on “strict” first: otherwise every job in the country that can’t be matched to a service would reach them.'}
        </p>
      )}

      <div className={s.sectionLabel}>Membership</div>
      <p className={s.dValue}>
        {tier === 'open' ? <b>Premium</b> : tier === 'premium' ? <b>Pro</b> : 'Not a member'}
        {sub && sub.status !== 'none'
          ? ` · Stripe: ${sub.status}${sub.tier ? `, ${sub.tier}` : ''}${sub.plan ? `, ${sub.plan}` : ''}` +
            (sub.current_period_end
              ? sub.cancel_at_period_end
                ? `, ends ${day(sub.current_period_end)}`
                : `, renews ${day(sub.current_period_end)}`
              : '')
          : ''}
        {compedUntil
          ? new Date(compedUntil).getFullYear() >= 2099
            ? ' · Pro comped, no end date'
            : ` · Pro comped until ${day(compedUntil)}`
          : ''}
        {openCompedUntil
          ? new Date(openCompedUntil).getFullYear() >= 2099
            ? ' · Premium comped, no end date'
            : ` · Premium comped until ${day(openCompedUntil)}`
          : ''}
        {revealCount ? ` · shown customer details on ${revealCount} job${revealCount === 1 ? '' : 's'}` : ''}
      </p>
      <div className={s.actions}>
        <form action={setPremiumComp}>
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="months" value="12" />
          <button type="submit" className={s.btnApprove}>
            {compedUntil ? 'Extend Pro comp to 12 months from today' : 'Comp Pro for 12 months'}
          </button>
        </form>
        {compedUntil && (
          <form action={setPremiumComp}>
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="months" value="0" />
            <button type="submit" className={s.btnSuspend}>
              Remove Pro comp
            </button>
          </form>
        )}
        <form action={setPremiumComp}>
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="tier" value="open" />
          <input type="hidden" name="months" value="12" />
          <button type="submit" className={s.btnApprove}>
            {openCompedUntil ? 'Extend Premium comp to 12 months from today' : 'Comp Premium for 12 months'}
          </button>
        </form>
        {openCompedUntil && (
          <form action={setPremiumComp}>
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="tier" value="open" />
            <input type="hidden" name="months" value="0" />
            <button type="submit" className={s.btnSuspend}>
              Remove Premium comp
            </button>
          </form>
        )}
      </div>

      {askTokens && (
        <>
          <div className={s.sectionLabel}>Ask tokens</div>
          <p className={s.dValue}>
            <b>{askTokens.total}</b> to spend
            {askTokens.free > 0 && askTokens.freeExpires
              ? ` · ${askTokens.free} free, lapsing ${day(askTokens.freeExpires)}`
              : ''}
            {askTokens.kept > 0 ? ` · ${askTokens.kept} bought or given` : ''}
            {tier !== 'open' ? ' · can only be spent on Premium' : ''}
          </p>
          <div className={s.actions}>
            <form action={giveAskTokens}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="tokens" value="25" />
              <button type="submit" className={s.btnApprove}>
                Give 25 tokens
              </button>
            </form>
            <form action={giveAskTokens}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="tokens" value="100" />
              <button type="submit" className={s.btnApprove}>
                Give 100 tokens
              </button>
            </form>
          </div>
        </>
      )}

      <div className={s.sectionLabel} id="warning">
        Warnings{warnings.length > 0 ? ` (${warnings.length})` : ''}
      </div>
      {warned === '1' && <p className={s.dValue}>Warning queued. It goes out within a minute.</p>}
      {warnings.length > 0 && (
        <AdminTable head={['Sent', 'Job', 'Email']}>
          {warnings.map((w) => {
            const p = w.payload as { submission_id?: string | null };
            return (
              <tr key={w.id}>
                <td>{formatDateTime(w.created_at)}</td>
                <td>{p.submission_id ? <Link href={`/admin/submissions/${p.submission_id}`}>View job</Link> : '—'}</td>
                <td>{w.delivery_status ?? w.status}</td>
              </tr>
            );
          })}
        </AdminTable>
      )}
      <p className={s.dValue}>
        {c.paid_only_since
          ? `Paid accounts only since ${formatDateTime(c.paid_only_since)}: after a second contact attempt they still receive jobs, but can’t price them or message customers before award without a paid membership.`
          : 'A second contact attempt (a day or more after the first) makes pricing and messaging need a paid membership. Not in force for this contractor.'}
      </p>
      <div className={s.actions}>
        <form action={setPaidOnly}>
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="paid_only" value={c.paid_only_since ? '0' : '1'} />
          <button type="submit" className={c.paid_only_since ? s.btnApprove : s.btnSuspend}>
            {c.paid_only_since ? 'Lift it: let them price without paying' : 'Require a paid account to price'}
          </button>
        </form>
      </div>
      {/* A written warning by hand; the automatic one goes out on a refused message. */}
      <details className={s.fold} open={!!warnJobId}>
        <summary>Send a warning: one more attempt to go off the platform means a paid account to price</summary>
        <form action={sendContractorWarning}>
          <input type="hidden" name="id" value={c.id} />
          {warnJobId && <input type="hidden" name="submission_id" value={warnJobId} />}
          <p className={s.dValue}>
            To {c.email} · subject “A warning about your Emmerdale Agriculture account”. Edit before sending.
          </p>
          <textarea
            name="text"
            required
            minLength={20}
            rows={16}
            defaultValue={warningDraft({ contactName: c.contact_name, job: jobName })}
            style={{ width: '100%', maxWidth: 640, font: 'inherit', padding: 10, boxSizing: 'border-box' }}
          />
          <div className={s.actions}>
            <button type="submit" className={s.btnSuspend}>
              Send warning
            </button>
          </div>
        </form>
      </details>

      <div className={s.sectionLabel}>Actions</div>
      {blocked === 'history' && (
        <p className={s.blocked}>
          Not deleted. {c.business_name} has quotes, ratings or awarded jobs on file, and those
          carry customer prices and payments. Suspend them instead: it stops every email and
          hides every job, and keeps the history.
        </p>
      )}
      <div className={s.actions}>
        {c.status !== 'approved' && (
          <form action={setContractorStatus}>
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="status" value="approved" />
            <button type="submit" className={s.btnApprove}>
              {c.status === 'suspended' ? 'Reinstate' : 'Approve'}
            </button>
          </form>
        )}
        {c.status === 'approved' && (
          <form action={setContractorStatus}>
            <input type="hidden" name="id" value={c.id} />
            <input type="hidden" name="status" value="suspended" />
            <button type="submit" className={s.btnSuspend}>
              Suspend
            </button>
          </form>
        )}
        <DeleteContractorButton
          id={c.id}
          business={c.business_name}
          pending={c.status === 'pending'}
        />
      </div>
    </div>
  );
}
