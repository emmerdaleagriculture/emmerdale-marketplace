import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { nonContractorPath } from '@/lib/auth';
import { ContactUsButton } from '@/components/ContactUsButton';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { formatDate, formatDateTime } from '@/lib/time';
import { FirstContactButton } from './FirstContactButton';
import { MarkDoneButton } from './MarkDoneButton';
import { VisitPanel } from './VisitPanel';
import { InvoiceUpload } from './InvoiceUpload';
import { ProposeWorkForm } from './ProposeWorkForm';
import { startJobAction } from './actions';
import ui from '@/app/(frontend)/app/app-ui.module.css';
import a from '../auth.module.css';
import { Breadcrumb } from '@/components/Breadcrumb';
import s from './won.module.css';

export const metadata: Metadata = {
  title: 'Won jobs',
  robots: { index: false, follow: false },
};

const STATUS_LABELS: Record<string, string> = {
  awarded: 'Yours: contact the customer',
  contacted: 'Contact logged',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed_by_contractor: 'Done, awaiting the customer’s confirmation',
  completed: 'Complete, waiting for the customer’s balance',
  paid: 'Customer paid in full. Payout due on your invoice',
  variation_pending: 'New price with the customer',
};

/**
 * Won jobs (§25): the full client details, released only on award, plus the
 * one-tap first-contact log. The customer has paid a deposit and owes the
 * balance on sign-off; silence after booking is the biggest reputational risk,
 * hence the 24-hour contact expectation front and centre.
 */
