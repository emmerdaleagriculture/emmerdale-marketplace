import { ACRES_PER_HA } from './sprayMaths';

/**
 * The sums behind /info/cost-of-production. Pure and tested; every default
 * figure they are fed lives in costData.ts with its source.
 *
 * Two layers:
 *   1. One operation (mowing, drilling, spraying...) costed per hour and per
 *      hectare from the work rate, fuel, labour and what the tractor and the
 *      implement cost to own.
 *   2. A crop budget: operations plus inputs (seed, fertiliser, sprays and
 *      the rest) set against the yield, giving cost per tonne, margins and
 *      the break-even price and yield.
 */

const ok = (...xs: number[]) => xs.every((x) => Number.isFinite(x));

/** Hectares an hour: width (m) x speed (km/h) x field efficiency (0-1) / 10. */
export function workRate(widthM: number, speedKmh: number, efficiency: number): number | null {
  if (!(widthM > 0 && speedKmh > 0 && efficiency > 0 && efficiency <= 1)) return null;
  return (widthM * speedKmh * efficiency) / 10;
}

/**
 * Litres an hour at full throttle from the tractor's rated PTO power (kW) and
 * the share of it the job uses (0-1), by ASABE D497.7 as given in Grisso,
 * Virginia Cooperative Extension 442-073 (2020), Eq. 2:
 *   Q = (0.0434 X + 0.019) x P  gal/h, P in PTO hp
 * which in litres and kilowatts is (0.22 X + 0.096) x P. The 0.096 x P is
 * what the engine burns doing no work, so a big tractor on a light job is
 * dear on fuel.
 */
export function fuelFromPower(ratedPtoKw: number, load: number): number | null {
  if (!(ratedPtoKw > 0 && load > 0 && load <= 1)) return null;
  return (0.22 * load + 0.096) * ratedPtoKw;
}

/** Litres an hour from litres a hectare and the work rate. */
export function fuelFromPerHa(litresPerHa: number, haPerHour: number): number | null {
  if (!(litresPerHa >= 0 && haPerHour > 0)) return null;
  return litresPerHa * haPerHour;
}

/**
 * What a machine is still worth, as a share of its price new, after `years`
 * at `hoursPerYear` (ASAE D497.5 clause 6.1): 100 x (c1 - c2 x n^0.5 - c3 x h^0.5)^2 %.
 * Returned as a fraction 0-1.
 */
export function remainingValue(c: { c1: number; c2: number; c3: number }, years: number, hoursPerYear: number): number | null {
  if (!(years >= 0 && hoursPerYear >= 0)) return null;
  const root = c.c1 - c.c2 * Math.sqrt(years) - c.c3 * Math.sqrt(hoursPerYear);
  if (root <= 0) return 0;
  return Math.min(1, root * root);
}

export type Ownership = {
  /** Price paid, £. */
  price: number;
  /** What it will fetch when sold, £. */
  resale: number;
  /** Years kept. */
  years: number;
  /** Hours worked a year. */
  hoursPerYear: number;
  /** Interest on the money tied up, % a year. */
  interestPct: number;
  /** Insurance and housing, % of the price a year. */
  insurancePct: number;
  /**
   * Repairs and maintenance. Either ASABE's accumulated-repair factors (the
   * cost to date after h hours is price x rf1 x (h/1000)^rf2), averaged over
   * the hours it is kept, or a plain % of the price a year.
   */
  repairs: { rf1: number; rf2: number } | { pctPerYear: number };
};

export type OwnershipPerHour = {
  depreciation: number;
  interest: number;
  insurance: number;
  repairs: number;
  total: number;
};

/** What a machine costs for each hour it works. */
export function ownershipPerHour(o: Ownership): OwnershipPerHour | null {
  const { price, resale, years, hoursPerYear, interestPct, insurancePct } = o;
  if (!ok(price, resale, years, hoursPerYear, interestPct, insurancePct)) return null;
  if (!(price >= 0 && resale >= 0 && resale <= price && years > 0 && hoursPerYear > 0)) return null;
  if (interestPct < 0 || insurancePct < 0) return null;
  const hoursKept = years * hoursPerYear;
  const depreciation = (price - resale) / hoursKept;
  // Interest on the average capital over the years kept.
  const interest = (((price + resale) / 2) * interestPct) / 100 / hoursPerYear;
  const insurance = (price * insurancePct) / 100 / hoursPerYear;
  let repairs: number;
  if ('rf1' in o.repairs) {
    const { rf1, rf2 } = o.repairs;
    if (!(rf1 >= 0 && rf2 > 0)) return null;
    repairs = (price * rf1 * Math.pow(hoursKept / 1000, rf2)) / hoursKept;
  } else {
    if (!(o.repairs.pctPerYear >= 0)) return null;
    repairs = (price * o.repairs.pctPerYear) / 100 / hoursPerYear;
  }
  return { depreciation, interest, insurance, repairs, total: depreciation + interest + insurance + repairs };
}

