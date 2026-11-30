'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MAKES, SHARES, TRACTORS, fuelAtShare, toMetric, tractorById, tractorLabel, type OwnerFigure, type ShareId, type TractorTest } from '@/lib/info/tractors';
import { NumInput } from './NumInput';
import { reportFuelAction } from './fuelActions';
import c from '../calc.module.css';
import css from './cost.module.css';

export type TractorPick = {
  /** A listed tractor, '' for none, or 'other' for one we don't list. */
  id: string;
  otherName: string;
  share: ShareId;
  economy: boolean;
  /** What the user says theirs burns, L/h; 0 = not given. */
  own: number;
};

export type FuelSource = 'own' | 'owners' | 'test';

/** Litres an hour from the pick: the user's own figure, then owners', then the test line. */
export function tractorLph(p: TractorPick, owners: OwnerFigure | undefined): { lph: number; from: FuelSource } | null {
  if (p.own > 0) return { lph: p.own, from: 'own' };
  if (owners) return { lph: owners.median, from: 'owners' };
  const t = tractorById(p.id);
  const share = SHARES.find((s) => s.id === p.share)!.x;
  const v = t ? testLph(t, share, p.economy) : null;
  return v === null ? null : { lph: v, from: 'test' };
}

export function testLph(t: TractorTest, share: number, economy: boolean): number | null {
  const raw = economy && t.economy ? t.economy.points : t.rated;
  return fuelAtShare(toMetric(t.units, raw), share);
}

const l = (n: number) => `${n.toFixed(1)} L/h`;

