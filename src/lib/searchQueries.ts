import type { GscRow } from '@/lib/gsc';
import { expectedCtrForPosition } from '@/lib/seoAgent/types';

/**
 * Rough share of people who click a result at each place on page one. The
 * first five are Cheatcode's benchmarks; the rest carry the same curve on.
 * Rules of thumb, not our own figures.
 */
const pageOneRate = (position: number): number =>
  expectedCtrForPosition(position) ?? ({ 6: 0.04, 7: 0.03, 8: 0.025, 9: 0.02, 10: 0.02 }[Math.round(position)] ?? 0);

export type Missed = { row: GscRow; expected: number };

/**
 * Page-one searches that got well under the clicks their place usually earns.
 *
 * It used to compare every search with the site's own average rate, which is
 * low enough that any search with no clicks qualified. Most of the list was
 * then on page three or lower, where the problem is the place, not the title.
 * At least one click must have been due, or none is no surprise.
 */
export function missedClicks(rows: GscRow[], limit = 30): Missed[] {
  return rows
    .filter((r) => r.position <= 10)
    .map((row) => ({ row, expected: pageOneRate(row.position) * row.impressions }))
    .filter((m) => m.expected >= 1 && m.row.clicks < m.expected * 0.7)
    .sort((a, b) => b.expected - b.row.clicks - (a.expected - a.row.clicks))
    .slice(0, limit);
}

export type Movement = { key: string; was: number; now: number; by: number };

/** Clicked searches that moved a place or more. Lower is better, so `up` is negative. */
export function movements(now: GscRow[], prev: GscRow[], limit = 15): { up: Movement[]; down: Movement[] } {
  const before = new Map(prev.map((r) => [r.keys?.[0] ?? '', r.position]));
  const moved = now.flatMap((r) => {
    const key = r.keys?.[0] ?? '';
    const was = before.get(key);
    if (was === undefined || r.clicks === 0) return [];
    const by = r.position - was;
    return Math.abs(by) >= 1 ? [{ key, was, now: r.position, by }] : [];
  });
  return {
    up: moved.filter((m) => m.by < 0).sort((a, b) => a.by - b.by).slice(0, limit),
    down: moved.filter((m) => m.by > 0).sort((a, b) => b.by - a.by).slice(0, limit),
  };
}
