import { BALES, FERTILISERS, NAAC_FUEL_BASIS, operationById, type ChargeUnit, type CropTemplate, type Operation } from './costData';
import { inputCostPerHa, type BudgetLine } from './costMaths';
import { productRate } from './fertMaths';

/**
 * Turns a crop template and the choices on the page into budget lines for
 * costMaths.budget(). Pure and tested; the page keeps the state.
 */

/** How one operation is paid for. */
export type OpChoice =
  | { mode: 'contractor'; price: number; per: ChargeUnit }
  | { mode: 'own'; variablePerHa: number; fixedPerHa: number };

export type OpRow = { id: string; op: string; label: string; passes: number; choice: OpChoice };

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
  spraysPerHa: number;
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
export function budgetLines(s: CropState): { lines: BudgetLine[]; missing: string[] } {
  const lines: BudgetLine[] = [];
  const missing: string[] = [];
  for (const r of s.ops) {
    const op = operationById(r.op);
    if (r.choice.mode === 'contractor') {
      const perHa = contractorPerHa(r.choice.price, r.choice.per, s, op?.haPerHour?.value);
      if (perHa === null) {
        missing.push(r.label);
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
  // Drying is work done, as in the SAC handbook's operations costs, so it sits with the operations.
  if (s.dryingPerHa > 0) lines.push({ kind: 'operation', label: 'Drying', costPerHa: s.dryingPerHa, passes: 1, variable: true });
  if (s.straw && s.straw.tPerHa > 0) {
    lines.push({ kind: 'operation', label: 'Baling the straw', costPerHa: s.straw.tPerHa * s.straw.baleChargePerT, passes: 1, variable: true });
  }
  for (const c of s.custom) lines.push({ kind: c.kind, label: c.label, costPerHa: c.costPerHa, passes: c.passes, variable: c.variable });
  return { lines, missing };
}

/** Straw sold, £/ha, for costMaths.budget()'s other output. */
export const strawOutputPerHa = (s: CropState) => (s.straw ? s.straw.tPerHa * s.straw.pricePerT : 0);
