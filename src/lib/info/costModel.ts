import { BALES, FERTILISERS, NAAC_FUEL_BASIS, operationById, type ChargeUnit, type CropTemplate, type Operation } from './costData';
import { inputCostPerHa, type BudgetLine } from './costMaths';
import { productRate } from './fertMaths';
import { DOSE_UNITS } from './sprayRecords';

/**
 * Turns a crop template and the choices on the page into budget lines for
 * costMaths.budget(). Pure and tested; the page keeps the state.
 */

/** How one operation is paid for. */
export type OpChoice =
  | { mode: 'contractor'; price: number; per: ChargeUnit }
  | { mode: 'own'; variablePerHa: number; fixedPerHa: number };

export type OpRow = { id: string; op: string; label: string; passes: number; choice: OpChoice };

export type SprayProduct = {
  id: string;
  name: string;
  /** Season's total, in `unit` a hectare. */
  dose: number;
  unit: (typeof DOSE_UNITS)[number];
  /** £ a litre (L/ml doses) or a kilo (kg/g doses). */
  price: number;
  /** Times it went on, for the passes of the spraying job. */
  applications: number;
};

/** £/ha of one product: dose (in its unit a hectare) at a price a litre or kilo. */
export function productPerHa(p: Pick<SprayProduct, 'dose' | 'unit' | 'price'>): number {
  const perBase = p.unit === 'ml/ha' || p.unit === 'g/ha' ? p.dose / 1000 : p.dose;
  return perBase * p.price;
}
export const priceUnitOf = (u: SprayProduct['unit']) => (u === 'L/ha' || u === 'ml/ha' ? 'litre' : 'kilo');

export type CustomRow = { id: string; kind: BudgetLine['kind']; label: string; costPerHa: number; passes: number; variable: boolean };

export type CropState = {
  yieldPerHa: number;
  pricePerUnit: number;
  /** For per-bale charges; worked out from the yield when the crop is in tonnes and has a bale size. */
  balesPerHa: number;
  /** £ a litre of red diesel, for the contractor fuel surcharge. */
  fuelPrice: number;
  /** Add (fuel price - NAAC's 70p) x litres a hectare to contractor charges. */
  fuelSurcharge: boolean;
  seed: { kgHa: number; pricePerT: number; years: number } | null;
  nutrients: { n: number; p: number; k: number };
  /** £ a tonne of the N, P and K products. */
  fertPrices: { n: number; p: number; k: number };
  /** The season's sprays as one figure, £/ha (the template's), on top of any products below. */
  spraysPerHa: number;
  /** Sprays product by product: the season's total dose a hectare and the price. */
  sprayProducts: SprayProduct[];
  dryingPerHa: number;
  /** Straw baled and sold: tonnes a hectare and £ a tonne; null if chopped. */
  straw: { tPerHa: number; pricePerT: number; baleChargePerT: number } | null;
  ops: OpRow[];
  custom: CustomRow[];
};

/** Bales a hectare from tonnes a hectare, if the template has a bale size. */
export function balesFromYield(t: CropTemplate, yieldPerHa: number): number | null {
  if (!t.bale || t.unit !== 't' || !(yieldPerHa > 0)) return null;
  return (yieldPerHa * 1000) / BALES[t.bale].kg;
}

/** The fuel surcharge on a contractor's rate for one pass, £/ha. */
export function surchargePerHa(op: Operation | undefined, fuelPrice: number): number {
  const l = op?.fuelLHa?.value;
  if (!l || !(fuelPrice > NAAC_FUEL_BASIS)) return 0;
  return (fuelPrice - NAAC_FUEL_BASIS) * l;
}

/** £/ha for one pass of a contractor charge. */
export function contractorPerHa(price: number, per: ChargeUnit, s: Pick<CropState, 'balesPerHa' | 'yieldPerHa'>, haPerHour?: number): number | null {
  switch (per) {
    case 'ha':
      return price;
    case 'bale':
      return s.balesPerHa > 0 ? price * s.balesPerHa : null;
    case 't':
      // Lime is charged by the tonne spread; the template leaves that to a custom line, so this
      // is the main product's tonnes (e.g. carting).
      return s.yieldPerHa > 0 ? price * s.yieldPerHa : null;
    case 'hour':
      return haPerHour && haPerHour > 0 ? price / haPerHour : null;
  }
}

