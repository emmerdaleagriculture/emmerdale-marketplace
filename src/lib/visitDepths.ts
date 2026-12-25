export type DepthRow = { session_key: string; depth_pct: number | null; viewport_w: number | null };

/**
 * One row per visit, at the furthest it scrolled. A tab reports each time it is
 * hidden, so counting rows gave "157% on a phone" and shares over 100%.
 */
export function deepestPerVisit(rows: DepthRow[]): DepthRow[] {
  const out = new Map<string, DepthRow>();
  for (const r of rows) {
    if (r.depth_pct === null) continue;
    const cur = out.get(r.session_key);
    if (!cur || r.depth_pct > (cur.depth_pct ?? 0)) out.set(r.session_key, r);
  }
  return [...out.values()];
}
