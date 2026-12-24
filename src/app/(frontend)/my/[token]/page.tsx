import type { Metadata } from 'next';
import { ContractorAvatar } from '@/components/ContractorAvatar';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getAwardedContractorContact,
  getClientQuoteById,
  getClientQuotes,
  getCompositeWeight, getDepositRate,
  getSubmissionByClientToken,
  signPhotos,
} from '@/lib/sealedQuotes/data';
import { formatGBP, vatNote } from '@/lib/sealedQuotes/money';
import { cancellationQuote } from '@/lib/sealedQuotes/cancellation';
import { MinimalHeader } from '@/components/MinimalHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { JobSpecCard } from '@/components/job/JobSpecCard';
import { StatusTimeline } from './StatusTimeline';
import { PriceList, type ClientQuoteView } from './PriceList';
import { PriceRange } from './PriceRange';
import { getWorkPhotos } from '@/lib/sealedQuotes/workPhotos';
import { ConfirmDone } from './ConfirmDone';
import { InlineRating } from './InlineRating';
import { EditJobForm } from './EditJobForm';
import { PayNow } from './PayNow';
import { SaveToAccount } from './SaveToAccount';
import { CancelJob } from './CancelJob';
import { VisitDecision } from './VisitDecision';
import { WithdrawJob } from './WithdrawJob';
import { getQuotePasses } from '@/lib/sealedQuotes/passes';
import { PayBalance } from './PayBalance';
import { balanceDueLabel, formatDate, formatDateTime } from '@/lib/time';
import { paymentReference } from '@/lib/site';
import { OpenToMarket } from './OpenToMarket';
import { TextAlerts } from './TextAlerts';
import { ukMobile } from '@/lib/sms/ukMobile';
import { ContactUsButton } from '@/components/ContactUsButton';
import { MessageThread } from '@/components/messages/MessageThread';
import { getClientThreads } from '@/lib/sealedQuotes/messages';
import { contractorContactForVisit, getSubmissionVisits, type VisitContact } from '@/lib/sealedQuotes/visits';
import { clientVisitAction, markClientThreadReadAction, sendClientMessageAction } from './actions';
import { after } from 'next/server';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import a from '../../auth.module.css';
import m from './my.module.css';

