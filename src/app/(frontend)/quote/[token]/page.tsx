import Link from 'next/link';
import { MEMBERSHIP_PRICES } from '@/lib/membership';
import { FREE_JOB_LIMIT, MONTHLY_LIMIT_MESSAGE, PAID_ONLY_MESSAGE } from '@/lib/sealedQuotes/messageText';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { jobAcres } from '@/lib/jobParse/geometry';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { isAppUserAgent } from '@/lib/appMode';
import { getInvitationByToken, getLiveQuote, signPhotos } from '@/lib/sealedQuotes/data';
import { getServices } from '@/lib/reference';
import { formatGBP, formatRate, vatNote } from '@/lib/sealedQuotes/money';
import { timeLeft, formatDate, formatDateTime } from '@/lib/time';
import { MinimalHeader } from '@/components/MinimalHeader';
import { Breadcrumb } from '@/components/Breadcrumb';
import { SiteFooter } from '@/components/SiteFooter';
import { JobSpecCard } from '@/components/job/JobSpecCard';
import { BoundaryPreview } from '@/components/job/BoundaryPreview';
import type { BoundaryPolygon } from '@/lib/jobParse/geometry';
import { PricePosition } from './PricePosition';
import { QuoteForm } from './QuoteForm';
import { HayStockInvite } from './HayStockInvite';
import { HAY_SERVICE_ID } from '@/lib/hay/catalog';
import { CustomerContact, type RevealedContact } from './CustomerContact';
import { DeclineForm } from './DeclineForm';
import { ContactUsButton } from '@/components/ContactUsButton';
import { MessageThread } from '@/components/messages/MessageThread';
import { getModeratedUntil, getThreadMessages, getThreadState } from '@/lib/sealedQuotes/messages';
import { customerContactForVisit, getThreadVisits, visitBlocked } from '@/lib/sealedQuotes/visits';
import { getPassOnCurrentPrice } from '@/lib/sealedQuotes/passes';
import { contractorVisitAction, markContractorThreadReadAction, sendContractorMessageAction } from './actions';
import a from '../../auth.module.css';
import q from './quote.module.css';

export const metadata: Metadata = {
  title: 'Price this job',
  robots: { index: false, follow: false },
};

// The token is the auth — every load is a live lookup.
export const dynamic = 'force-dynamic';

/**
 * The contractor price page (§17): reached from the invitation email, no
 * login. Viewing is itself an event (it is what "viewed" means); pricing and
 * declining post to the single RPC write path.
 */
