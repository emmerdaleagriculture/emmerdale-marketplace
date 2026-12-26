import { jobEventLabel, jobEventReason } from '@/lib/sealedQuotes/jobEventLabels';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PhotoGallery } from '@/components/photos/PhotoGallery';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { balanceDueLabel, formatDate, formatDateTime, londonDay } from '@/lib/time';
import { gateWidthLabel } from '@/lib/jobParse/access';
import { computeClientPricePence, formatGBP } from '@/lib/sealedQuotes/money';
import { paymentReference } from '@/lib/site';
import { getServices } from '@/lib/reference';
import { DistributionPanel } from './DistributionPanel';
import { RetractButton } from './RetractButton';
import { DeleteJobButton } from './DeleteJobButton';
import { ExtraWorkForm } from './ExtraWorkForm';
import { PayoutPanel } from './PayoutPanel';
import { PayTo } from './PayTo';
import { BalanceTransferButton } from './BalanceTransferButton';
import { InvoiceAmountPanel } from './InvoiceAmountPanel';
import { RecordInvoiceAmount } from './RecordInvoiceAmount';
import { RequestBalanceButton } from './RequestBalanceButton';
import { ModerateMessage } from './ModerateMessage';
import { CloseCustomerButton } from './CloseCustomerButton';
import { SuspendedBanner } from '@/components/messages/MessageThread';
import s from '../../admin.module.css';
import { AdminTable } from '../../ui';
import p from '../submissions.module.css';
import { OutreachList, OutreachStats, STAGE_TITLES, isOutreachStage, type OutreachStage } from '../OutreachStats';
import { loadOutreach } from '../outreach';
import { ContractorLink } from '../ContractorLink';
import { signMessagePhotos } from '@/lib/sealedQuotes/messagePhotos';
import { formatVisitWhen } from '@/lib/sealedQuotes/visits';

export const metadata: Metadata = { title: 'Submission · Admin' };

type AdminMessage = {
  id: string;
  invitation_id: string;
  sender: string;
  body: string;
  phase: string;
  created_at: string;
  read_at: string | null;
  photo_paths: string[];
  moderation: string | null;
  inv: unknown;
};

/**
 * Every customer↔contractor conversation on the job, one card per
 * contractor, as a chat: the customer on the left, the contractor on the
 * right, and each message saying in words who sent it to whom. A flat table
 * of "From: Customer" rows left the reader working out which contractor a
 * customer message went to.
 */
