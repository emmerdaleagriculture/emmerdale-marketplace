import { describe, expect, it } from 'vitest';
import { CROPS, MACHINES, OPERATIONS, SOURCES, cropById, operationById } from './costData';
import { budget } from './costMaths';
import { balesFromYield, budgetLines, contractorPerHa, fertiliserPerHa, initialState, strawOutputPerHa, surchargePerHa } from './costModel';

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
    expect(budgetLines(s).missing).toContain('Baling, small bales');
    expect(budgetLines({ ...s, balesPerHa: 200 }).missing).toEqual([]);
  });
});
