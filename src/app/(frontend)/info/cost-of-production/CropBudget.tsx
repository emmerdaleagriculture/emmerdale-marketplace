'use client';

import { useMemo, useState } from 'react';
import { CROPS, FUEL_PRICE, OPERATIONS, SOURCES, cropById, operationById, type CropTemplate } from '@/lib/info/costData';
import { budget, sensitivity, type LineKind } from '@/lib/info/costMaths';
import {
  budgetLines,
  initialState,
  priceUnitOf,
  productPerHa,
  reviveState,
  rowId,
  setYield,
  strawFor,
  strawOutputPerHa,
  type CropState,
  type CustomRow,
  type Missing,
  type OpRow,
  type SprayProduct,
} from '@/lib/info/costModel';
import type { CostContext } from './actions';
import { MyBudgets, type Loaded } from './MyBudgets';
import { ACRES_PER_HA } from '@/lib/info/sprayMaths';
import { useAcresParam } from '@/lib/info/useAcresParam';
import { NumInput } from './NumInput';
import { money } from '@/lib/info/costMaths';
import c from '../calc.module.css';
import css from './cost.module.css';

export type CarriedOp = { opId: string; variablePerHa: number; fixedPerHa: number; n: number };

const UNIT_LABEL: Record<CropTemplate['unit'], { one: string; per: string }> = {
  t: { one: 'tonne', per: 't/ha' },
  't DM': { one: 'tonne of dry matter', per: 't DM/ha' },
  bale: { one: 'bale', per: 'bales/ha' },
  none: { one: '', per: '' },
};
const KIND_LABEL: Record<LineKind, string> = { operation: 'Work', seed: 'Seed', fertiliser: 'Fertiliser', spray: 'Sprays', other: 'Other' };
const STEPS = [-0.2, -0.1, 0, 0.1, 0.2];
const pct = (s: number) => (s === 0 ? 'as set' : `${s > 0 ? '+' : ''}${Math.round(s * 100)}%`);

const newId = rowId;
const NEEDS: Record<Missing['needs'], string> = {
  bales: 'put in bales a hectare',
  yield: 'put in the yield',
  rate: 'put in a work rate',
  price: 'put in what it cost',
};

/**
 * A season's budget for one crop. Starts from a template in costData.ts;
 * every line is editable, and an own-kit cost can arrive from the operation
 * calculator above (`carried`).
 */
