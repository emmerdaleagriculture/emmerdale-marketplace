'use client';

import { useActionState, useEffect, useState } from 'react';
import { useKeptForm } from '@/lib/keptForm';
import { ContractorAvatar } from '@/components/ContractorAvatar';
import { useRouter } from 'next/navigation';
import { isNativeApp } from '@/lib/app/isApp';
import { openInAppBrowser } from '@/lib/app/browser';
import { acceptQuoteAction, type AcceptActionState } from './actions';
import { passPriceAction } from './passPrice';
import { depositSplitPence, formatGBP, formatRate, formatUnitPrice, vatNote } from '@/lib/sealedQuotes/money';
import { sortClientQuotes, type SortMode } from '@/lib/sealedQuotes/quoteSort';
import { PASS_REASONS } from '@/lib/sealedQuotes/passReasons';
import { RatingStars } from '@/components/RatingStars';
import type { FormState } from '@/lib/form';
import f from '@/components/forms/forms.module.css';
import m from './my.module.css';

const EMPTY: AcceptActionState = {};
const EMPTY_PASS: FormState = {};

export type ClientQuoteView = {
  id: string;
  client_price_pence: number;
  client_rate_value_pence: number | null;
  client_rate_minimum_pence: number | null;
  price_basis: string;
  contractor_display_label: string;
  contractor_rating_avg: number | null;
  contractor_rating_count: number;
  distance_miles: number | null;
  site_visit_required: boolean;
  valid_until: string;
  /** Set on a unit-priced quote: "£12 per bale × 20". */
  unit_label: string | null;
  unit_quantity: number | null;
  /** The contractor's own words, in their voice. May be null. */
  contractor_note: string | null;
  /** Sent by a premium member of the network. */
  premium?: boolean;
  /** The contractor's profile picture, if they have one (never their id). */
  contractor_avatar_url?: string | null;
};

const SORT_LABELS: [SortMode, string][] = [
  ['recommended', 'Recommended'],
  ['price', 'Lowest price'],
  ['rating', 'Highest rated'],
];

const PASS_LABEL = Object.fromEntries(PASS_REASONS);

/**
 * The live price list (§18): masked labels until award, all prices received,
 * no hint of how many contractors stayed silent. Sorting is option C — a
 * composite default with a visible, client-controlled toggle.
 *
 * A customer can pass on a price (20261002170000): the card folds away, with
 * undo, and the contractor is told why and can send a new one, which comes
 * back marked as new.
 */
