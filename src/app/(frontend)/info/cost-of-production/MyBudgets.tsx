'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { cropById } from '@/lib/info/costData';
import { money, type Budget, type BudgetLine } from '@/lib/info/costMaths';
import type { CropState } from '@/lib/info/costModel';
import { ACRES_PER_HA } from '@/lib/info/sprayMaths';
import { deleteBudgetAction, loadBudgetAction, saveBudgetAction, type CostContext } from './actions';
import c from '../calc.module.css';
import css from './cost.module.css';

const UNIT_WORD = { t: 'tonne', 't DM': 'tonne DM', bale: 'bale', none: 'year' } as const;

export type Loaded = { id: string; name: string; season: number | null; areaAcres: number | null; cropId: string; state: unknown };

/**
 * Saved budgets and the member's own records, under the crop budget. Signed
 * out or not a member it says what membership adds (the link is hidden in
 * the app, which does not sell).
 */
export function MyBudgets({
  ctx,
  refresh,
  cropId,
  state,
  budget,
  lines,
  area,
  current,
  setCurrent,
  onLoad,
  onDiary,
}: {
  ctx: CostContext | null;
  refresh: () => void;
  cropId: string;
  state: CropState;
  budget: Budget | null;
  lines: BudgetLine[];
  area: number;
  current: { id: string | null; name: string; season: number | null };
  setCurrent: (c: { id: string | null; name: string; season: number | null }) => void;
  onLoad: (b: Loaded) => void;
  onDiary: (index: number) => void;
}) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [diaryPick, setDiaryPick] = useState('');

  if (!ctx) return null;
  if (!ctx.signedIn) {
    return (
      <div className={css.members}>
        <p>
          Pro and Premium members can save budgets field by field, fill the sprays from their spray diary, and set work rates from their coverage
          maps. <Link href="/login?next=/info/cost-of-production">Sign in</Link>
        </p>
      </div>
    );
  }

  const save = (asNew: boolean) =>
    start(async () => {
      setMsg(null);
      const r = await saveBudgetAction({
        id: asNew ? null : current.id,
        name: current.name || cropById(cropId)?.label || 'Budget',
        cropId,
        season: current.season,
        areaAcres: area > 0 ? area : null,
        state,
        totalPerHa: budget?.totalPerHa ?? null,
        costPerUnit: budget?.costPerUnit ?? null,
      });
      if ('error' in r) setMsg({ ok: false, text: r.error });
      else {
        setCurrent({ ...current, id: r.id });
        setMsg({ ok: true, text: 'Saved.' });
        refresh();
      }
    });

  const open = (id: string) =>
    start(async () => {
      setMsg(null);
      const r = await loadBudgetAction(id);
      if ('error' in r) setMsg({ ok: false, text: r.error });
      else onLoad({ id, ...r });
    });

  const remove = (id: string, name: string) => {
    if (!window.confirm(`Delete “${name}”?`)) return;
    start(async () => {
      const r = await deleteBudgetAction(id);
      if ('error' in r) setMsg({ ok: false, text: r.error });
      else {
        if (current.id === id) setCurrent({ ...current, id: null });
        refresh();
      }
    });
  };

  const list = ctx.budgets;

  return (
    <div className={css.members}>
      <h3 className={css.sub} style={{ marginTop: 0 }}>
        Your budgets
      </h3>
      {ctx.member ? (
        <>
          <div className={css.rowFields}>
            <label className={css.mini} style={{ flex: '2 1 180px' }}>
              <span>Name</span>
              <input
                className={css.miniInput}
                value={current.name}
                placeholder="Long Field hay"
                maxLength={120}
                onChange={(e) => setCurrent({ ...current, name: e.target.value })}
              />
            </label>
            <label className={css.mini}>
              <span>Year</span>
              <input
                className={css.miniInput}
                inputMode="numeric"
                value={current.season ?? ''}
                placeholder={String(new Date().getFullYear())}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setCurrent({ ...current, season: e.target.value && Number.isInteger(n) ? n : null });
                }}
              />
            </label>
          </div>
          <div className={css.addRow}>
            <button type="button" className={css.add} disabled={pending} onClick={() => save(false)}>
              {current.id ? 'Save changes' : 'Save'}
            </button>
            {current.id && (
              <button type="button" className={css.ghost} disabled={pending} onClick={() => save(true)}>
                Save as new
              </button>
            )}
            <button type="button" className={css.ghost} onClick={() => downloadCsv(current.name || cropById(cropId)?.label || 'budget', lines, budget, state, area)}>
              Download CSV
            </button>
          </div>
        </>
      ) : (
        <p className={c.fine}>
          Saving budgets and filling them from your records is part of Pro and Premium.{' '}
          <Link href="/account/membership" data-app-hide>
            See membership
          </Link>
        </p>
      )}
      {msg && <p className={msg.ok ? css.ok : css.err}>{msg.text}</p>}

      {list.length > 0 && (
        <ul className={css.saved}>
          {list.map((b) => (
            <li key={b.id} aria-current={current.id === b.id ? 'true' : undefined}>
              <button type="button" className={css.savedOpen} disabled={pending} onClick={() => open(b.id)}>
                <strong>{b.name}</strong>
                <span>
                  {[cropById(b.crop_id)?.label, b.season, b.area_acres ? `${b.area_acres} acres` : null].filter(Boolean).join(' · ')}
                  {b.cost_per_unit !== null
                    ? ` · ${money(b.cost_per_unit)} a ${UNIT_WORD[cropById(b.crop_id)?.unit ?? 't']}`
                    : b.total_per_ha !== null
                      ? ` · ${money(b.total_per_ha / ACRES_PER_HA)} an acre`
                      : ''}
                </span>
              </button>
              <button type="button" className={css.remove} aria-label={`Delete ${b.name}`} disabled={pending} onClick={() => remove(b.id, b.name)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {ctx.member && ctx.diary.length > 0 && (
        <>
          <h3 className={css.sub}>Sprays from your diary</h3>
          <div className={css.addRow}>
            <select aria-label="Field and year from your spray diary" className={css.miniInput} value={diaryPick} onChange={(e) => setDiaryPick(e.target.value)}>
              <option value="">Pick a field and year…</option>
              {ctx.diary.map((d, i) => (
                <option key={`${d.site}|${d.year}`} value={i}>
                  {d.site}, {d.year} ({d.products.length} {d.products.length === 1 ? 'product' : 'products'}, {d.days} {d.days === 1 ? 'day' : 'days'})
                </option>
              ))}
            </select>
            <button
              type="button"
              className={css.add}
              disabled={diaryPick === ''}
              onClick={() => {
                onDiary(Number(diaryPick));
                setDiaryPick('');
              }}
            >
              Use
            </button>
          </div>
          <p className={c.fine}>The products and doses you recorded replace the sprays figure; put in what each cost.</p>
        </>
      )}

      {ctx.member && ctx.books && (
        <>
          <h3 className={css.sub}>Your books, the last twelve months</h3>
          <ul className={c.resultList}>
            {ctx.books.fuel > 0 && <li>Farm fuel {money(ctx.books.fuel)}</li>}
            {ctx.books.seed > 0 && <li>Seed {money(ctx.books.seed)}</li>}
            {ctx.books.fertSprays > 0 && <li>Fertiliser and sprays {money(ctx.books.fertSprays)}</li>}
            {ctx.books.contractors > 0 && <li>Contractors and machinery hire {money(ctx.books.contractors)}</li>}
            {ctx.books.cropSales > 0 && <li>Crop and produce sales {money(ctx.books.cropSales)}</li>}
          </ul>
          <p className={c.fine}>
            Whole-business totals from Books, {ctx.books.from} to {ctx.books.to}: a check on the budgets added up across your fields.
          </p>
        </>
      )}
    </div>
  );
}

function downloadCsv(name: string, lines: BudgetLine[], b: Budget | null, s: CropState, area: number) {
  const q = (v: string | number) => {
    const t = String(v);
    // A leading = + - @ (or tab / carriage return) would run as a formula in a spreadsheet.
    const safe = /^[=+\-@\t\r]/.test(t) && typeof v === 'string' ? `'${t}` : t;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const r2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
  const rows: (string | number)[][] = [['Line', 'Kind', 'Passes', '£ a hectare', '£ an acre', 'Variable or fixed']];
  for (const l of lines) {
    const total = l.costPerHa * l.passes;
    rows.push([l.label, l.kind, l.passes, r2(total), r2(total / ACRES_PER_HA), l.variable ? 'variable' : 'fixed']);
  }
  if (b) {
    rows.push([]);
    rows.push(['Yield a hectare', '', '', r2(s.yieldPerHa)]);
    rows.push(['Price a unit', '', '', r2(s.pricePerUnit)]);
    rows.push(['Output', '', '', r2(b.outputPerHa), r2(b.outputPerHa / ACRES_PER_HA)]);
    rows.push(['Total cost', '', '', r2(b.totalPerHa), r2(b.totalPerHa / ACRES_PER_HA)]);
    rows.push(['Gross margin', '', '', r2(b.grossMarginPerHa), r2(b.grossMarginPerHa / ACRES_PER_HA)]);
    rows.push(['Margin after the work', '', '', r2(b.marginAfterOpsPerHa), r2(b.marginAfterOpsPerHa / ACRES_PER_HA)]);
    if (b.costPerUnit !== null) rows.push(['Cost a unit', '', '', r2(b.costPerUnit)]);
    if (area > 0) rows.push(['Field, acres', '', '', area]);
  }
  const blob = new Blob([rows.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'budget'}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
