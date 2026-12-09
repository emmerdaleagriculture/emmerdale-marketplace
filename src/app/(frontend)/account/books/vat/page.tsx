import type { Metadata } from 'next';
import Link from 'next/link';
import { loadLedger } from '@/lib/books/server';
import { formatPence } from '@/lib/books/money';
import { isIsoDate, todayUk, ukDate } from '@/lib/books/period';
import {
  BOX_LABELS,
  VAT_THRESHOLD_PENCE,
  computeReturn,
  preRegCandidates,
  quarters,
  taxableTurnover,
  thresholdState,
  vatNotPosted,
  type Boxes,
} from '@/lib/books/vatReturn';
import { preRegEntry, purchasesWithAccount, unpostedReceiptCount, vatEntries } from '@/lib/books/vat.server';
import f from '@/components/forms/forms.module.css';
import m from '../../market/market.module.css';
import kit from '@/components/app/appKit.module.css';
import s from '../books.module.css';
import { BooksFrame } from '../BooksFrame';
import { PreRegForm } from './PreRegForm';
import { HmrcConnect, HmrcObligations, SubmitVatForm } from './HmrcPanel';
import { createClient } from '@/lib/supabase/server';
import { boxesKey, describeHmrcError } from '@/lib/books/hmrc';
import { getConnection, hmrcEnv, hmrcReady, listSubmissions, vatFilingAvailable, type VatSubmission } from '@/lib/books/hmrc.server';

export const metadata: Metadata = { title: 'VAT', robots: { index: false, follow: false } };

function addYears(iso: string, n: number) {
  return `${Number(iso.slice(0, 4)) + n}${iso.slice(4)}`.replace(/-02-29$/, '-02-28');
}

/**
 * VAT. Registered: the nine-box return for a quarter (or any dates), with
 * CSVs for the accountant or bridging software, and the one-off
 * pre-registration reclaim. Not registered: turnover against the threshold
 * and the VAT that could be reclaimed on registering.
 */