function MessageThreads({
  messages,
  customer,
  photoUrls,
  submissionId,
}: {
  messages: AdminMessage[];
  customer: string | null;
  photoUrls: Map<string, string>;
  submissionId: string;
}) {
  const threads = new Map<string, AdminMessage[]>();
  for (const m of messages) {
    const t = threads.get(m.invitation_id);
    if (t) t.push(m);
    else threads.set(m.invitation_id, [m]);
  }
  const customerName = customer ? `${customer} (customer)` : 'Customer';

  return (
    <div className={p.threads}>
      {[...threads].map(([id, thread]) => {
        const inv = thread[0].inv as {
          display_label: string | null;
          contractor: { id: string; business_name: string; status: string } | null;
        } | null;
        const contractor = inv?.contractor?.business_name ?? 'Contractor';
        const contractorId = inv?.contractor?.id;
        const contractorLink = <ContractorLink id={contractorId}>{contractor}</ContractorLink>;
        const label = inv?.display_label;
        return (
          <section key={id} className={p.thread}>
            <header className={p.threadHead}>
              <span className={p.threadWho}>
                <b>{customerName}</b> <span aria-hidden="true">⇄</span> <b>{contractorLink}</b>
                {label && <span className={p.threadLabel}>{label}</span>}
                {contractorId && (
                  <Link href={`/admin/contractors/${contractorId}?warn=${submissionId}#warning`} className={p.threadLabel}>
                    Warn
                  </Link>
                )}
              </span>
              <span className={p.threadCount}>
                {thread.length} message{thread.length === 1 ? '' : 's'}
              </span>
            </header>
            {/* Admin keeps the words — they are the evidence — under the banner
                everyone else sees in their place. */}
            {inv?.contractor?.status === 'suspended' && <SuspendedBanner who={contractor} admin />}
            <ol className={p.bubbles}>
              {thread.map((m, i) => {
                const fromClient = m.sender === 'client';
                // Mark the point the job was awarded, where the thread changes
                // from "asking about a quote" to "arranging the work".
                const awardedHere = m.phase === 'post_award' && (i === 0 || thread[i - 1].phase !== 'post_award');
                return (
                  <li key={m.id} className={p.bubbleRow}>
                    {awardedHere && <div className={p.phaseBreak}>Job awarded</div>}
                    <div className={`${p.bubble} ${fromClient ? p.fromClient : p.fromContractor}`}>
                      <div className={p.bubbleMeta}>
                        <b>{fromClient ? customerName : contractorLink}</b> → {fromClient ? contractorLink : customerName}
                      </div>
                      {m.photo_paths.length > 0 && (
                        <>
                          <PhotoGallery
                            className={p.bubblePhotos}
                            photos={m.photo_paths.flatMap((path, j) => {
                              const url = photoUrls.get(path);
                              return url ? [{ url, alt: `Photo ${j + 1}` }] : [];
                            })}
                          />
                          {/* Words are checked for contact details before award; a
                              picture can't be, so it is shown for a person to look at. */}
                          {m.phase === 'pre_award' && (
                            <p className={p.photoCheck}>
                              Sent before award: check for phone numbers, names or signwriting
                            </p>
                          )}
                        </>
                      )}
                      {m.body && <p className={p.bubbleBody}>{m.body}</p>}
                      {m.moderation === 'held' && (
                        <>
                          <p className={p.photoCheck}>Held: the other side hasn’t seen this</p>
                          <ModerateMessage submissionId={submissionId} messageId={m.id} />
                        </>
                      )}
                      {m.moderation === 'rejected' && <p className={p.photoCheck}>Rejected: not delivered</p>}
                      <div className={p.bubbleTime}>
                        {formatDateTime(m.created_at)} ·{' '}
                        {m.read_at ? `read ${formatDateTime(m.read_at)}` : 'not read yet'}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/**
 * Full view of one landing-page submission, including every parse attempt.
 * The diff between what the model said and what the customer confirmed is
 * the eval corpus (spec §5.1) — this page is where that diff is read.
 */
export default async function SubmissionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const admin = createServiceRoleClient();

  const { data: sub } = await admin
    .from('job_submissions')
    .select('*, service:services(name), county:counties(name)')
    .eq('id', id)
    .maybeSingle();
  if (!sub) notFound();

  const { data: parses } = await admin
    .from('job_submission_parses')
    .select('*')
    .eq('submission_id', id)
    .order('created_at', { ascending: true });

  // Distribution state (Part 2): invitations, both-sides prices (§29 — this
  // page and /admin/money are the only places both appear), and the event log.
  const [outreach, quotesQ, eventsQ, services, messagesQ] = await Promise.all([
    loadOutreach(id),
    admin
      .from('client_quotes')
      .select(
        `id, status, withdrawn_at, client_price_pence, markup_rate, fee_bales, fee_cap_pence, fee_floor_pence, fee_absorbs_card, premium, contractor_display_label, contractor_real_name, valid_until, created_at, contractor_note,
         cq:contractor_quotes(contractor_price_pence, quote_type, rate_value_pence, rate_minimum_pence, source, notes_internal, site_visit_required,
           contractor:contractors(id, business_name))`,
      )
      .eq('submission_id', id)
      .order('created_at', { ascending: true }),
    admin
      .from('job_events')
      .select('event_type, from_status, to_status, actor_type, reason, metadata, created_at')
      .eq('job_id', id)
      .order('created_at', { ascending: true })
      .limit(200),
    getServices(),
    // Customer↔contractor threads, read-only here.
    admin
      .from('job_messages')
      .select(
        `id, invitation_id, sender, body, phase, created_at, read_at, photo_paths, moderation,
         inv:job_invitations(display_label, contractor:contractors(id, business_name, status))`,
      )
      .eq('submission_id', id)
      .order('created_at', { ascending: true })
      .limit(500),
  ]);
  const messages = messagesQ.data ?? [];
  // Site visits arranged in the threads before award (20261001120000).
  const { data: visitRows } = await admin
    .from('thread_visits')
    .select('id, proposed_by, starts_at, status, cancelled_by, created_at, inv:job_invitations(contractor:contractors(id, business_name))')
    .eq('submission_id', id)
    .order('created_at', { ascending: true });
  const visits = visitRows ?? [];
  const messagePhotoUrls = await signMessagePhotos(messages.flatMap((m) => m.photo_paths));

  // Extra work: jobs booked off this one, and the one this extends.
  const [extrasQ, contractorQ, markupQ, jobRateQ, awardedPremiumQ, premiumRateQ] = await Promise.all([
    admin
      .from('job_submissions')
      .select('id, service_verbatim, status, created_at')
      .eq('extra_work_of', id)
      .order('created_at'),
    sub.awarded_contractor_id
      ? admin.from('contractors').select('business_name').eq('id', sub.awarded_contractor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from('app_config').select('value').eq('key', 'sq_markup_rate').maybeSingle(),
    // The job's own rate (split-test arm), which extra work inherits.
    admin.from('job_submissions').select('markup_rate, markup_arm').eq('id', id).maybeSingle(),
    // Extra work for a premium member is priced at the premium rate.
    sub.awarded_contractor_id
      ? admin.rpc('contractor_is_premium', { p_contractor_id: sub.awarded_contractor_id })
      : Promise.resolve({ data: false }),
    admin.from('app_config').select('value').eq('key', 'sq_premium_markup_rate').maybeSingle(),
  ]);
  const extras = extrasQ.data ?? [];
  const markupRate = jobRateQ.data?.markup_rate ?? Number(markupQ.data?.value ?? 0.1);
  const markupArm = jobRateQ.data?.markup_arm ?? null;
  const extraWorkRate =
    awardedPremiumQ.data === true
      ? Math.min(markupRate, Number(premiumRateQ.data?.value ?? 0.05))
      : markupRate;
  const booked = [
    'awarded', 'contacted', 'scheduled', 'in_progress',
    'completed_by_contractor', 'completed', 'paid',
  ].includes(sub.status);
  const allQuotes = quotesQ.data ?? [];
  const events = eventsQ.data ?? [];
  const show: OutreachStage = isOutreachStage(sp.show) ? sp.show : 'emailed';

  // Private bucket — photos are only ever reachable through short-lived
  // signed URLs minted here for the admin.
  // The contractor's invoice for the payout, same private-bucket treatment.
  // Every movement of money on the job: the deposit, and after sign-off the
  // balance — with where the worker has got to on it, which is the question
  // an operator opening a finished job is usually here to answer.
  const [{ data: payments }, { data: payout }, { data: invoiceAmount }] = await Promise.all([
    admin
      .from('job_payments')
      .select('id, kind, status, amount_pence, paid_at, due_at, created_at, attempts, last_error')
      .eq('submission_id', id)
      .order('created_at', { ascending: true }),
    // The payout, once one has been sent by hand and recorded here.
    admin.from('contractor_payouts').select('amount_pence, paid_on, note').eq('submission_id', id).maybeSingle(),
    // What the contractor said their invoice comes to (sealed, like the payout).
    admin
      .from('contractor_invoice_amounts')
      .select('quoted_pence, invoiced_pence, note, status, client_before_pence, client_after_pence, decided_at, decision_note, recorded_by')
      .eq('submission_id', id)
      .maybeSingle(),
  ]);

  const acceptedQuote = allQuotes.find((q) => q.status === 'accepted') ?? null;
  const acceptedCost =
    (acceptedQuote?.cq as { contractor_price_pence: number } | null)?.contractor_price_pence ?? null;

  let invoiceUrl: string | null = null;
  if (sub.contractor_invoice_path) {
    const { data } = await admin.storage
      .from('contractor-invoices')
      .createSignedUrl(sub.contractor_invoice_path, 3600);
    invoiceUrl = data?.signedUrl ?? null;
  }

  const photoPaths = (sub.photo_paths ?? []) as string[];
  const photos: { path: string; url: string }[] = [];
  for (const path of photoPaths) {
    const { data } = await admin.storage.from('job-photos').createSignedUrl(path, 3600);
    if (data?.signedUrl) photos.push({ path, url: data.signedUrl });
  }

  const service = (sub.service as { name: string } | null)?.name ?? null;
  const county = (sub.county as { name: string } | null)?.name ?? null;
  const missing = (sub.missing_fields ?? []) as string[];
  const alternatives = (sub.service_alternatives ?? []) as string[];

  const fields: [string, string][] = [
    ['Status', sub.status + (sub.confirmed_at ? ` · ${formatDateTime(sub.confirmed_at)}` : '')],
    ['Service', service ?? '(unmatched)'],
    [
      'Classification',
      sub.service_confirmed === null
        ? '—'
        : sub.service_confirmed
          ? 'accepted by customer'
          : 'declined: customer picked/typed their own',
    ],
    [
      'Also wanted',
      ((sub.also_service_ids ?? []) as number[])
        .map((sid) => services.find((sv) => sv.id === sid)?.name)
        .filter(Boolean)
        .join(', ') || '—',
    ],
    ['In their words', sub.service_verbatim ?? '—'],
    ['Alternatives offered', alternatives.length ? alternatives.join(', ') : '—'],
    [
      'Area',
      sub.area_value !== null ? `${sub.area_value} ${sub.area_unit ?? ''} (${sub.area_source})` : '—',
    ],
    [
      'Drawn boundary',
      sub.area_mapped_value !== null
        ? `${sub.area_mapped_value} acres measured${sub.boundary ? ` · ${((sub.boundary as { coordinates?: unknown[][] }).coordinates?.[0]?.length ?? 1) - 1} points` : ''}`
        : 'not drawn',
    ],
    [
      'Conditions',
      Object.entries((sub.service_attributes as Record<string, unknown>) ?? {})
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · ') || '—',
    ],
    ['Postcode', sub.postcode ?? '—'],
    ['County', county ?? '—'],
    ['Lat / lng', sub.lat !== null && sub.lng !== null ? `${sub.lat}, ${sub.lng}` : '—'],
    ['Urgency', (sub.urgency ?? '—') + (sub.target_date ? ` · target ${sub.target_date}` : '')],
    ['Access', sub.access_notes ?? '—'],
    [
      'Gate',
      [gateWidthLabel(sub.gate_width), sub.gate_w3w ? `///${sub.gate_w3w}` : null]
        .filter(Boolean)
        .join(' · ') || '—',
    ],
    ['Obstacles', sub.obstacles ?? '—'],
    ['Site visit', !sub.visit_status ? '—'
      : sub.visit_status === 'awaiting_visit' ? `Awaiting the contractor. Price stands ${sub.visit_due_at ? formatDate(sub.visit_due_at) : ''} if nothing is sent`
      : sub.visit_status === 'revised' ? `Revised to ${formatGBP(sub.visit_revised_client_pence ?? 0)}, waiting on the customer. “${sub.visit_revision_reason ?? ''}”`
      : sub.visit_status === 'declined' ? 'Revised price declined: deposit refunded, job cancelled'
      : 'Price confirmed after the visit'],
    ['Contact', sub.contact_name ? `${sub.contact_name} · ${sub.contact_phone ?? '—'} · ${sub.contact_email ?? '—'} (prefers ${sub.contact_preference ?? '—'})` : '—'],
    ['Parse', `${sub.parse_source ?? '—'} · ${sub.model_version ?? 'no model'} · prompt ${sub.prompt_version ?? '—'}`],
    ['Missing after parse', missing.length ? missing.join(', ') : 'nothing'],
    ['Attribution', [sub.utm_source, sub.utm_medium, sub.utm_campaign, sub.gclid ? 'gclid' : null].filter(Boolean).join(' / ') || '—'],
  ];

  // Where to send the payout, and whether it changed too recently to trust.
  const { data: payBank } =
    sub.awarded_contractor_id && (['completed', 'paid'].includes(sub.status) || payout)
      ? await admin
          .from('contractor_bank_details')
          .select('account_name, sort_code, account_number, hold_until, updated_at, changed_count')
          .eq('contractor_id', sub.awarded_contractor_id)
          .maybeSingle()
      : { data: null };

  return (
    <div>
      <Link href="/admin/submissions" className={s.back}>
        ← All submissions
      </Link>
      <h1 className={s.h1}>{service ?? sub.service_verbatim ?? 'Submission'}</h1>
      <p className={s.sub}>Received {formatDateTime(sub.created_at)}</p>

      <div className={s.detailGrid}>
        {fields.map(([label, value]) => (
          <div key={label}>
            <div className={s.dLabel}>{label}</div>
            <div className={s.dValue}>{value}</div>
          </div>
        ))}
      </div>

      {photos.length > 0 && (
        <>
          <div className={s.sectionLabel}>Photos</div>
          <PhotoGallery
            className={p.jobPhotos}
            imgClassName={p.jobPhoto}
            photos={photos.map((ph) => ({ url: ph.url, alt: ph.path.includes('access') ? 'Gateway / access' : 'The field' }))}
          />
        </>
      )}

      {(payments?.length ?? 0) > 0 && (
        <>
          <div className={s.sectionLabel}>Payments · bank reference {paymentReference(id)}</div>
          <AdminTable head={['Part', 'Amount', 'Status', 'When']}>
            {payments!.map((p) => (
              <tr key={p.id}>
                <td>{p.kind === 'balance' ? 'Balance' : 'Deposit'}</td>
                <td>{formatGBP(p.amount_pence)}</td>
                <td title={p.last_error ?? undefined}>
                  {p.status}
                  {p.kind === 'balance' && p.status === 'due' && p.attempts > 0
                    ? ` (retrying, ${p.attempts} so far)`
                    : ''}
                  {p.status === 'failed' ? ': customer asked to pay from their job page' : ''}
                  {p.status === 'requested' ? ': customer to pay (card on their job page, or bank transfer)' : ''}
                  {p.kind === 'balance' && ['requested', 'due', 'failed'].includes(p.status) && (
                    <BalanceTransferButton
                      submissionId={id}
                      paymentId={p.id}
                      amountLabel={formatGBP(p.amount_pence)}
                      reference={paymentReference(id)}
                    />
                  )}
                </td>
                <td>
                  {p.paid_at
                    ? `paid ${new Date(p.paid_at).toLocaleString('en-GB')}`
                    : p.due_at
                      ? (() => {
                          const by = balanceDueLabel(p.due_at, p.created_at);
                          return by ? `due ${by}` : 'due on receipt';
                        })()
                      : '—'}
                </td>
              </tr>
            ))}
          </AdminTable>
        </>
      )}

      {['completed', 'paid'].includes(sub.status) && (
        <>
          <div className={s.sectionLabel}>Contractor invoice</div>
          <div className={s.empty}>
            {invoiceUrl ? (
              <>
                <a href={invoiceUrl} target="_blank" rel="noopener noreferrer">
                  {sub.contractor_invoice_name ?? 'Invoice'}
                </a>
                , sent{' '}
                {sub.contractor_invoice_at
                  ? new Date(sub.contractor_invoice_at).toLocaleString('en-GB')
                  : ''}
                . Link is good for an hour.
              </>
            ) : (
              <>Not sent yet. The job is finished; the payout is due once the balance above has cleared and the invoice is in.</>
            )}
            {/* Since 2026-10-29 the balance waits for the invoice. A contractor
                who never sends one would leave the customer never asked. */}
            {['completed', 'paid'].includes(sub.status) &&
              !(payments ?? []).some((p) => p.kind === 'balance' && p.status !== 'expired') &&
              invoiceAmount?.status !== 'pending' &&
              !payout &&
              // Something to open: the price less the deposits already paid.
              (acceptedQuote?.client_price_pence ?? 0) -
                (payments ?? []).filter((p) => p.kind === 'deposit' && p.status === 'paid').reduce((n, p) => n + p.amount_pence, 0) >
                0 && (
                <RequestBalanceButton submissionId={id} invoiceIn={Boolean(sub.contractor_invoice_path)} />
              )}
            {/* The figure the contractor records on upload, keyed in here
                for an invoice that predates that form or came by email.
                Only where nothing is recorded: a decided figure stays decided. */}
            {!invoiceAmount && !payout && acceptedCost != null && (
              <RecordInvoiceAmount submissionId={id} quotedLabel={formatGBP(acceptedCost)} />
            )}
            {invoiceAmount && (
              <InvoiceAmountLine
                submissionId={id}
                row={invoiceAmount}
                markupRate={Number(acceptedQuote?.markup_rate ?? markupRate)}
                feeBales={acceptedQuote?.fee_bales ?? null}
                feeCapPence={acceptedQuote?.fee_cap_pence ?? null}
                feeFloorPence={acceptedQuote?.fee_floor_pence ?? null}
                feeAbsorbsCard={acceptedQuote?.fee_absorbs_card ?? false}
                clientPricePence={acceptedQuote?.client_price_pence ?? null}
                paidOut={Boolean(payout)}
              />
            )}
          </div>
        </>
      )}

      {sub.awarded_contractor_id && (['completed', 'paid'].includes(sub.status) || payout) && (
        <>
          <div className={s.sectionLabel}>Contractor payout</div>
          <div className={s.empty}>
            {!payout && <PayTo bank={payBank} />}
            <PayoutPanel
              submissionId={sub.id}
              payout={
                payout
                  ? {
                      amount: formatGBP(payout.amount_pence),
                      paidOn: `${formatDate(payout.paid_on)} ${payout.paid_on.slice(0, 4)}`,
                      note: payout.note,
                    }
                  : null
              }
              suggestedPounds={acceptedCost ? (acceptedCost / 100).toFixed(2) : ''}
              today={londonDay(Date.now())}
            />
          </div>
        </>
      )}

      <div className={s.sectionLabel}>Distribution</div>
      <DistributionPanel
        submissionId={sub.id}
        status={sub.status}
        serviceId={sub.service_id}
        alsoServiceIds={(sub.also_service_ids ?? []) as number[]}
        services={services}
      />

      {(booked || extras.length > 0 || sub.extra_work_of) && (
        <>
          <div className={s.sectionLabel}>Extra work</div>
          {sub.extra_work_of && (
            <p className={s.sub}>
              This is extra work on{' '}
              <Link href={`/admin/submissions/${sub.extra_work_of}`}>
                {sub.extra_work_of.slice(0, 8)}
              </Link>
              .
            </p>
          )}
          {extras.length > 0 && (
            <AdminTable head={['Added', 'Extra work', 'Status']}>
              {extras.map((x) => (
                <tr key={x.id}>
                  <td>{formatDateTime(x.created_at)}</td>
                  <td>
                    <Link href={`/admin/submissions/${x.id}`}>{x.service_verbatim ?? x.id.slice(0, 8)}</Link>
                  </td>
                  <td>{x.status}</td>
                </tr>
              ))}
            </AdminTable>
          )}
          {booked && (
            <ExtraWorkForm
              submissionId={sub.id}
              contractorName={contractorQ.data?.business_name ?? 'the contractor'}
              markupRate={extraWorkRate}
            />
          )}
        </>
      )}

      {outreach.lines.emailed.length > 0 && (
        <>
          <div id="outreach" className={s.sectionLabel}>
            Outreach · {outreach.counts.invited} invited
          </div>
          <OutreachStats id={sub.id} counts={outreach.counts} active={show} />
          <div className={p.stageTitle}>{STAGE_TITLES[show]}</div>
          <OutreachList stage={show} lines={outreach.lines[show]} />
        </>
      )}

      {allQuotes.length > 0 && (
        <>
          <div className={s.sectionLabel}>
            Prices, both sides (never shown elsewhere) · commission {Math.round(markupRate * 100)}%
            {markupArm ? ` (split test, arm ${markupArm.toUpperCase()})` : ''}
          </div>
          <AdminTable head={['Label', 'Contractor', 'Contractor price', 'Client price', 'Margin', 'Status', 'Note to the customer', 'Notes to us (historic)']}>
            {allQuotes.map((cq) => {
              const inner = cq.cq as {
                contractor_price_pence: number;
                quote_type: string;
                source: string;
                notes_internal: string | null;
                site_visit_required: boolean;
                contractor: { id: string; business_name: string } | null;
              } | null;
              return (
                <tr key={cq.id} style={cq.withdrawn_at ? { opacity: 0.5 } : undefined}>
                  <td>{cq.contractor_display_label}</td>
                  <td>
                    <ContractorLink id={inner?.contractor?.id}>{inner?.contractor?.business_name ?? '—'}</ContractorLink>
                    {cq.premium && <span style={{ color: '#8a6d00' }}> ★ Pro</span>}
                  </td>
                  <td>
                    {inner ? formatGBP(inner.contractor_price_pence) : '—'}
                    {inner?.quote_type === 'rate' ? ' (rate)' : ''}
                    {inner?.source === 'email_parsed' ? ' · from email' : ''}
                  </td>
                  <td>{formatGBP(cq.client_price_pence)}</td>
                  <td>
                    {inner ? formatGBP(cq.client_price_pence - inner.contractor_price_pence) : '—'}
                    {cq.markup_rate != null && Number(cq.markup_rate) !== markupRate
                      ? ` (${Math.round(Number(cq.markup_rate) * 100)}%)`
                      : ''}
                  </td>
                  <td>
                    {cq.withdrawn_at ? 'withdrawn' : cq.status}
                    {/* An hourly rate posing as a job price, or anything else
                        that shouldn't be in front of the customer. */}
                    {cq.status === 'active' && (
                      <RetractButton submissionId={id} clientQuoteId={cq.id} kind="price" />
                    )}
                  </td>
                  {/* Nothing reviews this before the customer reads it,
                      so the only control is taking it back afterwards. */}
                  <td>
                    {cq.contractor_note ? (
                      <>
                        “{cq.contractor_note}”
                        <RetractButton submissionId={id} clientQuoteId={cq.id} />
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{inner?.notes_internal ?? '—'}</td>
                </tr>
              );
            })}
          </AdminTable>
        </>
      )}

      <div className={s.sectionLabel}>Customer</div>
      {/* "Take my jobs off and close my account" (Samantha, 2 Oct 2026):
          every job under this email, one click, and the numbers stay. */}
      <CloseCustomerButton submissionId={id} customer={sub.contact_name} />

      {messages.length > 0 && (
        <>
          <div className={s.sectionLabel} id="messages">Messages: customer and contractors</div>
          <MessageThreads messages={messages} customer={sub.contact_name} photoUrls={messagePhotoUrls} submissionId={id} />
        </>
      )}

      {visits.length > 0 && (
        <>
          <div className={s.sectionLabel}>Site visits arranged in the messages</div>
          <AdminTable head={['Contractor', 'Visit', 'Suggested by', 'Status', 'Suggested']}>
            {visits.map((v) => (
              <tr key={v.id}>
                <td>
                  {(() => {
                    const c = (v.inv as { contractor: { id: string; business_name: string } | null } | null)?.contractor;
                    return <ContractorLink id={c?.id}>{c?.business_name ?? '—'}</ContractorLink>;
                  })()}
                </td>
                <td>{formatVisitWhen(v.starts_at)}</td>
                <td>{v.proposed_by === 'client' ? 'Customer' : 'Contractor'}</td>
                <td>
                  {v.status}
                  {v.cancelled_by ? ` (by ${v.cancelled_by === 'client' ? 'customer' : v.cancelled_by})` : ''}
                </td>
                <td>{formatDateTime(v.created_at)}</td>
              </tr>
            ))}
          </AdminTable>
        </>
      )}

      {events.length > 0 && (
        <>
          <div className={s.sectionLabel}>Event log</div>
          <AdminTable head={['When', 'Event', 'Actor', 'Reason']}>
            {events.map((e, i) => (
              <tr key={i}>
                <td>{formatDateTime(e.created_at)}</td>
                <td>
                  {e.event_type === 'status_change'
                    ? `${e.from_status ?? '·'} → ${e.to_status ?? '·'}`
                    : jobEventLabel(e.event_type)}
                </td>
                <td>{e.actor_type}</td>
                <td>{jobEventReason(e.reason)}</td>
              </tr>
            ))}
          </AdminTable>
        </>
      )}

      <div className={s.sectionLabel}>What they wrote</div>
      {/* overflowWrap: a customer's text can arrive as one unbroken token
          (every space encoded as a plus sign, once) and otherwise runs off the
          screen on a phone. */}
      <p style={{ whiteSpace: 'pre-wrap', maxWidth: 640, overflowWrap: 'anywhere' }}>{sub.raw_text}</p>
      {sub.location_raw && (
        <p style={{ color: 'var(--ink-2)', overflowWrap: 'anywhere' }}>Location field: {sub.location_raw}</p>
      )}

      <div className={s.sectionLabel}>Parse attempts</div>
      {(parses ?? []).length === 0 ? (
        <div className={s.empty}>No parse log rows for this submission.</div>
      ) : (
        (parses ?? []).map((p) => (
          <div key={p.id} style={{ marginBottom: 20 }}>
            <div className={s.dLabel}>
              {formatDateTime(p.created_at)} · {p.parse_source ?? '—'}
              {p.latency_ms !== null ? ` · ${p.latency_ms}ms` : ''}
              {p.error ? ` · error: ${p.error}` : ''}
            </div>
            <pre style={{ fontSize: 12, overflowX: 'auto', background: 'var(--cream)', padding: 12, borderRadius: 6 }}>
              {'Model output:\n'}
              {p.model_output ? JSON.stringify(p.model_output, null, 2) : '(none)'}
              {'\n\nDeterministic output:\n'}
              {JSON.stringify(p.deterministic_output, null, 2)}
            </pre>
          </div>
        ))
      )}

      {/* Last on the page on purpose: this is for test jobs and junk, and it
          should never sit next to the controls used on real ones. */}
      <div className={s.sectionLabel}>Delete</div>
      <DeleteJobButton submissionId={sub.id} status={sub.status} />
    </div>
  );
}

/**
 * The contractor's own statement of what their invoice comes to, against the
 * quote. A difference waits here for a decision (InvoiceAmountPanel).
 */
function InvoiceAmountLine({
  submissionId,
  row,
  markupRate,
  feeBales = null,
  feeCapPence = null,
  feeFloorPence = null,
  feeAbsorbsCard = false,
  clientPricePence,
  paidOut,
}: {
  submissionId: string;
  row: {
    quoted_pence: number;
    invoiced_pence: number;
    note: string | null;
    status: string;
    client_before_pence: number | null;
    client_after_pence: number | null;
    decided_at: string | null;
    decision_note: string | null;
    recorded_by: string | null;
  };
  markupRate: number;
  /** Hay: the bales the £2-a-bale fee was charged on. */
  feeBales?: number | null;
  /** The fee cap the price was set with (null = £100). */
  feeCapPence?: number | null;
  feeFloorPence?: number | null;
  feeAbsorbsCard?: boolean;
  clientPricePence: number | null;
  /** A payout is recorded: the question is closed, whatever the invoice said. */
  paidOut: boolean;
}) {
  const who = row.recorded_by ? 'An operator recorded' : 'The contractor confirmed';
  if (row.status === 'matches') {
    return <p>{who} the invoice matches the quote ({formatGBP(row.quoted_pence)}).</p>;
  }
  const head = (
    <p>
      <strong>
        Invoice is {formatGBP(row.invoiced_pence)}, quote was {formatGBP(row.quoted_pence)}
        {row.recorded_by ? ' (recorded by an operator)' : ''}.
      </strong>
      {row.note && <> {row.recorded_by ? 'Reason given' : 'Their reason'}: &ldquo;{row.note}&rdquo;</>}
    </p>
  );
  if (row.status === 'applied') {
    return (
      <>
        {head}
        <p>
          Charged: the customer&rsquo;s total went from{' '}
          {row.client_before_pence != null ? formatGBP(row.client_before_pence) : '?'} to{' '}
          {row.client_after_pence != null ? formatGBP(row.client_after_pence) : '?'}
          {row.decided_at ? ` on ${new Date(row.decided_at).toLocaleString('en-GB')}` : ''}.
          {row.decision_note ? ` ${row.decision_note}` : ''}
        </p>
      </>
    );
  }
  if (row.status === 'declined') {
    return (
      <>
        {head}
        <p>
          Declined: paying the quoted amount
          {row.decided_at ? ` (${new Date(row.decided_at).toLocaleString('en-GB')})` : ''}.
          {row.decision_note ? ` ${row.decision_note}` : ''}
        </p>
      </>
    );
  }
  if (paidOut) {
    return (
      <>
        {head}
        <p>The payout has been recorded, so this can&rsquo;t be applied now.</p>
      </>
    );
  }
  const newTotal = computeClientPricePence(row.invoiced_pence, markupRate, feeBales, feeCapPence ?? undefined, feeFloorPence ?? undefined, feeAbsorbsCard);
  const diff = clientPricePence != null ? newTotal - clientPricePence : null;
  return (
    <>
      {head}
      <p>
        At this job&rsquo;s markup the customer&rsquo;s total would be {formatGBP(newTotal)}
        {diff != null && diff !== 0 ? `, ${formatGBP(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than now` : ''}.
        Applying it re-prices the job and emails them for whatever that leaves unpaid, by card on
        their job page or bank transfer; any open balance request is replaced.
      </p>
      <InvoiceAmountPanel
        submissionId={submissionId}
        applyLabel={diff != null && diff > 0 ? `Charge the customer ${formatGBP(diff)} more` : 'Apply the invoiced amount'}
      />
    </>
  );
}
