'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { emptyFormState } from '@/lib/form';
import { ukDate } from '@/lib/books/period';
import { DECLARATION, totalOutstanding, type Obligation } from '@/lib/books/hmrc';
import { formatPence } from '@/lib/books/money';
import { BOX_LABELS, type Boxes } from '@/lib/books/vatReturn';
import f from '@/components/forms/forms.module.css';
import m from '../../market/market.module.css';
import s from '../books.module.css';
import {
  connectHmrcAction,
  disconnectHmrcAction,
  loadObligationsAction,
  loadVatAccountAction,
  submitVatAction,
  viewReturnAction,
  type AccountState,
  type ObligationsState,
  type ViewReturnState,
} from './hmrcActions';

const DEVICE_KEY = 'hmrc_device_id';

/**
 * What HMRC's fraud prevention rules ask the browser to report on every call
 * (WEB_APP_VIA_SERVER): a lasting device id, the user agent, screens, window
 * size and time zone. Checked again on the server (parseClientInfo).
 */
function clientInfo(): string {
  let id: string | null = null;
  try {
    id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
  } catch {
    id = crypto.randomUUID();
  }
  return JSON.stringify({
    deviceId: id,
    userAgent: navigator.userAgent,
    screens: [{ width: screen.width, height: screen.height, scalingFactor: window.devicePixelRatio || 1, colourDepth: screen.colorDepth }],
    window: { width: window.innerWidth, height: window.innerHeight },
    tzOffset: -new Date().getTimezoneOffset(),
  });
}

/** Not connected: one button, off to HMRC. */
export function HmrcConnect({ reconnect }: { reconnect?: boolean }) {
  const [state, action, pending] = useActionState(connectHmrcAction, emptyFormState);
  return (
    <form action={action}>
      <p className={m.sub}>
        {reconnect
          ? 'HMRC needs you to sign in again (connections last 18 months, or the access was removed).'
          : 'Connect your books to HMRC to send VAT returns from here. You’ll sign in with the business’s Government Gateway login and allow Emmerdale Books to see and send its VAT returns.'}
      </p>
      <button className={f.btnPrimary} type="submit" disabled={pending}>
        {pending ? 'Opening HMRC…' : reconnect ? 'Connect again' : 'Connect to HMRC'}
      </button>
      {state.error && <p className={f.error}>{state.error}</p>}
    </form>
  );
}

