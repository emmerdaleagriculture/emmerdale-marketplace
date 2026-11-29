import { describe, expect, it } from 'vitest';
import {
  budget,
  fuelFromPerHa,
  fuelFromPower,
  inputCostPerHa,
  operationCost,
  ownershipPerHour,
  remainingValue,
  sensitivity,
  splitOperation,
  workRate,
  type BudgetLine,
  type Ownership,
} from './costMaths';

const tractor: Ownership = {
  price: 100_000,
  resale: 40_000,
  years: 10,
  hoursPerYear: 500,
  interestPct: 5,
  insurancePct: 1,
  repairs: { rf1: 0.007, rf2: 2 },
};

describe('operation sums', () => {
  it('works out hectares an hour', () => {
    // A 3 m drill at 10 km/h, 80% of the time working: 2.4 ha an hour.
    expect(workRate(3, 10, 0.8)).toBeCloseTo(2.4, 6);
    expect(workRate(3, 10, 1.2)).toBeNull();
    expect(workRate(0, 10, 0.8)).toBeNull();
  });

  it('works out fuel an hour from tractor power', () => {
    // 100 kW PTO at half load: (0.11 + 0.096) x 100 = 20.6 L/h.
    expect(fuelFromPower(100, 0.5)).toBeCloseTo(20.6, 6);
    // Full load: 31.6 L/h, i.e. 0.316 L per kWh of work.
    expect(fuelFromPower(100, 1)).toBeCloseTo(31.6, 6);
    expect(fuelFromPower(100, 0)).toBeNull();
  });

  it('works out fuel an hour from litres a hectare', () => {
    // SAC: ploughing 29.75 L/ha at 0.9 ha an hour.
    expect(fuelFromPerHa(29.75, 0.9)).toBeCloseTo(26.775, 6);
  });

  it('estimates what a machine is still worth', () => {
    // Medium tractor, 10 years at 500 h: (0.942 - 0.1 x 3.162 - 0.0008 x 22.36)^2 = 0.3695.
    expect(remainingValue({ c1: 0.942, c2: 0.1, c3: 0.0008 }, 10, 500)).toBeCloseTo(0.3695, 3);
    expect(remainingValue({ c1: 0.942, c2: 0.1, c3: 0.0008 }, 0, 0)).toBeCloseTo(0.887, 3);
    expect(remainingValue({ c1: 0.5, c2: 0.2, c3: 0 }, 100, 0)).toBe(0);
  });

  it('costs owning a machine by the hour', () => {
    const o = ownershipPerHour(tractor)!;
    // £60,000 lost over 5,000 hours.
    expect(o.depreciation).toBeCloseTo(12, 6);
    // 5% on the average £70,000, over 500 hours a year.
    expect(o.interest).toBeCloseTo(7, 6);
    expect(o.insurance).toBeCloseTo(2, 6);
    // 100,000 x 0.007 x 5^2 = £17,500 of repairs over 5,000 hours.
    expect(o.repairs).toBeCloseTo(3.5, 6);
    expect(o.total).toBeCloseTo(24.5, 6);
  });

  it('takes repairs as a share of the price a year instead', () => {
    expect(ownershipPerHour({ ...tractor, repairs: { pctPerYear: 2 } })!.repairs).toBeCloseTo(4, 6);
  });

  it('refuses a resale above the price', () => {
    expect(ownershipPerHour({ ...tractor, resale: 120_000 })).toBeNull();
  });

  it('costs an operation per hour, hectare and acre', () => {
    const c = operationCost({
      haPerHour: 2,
      fuelLPerHour: 15,
      fuelPricePerL: 0.8,
      labourPerHour: 15,
      labourExtraPct: 10,
      tractor: ownershipPerHour(tractor),
      implement: null,
    })!;
    expect(c.perHour.fuel).toBeCloseTo(12, 6);
    expect(c.perHour.labour).toBeCloseTo(16.5, 6);
    expect(c.perHour.machinery).toBeCloseTo(21, 6);
    expect(c.perHour.repairs).toBeCloseTo(3.5, 6);
    expect(c.perHour.total).toBeCloseTo(53, 6);
    expect(c.perHa.total).toBeCloseTo(26.5, 6);
    expect(c.perAcre.total).toBeCloseTo(26.5 / 2.4710538, 6);
  });

  it('counts a hired tractor as a running cost, not ownership', () => {
    const c = operationCost({ haPerHour: 2, fuelLPerHour: 10, fuelPricePerL: 1, labourPerHour: 0, labourExtraPct: 0, tractor: null, implement: null, hirePerHour: 52 })!;
    expect(c.perHa.hire).toBe(26);
    expect(c.perHa.machinery).toBe(0);
    expect(splitOperation('Mowing', c.perHa)[0].costPerHa).toBe(31);
  });

  it('adds consumables by the hectare', () => {
    const c = operationCost({
      haPerHour: 2,
      fuelLPerHour: 0,
      fuelPricePerL: 0,
      labourPerHour: 0,
      labourExtraPct: 0,
      tractor: null,
      implement: null,
      consumablesPerHa: 30,
    })!;
    expect(c.perHa.total).toBeCloseTo(30, 6);
    expect(c.perHour.consumables).toBeCloseTo(60, 6);
  });
});

