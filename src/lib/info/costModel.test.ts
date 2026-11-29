import { describe, expect, it } from 'vitest';
import { CROPS, MACHINES, OPERATIONS, SOURCES, cropById, operationById } from './costData';
import { budget } from './costMaths';
import {
  balesFromYield,
  budgetLines,
  contractorPerHa,
  diarySeasons,
  fertiliserPerHa,
  initialState,
  productPerHa,
  reviveState,
  setYield,
  strawFor,
  strawOutputPerHa,
  surchargePerHa,
} from './costModel';

describe('cost data', () => {
  it('every template names real operations and every figure a real source', () => {
    for (const c of CROPS) {
      for (const o of c.ops) expect(operationById(o.op), `${c.id} → ${o.op}`).toBeDefined();
      for (const s of [c.yieldPerHa, c.price, c.seed, c.nutrients, c.spraysPerHa, c.dryingPerHa, c.straw]) {
        if (s) expect(SOURCES[s.source], c.id).toBeDefined();
      }
    }
    for (const o of OPERATIONS) {
      if (o.machine) expect(MACHINES[o.machine], o.id).toBeDefined();
      for (const s of [o.fuelLHa, o.haPerHour, o.contractor]) if (s) expect(SOURCES[s.source], o.id).toBeDefined();
    }
  });

  it('has unique ids', () => {
    expect(new Set(CROPS.map((c) => c.id)).size).toBe(CROPS.length);
    expect(new Set(OPERATIONS.map((o) => o.id)).size).toBe(OPERATIONS.length);
  });
});

describe('cost model', () => {
  it('counts bales from the yield', () => {
    // 6 t/ha of hay in 425 kg bales.
    expect(balesFromYield(cropById('hayRound')!, 6)).toBeCloseTo(14.12, 2);
    expect(balesFromYield(cropById('winterWheat')!, 8)).toBeNull();
  });

  it('adds the fuel surcharge over NAAC’s 70p', () => {
    // Ploughing 29.75 L/ha at £1.204: 0.504 x 29.75.
    expect(surchargePerHa(operationById('plough'), 1.204)).toBeCloseTo(14.99, 2);
    expect(surchargePerHa(operationById('plough'), 0.6)).toBe(0);
    expect(surchargePerHa(operationById('ted'), 1.204)).toBe(0);
  });

  it('turns contractor charges into £ a hectare', () => {
    expect(contractorPerHa(4.27, 'bale', { balesPerHa: 10, yieldPerHa: 0 })).toBeCloseTo(42.7, 6);
    expect(contractorPerHa(4.27, 'bale', { balesPerHa: 0, yieldPerHa: 0 })).toBeNull();
    expect(contractorPerHa(60, 'hour', { balesPerHa: 0, yieldPerHa: 0 }, 2)).toBe(30);
  });

  it('prices fertiliser from straights', () => {
    // 220 kg N as 34.5% AN at £490 = 637.7 kg → £312.46.
    expect(fertiliserPerHa({ n: 220, p: 0, k: 0 }, { n: 490, p: 641, k: 366 })).toBeCloseTo(312.46, 1);
  });

  it('builds a wheat budget close to the published ones', () => {
    const s = initialState(cropById('winterWheat')!, 1.204);
    const { lines, missing } = budgetLines(s);
    expect(missing).toEqual([]);
    const b = budget({ lines, yieldPerHa: s.yieldPerHa, pricePerUnit: s.pricePerUnit, otherOutputPerHa: strawOutputPerHa(s) })!;
    // AHDB's harvest 2027 wheat fertiliser is £407/ha and SAC's £355; ours (RB209 rates at
    // November 2026 straight prices, straw removed) is £441 and should stay in that company.
    expect(b.byKind.fertiliser).toBeGreaterThan(350);
    expect(b.byKind.fertiliser).toBeLessThan(460);
    expect(b.byKind.seed).toBeCloseTo(111.55, 1);
    expect(b.costPerUnit).toBeGreaterThan(100);
  });

  it('asks for bales when a per-bale charge has nothing to count', () => {
    const s = initialState(cropById('haySmall')!, 1.204);
    expect(budgetLines(s).missing).toContainEqual({ label: 'Baling, small bales', needs: 'bales' });
    expect(budgetLines({ ...s, balesPerHa: 200 }).missing).toEqual([]);
  });
});

