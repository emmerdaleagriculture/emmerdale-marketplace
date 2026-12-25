import { describe, expect, it } from 'vitest';
import { belowAverageClicks, movements } from './searchQueries';

const row = (q: string, clicks: number, impressions: number, position = 5) => ({
  keys: [q], clicks, impressions, ctr: impressions ? clicks / impressions : 0, position,
});

describe('belowAverageClicks', () => {
  it('still finds searches when most of them got no click', () => {
    const r = belowAverageClicks([row('a', 10, 100), row('b', 0, 200), row('c', 0, 60), row('d', 0, 40)]);
    expect(r.average).toBeCloseTo(0.025);
    expect(r.rows.map((x) => x.keys?.[0])).toEqual(['b', 'c', 'd']);
  });

  it('leaves out rarely shown searches and copes with none', () => {
    expect(belowAverageClicks([row('a', 10, 100), row('b', 0, 24)]).rows).toEqual([]);
    expect(belowAverageClicks([])).toEqual({ average: 0, rows: [] });
  });
});

describe('movements', () => {
  it('splits clicked searches by direction, biggest first', () => {
    const now = [row('a', 1, 9, 3), row('b', 1, 9, 2), row('c', 1, 9, 9), row('small', 1, 9, 5.5), row('unclicked', 0, 9, 1), row('new', 1, 9, 1)];
    const prev = [row('a', 0, 9, 5), row('b', 0, 9, 8), row('c', 0, 9, 4), row('small', 0, 9, 5), row('unclicked', 0, 9, 9)];
    const m = movements(now, prev);
    expect(m.up.map((x) => x.key)).toEqual(['b', 'a']);
    expect(m.down).toEqual([{ key: 'c', was: 4, now: 9, by: 5 }]);
  });
});
