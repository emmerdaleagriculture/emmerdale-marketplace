import { describe, expect, it } from 'vitest';
import { missedClicks, movements } from './searchQueries';

const row = (q: string, clicks: number, impressions: number, position = 5) => ({
  keys: [q], clicks, impressions, ctr: impressions ? clicks / impressions : 0, position,
});

describe('missedClicks', () => {
  const names = (rows: ReturnType<typeof row>[]) => missedClicks(rows).map((m) => m.row.keys?.[0]);

  it('lists page-one searches short of clicks, most missed first', () => {
    expect(names([row('ninth', 0, 100, 9), row('third', 1, 100, 3), row('fifth', 0, 100, 5)])).toEqual(['third', 'fifth', 'ninth']);
  });
  it('leaves out searches past page one, however often shown', () => {
    expect(names([row('low', 0, 5000, 10.4), row('lower', 0, 5000, 31)])).toEqual([]);
  });
  it('leaves out healthy searches and ones too rarely shown to say', () => {
    expect(names([row('healthy', 8, 100, 3), row('rare', 0, 9, 3)])).toEqual([]);
  });
  it('says how many clicks were due', () => {
    expect(missedClicks([row('a', 0, 50, 3)])[0]).toMatchObject({ expected: 5 });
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