/** Fertiliser £/ha to put on N, P₂O₅ and K₂O from straight products. */
export function fertiliserPerHa(n: CropState['nutrients'], prices: CropState['fertPrices']): number {
  const cost = (kg: number, pct: number, price: number) => {
    const rate = kg > 0 ? productRate(kg, pct) : 0;
    return rate ? (inputCostPerHa(rate, price, 'tonne') ?? 0) : 0;
  };
  return cost(n.n, FERTILISERS.an.n, prices.n) + cost(n.p, FERTILISERS.tsp.p, prices.p) + cost(n.k, FERTILISERS.mop.k, prices.k);
}

/** Starting state for a template. */
export function initialState(t: CropTemplate, fuelPrice: number): CropState {
  const yieldPerHa = t.yieldPerHa?.value ?? 0;
  const straw = t.straw && yieldPerHa > 0 ? { tPerHa: yieldPerHa * t.straw.ratio, pricePerT: t.straw.pricePerT, baleChargePerT: 0 } : null;
  if (straw) {
    // Baling the straw in 8x4x3 bales at the contractor's big-square rate.
    const baling = operationById('baleSquare')?.contractor?.value.price ?? 0;
    straw.baleChargePerT = (baling * 1000) / BALES.squareStraw.kg;
  }
  return {
    yieldPerHa,
    pricePerUnit: t.price?.value ?? 0,
    balesPerHa: balesFromYield(t, yieldPerHa) ?? 0,
    fuelPrice,
    fuelSurcharge: true,
    seed: t.seed ? { kgHa: t.seed.kgHa, pricePerT: t.seed.pricePerT, years: t.seed.years ?? 1 } : null,
    nutrients: t.nutrients ? { n: t.nutrients.n, p: t.nutrients.p, k: t.nutrients.k } : { n: 0, p: 0, k: 0 },
    fertPrices: { n: FERTILISERS.an.price, p: FERTILISERS.tsp.price, k: FERTILISERS.mop.price },
    spraysPerHa: t.spraysPerHa?.value ?? 0,
    sprayProducts: [],
    dryingPerHa: t.dryingPerHa?.value ?? 0,
    straw,
    ops: t.ops.map((o, i) => {
      const op = operationById(o.op);
      const c = op?.contractor?.value;
      return {
        id: `${o.op}-${i}`,
        op: o.op,
        label: op?.label ?? o.op,
        passes: o.passes,
        choice: c ? { mode: 'contractor', price: c.price, per: c.per } : { mode: 'own', variablePerHa: 0, fixedPerHa: 0 },
      } satisfies OpRow;
    }),
    custom: [],
  };
}

/** Every line of the budget, ready for costMaths.budget(). */
/** A line left out of the sums, and what it is waiting for. */
export type Missing = { label: string; needs: 'bales' | 'yield' | 'rate' | 'price' };

export function budgetLines(s: CropState): { lines: BudgetLine[]; missing: Missing[] } {
  const lines: BudgetLine[] = [];
  const missing: Missing[] = [];
  for (const r of s.ops) {
    const op = operationById(r.op);
    if (r.choice.mode === 'contractor') {
      const perHa = contractorPerHa(r.choice.price, r.choice.per, s, op?.haPerHour?.value);
      if (perHa === null) {
        const per = r.choice.per;
        missing.push({ label: r.label, needs: per === 'bale' ? 'bales' : per === 't' ? 'yield' : 'rate' });
        continue;
      }
      const surcharge = s.fuelSurcharge ? surchargePerHa(op, s.fuelPrice) : 0;
      lines.push({ kind: 'operation', label: r.label, costPerHa: perHa + surcharge, passes: r.passes, variable: true });
    } else {
      lines.push({ kind: 'operation', label: r.label, costPerHa: r.choice.variablePerHa, passes: r.passes, variable: true });
      if (r.choice.fixedPerHa > 0) {
        lines.push({ kind: 'operation', label: `${r.label} (machinery)`, costPerHa: r.choice.fixedPerHa, passes: r.passes, variable: false });
      }
    }
  }
  if (s.seed && s.seed.kgHa > 0) {
    const perHa = (inputCostPerHa(s.seed.kgHa, s.seed.pricePerT, 'tonne') ?? 0) / Math.max(1, s.seed.years);
    lines.push({ kind: 'seed', label: 'Seed', costPerHa: perHa, passes: 1, variable: true });
  }
  const fert = fertiliserPerHa(s.nutrients, s.fertPrices);
  if (fert > 0) lines.push({ kind: 'fertiliser', label: 'Fertiliser', costPerHa: fert, passes: 1, variable: true });
  if (s.spraysPerHa > 0) lines.push({ kind: 'spray', label: 'Sprays', costPerHa: s.spraysPerHa, passes: 1, variable: true });
  for (const p of s.sprayProducts) {
    const c = productPerHa(p);
    if (c > 0) lines.push({ kind: 'spray', label: p.name, costPerHa: c, passes: 1, variable: true });
    else missing.push({ label: p.name, needs: 'price' });
  }
  // Drying is work done, as in the SAC handbook's operations costs, so it sits with the operations.
  if (s.dryingPerHa > 0) lines.push({ kind: 'operation', label: 'Drying', costPerHa: s.dryingPerHa, passes: 1, variable: true });
  if (s.straw && s.straw.tPerHa > 0) {
    lines.push({ kind: 'operation', label: 'Baling the straw', costPerHa: s.straw.tPerHa * s.straw.baleChargePerT, passes: 1, variable: true });
  }
  for (const c of s.custom) lines.push({ kind: c.kind, label: c.label, costPerHa: c.costPerHa, passes: c.passes, variable: c.variable });
  return { lines, missing };
}