/** Connected: HMRC's periods, each open one with a link to prepare it. */
export function HmrcObligations({ vrn, sandbox, selected }: { vrn: string; sandbox: boolean; selected: string | null }) {
  const [obs, setObs] = useState<ObligationsState | null>(null);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [open, setOpen] = useState<{ o: Obligation; view: ViewReturnState | 'loading' } | null>(null);
  const toggle = (o: Obligation) => {
    if (open?.o.periodKey === o.periodKey) return setOpen(null);
    setOpen({ o, view: 'loading' });
    viewReturnAction(clientInfo(), o.periodKey)
      .then((view) => setOpen((cur) => (cur?.o.periodKey === o.periodKey ? { o, view } : cur)))
      .catch(() => setOpen((cur) => (cur?.o.periodKey === o.periodKey ? { o, view: { ok: false, error: 'HMRC couldn’t be reached. Try again in a minute.' } } : cur)));
  };
  const [dstate, disconnectAction, disconnecting] = useActionState(disconnectHmrcAction, emptyFormState);
  useEffect(() => {
    let live = true;
    const unreachable = { ok: false as const, error: 'HMRC couldn’t be reached. Try again in a minute.' };
    const info = clientInfo();
    loadObligationsAction(info)
      .then((r) => live && setObs(r))
      .catch(() => live && setObs(unreachable));
    loadVatAccountAction(info)
      .then((r) => live && setAccount(r))
      .catch(() => live && setAccount(unreachable));
    return () => {
      live = false;
    };
  }, []);

  if (obs && !obs.ok && obs.reconnect) return <HmrcConnect reconnect />;
  return (
    <div>
      <p className={m.sub}>
        Connected to HMRC for VAT number {vrn}
        {sandbox ? ' (HMRC test service: nothing reaches HMRC for real)' : ''}.
      </p>
      {!obs && <p className={m.fine}>Asking HMRC for your VAT periods…</p>}
      {obs?.ok && obs.headerCheck && (
        <p className={m.fine}>
          HMRC header check (test service): <b>{obs.headerCheck.code}</b>. {obs.headerCheck.message}
          {obs.headerCheck.problems.map((p) => (
            <span key={p} style={{ display: 'block' }}>
              {p}
            </span>
          ))}
        </p>
      )}
      {obs && !obs.ok && <p className={f.error}>{obs.error}</p>}
      {obs?.ok && obs.list.length === 0 && <p className={m.fine}>HMRC has no VAT periods for the last 12 months.</p>}
      {obs?.ok && obs.list.length > 0 && (
        <div className={m.tableWrap} tabIndex={0} role="region" aria-label="VAT periods from HMRC">
          <table className={m.table}>
            <thead>
              <tr>
                <th>Period</th>
                <th>Due</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {obs.list.map((o) => (
                <ObligationRow key={o.periodKey} o={o} selected={selected === o.periodKey} viewing={open?.o.periodKey === o.periodKey} onView={() => toggle(o)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <div style={{ marginTop: 12 }}>
          <h3 className={m.h2}>
            Return sent for {ukDate(open.o.start)} to {ukDate(open.o.end)}
          </h3>
          {open.view === 'loading' ? (
            <p className={m.fine}>Asking HMRC for this return…</p>
          ) : open.view.ok ? (
            <SentReturn boxes={open.view.boxes} />
          ) : (
            <p className={f.error}>{open.view.error}</p>
          )}
        </div>
      )}
      {obs?.ok && <VatAccount account={account} />}
      <form action={disconnectAction} style={{ marginTop: 12 }}>
        <button className={f.btnGhost} type="submit" disabled={disconnecting}>
          Disconnect from HMRC
        </button>
        {dstate.error && <p className={f.error}>{dstate.error}</p>}
      </form>
    </div>
  );
}

function ObligationRow({ o, selected, viewing, onView }: { o: Obligation; selected: boolean; viewing: boolean; onView: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const ended = o.end < today;
  const href = `/account/books/vat?hmrc=${encodeURIComponent(o.periodKey)}&from=${o.start}&to=${o.end}`;
  const sent = o.status === 'F' || o.fromBooks === 'accepted';
  return (
    <tr className={selected ? s.totalRow : undefined}>
      <td>
        {ukDate(o.start)} to {ukDate(o.end)}
      </td>
      <td>{ukDate(o.due)}</td>
      <td>
        {o.status === 'F'
          ? `Sent${o.received ? ` ${ukDate(o.received)}` : ''}`
          : o.fromBooks === 'accepted'
            ? 'Sent from Books'
            : o.fromBooks === 'sending'
              ? 'Sending…'
              : ended
                ? o.due < today
                  ? 'Overdue'
                  : 'Ready to send'
                : 'Not ended yet'}
      </td>
      <td>
        {o.status === 'O' && !o.fromBooks && ended && !selected && (
          <Link className={s.link} href={href}>
            Prepare return →
          </Link>
        )}
        {sent && (
          <button type="button" className={s.linkButton} onClick={onView} aria-expanded={viewing}>
            {viewing ? 'Hide return' : 'View return'}
          </button>
        )}
      </td>
    </tr>
  );
}

/** A sent return as HMRC holds it. HMRC keeps box 5 as a size; boxes 3 and 4 say which way it goes. */
function SentReturn({ boxes }: { boxes: Boxes }) {
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
  const value = (k: keyof Boxes) => {
    const v = k === 5 && boxes[3] < boxes[4] ? -boxes[5] : boxes[k];
    return k >= 6 ? formatPence(v).replace(/\.\d\d$/, '') : formatPence(v);
  };
  return (
    <div className={m.tableWrap} tabIndex={0} role="region" aria-label="Return sent to HMRC">
      <table className={m.table}>
        <tbody>
          {keys.map((k) => (
            <tr key={k} className={k === 5 ? s.totalRow : undefined}>
              <td>Box {k}</td>
              <td style={{ whiteSpace: 'normal' }}>{BOX_LABELS[k]}</td>
              <td className={m.num}>{value(k)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What HMRC says is owed, and what it has received, over the last year. */
function VatAccount({ account }: { account: AccountState | null }) {
  if (!account) return <p className={m.fine}>Asking HMRC what you owe…</p>;
  if (!account.ok) return <p className={f.error}>{account.error}</p>;
  const { liabilities, payments } = account;
  const owed = totalOutstanding(liabilities);
  return (
    <div style={{ marginTop: 16 }}>
      <h3 className={m.h2}>Your VAT account with HMRC</h3>
      <p className={m.sub}>
        {owed > 0 ? (
          <>
            HMRC says you owe <b>{formatPence(owed)}</b>.
          </>
        ) : (
          'HMRC says you owe nothing at the moment.'
        )}{' '}
        These are HMRC’s figures for the last 12 months. A payment can take a few days to show.
      </p>
      {liabilities.length > 0 && (
        <div className={m.tableWrap} tabIndex={0} role="region" aria-label="Amounts HMRC says are owed">
          <table className={m.table}>
            <thead>
              <tr>
                <th>For</th>
                <th>Charge</th>
                <th>Due</th>
                <th className={m.num}>Amount</th>
                <th className={m.num}>Still owed</th>
              </tr>
            </thead>
            <tbody>
              {liabilities.map((l, i) => (
                <tr key={i}>
                  <td>{l.from && l.to ? `${ukDate(l.from)} to ${ukDate(l.to)}` : '—'}</td>
                  <td>{l.type}</td>
                  <td>{l.due ? ukDate(l.due) : '—'}</td>
                  <td className={m.num}>{formatPence(l.original)}</td>
                  <td className={m.num}>{l.outstanding === null ? '—' : formatPence(l.outstanding)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={m.sub} style={{ marginTop: 12 }}>
        {payments.length ? 'Payments HMRC has received:' : 'HMRC has no payments from you in the last 12 months.'}
      </p>
      {payments.length > 0 && (
        <div className={m.tableWrap} tabIndex={0} role="region" aria-label="Payments HMRC has received">
          <table className={m.table}>
            <thead>
              <tr>
                <th>Received</th>
                <th className={m.num}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p, i) => (
                <tr key={i}>
                  <td>{p.received ? ukDate(p.received) : 'Date not given'}</td>
                  <td className={m.num}>{formatPence(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Under the nine boxes for an open period: HMRC's declaration, then send. */
export function SubmitVatForm({ periodKey, shown, label }: { periodKey: string; shown: string; label: string }) {
  const [state, action, pending] = useActionState(submitVatAction, emptyFormState);
  const [client, setClient] = useState('');
  useEffect(() => setClient(clientInfo()), []);
  return (
    <form action={action} className={s.readOnly} style={{ marginTop: 16 }}>
      <input type="hidden" name="period_key" value={periodKey} />
      <input type="hidden" name="shown" value={shown} />
      <input type="hidden" name="client" value={client} />
      <p>
        <b>Send the return for {label} to HMRC.</b> These are the figures above, exactly. Check them first: once sent,
        a return can only be corrected by telling HMRC separately.
      </p>
      <label className={f.checkRow}>
        <input type="checkbox" name="declare" required />
        <span>{DECLARATION}</span>
      </label>
      <button className={f.btnPrimary} type="submit" disabled={pending || !client}>
        {pending ? 'Sending to HMRC…' : 'Send to HMRC'}
      </button>
      {state.error && <p className={f.error}>{state.error}</p>}
    </form>
  );
}