export function CropBudget({ carried, ctx, refresh }: { carried: CarriedOp | null; ctx: CostContext | null; refresh: () => void }) {
  const [cropId, setCropId] = useState('winterWheat');
  const crop = cropById(cropId)!;
  const [s, setS] = useState<CropState>(() => initialState(crop, FUEL_PRICE.value));
  const [unit, setUnit] = useState<'acre' | 'ha'>('acre');
  const [area, setArea] = useState(0);
  const [addOp, setAddOp] = useState('');
  const [seenCarry, setSeenCarry] = useState(0);
  const [current, setCurrent] = useState<{ id: string | null; name: string; season: number | null }>({ id: null, name: '', season: null });
  useAcresParam((a) => {
    setArea(Number(a));
    setUnit('acre');
  });

  // An own-kit cost from the job calculator: set the matching row (or add one) to it.
  if (carried && carried.n !== seenCarry) {
    setSeenCarry(carried.n);
    const own = { mode: 'own' as const, variablePerHa: carried.variablePerHa, fixedPerHa: carried.fixedPerHa };
    const hit = s.ops.findIndex((r) => r.op === carried.opId);
    setS({
      ...s,
      ops:
        hit >= 0
          ? s.ops.map((r, i) => (i === hit ? { ...r, choice: own } : r))
          : [...s.ops, { id: newId(), op: carried.opId, label: operationById(carried.opId)?.label ?? carried.opId, passes: 1, choice: own }],
    });
  }

  const f = unit === 'acre' ? ACRES_PER_HA : 1; // £/ha ÷ f = £ per shown unit
  const per = unit === 'acre' ? 'an acre' : 'a hectare';
  const u = UNIT_LABEL[crop.unit];
  const set = (patch: Partial<CropState>) => setS({ ...s, ...patch });
  const setOp = (id: string, patch: Partial<OpRow>) => set({ ops: s.ops.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const setCustom = (id: string, patch: Partial<CustomRow>) => set({ custom: s.custom.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const needsBales = s.ops.some((r) => r.choice.mode === 'contractor' && r.choice.per === 'bale') && crop.unit !== 'bale';

  const pickCrop = (id: string) => {
    setCropId(id);
    setS(initialState(cropById(id)!, s.fuelPrice));
    setCurrent({ id: null, name: '', season: current.season });
  };

  const onLoad = (b: Loaded) => {
    const t = cropById(b.cropId) ?? crop;
    setCropId(t.id);
    setS(reviveState(b.state, t, FUEL_PRICE.value));
    setArea(b.areaAcres ?? 0);
    setCurrent({ id: b.id, name: b.name, season: b.season });
  };

  // A field-year from the spray diary: its products replace the single sprays figure,
  // and the spraying job goes out once for each day sprayed.
  const onDiary = (i: number) => {
    if (!ctx || !ctx.signedIn || !ctx.member) return;
    const d = ctx.diary[i];
    if (!d) return;
    const products: SprayProduct[] = d.products.map((p) => ({ id: newId(), name: p.name, dose: p.dose, unit: p.unit, price: 0, applications: p.applications }));
    const sprayRow = s.ops.findIndex((r) => r.op === 'sprayArable' || r.op === 'sprayGrass');
    set({
      sprayProducts: products,
      spraysPerHa: 0,
      ops: sprayRow >= 0 ? s.ops.map((r, j) => (j === sprayRow ? { ...r, passes: d.days } : r)) : s.ops,
    });
    if (!current.name) setCurrent({ ...current, name: `${d.site} ${d.year}`, season: d.year });
  };
  const setProduct = (id: string, patch: Partial<SprayProduct>) => set({ sprayProducts: s.sprayProducts.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const out = useMemo(() => {
    const { lines, missing } = budgetLines(crop.unit === 'bale' ? { ...s, balesPerHa: s.yieldPerHa } : s);
    const input = { lines, yieldPerHa: crop.unit === 'none' ? 0 : s.yieldPerHa, pricePerUnit: s.pricePerUnit, otherOutputPerHa: strawOutputPerHa(s) };
    const b = budget(input);
    const grid = b && input.yieldPerHa > 0 && input.pricePerUnit > 0 ? sensitivity(input, STEPS, STEPS) : null;
    return { b, missing, grid, lines };
  }, [s, crop.unit]);
  const b = out.b;

  return (
    <section className={c.calc} id="crop">
      <h2 className={c.calcTitle}>What a crop costs</h2>
      <p className={c.calcLede}>
        Pick a crop. It starts with a year’s work at contractor rates and the seed, fertiliser and sprays from published figures; change anything to
        yours. Cost a job with your own kit above and carry it in.
      </p>

      <div className={c.fields}>
        <label className={c.field} style={{ gridColumn: '1 / -1' }}>
          <span>Crop</span>
          <span className={c.inputRow}>
            <select style={{ flex: 1, borderLeft: 0 }} value={cropId} onChange={(e) => pickCrop(e.target.value)}>
              {(['Grass and forage', 'Arable'] as const).map((g) => (
                <optgroup key={g} label={g}>
                  {CROPS.filter((x) => x.group === g).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </span>
        </label>
        {crop.unit !== 'none' && (
          <>
            <label className={c.field}>
              <span>Yield</span>
              <span className={c.inputRow}>
                <NumInput value={s.yieldPerHa} onChange={(v) => setS(setYield(s, crop, v))} label="Yield" />
                <span className={c.unit}>{u.per}</span>
              </span>
            </label>
            <label className={c.field}>
              <span>Price, or what it is worth to you</span>
              <span className={c.inputRow}>
                <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
                  £
                </span>
                <NumInput value={s.pricePerUnit} onChange={(v) => set({ pricePerUnit: v })} label="Price per unit" />
                <span className={c.unit}>a {u.one.split(' ')[0]}</span>
              </span>
            </label>
          </>
        )}
        {needsBales && (
          <label className={c.field}>
            <span>Bales a hectare</span>
            <span className={c.inputRow}>
              <NumInput value={s.balesPerHa} onChange={(v) => set({ balesPerHa: v })} label="Bales a hectare" digits={1} />
            </span>
          </label>
        )}
        <label className={c.field}>
          <span>Show money</span>
          <span className={c.inputRow}>
            <select style={{ flex: 1, borderLeft: 0 }} value={unit} onChange={(e) => setUnit(e.target.value as 'acre' | 'ha')}>
              <option value="acre">per acre</option>
              <option value="ha">per hectare</option>
            </select>
          </span>
        </label>
        <label className={c.field}>
          <span>Field size (optional)</span>
          <span className={c.inputRow}>
            <NumInput value={area} onChange={setArea} label="Field size in acres" />
            <span className={c.unit}>acres</span>
          </span>
        </label>
      </div>
      <Fine crop={crop} />

      <MyBudgets
        ctx={ctx}
        refresh={refresh}
        cropId={cropId}
        state={s}
        budget={b}
        lines={out.lines}
        area={area}
        current={current}
        setCurrent={setCurrent}
        onLoad={onLoad}
        onDiary={onDiary}
      />

      <h3 className={css.sub}>The work</h3>
      <div className={css.rows}>
        {s.ops.map((r) => {
          const perUnit = r.choice.mode === 'contractor' ? r.choice.per : 'ha';
          return (
            <div className={css.row} key={r.id}>
              <div className={css.rowHead}>
                <span className={css.rowLabel}>{r.label}</span>
                <button type="button" className={css.remove} aria-label={`Remove ${r.label}`} onClick={() => set({ ops: s.ops.filter((x) => x.id !== r.id) })}>
                  ×
                </button>
              </div>
              <div className={css.rowFields}>
                <label className={css.mini}>
                  <span>Passes</span>
                  <NumInput value={r.passes} onChange={(v) => setOp(r.id, { passes: v })} label={`${r.label} passes`} digits={1} className={css.miniInput} />
                </label>
                <label className={css.mini}>
                  <span>Done by</span>
                  <select
                    className={css.miniInput}
                    value={r.choice.mode}
                    onChange={(e) => {
                      const cn = operationById(r.op)?.contractor?.value;
                      setOp(r.id, {
                        choice:
                          e.target.value === 'contractor'
                            ? { mode: 'contractor', price: cn?.price ?? 0, per: cn?.per ?? 'ha' }
                            : { mode: 'own', variablePerHa: 0, fixedPerHa: 0 },
                      });
                    }}
                  >
                    <option value="contractor">Contractor</option>
                    <option value="own">Own kit</option>
                  </select>
                </label>
                {r.choice.mode === 'contractor' ? (
                  <label className={css.mini}>
                    <span>£ {perUnit === 'ha' ? per.replace('a ', '').replace('an ', '') : `a ${perUnit === 't' ? 'tonne' : perUnit}`}</span>
                    <NumInput
                      value={r.choice.price}
                      scale={perUnit === 'ha' ? f : 1}
                      onChange={(v) => r.choice.mode === 'contractor' && setOp(r.id, { choice: { ...r.choice, price: v } })}
                      label={`${r.label} contractor price`}
                      className={css.miniInput}
                    />
                  </label>
                ) : (
                  <>
                    <label className={css.mini}>
                      <span>Running £ {per.split(' ')[1]}</span>
                      <NumInput
                        value={r.choice.variablePerHa}
                        scale={f}
                        onChange={(v) => r.choice.mode === 'own' && setOp(r.id, { choice: { ...r.choice, variablePerHa: v } })}
                        label={`${r.label} running cost`}
                        className={css.miniInput}
                      />
                    </label>
                    <label className={css.mini}>
                      <span>Owning £ {per.split(' ')[1]}</span>
                      <NumInput
                        value={r.choice.fixedPerHa}
                        scale={f}
                        onChange={(v) => r.choice.mode === 'own' && setOp(r.id, { choice: { ...r.choice, fixedPerHa: v } })}
                        label={`${r.label} machinery cost`}
                        className={css.miniInput}
                      />
                    </label>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className={css.addRow}>
        <select aria-label="Add a job" className={css.miniInput} value={addOp} onChange={(e) => setAddOp(e.target.value)}>
          <option value="">Add a job…</option>
          {OPERATIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={css.add}
          disabled={!addOp}
          onClick={() => {
            const op = operationById(addOp)!;
            const cn = op.contractor?.value;
            set({
              ops: [
                ...s.ops,
                {
                  id: newId(),
                  op: op.id,
                  label: op.label,
                  passes: 1,
                  choice: cn ? { mode: 'contractor', price: cn.price, per: cn.per } : { mode: 'own', variablePerHa: 0, fixedPerHa: 0 },
                },
              ],
            });
            setAddOp('');
          }}
        >
          Add
        </button>
      </div>
      <label className={css.check}>
        <input type="checkbox" checked={s.fuelSurcharge} onChange={(e) => set({ fuelSurcharge: e.target.checked })} />
        <span>
          Add diesel above NAAC’s 70p to contractor rates, at{' '}
          <NumInput value={s.fuelPrice * 100} onChange={(v) => set({ fuelPrice: v / 100 })} label="Red diesel pence a litre" digits={1} className={css.inline} />p a litre
        </span>
      </label>

      <h3 className={css.sub}>Seed, fertiliser and sprays</h3>
      <div className={c.fields}>
        {s.seed && (
          <>
            <label className={c.field}>
              <span>Seed rate</span>
              <span className={c.inputRow}>
                <NumInput value={s.seed.kgHa} onChange={(v) => set({ seed: { ...s.seed!, kgHa: v } })} label="Seed kg a hectare" digits={1} />
                <span className={c.unit}>kg/ha</span>
              </span>
            </label>
            <label className={c.field}>
              <span>Seed price</span>
              <span className={c.inputRow}>
                <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
                  £
                </span>
                <NumInput value={s.seed.pricePerT / 1000} onChange={(v) => set({ seed: { ...s.seed!, pricePerT: v * 1000 } })} label="Seed pounds a kilo" />
                <span className={c.unit}>a kg</span>
              </span>
            </label>
            {crop.seed?.years && (
              <label className={c.field}>
                <span>Ley lasts</span>
                <span className={c.inputRow}>
                  <NumInput value={s.seed.years} onChange={(v) => set({ seed: { ...s.seed!, years: Math.max(1, v) } })} label="Years the ley lasts" digits={0} />
                  <span className={c.unit}>years</span>
                </span>
              </label>
            )}
          </>
        )}
        {(
          [
            ['n', 'Nitrogen', 'ammonium nitrate'],
            ['p', 'Phosphate', 'triple super'],
            ['k', 'Potash', 'muriate of potash'],
          ] as const
        ).map(([k, label, prod]) => (
          <label className={c.field} key={k}>
            <span>
              {label}, as {prod} at £
              <NumInput
                value={s.fertPrices[k]}
                onChange={(v) => set({ fertPrices: { ...s.fertPrices, [k]: v } })}
                label={`${label} product price a tonne`}
                digits={0}
                className={css.inline}
              />
              /t
            </span>
            <span className={c.inputRow}>
              <NumInput value={s.nutrients[k]} onChange={(v) => set({ nutrients: { ...s.nutrients, [k]: v } })} label={`${label} kg a hectare`} digits={0} />
              <span className={c.unit}>kg/ha</span>
            </span>
          </label>
        ))}
        <label className={c.field}>
          <span>Sprays, the season</span>
          <span className={c.inputRow}>
            <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
              £
            </span>
            <NumInput value={s.spraysPerHa} scale={f} onChange={(v) => set({ spraysPerHa: v })} label="Sprays cost" />
            <span className={c.unit}>{per}</span>
          </span>
        </label>
        {(crop.dryingPerHa || s.dryingPerHa > 0) && (
          <label className={c.field}>
            <span>Drying</span>
            <span className={c.inputRow}>
              <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
                £
              </span>
              <NumInput value={s.dryingPerHa} scale={f} onChange={(v) => set({ dryingPerHa: v })} label="Drying cost" />
              <span className={c.unit}>{per}</span>
            </span>
          </label>
        )}
      </div>
      {s.sprayProducts.length > 0 && (
        <div className={css.rows} style={{ marginTop: 10 }}>
          {s.sprayProducts.map((p) => (
            <div className={css.row} key={p.id}>
              <div className={css.rowHead}>
                <span className={css.rowLabel}>
                  {p.name}
                  {p.applications > 1 ? ` (${p.applications} times)` : ''}
                </span>
                <button type="button" className={css.remove} aria-label={`Remove ${p.name}`} onClick={() => set({ sprayProducts: s.sprayProducts.filter((x) => x.id !== p.id) })}>
                  ×
                </button>
              </div>
              <div className={css.rowFields}>
                <label className={css.mini}>
                  <span>Season’s dose, {p.unit}</span>
                  <NumInput value={p.dose} onChange={(v) => setProduct(p.id, { dose: v })} label={`${p.name} dose`} digits={3} className={css.miniInput} />
                </label>
                <label className={css.mini}>
                  <span>£ a {priceUnitOf(p.unit)}</span>
                  <NumInput value={p.price} onChange={(v) => setProduct(p.id, { price: v })} label={`${p.name} price`} className={css.miniInput} />
                </label>
                <span className={css.lineCost}>{productPerHa(p) > 0 ? `${money(productPerHa(p) / f)} ${per}` : 'Put in the price'}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {crop.nutrients && <p className={c.fine}>Fertiliser from RB209: {crop.nutrients.note}. Prices are AHDB’s for the week to 20 November 2026.</p>}

      {crop.straw && (
        <>
          <label className={css.check}>
            <input
              type="checkbox"
              checked={!!s.straw}
              onChange={(e) =>
                set({ straw: e.target.checked ? strawFor(s, crop) : null })
              }
            />
            <span>Bale and sell the straw</span>
          </label>
          {s.straw && (
            <div className={c.fields}>
              <label className={c.field}>
                <span>Straw</span>
                <span className={c.inputRow}>
                  <NumInput value={s.straw.tPerHa} onChange={(v) => set({ straw: { ...s.straw!, tPerHa: v } })} label="Straw tonnes a hectare" />
                  <span className={c.unit}>t/ha</span>
                </span>
              </label>
              <label className={c.field}>
                <span>Straw price</span>
                <span className={c.inputRow}>
                  <span className={c.unit} style={{ padding: '0 0 0 12px' }}>
                    £
                  </span>
                  <NumInput value={s.straw.pricePerT} onChange={(v) => set({ straw: { ...s.straw!, pricePerT: v } })} label="Straw price a tonne" digits={0} />
                  <span className={c.unit}>a tonne</span>
                </span>
              </label>
            </div>
          )}
          {s.straw && (
            <p className={c.fine}>
              Half a tonne of straw to a tonne of grain (RB209), baled in 8 × 4 × 3 bales at the NAAC rate. Price ex-farm from AHDB, 29 November 2026.
            </p>
          )}
        </>
      )}

      <h3 className={css.sub}>Your own lines</h3>
      <div className={css.rows}>
        {s.custom.map((r) => (
          <div className={css.row} key={r.id}>
            <div className={css.rowFields}>
              <label className={css.mini} style={{ flex: '2 1 160px' }}>
                <span>What</span>
                <input className={css.miniInput} value={r.label} onChange={(e) => setCustom(r.id, { label: e.target.value })} placeholder="Rent, wrap, additive…" />
              </label>
              <label className={css.mini}>
                <span>£ {per.split(' ')[1]}</span>
                <NumInput value={r.costPerHa} scale={f} onChange={(v) => setCustom(r.id, { costPerHa: v })} label={`${r.label || 'Line'} cost`} className={css.miniInput} />
              </label>
              <label className={css.mini}>
                <span>Kind</span>
                <select
                  className={css.miniInput}
                  value={r.variable ? r.kind : 'fixed'}
                  onChange={(e) =>
                    setCustom(r.id, e.target.value === 'fixed' ? { kind: 'other', variable: false } : { kind: e.target.value as LineKind, variable: true })
                  }
                >
                  {(['seed', 'fertiliser', 'spray', 'other', 'operation'] as const).map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                  <option value="fixed">Fixed (rent, overheads)</option>
                </select>
              </label>
              <button type="button" className={css.remove} aria-label="Remove line" onClick={() => set({ custom: s.custom.filter((x) => x.id !== r.id) })}>
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        className={css.add}
        onClick={() => set({ custom: [...s.custom, { id: newId(), kind: 'other', label: '', costPerHa: 0, passes: 1, variable: true }] })}
      >
        Add a line
      </button>

      {b ? (
        <div className={c.result}>
          <div className={c.resultLabel}>{crop.unit === 'none' || b.costPerUnit === null ? 'A year costs' : `Cost a ${u.one}`}</div>
          <div className={c.resultMain}>
            {crop.unit === 'none' || b.costPerUnit === null
              ? `${money(b.totalPerHa / f)} ${per}`
              : `${money(b.costPerUnit)} a ${u.one} · ${money(b.totalPerHa / f)} ${per}`}
          </div>
          <ul className={c.resultList}>
            {crop.unit !== 'none' && b.outputPerHa > 0 && <li>Output {money(b.outputPerHa / f)} {per}{strawOutputPerHa(s) > 0 ? `, ${money(strawOutputPerHa(s) / f)} of it straw` : ''}.</li>}
            <li>
              Seed, fertiliser and sprays {money(b.inputsPerHa / f)}; the work {money(b.operationsPerHa / f)}
              {b.machineryFixedPerHa > 0 ? `, of which owning machinery ${money(b.machineryFixedPerHa / f)}` : ''}
              {b.otherFixedPerHa > 0 ? `; rent and overheads ${money(b.otherFixedPerHa / f)}` : ''}.
            </li>
            {crop.unit !== 'none' && b.outputPerHa > 0 && (
              <>
                <li>
                  Gross margin <strong>{money(b.grossMarginPerHa / f)}</strong> {per} (output less seed, fertiliser and sprays, the way AHDB and SAC count
                  it).
                </li>
                <li>
                  After the work: <strong>{money(b.marginAfterOpsPerHa / f)}</strong> {per}
                  {b.machineryFixedPerHa > 0 ? ' (owning the machinery included)' : ''}.
                </li>
                {b.breakEvenPrice !== null && (
                  <li>
                    Breaks even at {money(b.breakEvenPrice)} a {u.one}
                    {b.breakEvenYield !== null ? `, or ${b.breakEvenYield.toFixed(1)} ${u.per} at your price` : ''}.
                  </li>
                )}
              </>
            )}
            {area > 0 && (
              <li>
                For {area} acres: {money((b.totalPerHa * area) / ACRES_PER_HA)} all told
                {crop.unit !== 'none' && b.outputPerHa > 0 ? `, leaving ${money((b.netMarginPerHa * area) / ACRES_PER_HA)}` : ''}.
              </li>
            )}
            {(Object.keys(NEEDS) as Missing['needs'][]).map((k) => {
              const items = out.missing.filter((m) => m.needs === k);
              return items.length ? (
                <li key={k}>
                  Not counted until you {NEEDS[k]}: {items.map((m) => m.label).join(', ')}.
                </li>
              ) : null;
            })}
            <li className={css.split}>
              {(Object.keys(KIND_LABEL) as LineKind[])
                .filter((k) => b.byKind[k] > 0)
                .map((k) => (
                  <span key={k}>
                    {KIND_LABEL[k]} {money(b.byKind[k] / f)}
                  </span>
                ))}
            </li>
          </ul>
          {out.grid && (
            <div className={c.tableWrap} style={{ marginTop: 12 }}>
              <table className={c.table}>
                <caption className={css.caption}>Margin after everything, {per}, if the yield and price move</caption>
                <thead>
                  <tr>
                    <th scope="col">Yield \ price</th>
                    {STEPS.map((p) => (
                      <th scope="col" key={p}>
                        {pct(p)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {out.grid.map((row, i) => (
                    <tr key={STEPS[i]}>
                      <th scope="row">{pct(STEPS[i])}</th>
                      {row.map((v, j) => (
                        <td key={j} className={v !== null && v < 0 ? css.neg : undefined}>
                          {v === null ? '–' : money(v / f)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <p className={c.empty}>Something in the budget is not a number.</p>
      )}
    </section>
  );
}

function Fine({ crop }: { crop: CropTemplate }) {
  const bits: string[] = [];
  if (crop.yieldPerHa) bits.push(`Yield: ${short(crop.yieldPerHa.source)}.`);
  if (crop.price) bits.push(`Price: ${short(crop.price.source)}.`);
  if (crop.note) bits.push(crop.note);
  return bits.length ? <p className={c.fine}>{bits.join(' ')}</p> : null;
}

const short = (id: keyof typeof SOURCES) => SOURCES[id].title.replace(/ \(.*\)$/, '');