/**
 * A new yield, with what follows from it: bales a hectare (for a tonne crop
 * with a bale size) and straw tonnes, each only if it was still the figure
 * worked out from the old yield, so a number typed in by hand is kept.
 */
export function setYield(s: CropState, t: CropTemplate, y: number): CropState {
  const next: CropState = { ...s, yieldPerHa: y };
  const oldBales = balesFromYield(t, s.yieldPerHa);
  const newBales = balesFromYield(t, y);
  if (newBales !== null && (oldBales === null ? s.balesPerHa === 0 : Math.abs(s.balesPerHa - oldBales) < 1e-6)) next.balesPerHa = newBales;
  if (s.straw && t.straw && Math.abs(s.straw.tPerHa - s.yieldPerHa * t.straw.ratio) < 1e-6) {
    next.straw = { ...s.straw, tPerHa: y * t.straw.ratio };
  }
  return next;
}

/** Straw baled and sold, from the current yield (for ticking the box back on). */
export function strawFor(s: CropState, t: CropTemplate): CropState['straw'] {
  const base = initialState(t, s.fuelPrice).straw;
  return base && t.straw ? { ...base, tPerHa: s.yieldPerHa * t.straw.ratio } : base;
}

/** An id for a new row that cannot meet one kept in a saved budget. */
export const rowId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 12) : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Straw sold, £/ha, for costMaths.budget()'s other output. */
export const strawOutputPerHa = (s: CropState) => (s.straw ? s.straw.tPerHa * s.straw.pricePerT : 0);

// ---------------------------------------------------------------------------
// From the user's own records

export type DiaryRow = { site: string; sprayed_on: string; product: string; dose: number; dose_unit: string };

export type DiarySeason = {
  site: string;
  year: number;
  /** Days sprayed, for the spraying job's passes. */
  days: number;
  products: { name: string; dose: number; unit: SprayProduct['unit']; applications: number }[];
};

/**
 * Spray diary rows grouped by field and year: each product's doses added up
 * (a hectare, as recorded) and the days the sprayer went out. Newest first.
 */
export function diarySeasons(rows: DiaryRow[]): DiarySeason[] {
  const by = new Map<string, { site: string; year: number; days: Set<string>; products: Map<string, DiarySeason['products'][number]> }>();
  for (const r of rows) {
    if (!(DOSE_UNITS as readonly string[]).includes(r.dose_unit) || !(r.dose > 0)) continue;
    const year = Number(r.sprayed_on.slice(0, 4));
    const site = r.site.trim();
    const key = `${site.toLowerCase()}|${year}`;
    let g = by.get(key);
    if (!g) by.set(key, (g = { site, year, days: new Set(), products: new Map() }));
    g.days.add(r.sprayed_on);
    const pk = `${r.product.trim().toLowerCase()}|${r.dose_unit}`;
    const p = g.products.get(pk);
    if (p) {
      p.dose += Number(r.dose);
      p.applications += 1;
    } else g.products.set(pk, { name: r.product.trim(), dose: Number(r.dose), unit: r.dose_unit as SprayProduct['unit'], applications: 1 });
  }
  return [...by.values()]
    .map((g) => ({ site: g.site, year: g.year, days: g.days.size, products: [...g.products.values()] }))
    .sort((a, b) => b.year - a.year || a.site.localeCompare(b.site));
}

