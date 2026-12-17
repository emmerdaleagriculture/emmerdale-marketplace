import { describe, expect, it } from 'vitest';
import { balesPhrase, orderRef, parseTiers, penceToPounds, poundsToPence } from './catalog';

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