export type OperationInput = {
  /** Hectares an hour, from workRate() or typed in. */
  haPerHour: number;
  fuelLPerHour: number;
  fuelPricePerL: number;
  /** £ an hour for the driver, with employer's costs if paid. */
  labourPerHour: number;
  /** Extra driver time beyond the field hours (travel, filling, yard), as a % of them. */
  labourExtraPct: number;
  tractor: OwnershipPerHour | null;
  implement: OwnershipPerHour | null;
  /** A hired tractor (with driver), £ an hour: paid by the hour, so variable, not ownership. */
  hirePerHour?: number;
  /** Things used up per hectare that are not fuel (wrap, twine, net), £/ha. */
  consumablesPerHa?: number;
};

export type CostSplit = { fuel: number; labour: number; hire: number; machinery: number; repairs: number; consumables: number; total: number };

export type OperationCost = { perHour: CostSplit; perHa: CostSplit; perAcre: CostSplit; haPerHour: number };

/**
 * One operation, costed. Repairs are kept apart from the rest of the
 * machinery cost because they rise with use (a variable cost) where
 * depreciation, interest and insurance are mostly fixed.
 */
export function operationCost(i: OperationInput): OperationCost | null {
  if (!(i.haPerHour > 0 && i.fuelLPerHour >= 0 && i.fuelPricePerL >= 0 && i.labourPerHour >= 0 && i.labourExtraPct >= 0)) {
    return null;
  }
  const fuel = i.fuelLPerHour * i.fuelPricePerL;
  const labour = i.labourPerHour * (1 + i.labourExtraPct / 100);
  const fixed = (o: OwnershipPerHour | null) => (o ? o.depreciation + o.interest + o.insurance : 0);
  const machinery = fixed(i.tractor) + fixed(i.implement);
  const repairs = (i.tractor?.repairs ?? 0) + (i.implement?.repairs ?? 0);
  const consumablesHa = i.consumablesPerHa ?? 0;
  const consumables = consumablesHa * i.haPerHour;
  const hire = i.hirePerHour ?? 0;
  if (!(hire >= 0)) return null;
  const perHour: CostSplit = { fuel, labour, hire, machinery, repairs, consumables, total: fuel + labour + hire + machinery + repairs + consumables };
  const scale = (s: CostSplit, f: number): CostSplit => ({
    fuel: s.fuel * f,
    labour: s.labour * f,
    hire: s.hire * f,
    machinery: s.machinery * f,
    repairs: s.repairs * f,
    consumables: s.consumables * f,
    total: s.total * f,
  });
  const perHa = scale(perHour, 1 / i.haPerHour);
  return { perHour, perHa, perAcre: scale(perHa, 1 / ACRES_PER_HA), haPerHour: i.haPerHour };
}

// ---------------------------------------------------------------------------
// Crop budgets

export type LineKind = 'operation' | 'seed' | 'fertiliser' | 'spray' | 'other';

export type BudgetLine = {
  kind: LineKind;
  label: string;
  /** £ a hectare for one pass or one application. */
  costPerHa: number;
  /** How many times it is done in the season (0 leaves it in the list but out of the sums). */
  passes: number;
  /**
   * Variable costs rise with the area grown; fixed ones (the depreciation,
   * interest and insurance part of owning machinery, rent, overheads) do
   * not. An operation line costed with operationCost() is split with
   * splitOperation().
   */
  variable: boolean;
};

/** £/ha of an input from its rate and price: kg/ha at £ a tonne, or L/ha (or kg/ha) at £ a litre (or kg). */
export function inputCostPerHa(rate: number, price: number, priceUnit: 'tonne' | 'unit'): number | null {
  if (!(rate >= 0 && price >= 0)) return null;
  return priceUnit === 'tonne' ? (rate * price) / 1000 : rate * price;
}

/** An own-kit operation as two budget lines: what varies with use, and the fixed share of the machinery. */
export function splitOperation(label: string, c: CostSplit, passes = 1): BudgetLine[] {
  return [
    { kind: 'operation', label, costPerHa: c.fuel + c.labour + c.hire + c.repairs + c.consumables, passes, variable: true },
    { kind: 'operation', label: `${label} (machinery)`, costPerHa: c.machinery, passes, variable: false },
  ];
}

