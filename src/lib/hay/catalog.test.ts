import { describe, expect, it } from 'vitest';
import { balesPhrase, nextPriceBreak, orderRef, parseTiers, penceToPounds, poundsToPence, hayJobFacts, hayJobTitle } from './catalog';

const form = (pairs: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(pairs)) fd.set(k, v);
  return fd;
};

describe('poundsToPence', () => {
  it('reads pounds as typed', () => {
    expect(poundsToPence('4.50')).toBe(450);
    expect(poundsToPence('£4')).toBe(400);
    expect(poundsToPence(' 1,250.5 ')).toBe(125050);
  });
  it('refuses what isn’t a positive amount', () => {
    expect(poundsToPence('')).toBeNull();
    expect(poundsToPence('0')).toBeNull();
    expect(poundsToPence('4.555')).toBeNull();
    expect(poundsToPence('-3')).toBeNull();
    expect(poundsToPence('four')).toBeNull();
  });
  it('round-trips with penceToPounds', () => {
    expect(penceToPounds(450)).toBe('4.50');
    expect(poundsToPence(penceToPounds(1999))).toBe(1999);
  });
});

describe('parseTiers', () => {
  it('skips blank pairs and sorts by count', () => {
    const r = parseTiers(form({ tier_min_0: '100', tier_price_0: '3.50', tier_min_2: '50', tier_price_2: '4' }), 450);
    expect(r).toEqual({ tiers: [{ min_bales: 50, price_pence: 400 }, { min_bales: 100, price_pence: 350 }] });
  });
  it('wants each tier cheaper than the one before', () => {
    expect(parseTiers(form({ tier_min_0: '50', tier_price_0: '4.50' }), 450)).toHaveProperty('error');
    expect(parseTiers(form({ tier_min_0: '50', tier_price_0: '4', tier_min_1: '100', tier_price_1: '4.20' }), 450)).toHaveProperty('error');
  });
  it('refuses half a pair and repeated counts', () => {
    expect(parseTiers(form({ tier_min_0: '50' }), 450)).toHaveProperty('error');
    expect(parseTiers(form({ tier_price_0: '4' }), 450)).toHaveProperty('error');
    expect(parseTiers(form({ tier_min_0: '50', tier_price_0: '4', tier_min_1: '50', tier_price_1: '3' }), 450)).toHaveProperty('error');
  });
  it('is empty with nothing filled in', () => {
    expect(parseTiers(form({}), 450)).toEqual({ tiers: [] });
  });
});

describe('wording', () => {
  it('says bales the way a person would', () => {
    expect(balesPhrase(25, 'small', 'hay')).toBe('25 small bales of hay');
    expect(balesPhrase(1, 'large_square', 'straw')).toBe('1 large square bale of straw');
  });
  it('matches the SQL order reference', () => {
    expect(orderRef('2ce81da4-2008-49e5-b716-55b75e42ccd9')).toBe('HAY-2CE81DA4');
  });
});

describe('nextPriceBreak', () => {
  const tiers = [
    { min_bales: 50, price_pence: 400 },
    { min_bales: 30, price_pence: 425 },
    { min_bales: 100, price_pence: 375 },
  ];
  it('offers the first break above the order', () => {
    expect(nextPriceBreak(tiers, 27, 450, 200)).toEqual({ min_bales: 30, price_pence: 425 });
    expect(nextPriceBreak(tiers, 30, 425, 200)).toEqual({ min_bales: 50, price_pence: 400 });
  });
  it('skips breaks out of stock or too far off', () => {
    expect(nextPriceBreak(tiers, 27, 450, 29)).toBeNull();
    expect(nextPriceBreak(tiers, 5, 450, 200)).toBeNull();
    expect(nextPriceBreak(tiers, 100, 375, 500)).toBeNull();
  });
  it('lets a small order reach 10 more bales', () => {
    expect(nextPriceBreak([{ min_bales: 10, price_pence: 300 }], 1, 350, 40)).toEqual({ min_bales: 10, price_pence: 300 });
  });
});

describe('hayJobTitle', () => {
  it('says what is wanted and how it moves', () => {
    expect(hayJobTitle({ forage: 'hay', bale_count: '20', bale_size: 'not_sure', delivery: 'collect' })).toBe('20 bales of hay, customer collects');
    expect(hayJobTitle({ forage: 'hay,straw', bale_count: '6', bale_size: 'round', delivery: 'delivered' })).toBe('6 round bales of hay/straw, delivered');
    expect(hayJobTitle({ forage: 'wrapped_haylage', bale_count: '1', bale_size: 'large_square', delivery: 'either' })).toBe('1 large square bale of wrapped haylage, delivery or collection');
    expect(hayJobTitle({ forage: 'hay', bale_count: '4' })).toBe('4 bales of hay');
  });
  it('is null when it cannot say, so the service name is used', () => {
    for (const a of [null, [], {}, { bale_count: '20' }, { forage: 'hay' }, { forage: 'hay', bale_count: '0' }, { forage: 'oats', bale_count: '3' }])
      expect(hayJobTitle(a)).toBeNull();
  });
});

describe('hayJobFacts', () => {
  it('gives bales, size and delivery', () => {
    expect(hayJobFacts({ forage: 'hay', bale_count: '20', bale_size: 'not_sure', delivery: 'collect' })).toEqual([
      { label: 'Bales', value: '20' },
      { label: 'Size', value: 'Not sure' },
      { label: 'Delivery', value: 'Collected' },
    ]);
    expect(hayJobFacts({ forage: 'straw', bale_count: '6', bale_size: 'large_square', delivery: 'either' })?.map((f) => f.value)).toEqual(['6', 'Large square', 'Either']);
  });
  it('leaves out what was not answered, and is null for other jobs', () => {
    expect(hayJobFacts({ forage: 'hay', bale_count: '4' })).toEqual([{ label: 'Bales', value: '4' }]);
    expect(hayJobFacts({ stump_count: '3' })).toBeNull();
    expect(hayJobFacts(null)).toBeNull();
  });
});
