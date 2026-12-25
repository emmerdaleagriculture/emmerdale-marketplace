import { describe, expect, it } from 'vitest';
import { coverageFill } from '@/lib/coverage';
import { averageReachByCounty } from '@/lib/radiusCoverage';
import { HAY_COVERAGE_BINS, hayReach } from './coverage';

const yard = { yard_lat: 51.0632, yard_lng: -1.308 }; // Winchester

describe('hayReach', () => {
  it('takes the further of delivery and collection, in straight-line miles', () => {
    const reach = (r: object) =>
      hayReach([{ ...yard, collect: false, delivers: false, delivery_radius_miles: null, ...r }], 1.2, 60)[0].miles;
    expect(reach({ collect: true })).toBeCloseTo(50);
    expect(reach({ collect: true, delivers: true, delivery_radius_miles: 24 })).toBeCloseTo(50);
    expect(reach({ collect: true, delivers: true, delivery_radius_miles: 120 })).toBeCloseTo(100);
    expect(reach({ delivers: true, delivery_radius_miles: 24 })).toBeCloseTo(20);
    // A radius left over from when they delivered doesn't count.
    expect(reach({ delivery_radius_miles: 120 })).toBe(0);
  });
});

describe('averageReachByCounty', () => {
  const at = (miles: number) => ({ lat: 51.0632, lng: -1.308, miles });

  it('counts every supplier over a county they all cover', () => {
    const by = averageReachByCounty([at(100), at(100)]);
    expect(by.Hampshire).toBe(2);
    expect(by.Highland).toBeUndefined();
  });

  it('gives a county only partly in reach a fraction', () => {
    const by = averageReachByCounty([at(15)]);
    expect(by.Hampshire).toBeGreaterThan(0);
    expect(by.Hampshire).toBeLessThan(1);
    expect(coverageFill(by.Hampshire, HAY_COVERAGE_BINS)).toBe(HAY_COVERAGE_BINS[3].fill);
  });

  it('includes the City of London, too small for the land grid', () => {
    expect(averageReachByCounty([at(100)])['City of London']).toBe(1);
  });

  it('is empty with nobody', () => {
    expect(averageReachByCounty([])).toEqual({});
  });
});

it('keeps "none" and "a sliver" apart', () => {
  expect(coverageFill(0, HAY_COVERAGE_BINS)).toBe(HAY_COVERAGE_BINS[4].fill);
  expect(coverageFill(0.01, HAY_COVERAGE_BINS)).toBe(HAY_COVERAGE_BINS[3].fill);
});