export default async function WonJobsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/won');

  const { data: contractor } = await supabase
    .from('contractors')
    .select('status')
    .eq('id', user.id)
    .maybeSingle();
  if (!contractor) redirect(await nonContractorPath(user.id));

  const { data } = await supabase
    .from('my_sq_won_jobs')
    .select('*')
    .order('awarded_at', { ascending: false })
    .limit(50);
  const jobs = data ?? [];

  // Each job's thread with the customer lives on its pricing page, keyed by
  // the invitation token. inv_select_own limits this to their own rows.
  const ids = jobs.map((j) => j.id).filter((id): id is string => Boolean(id));
  const { data: invs } = ids.length
    ? await supabase
        .from('job_invitations')
        .select('submission_id, token')
        .eq('contractor_id', user.id)
        .in('submission_id', ids)
    : { data: [] };
  const threadToken = new Map((invs ?? []).map((i) => [i.submission_id, i.token]));

  // Extra work on the job that the customer hasn't answered — theirs or one
  // an admin keyed in. One at a time per job (contractor_add_extra_work
  // refuses a second), so the card says so instead of offering a form that
  // would be refused.
  const admin = createServiceRoleClient();
  const [openExtrasRes, markupRes, visitsRes, premiumRes, premiumRateRes, invoiceDiffersRes] = await Promise.all([
    ids.length
      ? admin
          .from('job_submissions')
          .select('extra_work_of, service_verbatim')
          .in('extra_work_of', ids)
          .in('status', ['confirmed', 'distributed', 'quotes_receiving', 'accepted_awaiting_payment'])
      : Promise.resolve({ data: [] }),
    admin.from('app_config').select('value').eq('key', 'sq_markup_rate').maybeSingle(),
    // Jobs booked subject to a site visit, still waiting on the contractor;
    // and each job's own markup rate (a split-test arm, 20261002100000),
    // which extra work on it inherits.
    ids.length
      ? admin
          .from('job_submissions')
          .select('id, visit_status, visit_due_at, markup_rate')
          .in('id', ids)
      : Promise.resolve({ data: [] }),
    // Premium members' prices carry the premium rate (sq_publish_quote).
    admin.rpc('contractor_is_premium', { p_contractor_id: user.id }),
    admin.from('app_config').select('value').eq('key', 'sq_premium_markup_rate').maybeSingle(),
    // Invoices that came in at a different figure, still with us to decide.
    ids.length
      ? admin.from('contractor_invoice_amounts').select('submission_id').in('submission_id', ids).eq('status', 'pending')
      : Promise.resolve({ data: [] }),
  ]);
  const invoiceDiffers = new Set((invoiceDiffersRes.data ?? []).map((r) => r.submission_id));
  const jobRows = new Map((visitsRes.data ?? []).map((v) => [v.id, v]));
  const visits = new Map(
    (visitsRes.data ?? []).filter((v) => v.visit_status === 'awaiting_visit' || v.visit_status === 'revised').map((v) => [v.id, v]),
  );
  const openExtra = new Map(
    (openExtrasRes.data ?? []).map((x) => [x.extra_work_of, x.service_verbatim ?? 'extra work']),
  );
  const markupRate = Number(markupRes.data?.value ?? 0.1);
  const premiumRate = premiumRes.data === true ? Number(premiumRateRes.data?.value ?? 0.05) : null;
  const rateFor = (jobRate: number | null | undefined) => {
    const r = jobRate ?? markupRate;
    return premiumRate == null ? r : Math.min(r, premiumRate);
  };

  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb
            tone="light"
            jsonLd={false}
            skipHome
            items={[{ label: 'Dashboard', href: '/account' }, { label: 'Won jobs' }]}
          />
          <div className={a.eyebrow}>The network</div>
          <h1 className={a.title}>Won jobs</h1>
          <p className={a.sub}>
            Each of these customers accepted your price and paid a deposit. You&rsquo;re
            paid your full price once the job is done, they&rsquo;ve confirmed it, the
            balance has cleared and your invoice is in. Contact them and get it
            arranged as soon as you can.
          </p>

          {jobs.length === 0 ? (
            <div className={s.empty}>
              Nothing yet. When a customer accepts your price and pays their deposit,
              the job (and their full details) appear here.
            </div>
          ) : (
            <div className={s.list}>
              {jobs.map((job) => (
                <div key={job.id} className={s.card}>
                  <div className={s.cardHead}>
                    <span className={s.service}>{job.service}</span>
                    <span className={s.status}>
                      {job.paid_out_on
                        ? 'Paid out, thank you'
                        : job.status === 'completed' && !job.contractor_invoice_at
                          ? 'Complete: send your invoice so we can collect the balance'
                          : (STATUS_LABELS[job.status ?? ''] ?? job.status)}
                    </span>
                  </div>
                  {(job.also_services?.length ?? 0) > 0 && (
                    <div className={s.also}>Also wanted: {job.also_services!.join(', ')}</div>
                  )}
                  <div className={s.detailGrid}>
                    <div>
                      <div className={s.dLabel}>Customer</div>
                      <div>{job.contact_name}</div>
                    </div>
                    <div>
                      <div className={s.dLabel}>Phone</div>
                      {/* This page exists to get the contractor talking to the
                          customer, and most of them open it on a phone. */}
                      <div>
                        {job.contact_phone ? (
                          <a className={s.dLink} href={`tel:${job.contact_phone.replace(/\s+/g, '')}`}>
                            {job.contact_phone}
                          </a>
                        ) : (
                          '—'
                        )}
                      </div>
                    </div>
                    <div>
                      <div className={s.dLabel}>Email</div>
                      <div>
                        {job.contact_email ? (
                          <a className={s.dLink} href={`mailto:${job.contact_email}`}>
                            {job.contact_email}
                          </a>
                        ) : (
                          '—'
                        )}
                      </div>
                    </div>
                    <div>
                      <div className={s.dLabel}>Postcode</div>
                      <div>
                        {job.postcode ? (
                          <a
                            className={s.dLink}
                            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.postcode)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {job.postcode}
                          </a>
                        ) : (
                          '—'
                        )}
                      </div>
                    </div>
                    {job.gate_w3w && (
                      <div>
                        <div className={s.dLabel}>Gate</div>
                        <div>
                          <a
                            className={s.dLink}
                            href={`https://what3words.com/${job.gate_w3w}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >{`///${job.gate_w3w}`}</a>
                        </div>
                      </div>
                    )}
                    <div>
                      <div className={s.dLabel}>Your price</div>
                      <div>
                        {job.contractor_price_pence != null
                          ? formatGBP(job.contractor_price_pence)
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className={s.dLabel}>Won</div>
                      <div>{job.awarded_at ? formatDateTime(job.awarded_at) : '—'}</div>
                    </div>
                  </div>
                  {job.id && threadToken.get(job.id) && (
                    <p>
                      <a className={s.dLink} href={`/quote/${threadToken.get(job.id)}#messages`}>
                        Messages with the customer →
                      </a>
                    </p>
                  )}
                  {job.id && visits.get(job.id)?.visit_status === 'awaiting_visit' && (
                    <VisitPanel
                      submissionId={job.id}
                      priceLabel={job.contractor_price_pence != null ? formatGBP(job.contractor_price_pence) : 'your price'}
                      dueLabel={visits.get(job.id)?.visit_due_at ? formatDate(visits.get(job.id)!.visit_due_at!) : null}
                    />
                  )}
                  {job.id && visits.get(job.id)?.visit_status === 'revised' && (
                    <p style={{ marginTop: 12, fontSize: 14 }}>
                      Your revised price is with the customer to accept or decline. We&rsquo;ll email you when they do.
                    </p>
                  )}
                  {job.status === 'awarded' && job.id && (
                    <FirstContactButton submissionId={job.id} />
                  )}
                  {/* The app's diary row (PRD task 9): Directions, and Start
                      job → the finish screen, which is where the job is
                      marked complete (photos optional). The website keeps its button. */}
                  {job.id && ['awarded', 'contacted', 'scheduled', 'in_progress', 'completed_by_contractor'].includes(job.status ?? '') && (
                    <div data-app-only style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                      {job.postcode && (
                        <a
                          className={`${ui.btn} ${ui.btnGhost}`}
                          style={{ flex: '0 0 44%', height: 48 }}
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.postcode)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Directions
                        </a>
                      )}
                      {job.status === 'in_progress' || job.status === 'completed_by_contractor' ? (
                        <Link href={`/won/${job.id}/photos`} className={`${ui.btn} ${ui.btnPrimary}`} style={{ flex: 1, height: 48 }}>
                          {job.status === 'in_progress' ? 'Finish job' : 'Photos'}
                        </Link>
                      ) : (
                        <form action={startJobAction} style={{ flex: 1, display: 'contents' }}>
                          <input type="hidden" name="submission_id" value={job.id} />
                          <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`} style={{ flex: 1, height: 48 }}>
                            ▶ Start job
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                  {['awarded', 'contacted', 'scheduled', 'in_progress'].includes(
                    job.status ?? '',
                  ) &&
                    job.id && (
                      <div data-app-hide>
                        <MarkDoneButton submissionId={job.id} />
                      </div>
                    )}
                  {/* Extras go through us (terms clause 5) — and this is
                      "through us": a job of its own, held for them, that the
                      customer accepts or ignores. Every booked state
                      qualifies, the same as the admin's form. */}
                  {job.id &&
                    ['awarded', 'contacted', 'scheduled', 'in_progress', 'completed_by_contractor', 'completed', 'paid'].includes(job.status ?? '') &&
                    (openExtra.has(job.id) ? (
                      <p className={s.invoiceHint} style={{ marginTop: 12 }}>
                        Extra work (&ldquo;{openExtra.get(job.id)}&rdquo;) is priced and with
                        the customer. We&rsquo;ll tell you when they answer.
                      </p>
                    ) : (
                      <ProposeWorkForm
                        submissionId={job.id}
                        customerName={job.contact_name?.trim().split(/\s+/)[0] || 'the customer'}
                        markupRate={rateFor(jobRows.get(job.id)?.markup_rate)}
                      />
                    ))}
                  {/* Paid out: say so, and stop asking for the invoice —
                      there is no payout left for it to release. */}
                  {job.paid_out_on && (
                    <div className={s.invoiceDone}>
                      <p>
                        <strong>
                          We paid you{' '}
                          {job.paid_out_pence != null ? formatGBP(job.paid_out_pence) : 'for this job'} on{' '}
                          {new Date(job.paid_out_on).toLocaleDateString('en-GB', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                          .
                        </strong>
                        {job.contractor_invoice_at && <> Invoice received{job.contractor_invoice_name ? ` (${job.contractor_invoice_name})` : ''}.</>}
                      </p>
                    </div>
                  )}
                  {/* The customer has confirmed and the money is ours to
                      release — all that is missing is their invoice. */}
                  {['completed', 'paid'].includes(job.status ?? '') && job.id && !job.paid_out_on && (
                    <InvoiceUpload
                      submissionId={job.id}
                      sentName={job.contractor_invoice_name}
                      sentAt={job.contractor_invoice_at}
                      quotedPence={job.contractor_price_pence ?? null}
                      differs={invoiceDiffers.has(job.id)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <ContactUsButton
            subject="Contractor enquiry: a won job"
            note="Trouble reaching a customer, a problem on site, or a question about your payout?"
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
