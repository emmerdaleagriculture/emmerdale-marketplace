import { describe, expect, it } from 'vitest';
import { snapshotRows, weekOf } from './backlinkSnapshot';

describe('weekOf', () => {
  it('is the Monday of the week, in UTC', () => {
    expect(weekOf(new Date('2026-12-22T10:00:00Z'))).toBe('2026-12-21'); // Tuesday
    expect(weekOf(new Date('2026-12-21T00:00:00Z'))).toBe('2026-12-21'); // Monday
    expect(weekOf(new Date('2026-12-27T23:59:00Z'))).toBe('2026-12-21'); // Sunday
  });
});

describe('snapshotRows', () => {
  it('keeps pages with links or marked done even when Search Console has dropped them', () => {
    const rows = snapshotRows(
      '2026-12-21',
      [{ path: '/a', impressions: 50, clicks: 2, position: 8.456, queries: [] }],
      [{ path: '/a', brand: 2, url: 1, partial: 0, exact: 0 }, { path: '/gone', brand: 1, url: 0, partial: 0, exact: 0 }],
      [{ path: '/done', done_at: '2026-12-01T10:00:00Z' }],
    );
    const by = new Map(rows.map((r) => [r.path, r]));
    expect(rows).toHaveLength(3);
    expect(by.get('/a')).toMatchObject({ position: 8.46, links_brand: 2, links_url: 1, done_at: null });
    expect(by.get('/gone')).toMatchObject({ position: null, impressions: 0, links_brand: 1 });
    expect(by.get('/done')).toMatchObject({ position: null, done_at: '2026-12-01T10:00:00Z' });
  });
});
