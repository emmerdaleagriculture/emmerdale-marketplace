import type { GscRow } from '@/lib/gsc';

/**
 * Searches seen often and clicked less than average.
 *
 * Average, not median: most searches get no click at all, which made the
 * median 0% and left nothing below it, so the page said all was well.
 */
export function belowAverageClicks(rows: GscRow[], minShown = 25, limit = 30) {
  const shown = rows.reduce((n, r) => n + r.impressions, 0);
  const average = shown > 0 ? rows.reduce((n, r) => n + r.clicks, 0) / shown : 0;
  return {
    average,
    rows: rows
      .filter((r) => r.impressions >= minShown && r.ctr < average)
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, limit),
  };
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
