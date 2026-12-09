'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { emptyFormState } from '@/lib/form';
import { ukDate } from '@/lib/books/period';
import { DECLARATION, type Obligation } from '@/lib/books/hmrc';
import f from '@/components/forms/forms.module.css';
import m from '../../market/market.module.css';
import s from '../books.module.css';
import { connectHmrcAction, disconnectHmrcAction, loadObligationsAction, submitVatAction, type ObligationsState } from './hmrcActions';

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
  const [dstate, disconnectAction, disconnecting] = useActionState(disconnectHmrcAction, emptyFormState);
  useEffect(() => {
    let live = true;
    loadObligationsAction(clientInfo())
      .then((r) => live && setObs(r))
      .catch(() => live && setObs({ ok: false, error: 'HMRC couldn’t be reached. Try again in a minute.' }));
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
        <div className={m.tableWrap}>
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
                <ObligationRow key={o.periodKey} o={o} selected={selected === o.periodKey} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form action={disconnectAction} style={{ marginTop: 12 }}>
        <button className={f.btnGhost} type="submit" disabled={disconnecting}>
          Disconnect from HMRC
        </button>
        {dstate.error && <p className={f.error}>{dstate.error}</p>}
      </form>
    </div>
  );
}

function ObligationRow({ o, selected }: { o: Obligation; selected: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const ended = o.end < today;
  const href = `/account/books/vat?hmrc=${encodeURIComponent(o.periodKey)}&from=${o.start}&to=${o.end}`;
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
      </td>
    </tr>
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
