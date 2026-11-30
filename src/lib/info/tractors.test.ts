import { describe, expect, it } from 'vitest';
import { fuelAtKw, fuelAtShare, plausibleForTractor, summarise, toMetric, TRACTORS, tractorById, type TractorTest } from './tractors';

const t: TractorTest = {
  id: 'x',
  make: 'Test',
  model: 'One',
  units: 'hp_gal',
  test: { lab: 'Nebraska', no: '0', year: 2020, url: 'https://example.com' },
  // 0 hp at 0.5 gal/h (idle), 20 hp at 1.5, 40 hp at 2.5
  rated: [
    [40, 2.5],
    [0, 0.5],
    [20, 1.5],
  ],
};

describe('toMetric', () => {
  it('converts hp and US gallons and sorts by power', () => {
    const p = toMetric('hp_gal', t.rated);
    expect(p[0]).toEqual({ kw: 0, lph: 0.5 * 3.785411784 });
    expect(p[2].kw).toBeCloseTo(29.828, 3);
    expect(p[2].lph).toBeCloseTo(9.4635, 3);
  });
  it('leaves kW and litres alone', () => {
    expect(toMetric('kw_l', [[10, 4]])).toEqual([{ kw: 10, lph: 4 }]);
  });
});

describe('fuelAtKw', () => {
  const pts = toMetric('kw_l', [
    [0, 2],
    [10, 4],
    [30, 10],
  ]);
  it('runs straight between points', () => {
    expect(fuelAtKw(pts, 5)).toBeCloseTo(3);
    expect(fuelAtKw(pts, 20)).toBeCloseTo(7);
  });
  it('holds idle at nothing and the top above it', () => {
    expect(fuelAtKw(pts, 0)).toBe(2);
    expect(fuelAtKw(pts, 50)).toBe(10);
  });
  it('extends the bottom line down when there is no idle point, not below zero', () => {
    const p = toMetric('kw_l', [
      [10, 4],
      [20, 6],
    ]);
    expect(fuelAtKw(p, 5)).toBeCloseTo(3);
    expect(fuelAtKw(p, 0)).toBeCloseTo(2);
    expect(fuelAtKw(toMetric('kw_l', [[10, 1], [20, 6]]), 0)).toBe(0);
  });
  it('refuses nonsense', () => {
    expect(fuelAtKw([], 5)).toBeNull();
    expect(fuelAtKw(pts, -1)).toBeNull();
    expect(fuelAtShare(pts, 1.5)).toBeNull();
  });
  it('takes a share of the tested power', () => {
    expect(fuelAtShare(pts, 0.5)).toBeCloseTo(5.5);
  });
});

describe('summarise', () => {
  it('gives the median and range', () => {
    expect(summarise([3, 2.7, 2.9])).toEqual({ n: 3, median: 2.9, min: 2.7, max: 3 });
    expect(summarise([2, 4])).toEqual({ n: 2, median: 3, min: 2, max: 4 });
    expect(summarise([])).toBeNull();
  });
});

describe('plausibleForTractor', () => {
  it('bounds the figure by the test', () => {
    // flat out is 2.5 gal/h = 9.46 L/h, so up to 11.8
    expect(plausibleForTractor(t, 3)).toBe(true);
    expect(plausibleForTractor(t, 11.8)).toBe(true);
    expect(plausibleForTractor(t, 12)).toBe(false);
    expect(plausibleForTractor(undefined, 40)).toBe(true);
    expect(plausibleForTractor(undefined, 0.1)).toBe(false);
  });
});

describe('the list', () => {
  it('has unique ids, a source and usable points for every tractor', () => {
    const ids = new Set<string>();
    for (const tr of TRACTORS) {
      expect(ids.has(tr.id), tr.id).toBe(false);
      ids.add(tr.id);
      expect(tr.test.url, tr.id).toMatch(/^https:\/\//);
      const pts = toMetric(tr.units, tr.rated);
      expect(pts.length, tr.id).toBeGreaterThanOrEqual(2);
      // fuel rises with power along the test
      for (let i = 1; i < pts.length; i++) expect(pts[i].lph, tr.id).toBeGreaterThanOrEqual(pts[i - 1].lph);
      expect(tractorById(tr.id)).toBe(tr);
    }
  });
});