export const metadata: Metadata = {
  title: 'Your job',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/** The statuses in which a price can still arrive or a contractor still write. */
const TEXTABLE = [
  'confirmed', 'distributed', 'quotes_receiving', 'accepted_awaiting_payment',
  'awarded', 'contacted', 'scheduled', 'variation_pending', 'completed_by_contractor',
];

/**
 * The client portal (§19): the system of record for one job, reached by the
 * emailed magic link. Anonymous, mobile-first — for many clients this is
 * their second-ever interaction with the brand. Renders every status the
 * state machine can produce; language says "price", never "quote".
 */
export default async function ClientPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const js = await getSubmissionByClientToken(token);
  if (!js) notFound();

  // Everything below depends only on the job row, so it all goes in one
  // batch: this page used to make nine to twelve round trips in series
  // before the first byte. The accepted quote is fetched by id with no
  // validity filter: an award outlives its quote's valid-until date.
  const admin = createServiceRoleClient();
  const done = ['completed', 'paid'].includes(js.status);
  const workPhotos = ['in_progress', 'completed_by_contractor', 'completed', 'paid', 'disputed'].includes(js.status) ? await getWorkPhotos(js.id) : [];
  const needQuotes = ['quotes_receiving', 'accepted_awaiting_payment'].includes(js.status);
  // A repeat offered to the customer's previous contractor first
  // (market_opens_at is set only while that offer stands). They chose them by
  // name, so the name is shown here even before any price. A first-refusal
  // job (a new job offered to one contractor before the market) is not
  // theirs to know about: it reads as an ordinary job, with no name and no
  // button to open it up.
  const directOffer = Boolean(js.market_opens_at && js.preferred_contractor_id && !js.first_refusal);
  const [
    userRes,
    ratedRes,
    balanceRes,
    depositRes,
    cancelQuote,
    extraOfRes,
    extrasRes,
    directRes,
    quotes,
    ratingWeight,
    depositRate,
    photos,
    accepted,
    allThreads,
    visits,
    quotePasses,
    contractorContact,
  ] = await Promise.all([
    // Who's looking. Signed in and the job unclaimed is the one moment an
    // account can start, because holding this link is the only proof there
    // is. Free for a customer with no session cookie.
    createClient().then((c) => c.auth.getUser()),
    // One rating per job (§18a), so the done panel can show what they said
    // rather than asking again.
    done ? admin.from('contractor_ratings').select('stars').eq('submission_id', js.id).maybeSingle() : Promise.resolve({ data: null }),
    // The balance after sign-off (terms 7.2): due, failed, or already settled.
    done
      ? admin
          .from('job_payments')
          .select('amount_pence, status, due_at, created_at')
          .eq('submission_id', js.id)
          .eq('kind', 'balance')
          .in('status', ['requested', 'due', 'failed'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // What the customer has paid to book it, for the full refund a declined
    // revision gives back.
    js.status === 'variation_pending'
      ? admin.from('job_payments').select('amount_pence').eq('submission_id', js.id).eq('kind', 'deposit').eq('status', 'paid')
      : Promise.resolve({ data: null }),
    // Only quoted while cancelling is actually on offer — 9.1 is "before the
    // work starts", and after that 9.3 needs a person, not a button.
    ['awarded', 'contacted', 'scheduled'].includes(js.status) ? cancellationQuote(js.id) : Promise.resolve(null),
    // Extra work on a booked job is booked as a job of its own
    // (20260926090000). Each side links to the other.
    js.extra_work_of
      ? admin.from('job_submissions').select('client_token, service_verbatim, service:services (name)').eq('id', js.extra_work_of).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from('job_submissions').select('client_token, service_verbatim, status').eq('extra_work_of', js.id).order('created_at'),
    directOffer
      ? admin.from('contractors').select('business_name').eq('id', js.preferred_contractor_id!).maybeSingle()
      : Promise.resolve({ data: null }),
    needQuotes ? getClientQuotes(js.id) : Promise.resolve([]),
    needQuotes ? getCompositeWeight() : Promise.resolve(0.3),
    getDepositRate(),
    signPhotos(js.photo_paths),
    js.accepted_client_quote_id ? getClientQuoteById(js.accepted_client_quote_id) : Promise.resolve(null),
    // Closed, silent threads included: the ones with a visit on them stay
    // (the "called off" email points here), and which those are is only
    // known once the visits are in.
    getClientThreads(js.id, true),
    getSubmissionVisits(js.id),
    needQuotes ? getQuotePasses(js.id) : Promise.resolve({ live: [], all: [] }),
    // From booking until sign-off, while there is something to arrange.
    ['awarded', 'contacted', 'scheduled', 'in_progress', 'variation_pending', 'completed_by_contractor'].includes(js.status) &&
    js.awarded_contractor_id
      ? getAwardedContractorContact(js.awarded_contractor_id)
      : Promise.resolve(null),
  ]);
  // Prices passed on, and prices that came after a pass on the same
  // contractor's earlier one — those are shown as new.
  const passMap = Object.fromEntries(quotePasses.live.map((p) => [p.clientQuoteId, p.reason]));
  const passedContractors = new Set(quotePasses.all.map((p) => p.contractorId));
  const newSincePass = quotePasses.all.length
    ? (
        await createServiceRoleClient()
          .from('client_quotes')
          .select('id, contractor_id, created_at')
          .in('id', quotes.map((q) => q.id))
      ).data
        ?.filter(
          (q) =>
            !passMap[q.id] &&
            passedContractors.has(q.contractor_id) &&
            quotePasses.all.some((p) => p.contractorId === q.contractor_id && p.createdAt < q.created_at),
        )
        .map((q) => q.id) ?? []
    : [];
  const user = userRes.data.user;
  const claimable = !js.customer_id;
  const mine = Boolean(user) && js.customer_id === user?.id;
  const rated = ratedRes.data;
  const balance = balanceRes.data;
  const depositPaidLabel =
    js.status === 'variation_pending' ? formatGBP(depositRes.data?.reduce((n, r) => n + r.amount_pence, 0) ?? 0) : '';
  const extraOf = extraOfRes.data;
  const extras = extrasRes.data ?? [];
  const isExtra = Boolean(js.extra_work_of);
  const firstRefusalOpen = Boolean(js.first_refusal && js.market_opens_at);
  const directName = directOffer ? (directRes.data?.business_name ?? 'your contractor') : null;
  const threads = allThreads.filter(
    (t) => t.state !== 'closed' || t.messages.length > 0 || visits.has(t.invitationId) || t.suspended,
  );

  // Record that these prices have been seen, so the contractor who sent one
  // knows it reached the customer. First view only — the function ignores
  // rows that already carry a timestamp, so this never becomes a log of
  // someone's visits. After the response: a write has no place on the
  // customer's wait, and its failure must not cost them their page.
  if (needQuotes) {
    after(async () => {
      const { error } = await admin.rpc('sq_mark_quotes_viewed', { p_submission_id: js.id });
      if (error) console.error('[sq] mark viewed failed:', error.message);
    });
  }

  const service = (js.service as { id: number; name: string } | null)?.name ?? js.service_verbatim;
  const county = (js.county as { name: string } | null)?.name ?? null;
  const first = js.contact_name?.split(/\s+/)[0] ?? 'there';
  const visitsToAnswer = threads
    .filter((t) => t.state === 'pre_award')
    .reduce(
      (n, t) => n + (visits.get(t.invitationId) ?? []).filter((v) => v.status === 'proposed' && v.proposedBy === 'contractor').length,
      0,
    );
  // Whoever is coming onto their land, for each visit they've agreed. The
  // one read that has to wait for another.
  const visitContacts = new Map<string, VisitContact | null>(
    await Promise.all(
      [...visits]
        .filter(([, list]) => list.some((v) => v.status === 'accepted' || v.status === 'held'))
        .map(async ([id]) => [id, await contractorContactForVisit(id)] as const),
    ),
  );

  const spec = {
    service,
    serviceVerbatim: js.service_verbatim,
    areaValue: js.area_value,
    areaUnit: js.area_unit,
    areaMapped: js.area_mapped_value,
    areaSource: js.area_source,
    urgency: js.urgency,
    targetDate: js.target_date,
    accessNotes: js.access_notes,
    obstacles: js.obstacles,
    gateWidth: js.gate_width,
    gateW3w: js.gate_w3w,
    conditions: (js.service_attributes ?? {}) as Record<string, unknown>,
    location: js.postcode,
    county,
    photos,
  };

  return (
    <div className={a.wrap}>
      <MinimalHeader />
      <main className={a.main}>
        <div className={a.narrow}>
          <div className={a.eyebrow}>Your job</div>
          <h1 className={a.title}>{service ?? 'Your job'}</h1>
          <StatusTimeline status={js.status} />
          {extraOf && (
            <p className={a.sub}>
              Extra work on your{' '}
              <Link href={`/my/${extraOf.client_token}`}>
                {(extraOf.service as { name: string } | null)?.name ??
                  extraOf.service_verbatim ??
                  'earlier'}{' '}
                job
              </Link>
              .
            </p>
          )}
          {/* The threads sit below the prices; say when something is waiting. */}
          {threads.some((t) => t.unread > 0) ? (
            <a className={m.messagesJump} href="#messages">
              Messages ({threads.reduce((n, t) => n + t.unread, 0)} new) ↓
            </a>
          ) : (
            visitsToAnswer > 0 && (
              <a className={m.messagesJump} href="#messages">
                A site visit to answer ↓
              </a>
            )
          )}

          {/* Texts for this job: prices in, contractors writing. Offered while
              either can still happen. */}
          {TEXTABLE.includes(js.status) && (
            <TextAlerts
              token={token}
              on={js.notify_sms}
              phone={js.sms_phone}
              suggested={js.contact_phone && ukMobile(js.contact_phone) ? js.contact_phone : null}
            />
          )}

          {/* ── Pre-quotes ─────────────────────────────────────────── */}
          {(js.status === 'confirmed' || js.status === 'distributed') &&
            (isExtra ? (
              <p className={a.sub}>
                Hi {first}, we&rsquo;ve asked {directName ?? 'your contractor'} to price
                the extra work, and we&rsquo;ll email you when it&rsquo;s in.
              </p>
            ) : directName && js.market_opens_at ? (
              <>
                <p className={a.sub}>
                  Hi {first}, we&rsquo;ve asked {directName} to price your job first.
                  If they can&rsquo;t by {formatDateTime(js.market_opens_at)}, we&rsquo;ll
                  send it to other contractors who cover {county ?? 'your area'}, or you
                  can do that now.
                </p>
                <OpenToMarket token={token} label="Get prices from other contractors now" />
              </>
            ) : (
              <p className={a.sub}>
                Hi {first}, we&rsquo;re putting your job in front of contractors who
                cover {county ?? 'your area'}. Prices appear here as they come in, and
                we&rsquo;ll email you when the first one arrives.
              </p>
            ))}

          {/* ── Live prices ────────────────────────────────────────── */}
          {js.status === 'quotes_receiving' && (
            <>
              <p className={a.sub}>
                {isExtra
                  ? js.extra_work_origin === 'contractor'
                    ? `${directName ?? 'Your contractor'} has suggested some extra work on your job and priced it. It's entirely up to you. Nothing happens unless you accept it.`
                    : `${directName ?? 'Your contractor'} has priced the extra work you asked for.`
                  : quotes.length === 1
                  ? firstRefusalOpen
                    ? 'One price so far.'
                    : 'One price so far. More may follow.'
                  : `${quotes.length} prices to choose from.`}{' '}
                Nothing is booked until you accept {isExtra ? 'it' : 'one'} and pay the deposit
                {isExtra ? '.' : ', and you can have any of them out to look at the site first, without paying anything.'}
              </p>
              <PriceRange prices={(quotes as ClientQuoteView[]).filter((q) => !passMap[q.id]).map((q) => q.client_price_pence)} />
              <PriceList
                token={token}
                quotes={quotes as ClientQuoteView[]}
                ratingWeight={ratingWeight}
                depositRate={depositRate}
                visitThreads={Object.fromEntries(
                  threads
                    // Not while a visit is already agreed: the thread shows
                    // no proposer then, so there would be nothing to open.
                    .filter(
                      (t) =>
                        t.state === 'pre_award' &&
                        !t.moderated &&
                        !(visits.get(t.invitationId) ?? []).some((v) => v.status === 'accepted' && !v.past),
                    )
                    .map((t) => [t.name, t.invitationId]),
                )}
                passes={passMap}
                newSincePass={newSincePass}
              />
              {directName && !isExtra && (
                <>
                  <p className={a.sub}>
                    You asked {directName} first, so only their price is here. Want to
                    compare?
                  </p>
                  <OpenToMarket token={token} label="Also get prices from other contractors" />
                </>
              )}
              {/* The terms open with "read these before you accept a price",
                  so this is where they have to be — not only in the footer. */}
              <p className={a.sub}>
                {depositRate < 1 && (
                  <>
                    You pay {Math.round(depositRate * 100)}% now to book, and the rest
                    once the work&rsquo;s done, you&rsquo;ve confirmed it and your
                    contractor has invoiced.{' '}
                  </>
                )}
                Accepting a price means agreeing to our{' '}
                <Link href="/customer-terms">
                  customer terms and conditions
                </Link>{' '}
                and{' '}
                <Link href="/service-charter">service charter</Link>, which
                set out what we do if anything goes wrong.
              </p>
            </>
          )}

          {/* ── Awaiting payment ───────────────────────────────────── */}
          {js.status === 'accepted_awaiting_payment' && accepted && (
            <PayNow
              token={token}
              quoteId={accepted.id}
              label={accepted.contractor_display_label}
              amountLabel={`${formatGBP(accepted.client_price_pence)}${
                vatNote(accepted.price_basis) ? ` (${vatNote(accepted.price_basis)})` : ''
              }`}
            />
          )}

          {/* ── Booked ─────────────────────────────────────────────── */}
          {['awarded', 'contacted', 'scheduled', 'in_progress'].includes(js.status) && (
            <div className={m.awardPanel}>
              <p>
                {accepted?.contractor_avatar_url && (
                  <ContractorAvatar
                    url={accepted.contractor_avatar_url}
                    name={accepted.contractor_real_name}
                    size={44}
                    className={m.awardPic}
                  />
                )}
                <strong>{accepted?.contractor_real_name ?? 'Your contractor'}</strong> has
                your job
                {accepted
                  ? ` at ${formatGBP(accepted.client_price_pence)}${
                      vatNote(accepted.price_basis) ? ` (${vatNote(accepted.price_basis)})` : ''
                    }`
                  : ''}
                . Your
                deposit is paid; the rest is due once the work is done and
                you&rsquo;ve confirmed it.
              </p>
              {js.visit_status === 'awaiting_visit' ? (
                <p>
                  This price is subject to a site visit. They&rsquo;ll be in touch to arrange it,
                  then confirm the price or send you a revised one
                  {js.visit_due_at ? ` by ${formatDate(js.visit_due_at)}` : ''}. If it changes, you can
                  decline and have your deposit back in full.
                </p>
              ) : (
                <p>They&rsquo;ll be in touch within 24 hours to arrange it.</p>
              )}
            </div>
          )}

          {contractorContact && (
            <div className={m.contactPanel}>
              <h2>Your contractor&rsquo;s details</h2>
              <dl>
                <dt>Business</dt>
                <dd>{contractorContact.business_name}</dd>
                {contractorContact.contact_name &&
                  contractorContact.contact_name !== contractorContact.business_name && (
                    <>
                      <dt>Name</dt>
                      <dd>{contractorContact.contact_name}</dd>
                    </>
                  )}
                {contractorContact.phone && (
                  <>
                    <dt>Phone</dt>
                    <dd>
                      <a href={`tel:${contractorContact.phone.replace(/\s/g, '')}`}>{contractorContact.phone}</a>
                    </dd>
                  </>
                )}
                {contractorContact.email && (
                  <>
                    <dt>Email</dt>
                    <dd>
                      <a href={`mailto:${contractorContact.email}`}>{contractorContact.email}</a>
                    </dd>
                  </>
                )}
              </dl>
            </div>
          )}

          {/* ── A price revised after the site visit ───────────────── */}
          {js.status === 'variation_pending' && js.visit_status === 'revised' && accepted && (
            <VisitDecision
              token={token}
              contractorName={accepted.contractor_real_name ?? 'Your contractor'}
              oldLabel={formatGBP(accepted.client_price_pence)}
              newLabel={formatGBP(js.visit_revised_client_pence ?? 0)}
              reason={js.visit_revision_reason ?? ''}
              depositLabel={depositPaidLabel}
            />
          )}

          {/* ── Taking an open job back ────────────────────────────── */}
          {['confirmed', 'distributed', 'quotes_receiving', 'accepted_awaiting_payment'].includes(js.status) && (
            <WithdrawJob
              token={token}
              contractors={threads.map((t) => ({ label: t.name, invitationId: t.invitationId }))}
              hasAccount={Boolean(js.customer_id)}
            />
          )}

          {/* ── Cancelling before work starts (terms 9.1) ──────────── */}
          {cancelQuote && (
            <CancelJob
              token={token}
              refundLabel={formatGBP(cancelQuote.refund)}
              feeLabel={formatGBP(cancelQuote.fee)}
              refundPence={cancelQuote.refund}
            />
          )}

          {/* ── Contractor says it's finished ──────────────────────── */}
          {js.status === 'completed_by_contractor' && (
            <ConfirmDone
              token={token}
              contractorName={accepted?.contractor_real_name ?? 'Your contractor'}
            />
          )}

          {claimable && <SaveToAccount token={token} signedIn={Boolean(user)} />}
          {mine && (
            <p className={a.sub}>
              This job is on your account. <Link href="/my">See all your jobs →</Link>
            </p>
          )}

          {/* ── Done ───────────────────────────────────────────────── */}
          {(js.status === 'completed' || js.status === 'paid') && (
            <div className={m.awardPanel}>
              <p>
                All done{js.status === 'paid' ? ' and paid in full' : ''}:{' '}
                {accepted?.contractor_real_name ?? 'your contractor'} did the work.
              </p>
              {balance && (
                <PayBalance
                  token={token}
                  amountLabel={formatGBP(balance.amount_pence)}
                  // On receipt since 2026-10-24; a balance opened under the
                  // earlier 7-day terms keeps its date (balanceDueLabel).
                  dueLabel={balanceDueLabel(balance.due_at, balance.created_at)}
                  mode={balance.status === 'due' ? 'due' : balance.status === 'failed' ? 'failed' : 'requested'}
                  reference={paymentReference(js.id)}
                />
              )}
              {rated ? (
                <p>
                  You rated this job {'★'.repeat(rated.stars)}
                  {'☆'.repeat(5 - rated.stars)}. Thank you.
                </p>
              ) : (
                <>
                  <p>A rating helps the next customer choose. It takes a moment.</p>
                  <InlineRating token={token} />
                </>
              )}
            </div>
          )}

          {/* ── Terminals ──────────────────────────────────────────── */}
          {js.status === 'no_matches' && (
            <p className={a.sub}>
              We don&rsquo;t currently have contractors covering{' '}
              {county ?? 'your area'} for this kind of work. We&rsquo;re sorry. Coverage
              is growing, and we&rsquo;ll let you know if that changes.
            </p>
          )}
          {js.status === 'no_quotes' && (
            <p className={a.sub}>
              We put your job to contractors in {county ?? 'your area'}, but none priced
              it within the week. That&rsquo;s usually about their diaries, not your job.
              You&rsquo;re welcome to post it again.
            </p>
          )}
          {js.status === 'expired' && (
            <p className={a.sub}>
              The prices on this job have lapsed. You&rsquo;re welcome to post the job
              again whenever suits.
            </p>
          )}
          {js.status === 'cancelled' && <p className={a.sub}>This job was cancelled.</p>}

          {extras.length > 0 && (
            <p className={a.sub}>
              Extra work on this job:{' '}
              {extras.map((x, i) => (
                <span key={x.client_token}>
                  {i > 0 ? ', ' : ''}
                  <Link href={`/my/${x.client_token}`}>{x.service_verbatim ?? 'extra work'}</Link>
                </span>
              ))}
              .
            </p>
          )}

          {/* ── The work, before and after (PRD task 9) ─────────────── */}
          {workPhotos.length > 0 && (
            <>
              <div className={a.groupTitle} style={{ marginTop: 28 }}>
                Before and after
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                {workPhotos.map((p) => (
                  <figure key={p.id} style={{ margin: 0 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={`${p.phase} photo`} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 12 }} />
                    <figcaption style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4, textTransform: 'capitalize' }}>{p.phase}</figcaption>
                  </figure>
                ))}
              </div>
            </>
          )}

          {/* ── Messages ───────────────────────────────────────────── */}
          {threads.length > 0 && (
            <>
              <div id="messages" className={a.groupTitle} style={{ marginTop: 28 }}>
                Messages
              </div>
              {threads.map((t) => (
                <MessageThread
                  key={t.invitationId}
                  me="client"
                  otherName={t.name}
                  messages={t.messages}
                  unread={t.unread}
                  intro={
                    t.state === 'pre_award'
                      ? `Ask ${t.name} anything about the job, or suggest a time for them to see the site. Leave out phone numbers and emails. The contractor you book gets your details when you accept their price or a visit.`
                      : t.state === 'post_award'
                        ? `Message ${t.name} about arranging the work. They get an email when you do.`
                        : undefined
                  }
                  suspended={t.suspended}
                  notice={
                    t.state === 'pre_award' && t.moderated
                      ? `Messages in this conversation are checked by us before they are passed on, so a reply can take a few hours. Please keep phone numbers and your address out until you have accepted a price.`
                      : undefined
                  }
                  action={t.state === 'closed' ? null : sendClientMessageAction}
                  closedNote="This conversation has closed."
                  hidden={{ token, invitation_id: t.invitationId }}
                  markRead={markClientThreadReadAction.bind(null, token, t.invitationId)}
                  visits={visits.get(t.invitationId)}
                  // Moderation holds back exactly what a visit would hand over.
                  visitAction={t.state === 'pre_award' && !t.moderated ? clientVisitAction : null}
                  visitContact={visitContacts.get(t.invitationId) ?? null}
                />
              ))}
            </>
          )}

          <div className={a.groupTitle} style={{ marginTop: 28 }}>
            What you told us
          </div>
          <JobSpecCard spec={spec} />
          {/* This used to say "reply to your confirmation email and we'll fix
              it", which is how corrections actually arrived: by email, applied
              by hand. While the job is still being priced they can now do it
              themselves. After it is awarded the money has moved and the old
              line is still the right answer. */}
          {['confirmed', 'distributed', 'quotes_receiving'].includes(js.status) ? (
            <EditJobForm
              token={token}
              initial={{
                description: js.service_verbatim,
                areaValue: js.area_value,
                areaUnit: js.area_unit,
                urgency: js.urgency,
                targetDate: js.target_date,
                accessNotes: js.access_notes,
                obstacles: js.obstacles,
              }}
            />
          ) : (
            <p className={m.fixLine}>
              Something wrong with the details? Reply to your confirmation email and
              we&rsquo;ll fix it.
            </p>
          )}

          <ContactUsButton
            subject={`About my job: ${service ?? 'land work'}${js.postcode ? `, ${js.postcode}` : ''} (ref ${js.id.slice(0, 8)})`}
            body={`\n\nJob page: ${process.env.NEXT_PUBLIC_SITE_URL || 'https://www.emmerdaleagriculture.com'}/my/${token}`}
            note="A question about your job, a price or a payment?"
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