export function PriceList({
  token,
  quotes,
  ratingWeight,
  depositRate,
  visitThreads,
  passes,
  newSincePass,
}: {
  token: string;
  quotes: ClientQuoteView[];
  ratingWeight: number;
  /** 1 = the deposit is the whole price, and the split is never mentioned. */
  depositRate: number;
  /**
   * Contractor label → the thread where a site visit can be suggested
   * (20261001120000_thread_visits). Absent when it can't be, there: the
   * conversation is moderated, or closed.
   */
  visitThreads: Record<string, string>;
  /** Quote id → reason, for the prices passed on. */
  passes: Record<string, string>;
  /** Quote ids that arrived after the customer passed on that contractor's earlier price. */
  newSincePass: string[];
}) {
  const [state, action, pending] = useActionState(acceptQuoteAction, EMPTY);
  const [passState, passAction, passPending, passForm] = useKeptForm(passPriceAction, EMPTY_PASS, { resetWhen: (r) => Boolean(r.ok) });
  const [mode, setMode] = useState<SortMode>('recommended');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [passing, setPassing] = useState<string | null>(null);
  const router = useRouter();
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);
  // In the app the action hands Checkout's URL back; it opens in the
  // system's in-app browser (Apple Pay and Google Pay work there), and when
  // that closes the page refreshes to show where things stand.
  // Keyed on the action's result object, not the URL string: a retry hands
  // back the same Checkout URL and must open the sheet again.
  useEffect(() => {
    if (!state.url) return;
    openInAppBrowser(state.url).then((how) => {
      if (how === 'closed') router.refresh();
    });
  }, [state, router]);

  const sorted = sortClientQuotes(quotes, mode, { ratingWeight });
  const live = sorted.filter((q) => !passes[q.id]);
  const passed = sorted.filter((q) => passes[q.id]);
  // "Best price": the one lowest fixed price, when there is exactly one. A
  // rate's headline figure is an estimate, so rates stay out of it.
  const fixed = live.filter((q) => q.client_rate_value_pence == null);
  const lowestFixed = fixed.length > 1 ? Math.min(...fixed.map((q) => q.client_price_pence)) : null;
  const lowest = lowestFixed != null && fixed.filter((q) => q.client_price_pence === lowestFixed).length === 1 ? lowestFixed : null;

  return (
    <div>
      {state.error && <p className={f.error}>{state.error}</p>}
      {state.url && (
        <p className={m.fixLine}>
          Finish paying in the window that opened. When you&rsquo;re done, this page updates itself,
          or <button type="button" className={f.linkButton} onClick={() => router.refresh()}>refresh it</button>.
        </p>
      )}
      {passState.error && <p className={f.error}>{passState.error}</p>}

      <div className={f.chips} style={{ marginBottom: 14 }}>
        {SORT_LABELS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={mode === value ? `${f.chip} ${f.chipOn}` : f.chip}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {live.length === 0 && passed.length > 0 && (
        <p className={m.fixLine}>
          You&rsquo;ve passed on every price so far. More may come in, and a contractor you passed on can
          send a new one. If nothing suits, you can withdraw the job below.
        </p>
      )}

      <div className={m.quoteList}>
        {live.map((q) => (
          <div key={q.id} className={m.quoteCard}>
            <div className={m.quoteHead}>
              <span className={m.quoteLabel}>
                {q.contractor_avatar_url ? (
                  <ContractorAvatar url={q.contractor_avatar_url} name={q.contractor_display_label} size={36} className={m.quotePic} />
                ) : (
                  <span className={m.quoteAvatar} aria-hidden="true" data-app-only>
                    {q.contractor_display_label.replace(/^(Operator|Contractor)\s+/i, '').slice(0, 1)}
                  </span>
                )}
                {q.contractor_display_label}
                {lowest === q.client_price_pence && q.client_rate_value_pence == null && (
                  <span className={m.bestPrice} data-app-only>Best price</span>
                )}
                {q.premium && (
                  <span className={m.premiumTag} title="A Pro member of the Emmerdale Agriculture network">
                    ★ Pro member
                  </span>
                )}
                {newSincePass.includes(q.id) && <span className={m.newPrice}>New price</span>}
              </span>
              <span className={m.quotePriceWrap}>
                <span className={m.quotePrice}>{formatGBP(q.client_price_pence)}</span>
                {vatNote(q.price_basis) && (
                  <span className={m.vatNote}>{vatNote(q.price_basis)}</span>
                )}
              </span>
            </div>
            <div className={m.quoteMeta}>
              <RatingStars avg={q.contractor_rating_avg} count={q.contractor_rating_count} />
              {q.distance_miles != null && <span>{q.distance_miles} miles away</span>}
              {q.client_rate_value_pence != null &&
                (q.unit_label && q.unit_quantity != null ? (
                  <span>
                    {formatUnitPrice(q.client_rate_value_pence, q.unit_label, Number(q.unit_quantity))}
                  </span>
                ) : (
                  <span>{formatRate(q.client_rate_value_pence, q.client_rate_minimum_pence)}</span>
                ))}
              {q.site_visit_required && <span>Wants to see the site first</span>}
              <span>valid until {q.valid_until}</span>
            </div>
            {/* The contractor's own words. Quoted, so it reads as theirs and
                not as something we are saying about the price. */}
            {q.contractor_note && (
              <p className={m.quoteNote}>&ldquo;{q.contractor_note}&rdquo;</p>
            )}
            {confirming === q.id ? (
              <form action={action} className={m.acceptConfirm}>
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="client_quote_id" value={q.id} />
                {native && <input type="hidden" name="in_app" value="1" />}
                {(() => {
                  const { deposit, balance } = depositSplitPence(
                    q.client_price_pence,
                    depositRate,
                  );
                  const note = vatNote(q.price_basis);
                  // Booking with a site visit: the same deposit, but the price
                  // is confirmed on the ground and the customer is protected
                  // if it changes (20260930160000_site_visit_booking).
                  if (q.site_visit_required) {
                    return (
                      <p>
                        You&rsquo;re accepting <strong>{q.contractor_display_label}</strong> at{' '}
                        <strong>{formatGBP(q.client_price_pence)}</strong>
                        {note ? ` (${note})` : ''}, subject to a site visit. You pay{' '}
                        <strong>{formatGBP(deposit)}</strong> now, and they get your details to
                        arrange the visit. If they change the price afterwards, you can accept the
                        new one or decline it and have the {formatGBP(deposit)} back in full.
                      </p>
                    );
                  }
                  return balance > 0 ? (
                    <p>
                      You&rsquo;re accepting <strong>{q.contractor_display_label}</strong> at{' '}
                      <strong>{formatGBP(q.client_price_pence)}</strong>
                      {note ? ` (${note})` : ''}. You pay{' '}
                      <strong>{formatGBP(deposit)}</strong> now to book it; the remaining{' '}
                      {formatGBP(balance)} is charged to the same card once the work is done
                      and you&rsquo;ve confirmed it.
                    </p>
                  ) : (
                    <p>
                      You&rsquo;re accepting <strong>{q.contractor_display_label}</strong> at{' '}
                      <strong>{formatGBP(q.client_price_pence)}</strong>
                      {note ? ` (${note})` : ''}, paid now to book it.
                    </p>
                  );
                })()}
                <div className={m.acceptButtons}>
                  <button className={f.btnYellow} type="submit" disabled={pending}>
                    {pending
                      ? 'Setting up payment…'
                      : `Pay ${formatGBP(depositSplitPence(q.client_price_pence, depositRate).deposit)} and accept`}
                  </button>
                  <button
                    type="button"
                    className={f.btnGhost}
                    onClick={() => setConfirming(null)}
                    disabled={pending}
                  >
                    Back
                  </button>
                </div>
              </form>
            ) : passing === q.id ? (
              <form {...passForm} className={m.acceptConfirm}>
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="client_quote_id" value={q.id} />
                <input type="hidden" name="op" value="pass" />
                <p>
                  <strong>Pass on {q.contractor_display_label}&rsquo;s price?</strong> They&rsquo;ll be told
                  why, in a word, and can send a new price if they want to. You can change your mind at
                  any time.
                </p>
                <div className={f.field}>
                  {PASS_REASONS.map(([value, label]) => (
                    <label key={value} className={f.checkRow}>
                      <input type="radio" name="reason" value={value} required />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <div className={m.acceptButtons}>
                  <button className={f.btnPrimary} type="submit" disabled={passPending}>
                    {passPending ? 'Passing…' : 'Pass on this price'}
                  </button>
                  <button type="button" className={f.btnGhost} onClick={() => setPassing(null)} disabled={passPending}>
                    Back
                  </button>
                </div>
              </form>
            ) : (
              <div className={m.acceptButtons}>
                {/* A look before any money: the visit is arranged in the
                    thread, and the deposit only comes with a booking. Where
                    the contractor has asked to see the site, that is the
                    main action and the deposit route the quieter one. */}
                {q.site_visit_required && visitThreads[q.contractor_display_label] ? (
                  <>
                    <a
                      className={f.btnPrimary}
                      href={`#visit-${visitThreads[q.contractor_display_label]}`}
                    >
                      Arrange a site visit (no deposit)
                    </a>
                    <button type="button" className={f.btnGhost} onClick={() => setConfirming(q.id)}>
                      Accept {formatGBP(q.client_price_pence)}, subject to visit
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className={f.btnPrimary} onClick={() => setConfirming(q.id)}>
                      {q.site_visit_required
                        ? `Accept ${formatGBP(q.client_price_pence)}, subject to visit`
                        : 'Accept this price'}
                    </button>
                    {visitThreads[q.contractor_display_label] && (
                      <a className={f.btnGhost} href={`#visit-${visitThreads[q.contractor_display_label]}`}>
                        Arrange a visit first
                      </a>
                    )}
                  </>
                )}
                <button type="button" className={f.linkButton} onClick={() => setPassing(q.id)}>
                  Not for me
                </button>
              </div>
            )}
          </div>
        ))}

        {passed.map((q) => (
          <div key={q.id} className={`${m.quoteCard} ${m.quotePassed}`}>
            <div className={m.quoteHead}>
              <span className={m.quoteLabel}>{q.contractor_display_label}</span>
              <span className={m.quotePriceWrap}>
                <span className={m.quotePrice}>{formatGBP(q.client_price_pence)}</span>
              </span>
            </div>
            <form action={passAction} className={m.quoteMeta}>
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="client_quote_id" value={q.id} />
              <input type="hidden" name="op" value="undo" />
              <span>Passed: {(PASS_LABEL[passes[q.id]] ?? 'no reason given').toLowerCase()}</span>
              <button type="submit" className={f.linkButton} disabled={passPending}>
                Undo
              </button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}
