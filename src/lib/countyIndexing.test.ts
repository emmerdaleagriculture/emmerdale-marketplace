import { describe, expect, it } from 'vitest';
import { UK_COUNTY_NAMES } from '@/lib/coverage';
import { countySlug } from '@/lib/slug';
import { HELD_BACK, isHeldBack } from './countyIndexing';

describe('county pages held back from Google', () => {
  it('names only real counties, so a typo cannot leave a page indexed', () => {
    const real = new Set(UK_COUNTY_NAMES.map(countySlug));
    const unknown = Object.values(HELD_BACK).flatMap((set) => [...set].filter((slug) => !real.has(slug)));
    expect(unknown).toEqual([]);
  });
  it('holds a page back for its own service only', () => {
    expect(isHeldBack('hay-bales', 'kent')).toBe(true);
    expect(isHeldBack('tractor-hire', 'kent')).toBe(false);
  });
  it('lets a page go once there are bales in reach', () => {
    expect(isHeldBack('hay-bales', 'kent', true)).toBe(false);
  });
});