describe('spray products and the diary', () => {
  it('prices a product by its dose unit', () => {
    expect(productPerHa({ dose: 2, unit: 'L/ha', price: 10 })).toBe(20);
    expect(productPerHa({ dose: 500, unit: 'ml/ha', price: 10 })).toBe(5);
    expect(productPerHa({ dose: 30, unit: 'g/ha', price: 100 })).toBeCloseTo(3, 6);
  });

  it('groups diary rows by field and year', () => {
    const seasons = diarySeasons([
      { site: 'Long Field', sprayed_on: '2026-04-02', product: 'Doxstar Pro', dose: 2, dose_unit: 'L/ha' },
      { site: 'long field ', sprayed_on: '2026-04-02', product: 'Adjuvant', dose: 100, dose_unit: 'ml/ha' },
      { site: 'Long Field', sprayed_on: '2026-09-10', product: 'doxstar pro', dose: 1.5, dose_unit: 'L/ha' },
      { site: 'Long Field', sprayed_on: '2025-05-01', product: 'Doxstar Pro', dose: 2, dose_unit: 'L/ha' },
      { site: 'Bad', sprayed_on: '2026-05-01', product: 'X', dose: 1, dose_unit: 'pints' },
    ]);
    expect(seasons.map((s) => `${s.site} ${s.year}`)).toEqual(['Long Field 2026', 'Long Field 2025']);
    const s = seasons[0];
    expect(s.days).toBe(2);
    expect(s.products).toContainEqual({ name: 'Doxstar Pro', dose: 3.5, unit: 'L/ha', applications: 2 });
    expect(s.products).toHaveLength(2);
  });

  it('counts products in the budget and flags one with no price', () => {
    const s = initialState(cropById('paddock')!, 1.2);
    const withProducts = {
      ...s,
      sprayProducts: [
        { id: 'a', name: 'Doxstar Pro', dose: 2, unit: 'L/ha' as const, price: 12, applications: 1 },
        { id: 'b', name: 'Unpriced', dose: 1, unit: 'L/ha' as const, price: 0, applications: 1 },
      ],
    };
    const { lines, missing } = budgetLines(withProducts);
    expect(lines.find((l) => l.label === 'Doxstar Pro')?.costPerHa).toBe(24);
    expect(missing).toContainEqual({ label: 'Unpriced', needs: 'price' });
  });
});

describe('reviving a saved budget', () => {
  const t = cropById('winterWheat')!;

  it('gives the template back for rubbish', () => {
    expect(reviveState(null, t, 1.2)).toEqual(initialState(t, 1.2));
    expect(reviveState('x', t, 1.2).ops).toHaveLength(t.ops.length);
  });

  it('keeps a round trip exactly', () => {
    const s = { ...initialState(t, 1.2), yieldPerHa: 9.1, straw: null, custom: [{ id: 'c1', kind: 'other' as const, label: 'Rent', costPerHa: 250, passes: 1, variable: false }] };
    expect(reviveState(JSON.parse(JSON.stringify(s)), t, 1.2)).toEqual(s);
  });

  it('drops unknown operations and bad numbers', () => {
    const r = reviveState({ yieldPerHa: -4, ops: [{ op: 'nope' }, { op: 'plough', passes: 2, choice: { mode: 'own', variablePerHa: 30 } }] }, t, 1.2);
    expect(r.yieldPerHa).toBe(t.yieldPerHa!.value);
    expect(r.ops).toHaveLength(1);
    expect(r.ops[0]).toMatchObject({ op: 'plough', passes: 2, choice: { mode: 'own', variablePerHa: 30, fixedPerHa: 0 } });
  });
});

describe('changing the yield', () => {
  it('moves bales and straw that were worked out from it', () => {
    const t = cropById('hayRound')!;
    const s = initialState(t, 1.2);
    const n = setYield(s, t, 9);
    expect(n.balesPerHa).toBeCloseTo((9 * 1000) / 425, 6);
    const w = cropById('winterWheat')!;
    const ws = setYield(initialState(w, 1.2), w, 10);
    expect(ws.straw!.tPerHa).toBe(5);
  });

  it('keeps a figure typed in by hand', () => {
    const t = cropById('hayRound')!;
    const s = { ...initialState(t, 1.2), balesPerHa: 18 };
    expect(setYield(s, t, 9).balesPerHa).toBe(18);
  });

  it('builds straw from the current yield when ticked back on', () => {
    const w = cropById('winterWheat')!;
    expect(strawFor({ ...initialState(w, 1.2), yieldPerHa: 9 }, w)!.tPerHa).toBe(4.5);
  });
});
