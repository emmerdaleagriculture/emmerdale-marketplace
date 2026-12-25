/**
 * How far each visit got through creating a job, from the milestones the
 * /start beacon records (page_events, kind 'step').
 *
 * There are two ways in. The home page and the service pages hand over a
 * service and a postcode, and step 1 submits itself ('auto_send'); nobody on
 * that route picks or types anything on /start. Everyone else fills step 1 in
 * by hand. Reading one list for both made "started typing" look badly
 * under-recorded beside "pressed Send".
 */
export type StepRow = { session_key: string; label: string | null; seconds?: number | null };
export type Visit = Map<string, number | null>;
export type Route = 'auto' | 'hand' | 'unknown';

/** One entry per visit: each milestone it reached, with the seconds in. */
export function visitsFromSteps(rows: StepRow[]): Map<string, Visit> {
  const out = new Map<string, Visit>();
  for (const r of rows) {
    if (!r.label) continue;
    const v = out.get(r.session_key) ?? new Map<string, number | null>();
    const had = v.get(r.label);
    const secs = r.seconds ?? null;
    // A reload can record a milestone again; the first time is the fact.
    if (!v.has(r.label) || (secs !== null && (had == null || secs < had))) v.set(r.label, secs);
    out.set(r.session_key, v);
  }
  return out;
}

/** Step 1 went through. A later milestone proves it when 'send' itself was lost. */
export const passedStep1 = (v: Visit) => ['send', 'parsed', 'contact', 'map_drawn', 'sent'].some((k) => v.has(k));

/** Picked a service or typed on /start itself. */
export const startedByHand = (v: Visit) => !v.has('auto_send') && (v.has('picked') || v.has('typed'));

export function routeOf(v: Visit): Route {
  if (v.has('auto_send')) return 'auto';
  // 'send' without 'auto_send' is a person pressing the button.
  return v.has('send') || startedByHand(v) ? 'hand' : 'unknown';
}

export type RouteTotals = { route: Route; submitted: number; contact: number; sent: number };

/** Of the visits that got past step 1, how many finished, by route in. */
export function finishByRoute(visits: Iterable<Visit>): RouteTotals[] {
  const rows: RouteTotals[] = (['auto', 'hand', 'unknown'] as const).map((route) => ({ route, submitted: 0, contact: 0, sent: 0 }));
  for (const v of visits) {
    if (!passedStep1(v)) continue;
    const row = rows.find((r) => r.route === routeOf(v))!;
    row.submitted += 1;
    if (v.has('contact')) row.contact += 1;
    if (v.has('sent')) row.sent += 1;
  }
  return rows.filter((r) => r.route !== 'unknown' || r.submitted > 0);
}