describe('crop budgets', () => {
  it('prices inputs by the tonne or the unit', () => {
    // 200 kg/ha at £400 a tonne.
    expect(inputCostPerHa(200, 400, 'tonne')).toBeCloseTo(80, 6);
    // 2 L/ha at £12 a litre.
    expect(inputCostPerHa(2, 12, 'unit')).toBeCloseTo(24, 6);
  });

  it('splits an own-kit operation into variable and fixed lines', () => {
    const [v, f] = splitOperation('Drilling', { fuel: 10, labour: 8, hire: 0, machinery: 20, repairs: 4, consumables: 0, total: 42 });
    expect(v).toMatchObject({ costPerHa: 22, variable: true });
    expect(f).toMatchObject({ costPerHa: 20, variable: false });
  });

  const lines: BudgetLine[] = [
    { kind: 'seed', label: 'Seed', costPerHa: 100, passes: 1, variable: true },
    { kind: 'fertiliser', label: 'Nitrogen', costPerHa: 200, passes: 1, variable: true },
    { kind: 'spray', label: 'Fungicide', costPerHa: 50, passes: 2, variable: true },
    { kind: 'operation', label: 'Machinery', costPerHa: 150, passes: 1, variable: false },
    { kind: 'spray', label: 'Left out', costPerHa: 999, passes: 0, variable: true },
  ];

  it('adds up a budget', () => {
    const b = budget({ lines, yieldPerHa: 8, pricePerUnit: 180, otherOutputPerHa: 100 })!;
    expect(b.variablePerHa).toBe(400);
    expect(b.fixedPerHa).toBe(150);
    expect(b.totalPerHa).toBe(550);
    expect(b.byKind.spray).toBe(100);
    expect(b.outputPerHa).toBe(1540);
    expect(b.grossMarginPerHa).toBe(1140);
    expect(b.netMarginPerHa).toBe(990);
    // Straw pays £100 of the £550, leaving £450 over 8 t.
    expect(b.costPerUnit).toBeCloseTo(56.25, 6);
    expect(b.breakEvenPrice).toBeCloseTo(56.25, 6);
    expect(b.breakEvenYield).toBeCloseTo(2.5, 6);
  });

  it('leaves work done out of the gross margin', () => {
    const b = budget({
      lines: [...lines, { kind: 'operation', label: 'Contractor drilling', costPerHa: 70, passes: 1, variable: true }],
      yieldPerHa: 8,
      pricePerUnit: 180,
    })!;
    expect(b.inputsPerHa).toBe(400);
    expect(b.operationsPerHa).toBe(220);
    expect(b.grossMarginPerHa).toBe(1440 - 400);
    expect(b.marginAfterOpsPerHa).toBe(1440 - 620);
    expect(b.netMarginPerHa).toBe(1440 - 620);
  });

  it('keeps rent apart from owning machinery', () => {
    const b = budget({
      lines: [...lines, { kind: 'other', label: 'Rent', costPerHa: 250, passes: 1, variable: false }],
      yieldPerHa: 8,
      pricePerUnit: 180,
    })!;
    expect(b.machineryFixedPerHa).toBe(150);
    expect(b.otherFixedPerHa).toBe(250);
  });

  it('has no cost per tonne with no yield', () => {
    const b = budget({ lines, yieldPerHa: 0, pricePerUnit: 180 })!;
    expect(b.costPerUnit).toBeNull();
    expect(b.breakEvenYield).toBeCloseTo(550 / 180, 6);
  });

  it('builds a what-if grid', () => {
    const g = sensitivity({ lines, yieldPerHa: 8, pricePerUnit: 180 }, [-0.5, 0], [0, 0.5]);
    expect(g[1][0]).toBe(8 * 180 - 550);
    expect(g[0][1]).toBe(4 * 270 - 550);
  });
});
