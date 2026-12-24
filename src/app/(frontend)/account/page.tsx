import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { HAY_SERVICE_ID, hayJobTitle } from '@/lib/hay/catalog';
import { booksAllowed } from '@/lib/books/access';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { AccountForm } from './AccountForm';
import { EmailBanner } from './EmailBanner';
import { DismissableJob } from './DismissableJob';
import { SettingsHashRedirect } from './SettingsHashRedirect';
import { ContractorAvatar } from '@/components/ContractorAvatar';
import { avatarUrl } from '@/lib/avatars';
import { MembershipSwitcher } from './MembershipSwitcher';
import { canSwitchMembership } from '@/lib/membershipSwitch';
import { MembershipCard } from './MembershipCard';
import { isLiveSub, membershipOf, MEMBERSHIP_GLYPHS, MEMBERSHIP_NAMES } from '@/lib/membership';
import { contractorEmailHealth } from '@/lib/contractors/emailConfirm';
import { ContactUsButton } from '@/components/ContactUsButton';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';
import { APP_BANNER_COOKIE, GetTheApp } from '@/components/GetTheApp';
import { DismissAppBanner } from '@/components/DismissAppBanner';
import { isAdminEmail, nonContractorPath } from '@/lib/auth';
import { isAppRequest } from '@/lib/appMode.server';
import { getCounties, getServices } from '@/lib/reference';
import { formatGBP } from '@/lib/sealedQuotes/money';
import { getContractorThreadSummaries } from '@/lib/sealedQuotes/messages';
import { timeAgo, timeLeft } from '@/lib/time';
import a from '../auth.module.css';
import { Breadcrumb } from '@/components/Breadcrumb';
import ac from './account.module.css';
import { LogoutButton, ThemeRow } from '@/components/app/PushControls';
import ui from '../app/app-ui.module.css';
import { Actions, AppHero, Attention, Shortcuts, Tile, Tiles, type IconName, type TileTone } from '@/components/app/AppKit';
import { FreshOnReturn } from './FreshOnReturn';
import { getNotesData } from '@/lib/notes/data';
import { formatMonth } from '@/lib/notes/format';

export const metadata: Metadata = {
  title: 'Your dashboard',
  robots: { index: false, follow: false },
};

/**
 * The contractor's home — where login lands. It used to be only the settings
 * form, 13,000px of it on a phone, so the things that earn a contractor money
 * (a job closing tomorrow, a customer waiting for a call, an invoice holding
 * up a payout) were two menus away. Now it opens on those: four numbers, then
 * a "needs you now" list in the order they matter, then settings folded away.
 *
 * Everything reads through the contractor's own RLS-backed views, the same
 * ones /invitations and /won use.
 */

const DAY = 24 * 60 * 60 * 1000;
const WON_ACTIVE = new Set(['awarded', 'contacted', 'scheduled', 'in_progress', 'completed_by_contractor']);
const WON_DONE = new Set(['completed', 'paid']);

const STATUS_LABELS: Record<string, string> = {
  approved: 'Approved',
  pending: 'Under review',
  suspended: 'Suspended',
};

type Action = {
  key: string;
  href: string;
  title: string;
  detail: string;
  cta: string;
  urgent?: boolean;
  /** A job to price: shown with a Dismiss (pass) button. */
  token?: string;
};