/**
 * A saved budget's state, checked before it is put back on the page: it was
 * stored as jsonb by an earlier version of the page (or sent by a client),
 * so anything missing or the wrong shape falls back to the template's.
 */
export function reviveState(raw: unknown, t: CropTemplate, fuelPrice: number): CropState {
  const base = initialState(t, fuelPrice);
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const arr = (v: unknown) => (Array.isArray(v) ? v.slice(0, 100) : []);
  const npk = (v: unknown, d: { n: number; p: number; k: number }) => {
    const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return { n: num(x.n, d.n), p: num(x.p, d.p), k: num(x.k, d.k) };
  };
  const units = ['ha', 'bale', 't', 'hour'];
  const kinds = ['operation', 'seed', 'fertiliser', 'spray', 'other'];
  const ops: OpRow[] = arr(o.ops).flatMap((v, i) => {
    const r = (v ?? {}) as Record<string, unknown>;
    const c = (r.choice ?? {}) as Record<string, unknown>;
    const op = str(r.op, 40);
    if (!operationById(op)) return [];
    const choice: OpChoice =
      c.mode === 'own'
        ? { mode: 'own', variablePerHa: num(c.variablePerHa, 0), fixedPerHa: num(c.fixedPerHa, 0) }
        : { mode: 'contractor', price: num(c.price, 0), per: (units.includes(c.per as string) ? c.per : 'ha') as ChargeUnit };
    return [{ id: str(r.id, 40) || `s${i}`, op, label: str(r.label) || operationById(op)!.label, passes: num(r.passes, 1), choice }];
  });
  const seedRaw = o.seed as Record<string, unknown> | null | undefined;
  const strawRaw = o.straw as Record<string, unknown> | null | undefined;
  return {
    yieldPerHa: num(o.yieldPerHa, base.yieldPerHa),
    pricePerUnit: num(o.pricePerUnit, base.pricePerUnit),
    balesPerHa: num(o.balesPerHa, base.balesPerHa),
    fuelPrice: num(o.fuelPrice, base.fuelPrice),
    fuelSurcharge: typeof o.fuelSurcharge === 'boolean' ? o.fuelSurcharge : base.fuelSurcharge,
    seed:
      seedRaw && typeof seedRaw === 'object'
        ? { kgHa: num(seedRaw.kgHa, 0), pricePerT: num(seedRaw.pricePerT, 0), years: Math.max(1, num(seedRaw.years, 1)) }
        : seedRaw === null
          ? null
          : base.seed,
    nutrients: npk(o.nutrients, base.nutrients),
    fertPrices: npk(o.fertPrices, base.fertPrices),
    spraysPerHa: num(o.spraysPerHa, base.spraysPerHa),
    sprayProducts: arr(o.sprayProducts).flatMap((v, i) => {
      const p = (v ?? {}) as Record<string, unknown>;
      const unit = (DOSE_UNITS as readonly string[]).includes(p.unit as string) ? (p.unit as SprayProduct['unit']) : null;
      const name = str(p.name);
      if (!unit || !name) return [];
      return [{ id: str(p.id, 40) || `p${i}`, name, dose: num(p.dose, 0), unit, price: num(p.price, 0), applications: num(p.applications, 1) }];
    }),
    dryingPerHa: num(o.dryingPerHa, base.dryingPerHa),
    straw:
      strawRaw && typeof strawRaw === 'object'
        ? { tPerHa: num(strawRaw.tPerHa, 0), pricePerT: num(strawRaw.pricePerT, 0), baleChargePerT: num(strawRaw.baleChargePerT, 0) }
        : strawRaw === null
          ? null
          : base.straw,
    ops: 'ops' in o ? ops : base.ops,
    custom: arr(o.custom).flatMap((v, i) => {
      const r = (v ?? {}) as Record<string, unknown>;
      const kind = (kinds.includes(r.kind as string) ? r.kind : 'other') as CustomRow['kind'];
      return [{ id: str(r.id, 40) || `c${i}`, kind, label: str(r.label), costPerHa: num(r.costPerHa, 0), passes: num(r.passes, 1), variable: r.variable !== false }];
    }),
  };
}