export function TractorFuel({
  pick,
  setPick,
  opId,
  opLabel,
  owners,
  mine,
  signedIn,
  onReported,
}: {
  pick: TractorPick;
  setPick: (p: TractorPick) => void;
  opId: string;
  opLabel: string;
  owners: OwnerFigure | undefined;
  mine: number | undefined;
  signedIn: boolean;
  onReported: () => void;
}) {
  const t = tractorById(pick.id);
  const [make, setMake] = useState(t?.make ?? '');
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const share = SHARES.find((s) => s.id === pick.share)!.x;
  const test = t ? testLph(t, share, pick.economy) : null;
  const named = t ? tractorLabel(t) : pick.id === 'other' ? pick.otherName.trim() : '';

  const send = async () => {
    setSending(true);
    setNote(null);
    const res = await reportFuelAction({
      tractorId: t?.id ?? null,
      tractorName: t ? null : pick.otherName,
      operationId: opId,
      litresPerHour: pick.own,
    }).catch(() => ({ error: 'That didn’t save. Please try again.' }));
    setSending(false);
    if ('error' in res) setNote(res.error);
    else {
      setNote(
        res.held
          ? 'Thank you. We’ll check it before it counts.'
          : t
            ? 'Thank you: it now counts in the owners’ figure.'
            : 'Thank you. We’ll look up a test for it and add it to the list.',
      );
      onReported();
    }
  };

  return (
    <>
      <div className={c.fields}>
        <label className={c.field}>
          <span>Make</span>
          <span className={c.inputRow}>
            <select
              style={{ flex: 1, borderLeft: 0 }}
              value={pick.id === 'other' ? 'other' : make}
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'other') {
                  setMake('');
                  setPick({ ...pick, id: 'other' });
                } else {
                  setMake(v);
                  const only = TRACTORS.filter((x) => x.make === v);
                  setPick({ ...pick, id: only.length === 1 ? only[0].id : '' });
                }
              }}
            >
              <option value="">Choose…</option>
              {MAKES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              <option value="other">Not listed</option>
            </select>
          </span>
        </label>
        {pick.id === 'other' ? (
          <label className={c.field}>
            <span>Make and model</span>
            <span className={c.inputRow}>
              <input
                type="text"
                value={pick.otherName}
                maxLength={80}
                placeholder="e.g. Kubota L5040"
                onChange={(e) => setPick({ ...pick, otherName: e.target.value })}
                style={{ flex: 1 }}
              />
            </span>
          </label>
        ) : (
          make && (
            <label className={c.field}>
              <span>Model</span>
              <span className={c.inputRow}>
                <select style={{ flex: 1, borderLeft: 0 }} value={pick.id} onChange={(e) => setPick({ ...pick, id: e.target.value })}>
                  <option value="">Choose…</option>
                  {TRACTORS.filter((x) => x.make === make).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.model}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          )
        )}
        {t && (
          <label className={c.field}>
            <span>How hard it works</span>
            <span className={c.inputRow}>
              <select style={{ flex: 1, borderLeft: 0 }} value={pick.share} onChange={(e) => setPick({ ...pick, share: e.target.value as ShareId })}>
                {SHARES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </span>
          </label>
        )}
        <label className={c.field}>
          <span>What yours uses</span>
          <span className={c.inputRow}>
            <NumInput value={pick.own} onChange={(v) => setPick({ ...pick, own: v })} label="Your litres an hour" digits={1} placeholder="If you know it" />
            <span className={c.unit}>L/h</span>
          </span>
        </label>
      </div>
      {t?.economy && (
        <label className={css.check}>
          <input type="checkbox" checked={pick.economy} onChange={(e) => setPick({ ...pick, economy: e.target.checked })} /> Economy PTO ({t.economy.pto} at{' '}
          {t.economy.rpm} rpm)
        </label>
      )}

      <p className={c.fine}>
        {t ? (
          <>
            {test !== null && (
              <>
                Its {t.test.lab} test (no. {t.test.no}, {t.test.year}) measured fuel at set loads: at {Math.round(share * 100)}% of its power that is{' '}
                <strong>{l(test)}</strong>
                {pick.economy && t.economy ? ' at economy PTO' : ''}. The test holds the throttle wide open at every load, so for light work at lower
                revs{t.economy && !pick.economy ? ' or on economy PTO' : ''} this is the most it would use, not what it will.{' '}
                {t.note ? `The report says: “${t.note}” ` : ''}
              </>
            )}
            {owners ? (
              <>
                {owners.n === 1 ? 'One owner reports' : `${owners.n} owners report`}{' '}
                <strong>{owners.n === 1 ? l(owners.median) : `${owners.min.toFixed(1)} to ${l(owners.max)}`}</strong> {opLabel.toLowerCase()}
                {owners.n > 1 ? ` (middle ${l(owners.median)})` : ''}
                {pick.own > 0 ? '' : ', and that is what the sum uses'}.{' '}
              </>
            ) : (
              <>No owner has given a figure for {opLabel.toLowerCase()} with one yet. </>
            )}
            <a href={t.test.url} target="_blank" rel="noopener noreferrer">
              The test report
            </a>
            {t.sisters?.length ? ` also covers the ${t.sisters.join(', ')}.` : '.'}
          </>
        ) : pick.id === 'other' ? (
          'We have no test for that one yet: put in what it uses. Add it below and we’ll look for a test.'
        ) : (
          'Pick your tractor for its own tested fuel line and what other owners report, or just put in what yours uses.'
        )}
      </p>

      {pick.own > 0 && named && (
        <p className={css.mine}>
          {mine !== undefined && <>You gave {l(mine)} for this. </>}
          {signedIn ? (
            <button type="button" className={css.linkBtn} disabled={sending} onClick={send}>
              {mine !== undefined ? 'Replace it with' : 'Add'} {l(pick.own)} {opLabel.toLowerCase()} with a {named} to the owners’ figures
            </button>
          ) : (
            <>
              <Link href="/login?next=/info/cost-of-production">Sign in</Link> to add {l(pick.own)} to the owners’ figures for the {named}.
            </>
          )}
          {note && <> {note}</>}
        </p>
      )}
    </>
  );
}