function clip(text: string, n: number) {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** Newest published notes, featured or not (getNotesData splits them). */
async function latestNoteCards(n: number) {
  const { featured, grid } = await getNotesData();
  return [...(featured ? [featured] : []), ...grid]
    .sort((x, y) => (y.publishedAt ?? '').localeCompare(x.publishedAt ?? ''))
    .slice(0, n);
}

const when = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : Infinity);

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ sub?: string }>;
}) {
  const { sub: subNotice } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: contractor } = await supabase
    .from('contractors')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();
  // Admins aren't contractors — without this, an admin with no contractor
  // profile ping-pongs between /account and /onboarding forever.
  if (!contractor && isAdminEmail(user.email)) redirect('/admin');
  // No profile: a customer (→ their jobs) or a contractor mid-onboarding.
  if (!contractor) redirect(await nonContractorPath(user.id));

  // The hay shop (/account/hay): offered to anyone who supplies hay, straw or
  // haylage (service 16) or has already set up as a supplier; the count is
  // paid orders waiting for them to deliver or be collected.
  const hayAdmin = createServiceRoleClient();
  const [{ data: haySupplier }, { count: hayToDo }] = await Promise.all([
    hayAdmin.from('hay_suppliers').select('contractor_id').eq('contractor_id', contractor.id).maybeSingle(),
    hayAdmin.from('hay_orders').select('id', { head: true, count: 'exact' }).eq('contractor_id', contractor.id).eq('status', 'paid'),
  ]);
  const hayOn = Boolean(haySupplier) || (contractor.services ?? []).includes(HAY_SERVICE_ID);
  // Ticked hay but never set up the shop: ask, until they do.
  const hayNotSetUp = !haySupplier && (contractor.services ?? []).includes(HAY_SERVICE_ID);

  const [emailHealth, counties, services, ccRows, invQ, wonQ, quoteQ, subQ, deviceQ] = await Promise.all([
    contractorEmailHealth(contractor.id, contractor.email),
    getCounties(),
    getServices(),
    supabase.from('contractor_counties').select('county_id').eq('contractor_id', user.id),
    supabase
      .from('my_sq_invitations')
      .select('id, token, status, service, postcode_district, county, distance_miles, expires_at, job_state, submission_id, service_attributes')
      .limit(200),
    supabase
      .from('my_sq_won_jobs')
      .select('id, service, status, contact_name, contractor_price_pence, awarded_at, contractor_invoice_at, paid_out_on')
      .order('awarded_at', { ascending: false })
      .limit(100),
    supabase
      .from('contractor_quotes')
      .select('submission_id, quote_type, contractor_price_pence, rate_value_pence, confirmed_by_contractor')
      .eq('contractor_id', user.id)
      .is('superseded_by', null)
      .limit(500),
    supabase
      .from('subscriptions')
      .select('status, plan, tier, current_period_end, cancel_at_period_end, price_pence')
      .eq('contractor_id', user.id)
      .maybeSingle(),
    // Signed in on the app at least once (a push token): no need to sell it.
    createServiceRoleClient()
      .from('device_tokens')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .is('revoked_at', null),
  ]);
  const hasApp = (deviceQ.count ?? 0) > 0;
  const selectedCounties = (ccRows.data ?? []).map((r) => r.county_id!).filter(Boolean);

  const now = Date.now();
  const open = (invQ.data ?? []).filter((i) => i.job_state === 'open');
  const toPrice = open
    .filter((i) => i.status === 'sent' || i.status === 'viewed')
    .sort((x, y) => when(x.expires_at) - when(y.expires_at));
  // Jobs they have already written to the customer about say so, rather than
  // reading as brand new (same rule as /invitations).
  const threads = await getContractorThreadSummaries(toPrice.slice(0, 5).map((i) => i.id!).filter(Boolean));
  const threadNote = (id: string | null) => {
    const t = id ? threads.get(id) : undefined;
    if (!t) return null;
    if (t.lastFrom === 'client') {
      const what = !t.hasOwn ? 'The customer messaged you' : t.unread > 0 ? 'New reply from the customer' : 'Customer replied';
      return `${what} ${timeAgo(t.lastAt)}`;
    }
    return `You messaged the customer ${timeAgo(t.lastAt)}`;
  };
  const awaiting = open
    .filter((i) => i.status === 'priced')
    .sort((x, y) => when(x.expires_at) - when(y.expires_at));

  const quoteBySub = new Map(
    (quoteQ.data ?? []).filter((q) => q.confirmed_by_contractor).map((q) => [q.submission_id, q]),
  );
  const yourPrice = (submissionId: string | null) => {
    const q = submissionId ? quoteBySub.get(submissionId) : undefined;
    if (!q) return null;
    if (q.quote_type === 'rate' && q.rate_value_pence != null) return `${formatGBP(q.rate_value_pence)} rate`;
    return q.contractor_price_pence != null ? formatGBP(q.contractor_price_pence) : null;
  };

  const won = wonQ.data ?? [];
  const wonActive = won.filter((j) => WON_ACTIVE.has(j.status ?? ''));
  const toContact = won.filter((j) => j.status === 'awarded');
  // Once we've paid them there is nothing an invoice would release.
  const toInvoice = won.filter(
    (j) => WON_DONE.has(j.status ?? '') && !j.contractor_invoice_at && !j.paid_out_on,
  );
  const sum = (list: typeof won) => list.reduce((n, j) => n + (j.contractor_price_pence ?? 0), 0);
  const earned = sum(won.filter((j) => WON_DONE.has(j.status ?? '')));
  const inProgress = sum(wonActive);

  const place = (i: { postcode_district: string | null; county: string | null }) =>
    [i.postcode_district, i.county].filter(Boolean).join(', ');

  // Ordered by what costs the contractor most to leave: a customer who has
  // paid a deposit and not been called, a payout held for an invoice, then
  // the jobs that close soonest.
  const actions: Action[] = [
    ...toContact.map((j) => ({
      key: `contact-${j.id}`,
      href: '/won',
      title: `Call ${j.contact_name ?? 'your customer'}`,
      detail: `${clip(j.service ?? 'Job', 50)} · won ${j.awarded_at ? timeAgo(j.awarded_at) : 'recently'}. They’re expecting to hear from you within 24 hours`,
      cta: 'Details',
      urgent: true,
    })),
    ...toInvoice.map((j) => ({
      key: `invoice-${j.id}`,
      href: '/won',
      title: 'Send your invoice',
      detail: `${clip(j.service ?? 'Job', 50)}${j.contractor_price_pence != null ? ` · ${formatGBP(j.contractor_price_pence)}` : ''}. Your payout is released once it’s in`,
      cta: 'Upload',
    })),
    ...toPrice.slice(0, 5).map((i) => ({
      key: `price-${i.id}`,
      href: `/quote/${i.token}`,
      token: i.token ?? undefined,
      title: clip(hayJobTitle(i.service_attributes) ?? i.service ?? 'Job', 60),
      detail: [
        threadNote(i.id),
        place(i),
        i.distance_miles != null ? `${i.distance_miles} miles` : null,
        i.expires_at ? timeLeft(i.expires_at) : null,
      ]
        .filter(Boolean)
        .join(' · '),
      cta: 'Price it',
      urgent: when(i.expires_at) - now < DAY,
    })),
  ];

  const tiles = [
    {
      label: 'To price',
      icon: 'tag' as IconName,
      tone: 'teal' as TileTone,
      value: toPrice.length,
      hint: toPrice[0]?.expires_at ? `Next: ${timeLeft(toPrice[0].expires_at)}` : 'Nothing waiting',
      href: '/invitations',
    },
    {
      label: 'Customer deciding',
      icon: 'clock' as IconName,
      tone: 'amber' as TileTone,
      value: awaiting.length,
      hint: quoteBySub.size ? `${quoteBySub.size} priced in total` : 'No prices sent yet',
      href: '/invitations',
    },
    {
      label: 'Won jobs on the go',
      icon: 'check' as IconName,
      tone: 'green' as TileTone,
      value: wonActive.length,
      hint: toContact.length ? `${toContact.length} to call` : `${won.length} won in total`,
      href: '/won',
    },
    {
      label: 'Earned',
      icon: 'pound' as IconName,
      tone: 'green' as TileTone,
      value: formatGBP(earned),
      hint: inProgress ? `${formatGBP(inProgress)} in progress` : 'From completed jobs',
      href: '/won',
    },
  ];

  const status = contractor.status;
  // Store rules: in the app, membership is shown but never sold or pointed
  // at (MembershipCard). The page is already dynamic, so reading the request
  // costs nothing.
  const app = await isAppRequest();
  // One reading of the tier, shared with the header (membershipOf).
  const membership = membershipOf(subQ.data, contractor);
  const isOpen = membership === 'open';
  // Books is released account by account while it's trialled.
  const booksOn =
    (await booksAllowed(user.email)) ||
    Boolean((await createServiceRoleClient().from('books_ledgers').select('id').eq('contractor_id', user.id).maybeSingle()).data);
  const isPremium = membership !== null;
  // Council tenders (Open): the count of live notices on their patch not yet seen.
  const tendersOn = isOpen && status === 'approved' && contractor.tenders_enabled;
  let tenderCount = 0;
  if (tendersOn) {
    const { data, error } = await createServiceRoleClient().rpc('sq_tender_attention', { p_contractor_id: user.id });
    if (error) console.error('sq_tender_attention failed', { contractor: user.id, error: error.message });
    tenderCount = data ?? 0;
  }
  // App: the newest notes under the work (cached, shared with /notes).
  const latestNotes = app && status === 'approved' ? await latestNoteCards(3) : [];
  // Closed here (cookie) or in any other browser (stamped on their row).
  const appBannerDismissed =
    contractor.app_banner_dismissed_at != null || (await cookies()).get(APP_BANNER_COOKIE)?.value === '1';

  // App: the one-line summary of what needs doing, over the figures.
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const attention = [
    toPrice.length > 0 ? plural(toPrice.length, 'job waiting for your price', 'jobs waiting for your price') : null,
    toContact.length > 0 ? plural(toContact.length, 'customer to call', 'customers to call') : null,
    toInvoice.length > 0 ? plural(toInvoice.length, 'invoice to send', 'invoices to send') : null,
  ].filter((x): x is string => !!x);

  // The app header greets by the time of day in the UK.
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const statusRow = (
    <div className={ac.statusRow}>
      {/* Approved is the normal state: only a status worth knowing is shown. */}
      {status !== 'approved' && (
        <span className={`${ac.badge} ${ac[status] ?? ''}`}>{STATUS_LABELS[status] ?? status}</span>
      )}
      {isPremium && (
        <span className={`${ac.badge} ${ac.premiumBadge}`}>
          <span className={ac.badgeGlyph} aria-hidden="true">{MEMBERSHIP_GLYPHS[membership!]}</span>{' '}
          {MEMBERSHIP_NAMES[membership!]}
        </span>
      )}
      {(contractor.rating_count ?? 0) > 0 && contractor.rating_avg != null && (
        <span>
          ★ {Number(contractor.rating_avg).toFixed(1)} · {contractor.rating_count} rating
          {contractor.rating_count === 1 ? '' : 's'}
        </span>
      )}
    </div>
  );

  const contact = (
    <ContactUsButton
      subject={`Contractor enquiry: ${contractor.business_name}`}
      body={`\n\n${contractor.business_name} · ${user.email ?? ''}`}
    />
  );

  // Approved: the dashboard. A green band with who they are and the four
  // numbers, then the work on the left and everything else on the right
  // (stacked on a phone, work first). Settings have their own page.
  if (status === 'approved') {
    return (
      <div className={a.wrap}>
        <SiteHeader />
        <SettingsHashRedirect />
        <FreshOnReturn stamp={randomUUID()} />
        <main className={ac.dash}>
          {app ? (
            <div className={ac.appTop}>
              <AppHero photo="dashboard" tall name={greeting} title={contractor.business_name}>
                <div className={ac.appStatus}>{statusRow}</div>
              </AppHero>
              {attention.length > 0 && (
                <Attention href={toPrice.length > 0 ? '/invitations' : '/won'}>
                  {attention.map((x, i) => (
                    <span key={x}>
                      {i > 0 && ' · '}
                      <b>{x}</b>
                    </span>
                  ))}
                </Attention>
              )}
              <Tiles>
                {tiles.map((t) => (
                  <Tile key={t.label} href={t.href} icon={t.icon} tone={t.tone} label={t.label} value={t.value} hint={t.hint} />
                ))}
              </Tiles>
              <Actions
                items={[
                  { href: '/invitations', label: 'Price jobs', icon: 'tag' },
                  { href: '/app/diary', label: 'Open diary', icon: 'calendar' },
                ]}
              />
              <Shortcuts
                label="More"
                items={[
                  { href: '/won', label: 'Won jobs', icon: 'check' },
                  ...(hayOn ? [{ href: '/account/hay', label: 'Sell hay', icon: 'tag' as IconName, badge: hayToDo ?? 0 }] : []),
                  ...(isOpen ? [{ href: '/account/market', label: 'Market data', icon: 'trend' as IconName }] : []),
                  ...(tendersOn ? [{ href: '/account/tenders', label: 'Tenders', icon: 'tenders' as IconName, badge: tenderCount }] : []),
                  { href: '/account/settings', label: 'Settings', icon: 'settings' },
                ]}
              />
            </div>
          ) : (
            <section className={ac.hero}>
              <div className={ac.heroInner}>
                <div className={ac.heroHead}>
                  <Link
                    href="/account/settings"
                    prefetch={false}
                    className={ac.heroAvatar}
                    title={contractor.avatar_path ? 'Change your picture' : 'Add a profile picture'}
                  >
                    <ContractorAvatar url={avatarUrl(contractor.avatar_path)} name={contractor.business_name} size={72} />
                    {!contractor.avatar_path && <span className={ac.heroAvatarAdd} aria-hidden="true">+</span>}
                  </Link>
                  <div className={ac.heroHeadText}>
                    <div className={ac.heroEyebrow}>Your dashboard</div>
                    <h1 className={ac.heroTitle}>{contractor.business_name}</h1>
                    {statusRow}
                  </div>
                </div>
                <div className={`${ac.tiles} ${ac.heroTiles}`}>
                  {tiles.map((t) => (
                    <Link key={t.label} href={t.href} prefetch={false} className={ac.tile}>
                      <span className={ac.tileValue}>{t.value}</span>
                      <span className={ac.tileLabel}>{t.label}</span>
                      <span className={ac.tileHint}>{t.hint}</span>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}

          <div className={ac.dashBody}>
            {emailHealth.undeliverable && (
              <EmailBanner email={emailHealth.email} pending={emailHealth.pending} />
            )}
            {!app && !hasApp && !appBannerDismissed && <GetTheApp close={<DismissAppBanner />} />}
            {canSwitchMembership(user.email) && (
              <MembershipSwitcher current={membership} billed={isLiveSub(subQ.data)} />
            )}

            <div className={ac.dashGrid}>
              <div className={ac.dashWork}>
                <h2 className={ac.sectionTitle}>Needs you now</h2>
                {actions.length === 0 ? (
                  <div className={ac.caughtUp}>
                    You’re all caught up. We’ll email you the moment a job comes in for
                    your counties.
                  </div>
                ) : (
                  <ul className={ac.actions}>
                    {actions.map((x) => (
                      <li key={x.key}>
                        {x.token ? (
                          <DismissableJob
                            token={x.token}
                            title={x.title}
                            detail={x.detail}
                            cta={x.cta}
                            urgent={x.urgent}
                          />
                        ) : (
                          <Link
                            href={x.href}
                            prefetch={false}
                            className={`${ac.action} ${x.urgent ? ac.actionUrgent : ''}`}
                          >
                            <span className={ac.actionText}>
                              <span className={ac.actionTitle}>{x.title}</span>
                              <span className={ac.actionDetail}>{x.detail}</span>
                            </span>
                            <span className={ac.actionCta}>{x.cta} →</span>
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {toPrice.length > 5 && (
                  <Link href="/invitations" className={ac.more}>
                    See all {toPrice.length} jobs to price →
                  </Link>
                )}

                {awaiting.length > 0 && (
                  <>
                    <h2 className={ac.sectionTitle}>Priced, waiting on the customer</h2>
                    <ul className={ac.actions}>
                      {awaiting.map((i) => (
                        <li key={i.id}>
                          <Link href={`/quote/${i.token}`} prefetch={false} className={`${ac.action} ${ac.actionQuiet}`}>
                            <span className={ac.actionText}>
                              <span className={ac.actionTitle}>{clip(hayJobTitle(i.service_attributes) ?? i.service ?? 'Job', 60)}</span>
                              <span className={ac.actionDetail}>
                                {[
                                  place(i),
                                  yourPrice(i.submission_id) ? `Your price ${yourPrice(i.submission_id)}` : null,
                                  i.expires_at ? timeLeft(i.expires_at) : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </span>
                            <span className={ac.actionCta}>View →</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {latestNotes.length > 0 && (
                  <>
                    <h2 className={ac.sectionTitle}>Latest notes</h2>
                    <ul className={ac.actions}>
                      {latestNotes.map((n) => (
                        <li key={n.id}>
                          <Link href={`/notes/${n.slug}`} prefetch={false} className={`${ac.action} ${ac.actionQuiet}`}>
                            <span className={ac.actionText}>
                              <span className={ac.actionTitle}>{n.title}</span>
                              <span className={ac.actionDetail}>
                                {[formatMonth(n.publishedAt), n.excerpt ? clip(n.excerpt, 90) : null]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            </span>
                            <span className={ac.actionCta}>Read →</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link href="/notes" className={ac.more}>
                      All notes →
                    </Link>
                  </>
                )}
              </div>

              <aside className={ac.dashSide}>
                {/* In the app, only members see a card (their own plan). Plans
                    are not offered there at all: the website is the only
                    place to see or buy one, like Spotify. */}
                {(!app || isPremium) && (
                  <MembershipCard
                    membership={membership}
                    sub={subQ.data ?? null}
                    compedUntil={contractor.premium_comped_until ?? null}
                    openCompedUntil={contractor.open_comped_until ?? null}
                    notice={subNotice}
                    app={app}
                  />
                )}

                {/* Premium tools sit under the membership card (2026-11-19).
                    Market data is Premium; on the website non-members see its
                    upgrade page, in the app only members see the link. */}
                {/* In the app the shortcuts under the header and the tab bar
                    cover these two panels. */}
                {!app && (
                  <nav className={ac.sidePanel} aria-label="Premium">
                    <h2 className={ac.sidePanelTitle}>Premium</h2>
                    <Link href="/account/market" className={ac.sideLink}>
                      Market data <span aria-hidden="true">›</span>
                    </Link>
                  </nav>
                )}

                {!app && (
                  <nav className={ac.sidePanel} aria-label="Your account">
                    <h2 className={ac.sidePanelTitle}>Your account</h2>
                    <Link href="/invitations" className={ac.sideLink}>
                      All invitations &amp; history <span aria-hidden="true">›</span>
                    </Link>
                    <Link href="/won" className={ac.sideLink}>
                      Won jobs <span aria-hidden="true">›</span>
                    </Link>
                    <Link href="/app/diary" className={ac.sideLink}>
                      Diary <span aria-hidden="true">›</span>
                    </Link>
                    {hayOn && (
                      <Link href="/account/hay" className={ac.sideLink}>
                        <span>
                          Sell hay and straw
                          {(hayToDo ?? 0) > 0 && <span className={ac.countBadge}>{hayToDo} to fulfil</span>}
                        </span>
                        <span aria-hidden="true">›</span>
                      </Link>
                    )}
                    {(tendersOn || (!isOpen && !app)) && (
                      <Link href="/account/tenders" className={ac.sideLink}>
                        <span>
                          Council tenders
                          {tenderCount > 0 && <span className={ac.countBadge}>{tenderCount} new</span>}
                        </span>
                        <span aria-hidden="true">›</span>
                      </Link>
                    )}
                    {booksOn && (
                      <Link href="/account/books" className={ac.sideLink}>
                        Books <span aria-hidden="true">›</span>
                      </Link>
                    )}
                    <Link href="/account/settings" className={ac.sideLink}>
                      <span>
                        Settings
                        <span className={ac.sideHint}>
                          {selectedCounties.length} counties · {(contractor.services ?? []).length} services
                        </span>
                      </span>
                      <span aria-hidden="true">›</span>
                    </Link>
                  </nav>
                )}

                {contact}
              </aside>
            </div>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  // Pending or suspended: no dashboard yet (or any more), so the page is the
  // status, the membership card where it can help, and their settings.
  return (
    <div className={a.wrap}>
      <SiteHeader />
      <main className={a.main}>
        <div className={a.wide}>
          <Breadcrumb tone="light" jsonLd={false} skipHome items={[{ label: 'Dashboard' }]} />
          <h1 className={a.title}>{contractor.business_name}</h1>
          {statusRow}

          {emailHealth.undeliverable && (
            <EmailBanner email={emailHealth.email} pending={emailHealth.pending} />
          )}

          {status === 'pending' && (
            <div className={`${ac.banner} ${ac.pending}`}>
              <div className={ac.bannerTitle}>Application under review</div>
              We’re reviewing your application. You’ll get an email when you’re
              approved. Then jobs in your counties will appear here. You can update
              your details below in the meantime.
            </div>
          )}
          {hayNotSetUp && status !== 'suspended' && (
            <div className={`${ac.banner} ${ac.approved}`}>
              <div className={ac.bannerTitle}>Sell your hay, straw and haylage here</div>
              You supply hay, so list your bales: customers near you buy them outright, delivered or
              collected, and pay up front.{' '}
              {status === 'pending' && 'Set them up now and they go on sale the moment you’re approved. '}
              <Link href="/account/hay?welcome=1" style={{ fontWeight: 600, textDecoration: 'underline' }}>
                Set up your bales ›
              </Link>
            </div>
          )}
          {status === 'pending' && (!app || isPremium) && (
            <MembershipCard
              membership={membership}
              sub={subQ.data ?? null}
              compedUntil={contractor.premium_comped_until ?? null}
              openCompedUntil={contractor.open_comped_until ?? null}
              notice={subNotice}
              app={app}
              pending
            />
          )}
          {status === 'suspended' && (
            <div className={`${ac.banner} ${ac.suspended}`}>
              <div className={ac.bannerTitle}>Account suspended</div>
              Your account is currently suspended and won’t receive job
              notifications.{' '}
              {/* Vetted and not a member: premium brings them back
                  (20261007200000). A member suspended while paying can still
                  manage billing below, but only we can lift the suspension;
                  an application we turned down has to talk to us. */}
              {contractor.vetted_at && !isPremium && !app
                ? 'You can come back by taking out a membership below: your account is restored as soon as you join.'
                : 'Please get in touch if you think this is a mistake.'}
            </div>
          )}
          {/* The card for anyone with something to do about it: a vetted
              contractor who can rejoin, or a member Stripe is still billing.
              A comped member has nothing to manage, so no card. */}
          {status === 'suspended' && (!app || isPremium) && ((contractor.vetted_at && !isPremium) || isLiveSub(subQ.data)) && (
            <MembershipCard
              membership={membership}
              sub={subQ.data ?? null}
              compedUntil={contractor.premium_comped_until ?? null}
              openCompedUntil={contractor.open_comped_until ?? null}
              notice={subNotice}
              app={app}
              suspended
            />
          )}

          {status !== 'suspended' && !app && !hasApp && !appBannerDismissed && <GetTheApp close={<DismissAppBanner />} />}

          {canSwitchMembership(user.email) && (
            <MembershipSwitcher current={membership} billed={isLiveSub(subQ.data)} />
          )}

          <h2 id="settings" className={a.groupTitle}>Your settings</h2>
          <AccountForm
            contractor={contractor}
            counties={counties}
            selectedCounties={selectedCounties}
            listing={false}
            tenders={app ? 'locked-app' : 'locked'}
            services={services}
          />

          {/* App only: the site header carried log-out, and it is hidden there. */}
          <div data-app-only style={{ margin: '24px 0' }}>
            <div className={ui.rows}>
              <ThemeRow />
              <Link href="/app/account/delete" className={`${ui.row} ${ui.rowDanger}`}>
                Delete my account
                <span className={ui.rowValue}>›</span>
              </Link>
            </div>
            <div style={{ marginTop: 12 }}>
              <LogoutButton className={`${ui.btn} ${ui.btnGhost}`} />
            </div>
          </div>

          {contact}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
