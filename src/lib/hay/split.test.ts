import { describe, expect, it } from 'vitest';
import { planSplit, splitKey, type SplitCandidate } from './split';

const c = (listingId: string, stock: number, pricePence: number, o: Partial<SplitCandidate> = {}): SplitCandidate => ({
  listingId, supplierId: listingId, stock, pricePence, discounts: [], min: 1, deliveryPence: 0, ...o,
});
const by = (s: ReturnType<typeof planSplit>) => s && Object.fromEntries(s.map((x) => [x.listingId, x.bales]));

describe('planSplit', () => {
  it('fills from the cheapest first and makes the exact number', () => {
    expect(by(planSplit([c('a', 30, 700), c('b', 40, 500)], 50))).toEqual({ b: 40, a: 10 });
  });
  it('uses the fewest suppliers, even when more would be cheaper', () => {
    expect(by(planSplit([c('a', 30, 900), c('b', 30, 900), c('x', 20, 100), c('y', 20, 100)], 60))).toEqual({ a: 30, b: 30 });
  });
  it('counts delivery when choosing between mixes', () => {
    const s = planSplit([c('a', 40, 500), c('b', 20, 500, { deliveryPence: 20000 }), c('d', 20, 600, { deliveryPence: 1000 })], 50);
    expect(by(s)).toEqual({ a: 40, d: 10 });
  });
  it('gives everyone at least their minimum', () => {
    expect(by(planSplit([c('a', 45, 500), c('b', 40, 700, { min: 20 })], 50))).toEqual({ a: 30, b: 20 });
  });
  it('fills the supplier whose bulk price wins, not the lowest list price', () => {
    const b = c('b', 40, 550, { discounts: [{ min_bales: 20, price_pence: 300 }] });
    expect(by(planSplit([c('a', 40, 500), b], 50))).toEqual({ b: 40, a: 10 });
  });
  it('takes one listing from a supplier, the better one', () => {
    const s = { supplierId: 's' };
    expect(by(planSplit([c('dear', 45, 800, s), c('cheap', 40, 500, s), c('x', 20, 600)], 50))).toEqual({ cheap: 40, x: 10 });
    expect(planSplit([c('p', 30, 500, s), c('q', 30, 500, s)], 50)).toBeNull();
  });
  it('goes up to four suppliers and no further', () => {
    const ten = (n: number) => Array.from({ length: n }, (_, i) => c(`s${i}`, 10, 500));
    expect(planSplit(ten(6), 40)).toHaveLength(4);
    expect(planSplit(ten(6), 50)).toBeNull();
  });
  it('is null when it cannot be done', () => {
    expect(planSplit([], 50)).toBeNull();
    expect(planSplit([c('a', 30, 500)], 50)).toBeNull();
    expect(planSplit([c('a', 40, 500, { min: 30 }), c('b', 40, 500, { min: 30 })], 50)).toBeNull();
  });
});

it('splitKey does not depend on order', () => {
  expect(splitKey([{ listingId: 'b', bales: 1 }, { listingId: 'a', bales: 2 }])).toBe('a:2,b:1');
});
