import { describe, expect, it } from 'vitest';
import { nextCountyStock, stockByCounty, type CountyStockRow, type HayStockRow } from './countyStock';

const listing = { forage: 'hay', bale_size: 'small', stock_bales: 100, price_pence: 450 };
const supplier = (r: Partial<HayStockRow> = {}): HayStockRow => ({
  yard_lat: 51.0632, // Winchester
  yard_lng: -1.308,
  collect: true,
  delivers: false,
  delivery_radius_miles: null,
  delivery_min_bales: null,
  hay_listings: [listing],
  ...r,
});
const now = new Date('2026-12-26T12:00:00Z');
const run = (previous: CountyStockRow[], rows: HayStockRow[], at = now) => nextCountyStock(previous, rows, 1.2, 60, at);
const hants = (rows: CountyStockRow[]) => rows.find((r) => r.county === 'Hampshire');
const later = (days: number) => new Date(now.getTime() + days * 86_400_000);

describe('stockByCounty', () => {
  it('adds suppliers up, takes the lowest price with our fee, and says how', () => {
    const by = stockByCounty(
      [
        supplier(),
        supplier({ collect: false, delivers: true, delivery_radius_miles: 100, delivery_min_bales: 10, hay_listings: [{ ...listing, stock_bales: 40, price_pence: 400 }] }),
      ],
      1.2,
      60,
    );
    expect(by.Hampshire.lines).toEqual([{ forage: 'hay', size: 'small', bales: 140, fromPence: 450, delivery: true, collect: true }]);
    expect(by.Highland).toBeUndefined();
  });

  it('leaves out stock too small for the supplier to deliver', () => {
    const rows = [supplier({ collect: false, delivers: true, delivery_radius_miles: 100, delivery_min_bales: 101 })];
    expect(stockByCounty(rows, 1.2, 60).Hampshire).toBeUndefined();
  });

  it('does not count a supplier who only clips the county', () => {
    const rows = [supplier({ collect: false, delivers: true, delivery_radius_miles: 5, delivery_min_bales: 1 })];
    expect(stockByCounty(rows, 1.2, 60).Hampshire).toBeUndefined();
  });
});

describe('nextCountyStock', () => {
  it('opens for one supplier who misses the odd corner', () => {
    // Mid Suffolk: 50 straight-line miles reach 99.7% of the county.
    const r = run([], [supplier({ yard_lat: 52.19, yard_lng: 1.0 })]).rows.find((x) => x.county === 'Suffolk');
    expect(r?.open).toBe(true);
  });

  it('stays shut when suppliers only clip the county, however many', () => {
    const clip = supplier({ collect: false, delivers: true, delivery_radius_miles: 12, delivery_min_bales: 1 });
    const r = run([], Array.from({ length: 12 }, () => clip));
    expect(hants(r.rows)?.open ?? false).toBe(false);
    for (const row of r.rows) if (row.open) expect(row.lines.length).toBeGreaterThan(0);
  });

  it('opens a county when bales come into reach', () => {
    const first = run([], [supplier()]);
    expect(hants(first.rows)).toMatchObject({ open: true, last_in_reach_at: now.toISOString() });
    expect(first.changed).toContain('Hampshire');
    expect(first.openChanged).toBe(true);
  });

  it('changes nothing when the stock is the same, whatever order the keys come back in', () => {
    const first = run([], [supplier()]).rows.map((r) => ({
      ...r,
      lines: r.lines.map((l) => Object.fromEntries(Object.entries(l).reverse()) as typeof l),
    }));
    expect(run(first, [supplier()], later(1))).toMatchObject({ changed: [], openChanged: false });
  });

  it('rebuilds the page but keeps it open when the bales sell, then closes it after 60 days', () => {
    const first = run([], [supplier()]).rows;
    const sold = run(first, [], later(7));
    expect(hants(sold.rows)).toMatchObject({ open: true, lines: [], last_in_reach_at: now.toISOString() });
    expect(sold.changed).toContain('Hampshire');
    expect(sold.openChanged).toBe(false);
    expect(hants(run(sold.rows, [], later(59)).rows)?.open).toBe(true);
    const closed = run(sold.rows, [], later(61));
    expect(hants(closed.rows)?.open).toBe(false);
    expect(closed.openChanged).toBe(true);
    expect(hants(run(closed.rows, [supplier()], later(90)).rows)?.open).toBe(true);
  });
});