export default async function QuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invitation = await getInvitationByToken(token);
  if (!invitation || !invitation.submission) notFound();

  const js = invitation.submission;
  const service = js.service as { id: number; name: string; area_priced: boolean } | null;
  const county = (js.county as { name: string } | null)?.name ?? null;

  // Viewing is itself an event (it is what "viewed" means), but a write
  // has no place on the contractor's wait: recorded after the response.
  const admin = createServiceRoleClient();
  // The app's own frame, by its user agent: the ?app=1 cookie is a look at
  // the styling in a browser, not an app open. Read now, while the request
  // is still here: after() runs once it has gone.
  const inApp = isAppUserAgent((await headers()).get('user-agent'));
  after(async () => {
    const { error } = await admin.rpc('record_invitation_view', { p_token: token, p_in_app: inApp });
    if (error) console.error('[sq] record view failed:', error.message);
  });
  // Everything depends only on the invitation: one round trip, not four.
  const [live, photos, positionRes, threadState, threadMessages, moderatedUntil, visits, visitBlock, passed, contractorRes, hayListingRes] = await Promise.all([
    getLiveQuote(js.id, invitation.contractor_id),
    signPhotos(js.photo_paths),
    // Where their price sits, and whether the customer has seen it. Returns no
    // row until enough others have priced — the threshold is enforced in SQL,
    // so nothing here decides what is safe to show.
    admin
      .rpc('sq_quote_position', {
        p_submission_id: js.id,
        p_contractor_id: invitation.contractor_id,
      })
      .then((r) => r, (e) => {
        console.error('[sq] quote position failed:', e);
        return { data: null };
      }),
    getThreadState(invitation.id),
    getThreadMessages(invitation.id, 'contractor'),
    getModeratedUntil(invitation.contractor_id),
    getThreadVisits(invitation.id),
    visitBlocked(invitation.id, 'contractor'),
    getPassOnCurrentPrice(js.id, invitation.contractor_id),
    admin.from('contractors').select('status, paid_only_since').eq('id', invitation.contractor_id).maybeSingle(),
    // Any listing at all, removed or off sale included: they know the shop.
    service?.id === HAY_SERVICE_ID
      ? admin.from('hay_listings').select('id').eq('contractor_id', invitation.contractor_id).limit(1)
      : null,
  ]);
  // Suspended: the thread is the banner alone, and the words stay on the server.
  const suspended = contractorRes.data?.status === 'suspended';
  const messages = suspended ? [] : threadMessages;
  // A failed read (data null) shows nothing rather than inviting a supplier
  // who already lists.
  const inviteToList = !suspended && hayListingRes?.data?.length === 0;
  // An agreed visit is the one thing before award that shows the contractor
  // where the customer is and how to reach them. Read only when there is one
  // to show it for, and not once the thread has closed around a job that
  // went elsewhere: they met the customer, but the address does not stay on
  // this page afterwards.
  const visitContact =
    threadState !== 'closed' && visits.some((v) => v.status === 'accepted' || v.status === 'held')
      ? await customerContactForVisit(js.id)
      : null;
  const position = (positionRes?.data as
    | {
        price_rank: number;
        price_total: number;
        price_position: number | null;
        viewed_at: string | null;
      }[]
    | null)?.[0] ?? null;
  // Offered to this contractor alone until market_opens_at: a repeat the
  // customer asked them for again, or a new job under first refusal.
  const offer = js;
  const unread = messages.filter((m) => m.sender === 'client' && !m.read).length;
  const directToYou =
    Boolean(offer?.market_opens_at) && offer?.preferred_contractor_id === invitation.contractor_id;
  // A premium window: this job is with premium members only, until it lapses
  // or every one of them has priced or passed.
  const premiumFirst =
    Boolean(invitation.premium_offer && offer?.premium_window && offer?.market_opens_at) &&
    new Date(offer!.market_opens_at!) > new Date();
  // The Open head start inside that window: Open members alone until
  // open_first_until, when the Premium members in range join them.
  const openFirst =
    premiumFirst && Boolean(invitation.open_first && offer?.open_first_until) &&
    new Date(offer!.open_first_until!) > new Date();
  // The no-reply rule's deadline runs from the window's start (24 hours,
  // sq_premium_reply_hours): a member invited at the Open hand-off has
  // less than a full day, so the banner names the time.
  const replyBy = offer?.premium_started_at
    ? formatDateTime(new Date(new Date(offer.premium_started_at).getTime() + 24 * 3600_000).toISOString())
    : null;
  const jobOpen =
    ['distributed', 'quotes_receiving', 'accepted_awaiting_payment'].includes(js.status) &&
    !['declined', 'closed_awarded', 'closed_stale'].includes(invitation.status);

  const acres = jobAcres(js);

  // What this contractor's price would carry (PRD task 9's keypad): the
  // job's stored rate, or premium's where that is lower — the choice
  // submit_contractor_quote makes when the price lands. Read, never
  // assigned: sq_job_markup_rate stamps a split-test arm on first use, and
  // a page view must not do that, so a job with no stamp yet shows the
  // standard rate and the keypad says so.
  const [stampRes, premRes, openRes, premRateRes, stdRateRes, openedHoursRes, openRateRes] = await Promise.all([
    admin.from('job_submissions').select('markup_rate').eq('id', js.id).maybeSingle(),
    admin.rpc('contractor_is_premium', { p_contractor_id: invitation.contractor_id }),
    admin.rpc('contractor_is_open', { p_contractor_id: invitation.contractor_id }),
    admin.rpc('app_config_num', { p_key: 'sq_premium_markup_rate', p_default: 0.05 }),
    admin.rpc('app_config_num', { p_key: 'sq_markup_rate', p_default: 0.15 }),
    admin.rpc('app_config_num', { p_key: 'sq_premium_opened_reply_hours', p_default: 6 }),
    admin.rpc('app_config_num', { p_key: 'sq_open_markup_rate', p_default: 0.03 }),
  ]);
  const premiumRate = Number(premRateRes.data ?? 0.05);
  const isPremium = Boolean(premRes.data);
  // Opening the job starts its own clock (sq_premium_opened_reply_hours): a
  // member who has opened it and not priced, passed or written counts as
  // passed for the hold (sq_premium_opened_unanswered). The banner names
  // this member's own deadline only while it still applies: not on the very
  // first view (opened_at is recorded after the response), not once they
  // have messaged the customer, and not once it has gone by.
  const openedHours = Number(openedHoursRes.data ?? 6);
  const openedDeadline = invitation.opened_at
    ? new Date(new Date(invitation.opened_at).getTime() + openedHours * 3600_000)
    : null;
  const openedBy =
    openedDeadline && openedDeadline > new Date() && !messages.some((m) => m.sender === 'contractor')
      ? formatDateTime(openedDeadline.toISOString())
      : null;
  // The same predicate the send action exempts with (messageRefusal open=true),
  // so what the thread says and what it enforces come from one answer. Not
  // `revealed`: that also fails on a closed job or a transient RPC error.
  const isOpen = openRes.data === true;
  // A second contact attempt (contractor_paid_only, 20261126200000): the job
  // is still theirs to read and pass on, but pricing it and writing to the
  // customer before award wait for a paid membership.
  const paidOnly = Boolean(contractorRes.data?.paid_only_since) && !isPremium;
  // Free accounts price or message on FREE_JOB_LIMIT jobs a calendar month
  // (20261129220000); a job they've already priced or messaged on stays open. Only asked on a live
  // job, and only of a free account.
  const [limitRes, usedRes] =
    jobOpen && !isPremium && !paidOnly
      ? await Promise.all([
          admin.rpc('sq_free_job_limit_reached', { p_contractor_id: invitation.contractor_id, p_submission_id: js.id }),
          admin.rpc('sq_free_jobs_this_month', { p_contractor_id: invitation.contractor_id }),
        ])
      : [{ data: false }, { data: null }];
  const atMonthlyLimit = limitRes.data === true;
  const freeJobsUsed = typeof usedRes.data === 'number' ? usedRes.data : null;
  // Before award, writing to the customer is closed on the same terms as
  // pricing (sq_post_message refuses monthly_limit / upgrade_required).
  const writeBlocked = threadState === 'pre_award' && (paidOnly || atMonthlyLimit);

  // An Open member sees the customer's details on every live invitation
  // (20261019120000). The RPC decides who and when — not Open, passed, or
  // the job moved on, and it answers with nothing — and records the first
  // look. Read only on a live job, so a closed page never writes.
  let revealed: RevealedContact | null = null;
  if (jobOpen && isPremium) {
    const { data: rev, error: revErr } = await admin.rpc('sq_reveal_contact', { p_token: token });
    if (revErr) console.error('[sq] reveal contact failed:', revErr.message);
    const r = rev as ({ ok: boolean } & RevealedContact) | null;
    if (r?.ok) revealed = r;
  }
  const stamped = stampRes.data?.markup_rate;
  const jobRate = stamped != null ? Number(stamped) : Number(stdRateRes.data ?? 0.15);
  // Premium (the 'open' tier) 3% (20261129190000), Pro 5%, otherwise the job's rate.
  const effectiveRate = isOpen
    ? Math.min(jobRate, premiumRate, Number(openRateRes.data ?? 0.03))
    : isPremium
      ? Math.min(jobRate, premiumRate)
      : jobRate;

  // Further work the customer also wants, beside the primary service. Operator
  // set; the names in the order they were set.
  const alsoIds = (js.also_service_ids ?? []) as number[];
  const alsoServices: string[] = [];
  if (alsoIds.length > 0) {
    // The taxonomy is memoised reference data: no extra round trip on the
    // contractor's hottest page. Never the primary itself (sq_also_services
    // applies the same rule in SQL).
    const byId = new Map((await getServices()).map((r) => [r.id, r.name]));
    for (const id of alsoIds) {
      const name = byId.get(id);
      if (name && id !== service?.id) alsoServices.push(name);
    }
  }

  const spec = {
    service: service?.name ?? null,
    // What the customer actually wrote. Routing stopped classifying services
    // (8e86e71), so service is null on nearly every job — without this the
    // contractor's "Work" row read "Described by the customer" and the
    // description appeared nowhere on the page.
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
    conditions: (js.service_attributes ?? {}) as Record<string, unknown>,
    location: js.postcode ? js.postcode.split(' ')[0] : null,
    county,
    distanceMiles: invitation.distance_miles,
    photos,
  };

  return (
    <div className={a.wrap}>
      {js.lat !== null && <link rel="preconnect" href="https://api.mapbox.com" />}
      <MinimalHeader />
      <main className={a.main}>
        <div className={a.narrow}>
          {/* No BreadcrumbList: the page is noindex and token-addressed, so
              there is no trail for Google to follow into it. The root is the
              contractor's dashboard rather than the marketing home page —
              everyone who reaches this page came from an invitation email, so
              they have an account to go back to. */}
          <Breadcrumb
            tone="light"
            jsonLd={false}
            skipHome
            items={[{ label: 'Dashboard', href: '/account' }, { label: 'Price this job' }]}
          />
          <div className={a.eyebrow}>Job to price</div>
          <h1 className={a.title}>{service?.name ?? 'Land work'}</h1>
          {alsoServices.length > 0 && (
            <p className={a.sub}>Also wanted: {alsoServices.join(', ')}</p>
          )}
          <p className={a.sub}>
            {spec.location ? `${spec.location}, ` : ''}
            {county ?? ''} ·{' '}
            {revealed
              ? 'the customer’s details are below'
              : 'full address comes if you win the job or agree a site visit'}
          </p>
          {/* The thread sits below the pricing form, which is a long scroll on a
              phone — so say it is there, and how much is waiting, up top. */}
          {(threadState !== 'closed' || messages.length > 0 || suspended) && (
            <a className={q.messagesJump} href="#messages">
              {unread > 0
                ? `Messages (${unread} new) ↓`
                : visits.some((v) => v.status === 'proposed' && v.proposedBy === 'client')
                  ? 'The customer suggested a site visit ↓'
                : messages.length > 0
                  ? `Messages (${messages.length}) ↓`
                  : 'A question before you price? Message the customer ↓'}
            </a>
          )}

          <JobSpecCard spec={spec} />
          {js.lat !== null && js.lng !== null && (
            <BoundaryPreview
              lat={js.lat}
              lng={js.lng}
              boundary={(js.boundary as BoundaryPolygon | null) ?? null}
            />
          )}

          {invitation.status === 'declined' && (
            <div className={q.closedPanel}>
              You passed on this job
              {invitation.decline_reason ? ` (${invitation.decline_reason.replace(/_/g, ' ')})` : ''}.
              Nothing else is needed from you.
            </div>
          )}

          {invitation.status === 'closed_awarded' && (
            <div className={q.closedPanel}>
              This one&rsquo;s been taken. The customer accepted another price before
              yours came in. It happens with first-come jobs. Nothing else is
              needed from you; we&rsquo;ll be in touch when the next job in your
              area comes up.
            </div>
          )}

          {invitation.status === 'closed_stale' && (
            <div className={q.closedPanel}>
              This job has lapsed. The customer didn&rsquo;t take it forward. No
              action needed.
            </div>
          )}

          {/* The winner: invitation stays 'priced' while the job closes around it. */}
          {!jobOpen &&
            invitation.status === 'priced' &&
            js.awarded_contractor_id === invitation.contractor_id && (
              <div className={q.pricedPanel}>
                <strong>You&rsquo;ve got this job.</strong> The customer accepted your
                price and has paid their deposit. Their details and the next steps are
                in{' '}
                <Link href="/won">your won jobs</Link>.
              </div>
            )}

          {!jobOpen &&
            invitation.status === 'priced' &&
            js.awarded_contractor_id !== invitation.contractor_id && (
              <div className={q.closedPanel}>
                This one&rsquo;s closed. The customer accepted another price before
                yours. It happens with first-come jobs; thanks for pricing it.
              </div>
            )}

          {jobOpen && (
            <>
              {revealed && <CustomerContact contact={revealed} />}
              {openFirst ? (
                <div className={q.pricedPanel}>
                  <strong>Premium members first.</strong> Only Premium members have this job until{' '}
                  {formatDateTime(offer!.open_first_until!)}, when Pro members join, sooner
                  if every Premium member has priced or passed. A text left untapped for 2 hours
                  counts as a pass, and so does opening the job and not pricing, passing or
                  messaging the customer within {openedHours} hours
                  {openedBy ? ` (for you, by ${openedBy})` : ''}. It stays with members until{' '}
                  {formatDateTime(offer!.market_opens_at!)}, or until you&rsquo;ve all priced or
                  passed; if no member has priced or messaged the customer{' '}
                  {replyBy ? `by ${replyBy}` : 'within 24 hours'} it goes to other contractors in
                  the area. The customer can accept a price at any time.
                </div>
              ) : premiumFirst ? (
                <div className={q.pricedPanel}>
                  <strong>Members’ first look.</strong> Only members have this job.
                  Price it or message the customer {replyBy ? `by ${replyBy}` : 'within 24 hours'}{' '}
                  and it stays that way until {formatDateTime(offer!.market_opens_at!)}, or until
                  you&rsquo;ve all priced or passed. A text left untapped for 2 hours counts as a
                  pass, and so does opening the job and not pricing, passing or messaging the
                  customer within {openedHours} hours
                  {openedBy ? ` (for you, by ${openedBy})` : ''}. If no
                  member has {replyBy ? 'by then' : 'within 24 hours'} it goes to other
                  contractors in the area. The customer can accept a price at any time.
                </div>
              ) : directToYou && offer?.market_opens_at && new Date(offer.market_opens_at) > new Date() ? (
                <div className={q.pricedPanel}>
                  {offer.first_refusal ? (
                    <>
                      <strong>Offered to you first.</strong> This job is yours alone
                      until {formatDateTime(offer.market_opens_at)}.
                    </>
                  ) : (
                    <>
                      <strong>The customer asked for you again.</strong> This repeat job is
                      offered to you alone until {formatDateTime(offer.market_opens_at)}.
                    </>
                  )}{' '}
                  Price it or pass by then. After that it goes to other contractors in the area.
                </div>
              ) : directToYou && offer?.market_opens_at ? (
                // Window closed with the job still held: they priced in time
                // and keep it. Not first come, first served — nobody else has it.
                <div className={q.pricedPanel}>
                  <strong>Yours alone.</strong> No other contractor has been sent this job.
                </div>
              ) : (
                <div className={q.warnPanel}>
                  <strong>First come, first served.</strong> The customer sees prices
                  as they arrive and can accept at any moment. This job can be gone
                  on day one. Price it within{' '}
                  {js.expires_at ? timeLeft(js.expires_at).replace(' left', '') : '7 days'}, but the
                  sooner you price, the better your chances.
                </div>
              )}

              {live && (
                <div className={q.pricedPanel}>
                  Your current price:{' '}
                  <strong>
                    {live.quote_type === 'rate' && live.rate_value_pence
                      ? formatRate(live.rate_value_pence, live.rate_minimum_pence)
                      : formatGBP(live.contractor_price_pence)}
                  </strong>
                  {vatNote(live.price_basis) ? ` (${vatNote(live.price_basis)})` : ''}{' '}
                  (sent {formatDateTime(live.created_at)}, valid until {live.valid_until}).
                  Send a new price below. The latest one is what the customer sees.
                  {/* The customer passed on this price (20261002170000): the
                      category, and the way back in. Gone once a new price is
                      sent, because that one starts clean. */}
                  {passed && (
                    <>
                      {' '}
                      <strong>
                        The customer passed on this price on {formatDateTime(passed.createdAt)}
                        {passed.reason === 'too_expensive'
                          ? ': it was more than they wanted to pay.'
                          : passed.reason === 'too_far'
                            ? ': they felt you were too far away.'
                            : passed.reason === 'visit_first'
                              ? ': they wanted someone to see the site before pricing.'
                              : passed.reason === 'terms'
                                ? ': something in the price or your note didn’t suit them.'
                                : '.'}
                      </strong>{' '}
                      The job is still open: a revised price shows to them as new.
                    </>
                  )}
                  {/* The customer changed the job after this price was sent. Shown
                      here as well as emailed, because the email is easy to miss and
                      this page is where a price gets revised. Compared as dates, not
                      strings: both are ISO from the same source today, but a lexical
                      comparison would break silently if either ever changed shape. */}
                  {js.amended_at && new Date(js.amended_at) > new Date(live.created_at) && (
                    <>
                      {' '}
                      <strong>
                        The customer corrected the details on{' '}
                        {formatDateTime(js.amended_at)}, after you priced it.
                      </strong>{' '}
                      Check what changed above. Your price still stands. Revise it only
                      if the correction changes what you would charge.
                    </>
                  )}
                  {/* Whether it has actually reached them. Absent entirely
                      until the price has been sent, so it never reads as
                      "not seen" when there was nothing to see. */}
                  <span
                    className={`${q.seen} ${position?.viewed_at ? q.seenYes : q.seenNo}`}
                  >
                    <span className={q.seenDot} aria-hidden="true" />
                    {position?.viewed_at
                      ? `Seen by the customer on ${formatDateTime(position.viewed_at)}`
                      : 'Not opened by the customer yet'}
                  </span>
                </div>
              )}

              {live && inviteToList && <HayStockInvite />}

              {/* Only rendered once enough others have priced — the threshold
                  is decided in SQL, so a thin field simply returns nulls and
                  nothing appears here. */}
              {live && position?.price_rank != null && position.price_total != null && (
                <PricePosition
                  rank={position.price_rank}
                  total={position.price_total}
                  position={position.price_position}
                />
              )}

              {paidOnly ? (
                <div id="price" className={q.closedPanel} role="alert">
                  <strong>You need a paid membership to price this job.</strong> This follows a
                  second attempt to pass contact details or take work off the site, which is
                  against clause 8 of the contractor terms. You still receive every job as before.
                  Join Pro (£{MEMBERSHIP_PRICES.premium.monthly} a month) or Premium (£
                  {MEMBERSHIP_PRICES.open.monthly} a month) and you can price this one straight away.
                  <p style={{ margin: '12px 0 0' }}>
                    <Link href="/account/membership">See membership</Link>
                  </p>
                </div>
              ) : atMonthlyLimit ? (
                <div id="price" className={q.closedPanel} role="alert">
                  <strong>You’ve used your {FREE_JOB_LIMIT} jobs for this month.</strong> Free accounts can
                  price or message on {FREE_JOB_LIMIT} jobs a calendar month; it starts again on the 1st. Join Pro (£
                  {MEMBERSHIP_PRICES.premium.monthly} a month) or Premium (£{MEMBERSHIP_PRICES.open.monthly} a
                  month) to price as many as you like, starting with this one.
                  <p style={{ margin: '12px 0 0' }}>
                    <Link href="/account/membership">See membership</Link>
                  </p>
                </div>
              ) : (
              <div id="price">
                {freeJobsUsed != null && (
                  <p style={{ fontSize: 13, margin: "0 0 8px", color: "var(--ink-3)" }}>
                    Free account: {Math.min(freeJobsUsed, FREE_JOB_LIMIT)} of {FREE_JOB_LIMIT} jobs used this month (priced or messaged on).
                  </p>
                )}
                <QuoteForm
                  token={token}
                  markupRate={effectiveRate}
                  feeBales={
                    service?.id === HAY_SERVICE_ID &&
                    /^[0-9]{1,6}$/.test(String((js.service_attributes as Record<string, unknown> | null)?.bale_count ?? ''))
                      ? Number((js.service_attributes as Record<string, unknown>).bale_count) || null
                      : null
                  }
                  premium={isPremium}
                  open={isOpen}
                  premiumRate={premiumRate}
                  summary={[service?.name ?? 'Land work', acres != null ? `${acres} acres` : null, spec.location ?? county ?? null].filter(Boolean).join(' · ')}
                  areaPriced={Boolean(service?.area_priced && acres)}
                  acres={acres}
                  revising={Boolean(live)}
                  afterSent={!live && inviteToList ? <HayStockInvite /> : null}
                  defaultValidUntil={js.expires_at ? js.expires_at.slice(0, 10) : null}
                />
              </div>
              )}

              {!live && (
                <div id="pass">
                  <DeclineForm token={token} />
                </div>
              )}
            </>
          )}

          {/* The thread with the customer. Before award they see this
              contractor only as a letter, so the rules are said up front
              rather than discovered as a refusal. A Premium member is exempt
              from those rules (contractor terms clause 8) and has the
              customer's details above, so they get neither the coaching nor
              the monitoring line, in any state. */}
          {(threadState !== 'closed' || messages.length > 0 || suspended) && (
            <>
              <div id="messages" className={a.groupTitle} style={{ marginTop: 28 }}>
                Messages
              </div>
              <MessageThread
                me="contractor"
                otherName="The customer"
                messages={messages}
                suspended={suspended}
                intro={
                  threadState === 'pre_award'
                    ? isOpen
                      ? undefined
                      : `Ask about access, ground or timing, or suggest a site visit if you need to see it before pricing. The customer sees you as ${
                        invitation.display_label ?? 'a lettered contractor'
                      }, not by name, so leave out phone numbers, emails and amounts. Your details go to them when they accept your price or a visit.`
                    : threadState === 'post_award'
                      ? 'The customer reads and replies on their job page. Leave prices out: if the job has changed and the price should too, get in touch with us.'
                      : undefined
                }
                notice={
                  threadState === 'pre_award' && moderatedUntil
                    ? `Until ${formatDate(moderatedUntil.toISOString())}, your messages with customers are checked by a moderator before they are delivered, and so are theirs to you. This follows contact details being exchanged before a job was booked, which is against clause 8 of the contractor terms. Replies may take a few hours to reach the customer, and they may book another contractor in the meantime.`
                    : undefined
                }
                action={threadState === 'closed' || writeBlocked ? null : sendContractorMessageAction}
                monitored={!isOpen}
                closedNote={threadState === 'closed' ? 'This conversation has closed.' : paidOnly ? PAID_ONLY_MESSAGE : MONTHLY_LIMIT_MESSAGE}
                hidden={{ token }}
                unread={unread}
                markRead={markContractorThreadReadAction.bind(null, token)}
                visits={visits}
                visitAction={visitBlock || writeBlocked ? null : contractorVisitAction}
                visitContact={visitContact}
              />
            </>
          )}

          <ContactUsButton
            subject={`About a job to price: ${service?.name ?? 'Land work'}${spec.location ? `, ${spec.location}` : ''} (ref ${js.id.slice(0, 8)})`}
            note="A question about this job before you price it?"
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