export type BudgetInput = {
  lines: BudgetLine[];
  /** Main product, tonnes (or bales) a hectare. */
  yieldPerHa: number;
  /** £ a tonne (or a bale) for the main product. */
  pricePerUnit: number;
  /** Straw, aftermath grazing, payments: £ a hectare of other output. */
  otherOutputPerHa?: number;
};

export type Budget = {
  outputPerHa: number;
  variablePerHa: number;
  fixedPerHa: number;
  /** Seed, fertiliser, sprays and the other variable inputs: what a gross margin takes off. */
  inputsPerHa: number;
  /** Every operation line, contractor or own kit, variable and fixed. */
  operationsPerHa: number;
  /** The fixed operation lines: owning machinery. */
  machineryFixedPerHa: number;
  /** Fixed lines that are not work: rent, overheads. */
  otherFixedPerHa: number;
  totalPerHa: number;
  byKind: Record<LineKind, number>;
  /**
   * Output less the variable inputs, the way AHDB and the SAC handbook count
   * it: work done (contractor or own kit) is left out.
   */
  grossMarginPerHa: number;
  /** Output less inputs and every operation. */
  marginAfterOpsPerHa: number;
  /** Output less everything. */
  netMarginPerHa: number;
  /** Total cost per tonne (or bale) after the other output is taken off. Null with no yield. */
  costPerUnit: number | null;
  /** Price the main product needs to cover every cost. */
  breakEvenPrice: number | null;
  /** Yield needed at the price given to cover every cost. */
  breakEvenYield: number | null;
  perAcre: { output: number; inputs: number; operations: number; total: number; grossMargin: number; marginAfterOps: number; netMargin: number };
};

export function budget(b: BudgetInput): Budget | null {
  const other = b.otherOutputPerHa ?? 0;
  if (!(b.yieldPerHa >= 0 && b.pricePerUnit >= 0 && Number.isFinite(other))) return null;
  const byKind: Record<LineKind, number> = { operation: 0, seed: 0, fertiliser: 0, spray: 0, other: 0 };
  let variable = 0;
  let fixed = 0;
  let inputs = 0;
  let operations = 0;
  let machineryFixed = 0;
  for (const l of b.lines) {
    if (!(Number.isFinite(l.costPerHa) && l.passes >= 0)) return null;
    const c = l.costPerHa * l.passes;
    byKind[l.kind] += c;
    if (l.variable) variable += c;
    else fixed += c;
    if (l.kind === 'operation') {
      operations += c;
      if (!l.variable) machineryFixed += c;
    } else if (l.variable) inputs += c;
  }
  const total = variable + fixed;
  const output = b.yieldPerHa * b.pricePerUnit + other;
  const toCover = total - other;
  const perAcre = (x: number) => x / ACRES_PER_HA;
  return {
    outputPerHa: output,
    variablePerHa: variable,
    fixedPerHa: fixed,
    inputsPerHa: inputs,
    operationsPerHa: operations,
    machineryFixedPerHa: machineryFixed,
    otherFixedPerHa: fixed - machineryFixed,
    totalPerHa: total,
    byKind,
    grossMarginPerHa: output - inputs,
    marginAfterOpsPerHa: output - inputs - operations,
    netMarginPerHa: output - total,
    costPerUnit: b.yieldPerHa > 0 ? toCover / b.yieldPerHa : null,
    breakEvenPrice: b.yieldPerHa > 0 ? Math.max(0, toCover) / b.yieldPerHa : null,
    breakEvenYield: b.pricePerUnit > 0 ? Math.max(0, toCover) / b.pricePerUnit : null,
    perAcre: {
      output: perAcre(output),
      inputs: perAcre(inputs),
      operations: perAcre(operations),
      total: perAcre(total),
      grossMargin: perAcre(output - inputs),
      marginAfterOps: perAcre(output - inputs - operations),
      netMargin: perAcre(output - total),
    },
  };
}

/**
 * Net margin a hectare across a grid of yield and price changes (fractions,
 * e.g. -0.2 for 20% down), for the "what if" table.
 */
export function sensitivity(b: BudgetInput, yieldSteps: number[], priceSteps: number[]): (number | null)[][] {
  return yieldSteps.map((y) =>
    priceSteps.map((p) => budget({ ...b, yieldPerHa: b.yieldPerHa * (1 + y), pricePerUnit: b.pricePerUnit * (1 + p) })?.netMarginPerHa ?? null),
  );
}

export const perAcreFromHa = (perHa: number) => perHa / ACRES_PER_HA;
export const perHaFromAcre = (perAcre: number) => perAcre * ACRES_PER_HA;

/** £ for the page: pence under £100, whole pounds above. */
export const money = (n: number) => {
  const d = Math.abs(n) < 100 ? 2 : 0;
  return `${n < 0 ? '−' : ''}£${Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};