export default async function VatPage({ searchParams }: { searchParams: Promise<{ q?: string; from?: string; to?: string; prereg?: string; hmrc?: string; sent?: string; hmrc_connect?: string }> }) {
  const access = await loadLedger('/account/books/vat');
  const l = access.ledger;
  const sp = await searchParams;
  const today = todayUk();

  if (!l.vat_registered) {
    const from = addYears(today, -1);
    const entries = await vatEntries(l.id, from, today);
    const turnover = taxableTurnover(entries);
    const state = thresholdState(turnover);
    const pct = Math.min(100, Math.round((turnover / VAT_THRESHOLD_PENCE) * 100));
    const candidates = preRegCandidates(await purchasesWithAccount(l.id, addYears(today, -4), today), today);
    const reclaimable = candidates.filter((c) => c.eligible).reduce((t, c) => t + c.vat_pence, 0);
    return (
      <BooksFrame access={access} title="VAT" tab="vat" crumb="VAT">
        <p className={m.lead}>
          You’re not VAT registered, so your sales don’t charge VAT. You must register if your taxable turnover in
          any 12 months goes over {formatPence(VAT_THRESHOLD_PENCE).replace('.00', '')}.
        </p>
        <div className={kit.tile} style={{ marginBottom: 24 }}>
          <div className={kit.tileLabel}>Taxable turnover, 12 months to {ukDate(today)}</div>
          <div className={kit.tileValue}>{formatPence(turnover)}</div>
          <div className={s.meter} aria-hidden="true">
            <span style={{ width: `${pct}%` }} className={state === 'over' ? s.meterOver : state === 'near' ? s.meterNear : undefined} />
          </div>
          <div className={kit.tileHint}>
            {pct}% of the threshold.{' '}
            {state === 'over'
              ? 'You’re over: you must register within 30 days of the end of the month you went over.'
              : state === 'near'
                ? 'You’re getting close. Keep an eye on it each month.'
                : ''}
          </div>
        </div>
        <h2 className={m.h2}>If you registered today</h2>
        <p className={m.sub}>
          You could reclaim about <b>{formatPence(reclaimable)}</b> of VAT already paid: on equipment and stock bought in
          the last 4 years that you still have, and on services in the last 6 months. Once you’re registered, tick
          VAT registered in <Link className={s.link} href="/account/books/settings">Settings</Link> and the reclaim
          appears here.
        </p>
        <p className={m.fine}>
          Turnover counts sales recorded as taxable (not exempt or outside the scope). It’s a guide, not advice: check
          with your accountant before registering.
        </p>
      </BooksFrame>
    );
  }

  const stagger = (l.vat_quarter_stagger ?? 0) as 0 | 1 | 2;
  const qs = quarters(today, stagger, 8);
  const qi = Math.min(Math.max(Number(sp.q ?? 0) || 0, 0), qs.length - 1);
  let from = isIsoDate(sp.from) ? sp.from : qs[qi].from;
  const to = isIsoDate(sp.to) ? sp.to : qs[qi].to;
  const reg = l.vat_registration_date;
  const clipped = Boolean(reg && from < reg);
  if (reg && from < reg) from = reg;
  const [entries, unposted, prereg] = await Promise.all([vatEntries(l.id, from, to), unpostedReceiptCount(l.id, from, to), preRegEntry(l.id)]);
  const scheme = { vat_scheme: l.vat_scheme as 'standard', flat_rate_percent: l.flat_rate_percent == null ? null : Number(l.flat_rate_percent) };
  const { boxes, detail } = computeReturn(entries, scheme);
  const notPosted = vatNotPosted(entries, scheme);
  const q = `from=${from}&to=${to}`;
  const wholePounds = (k: keyof Boxes) => k >= 6;

  const candidates = reg && !prereg ? preRegCandidates(await purchasesWithAccount(l.id, addYears(reg, -4), reg), reg) : [];

  // Sending the return to HMRC (hmrc.server.ts): the owner's own books, released to them, on the website.
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  const filing = hmrcReady() && (await vatFilingAvailable(l, user?.email, { app: access.app, own: !access.viewing && access.canEdit }));
  const [connection, submissions] = filing ? await Promise.all([getConnection(l.id), listSubmissions(l.id)]) : [null, [] as VatSubmission[]];
  const periodKey = filing && connection && sp.hmrc && /^[A-Za-z0-9#]{4}$/.test(sp.hmrc) && isIsoDate(sp.from) && isIsoDate(sp.to) ? sp.hmrc : null;
  const alreadySent = periodKey ? submissions.find((x) => x.period_key === periodKey && x.environment === connection!.environment && (x.status === 'accepted' || x.status === 'sending')) : undefined;
  const sent = sp.sent ? submissions.find((x) => x.id === sp.sent) : undefined;

  return (
    <BooksFrame access={access} title="VAT return" tab="vat" crumb="VAT">
      {sp.prereg && <p className={s.notice}>Pre-registration reclaim posted. It’s in box 4 of your first return.</p>}
      {sent?.status === 'accepted' && <SentNotice x={sent} />}
      {sp.hmrc_connect === 'connected' && <p className={s.notice}>Connected to HMRC.</p>}
      {sp.hmrc_connect === 'cancelled' && <p className={s.readOnly}>You didn’t allow access at HMRC, so nothing was connected.</p>}
      {sp.hmrc_connect === 'failed' && <p className={s.readOnly}>Connecting to HMRC didn’t work. Please try again.</p>}
      {filing && (
        <section style={{ marginBottom: 24 }}>
          <h2 className={m.h2}>Send to HMRC</h2>
          {connection && !connection.needs_reconnect && connection.environment === hmrcEnv() ? (
            <HmrcObligations vrn={connection.vrn} sandbox={connection.environment === 'sandbox'} selected={periodKey} />
          ) : (
            <HmrcConnect reconnect={Boolean(connection)} />
          )}
        </section>
      )}
      {periodKey && <h2 className={m.h2}>Return for {ukDate(sp.from!)} to {ukDate(sp.to!)}</h2>}
      <form className={s.filters} method="get">
        <label>
          Quarter
          <select className={f.input} name="q" defaultValue={String(qi)}>
            {qs.map((p, i) => (
              <option key={p.from} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <button className={f.btnGhost} type="submit">
          Show
        </button>
      </form>
      <p className={m.sub}>
        {ukDate(from)} to {ukDate(to)}
        {clipped ? ' (from your registration date)' : ''} · {l.vat_scheme === 'flat_rate' ? `flat rate ${l.flat_rate_percent}%` : l.vat_scheme === 'cash' ? 'cash accounting' : 'standard accounting'}
      </p>
      {unposted > 0 && (
        <p className={s.readOnly}>
          <b>{unposted} receipt{unposted === 1 ? '' : 's'} not posted yet</b> may belong in this period.{' '}
          <Link href="/account/books/receipts">Check them first →</Link>
        </p>
      )}
      {notPosted.length > 0 && (
        <div className={s.readOnly}>
          <b>
            {notPosted.length} entr{notPosted.length === 1 ? 'y' : 'ies'} in this period {notPosted.length === 1 ? 'was' : 'were'} recorded before
            you switched VAT registration on
          </b>
          , so {notPosted.length === 1 ? 'its' : 'their'} VAT isn’t in these figures:{' '}
          {notPosted
            .slice(0, 5)
            .map((e) => `${e.counterparty ?? e.description ?? `#${e.id}`} (${ukDate(e.entry_date)}, VAT ${formatPence(e.vat_pence)})`)
            .join('; ')}
          {notPosted.length > 5 ? '…' : ''}. Void {notPosted.length === 1 ? 'it' : 'them'} in the{' '}
          <Link href="/account/books/journal">journal</Link> and post again to include the VAT.
        </div>
      )}
      <div className={m.tableWrap} tabIndex={0} role="region" aria-label="VAT return boxes">
        <table className={m.table}>
          <tbody>
            {(Object.keys(BOX_LABELS) as unknown as (keyof Boxes)[]).map((k) => (
              <tr key={k} className={k === 5 ? s.totalRow : undefined}>
                <td>Box {k}</td>
                <td style={{ whiteSpace: 'normal' }}>{BOX_LABELS[k]}</td>
                <td className={m.num}>{wholePounds(k) ? formatPence(boxes[k]).replace(/\.\d\d$/, '') : formatPence(boxes[k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {periodKey &&
        (alreadySent ? (
          <p className={s.notice}>This return was sent to HMRC on {ukDate(alreadySent.created_at.slice(0, 10))}.</p>
        ) : to >= today ? (
          <p className={s.readOnly}>This period hasn’t ended yet. You can send it from {ukDate(nextDay(to))}.</p>
        ) : (
          <SubmitVatForm periodKey={periodKey} shown={boxesKey(boxes)} label={`${ukDate(from)} to ${ukDate(to)}`} />
        ))}
      <p className={m.fine}>
        Download:{' '}
        <a className={s.link} href={`/account/books/vat.csv?${q}&type=summary`}>
          summary
        </a>{' '}
        ·{' '}
        <a className={s.link} href={`/account/books/vat.csv?${q}&type=detail`}>
          every entry
        </a>{' '}
        ·{' '}
        <a className={s.link} href={`/account/books/vat.csv?${q}&type=tinytax`}>
          for TinyTax MTD VAT
        </a>
        .{' '}
        {filing ? 'Or give these to your accountant' : 'Books doesn’t file returns with HMRC itself: give these to your accountant'}, or upload the TinyTax file at{' '}
        <a className={s.link} href="https://tinytax.co.uk/mtd-vat" target="_blank" rel="noopener noreferrer">
          TinyTax MTD VAT
        </a>{' '}
        (Making Tax Digital bridging; downloading here and uploading there keeps the digital link HMRC requires). Each
        entry’s date is used as its tax point.
      </p>

      {detail.length > 0 && (
        <details className={m.tableToggle} style={{ marginTop: 20 }}>
          <summary>The {detail.length} entries behind these figures</summary>
          <div className={m.tableWrap} tabIndex={0} role="region" aria-label="Entries behind these figures" style={{ marginTop: 10 }}>
            <table className={m.table}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Who</th>
                  <th>Code</th>
                  {[1, 4, 6, 7].map((b) => (
                    <th key={b} className={m.num}>
                      Box {b}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {detail.map(({ entry, boxes: b }) => (
                  <tr key={entry.id}>
                    <td>{ukDate(entry.entry_date)}</td>
                    <td>{entry.counterparty ?? entry.description ?? ''}</td>
                    <td>{entry.vat_code}</td>
                    {([1, 4, 6, 7] as const).map((k) => (
                      <td key={k} className={m.num}>
                        {b[k] != null ? formatPence(b[k]!) : ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {submissions.length > 0 && (
        <details className={m.tableToggle} style={{ marginTop: 20 }}>
          <summary>Returns sent to HMRC from Books</summary>
          <div className={m.tableWrap} tabIndex={0} role="region" aria-label="Returns sent to HMRC from Books" style={{ marginTop: 10 }}>
            <table className={m.table}>
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Sent</th>
                  <th>Outcome</th>
                  <th className={m.num}>Box 5</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((x) => (
                  <tr key={x.id}>
                    <td>
                      {ukDate(x.period_start)} to {ukDate(x.period_end)}
                      {x.environment === 'sandbox' ? ' (test)' : ''}
                    </td>
                    <td>{ukDate(x.created_at.slice(0, 10))}</td>
                    <td style={{ whiteSpace: 'normal' }}>{outcome(x)}</td>
                    <td className={m.num}>{netLine(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {reg && !prereg && access.canEdit && (
        <>
          <h2 className={m.h2}>Reclaim VAT from before you registered</h2>
          {candidates.length === 0 ? (
            <p className={m.sub}>No purchases with VAT in the 4 years before {ukDate(reg)}.</p>
          ) : (
            <>
              <p className={m.sub}>
                Once, when you register: VAT on equipment and stock bought in the 4 years before {ukDate(reg)} that you
                still have, and on services in the 6 months before. Tick what applies. It posts on your registration
                date and goes in box 4 of your first return.
              </p>
              <PreRegForm rows={candidates} />
            </>
          )}
        </>
      )}
      {prereg && (
        <p className={m.fine}>
          Pre-registration reclaim of {formatPence(prereg.vat_pence)} posted on {ukDate(prereg.entry_date)}.
        </p>
      )}
    </BooksFrame>
  );
}

function nextDay(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

type Receipt = { formBundleNumber?: string; chargeRefNumber?: string; paymentIndicator?: string; processingDate?: string };
type Sent = { totalVatDue?: number; vatReclaimedCurrPeriod?: number; netVatDue?: number };

/** Box 5 as sent: to pay, or to come back. */
function netLine(x: VatSubmission) {
  const b = x.body as Sent;
  if (b.netVatDue == null) return '';
  const back = (b.vatReclaimedCurrPeriod ?? 0) > (b.totalVatDue ?? 0);
  return `${formatPence(Math.round(b.netVatDue * 100))}${back ? ' back' : ''}`;
}

function outcome(x: VatSubmission) {
  const r = (x.receipt ?? {}) as Receipt;
  if (x.status === 'accepted') return `Received by HMRC, reference ${r.formBundleNumber ?? '—'}`;
  if (x.status === 'sending') return 'Sending…';
  if (x.status === 'unknown') return 'No clear answer from HMRC: check whether the period still shows as open';
  return `Not accepted: ${x.error ?? describeHmrcError(x.error_code)}`;
}

function SentNotice({ x }: { x: VatSubmission }) {
  const r = (x.receipt ?? {}) as Receipt;
  const b = x.body as Sent;
  const back = (b.vatReclaimedCurrPeriod ?? 0) > (b.totalVatDue ?? 0);
  const amount = formatPence(Math.round((b.netVatDue ?? 0) * 100));
  return (
    <div className={s.notice}>
      <b>HMRC has your VAT return</b> for {ukDate(x.period_start)} to {ukDate(x.period_end)}
      {x.environment === 'sandbox' ? ' (HMRC test service)' : ''}. Reference {r.formBundleNumber ?? '—'}
      {r.chargeRefNumber ? `, payment reference ${r.chargeRefNumber}` : ''}.{' '}
      {b.netVatDue === 0
        ? 'Nothing to pay.'
        : back
          ? `HMRC owes you ${amount}.`
          : `${amount} to pay${x.due ? ` by ${ukDate(x.due)}` : ''}${r.paymentIndicator === 'DD' ? ' (HMRC will take it by Direct Debit)' : ''}.`}
    </div>
  );
}
