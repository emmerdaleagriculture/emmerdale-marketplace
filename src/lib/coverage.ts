import { UK_COUNTY_PATHS } from '@/lib/ukCountyPaths';
import { MAP_GREENS, MAP_NEUTRAL } from '@/lib/mapPalette';

/**
 * The coverage choropleth's data layer: which counties exist, how each is
 * shaded, and what its tooltip says. Kept apart from <UKCoverageMap> so the
 * standalone /coverage-map.svg route can build the same picture as a string —
 * a route handler can't import react-dom/server.
 */

// Sequential brand-green ramp: neutral for zero, light → dark.
// `label` is for the admin; `publicLabel` keeps contractor counts private.
// Even steps of 20, set 2026-12-25 when counties ran from 8 to 107: the old
// scale topped out at 10, so all of Great Britain was one shade. If most of
// the map goes dark again, widen the steps.
export const COVERAGE_BINS = [
  { min: 80, fill: MAP_GREENS[4], label: '80+ contractors', publicLabel: 'Excellent coverage' },
  { min: 60, fill: MAP_GREENS[3], label: '60–79 contractors', publicLabel: 'Very strong coverage' },
  { min: 40, fill: MAP_GREENS[2], label: '40–59 contractors', publicLabel: 'Strong coverage' },
  { min: 20, fill: MAP_GREENS[1], label: '20–39 contractors', publicLabel: 'Good coverage' },
  { min: 1, fill: MAP_GREENS[0], label: '1–19 contractors', publicLabel: 'Covered' },
  { min: 0, fill: MAP_NEUTRAL, label: 'No coverage yet', publicLabel: 'Not covered yet' },
] as const;

/** The admin jobs map: far smaller numbers than contractors, so its own scale. */
export const JOB_BINS = [
  { min: 10, fill: MAP_GREENS[3], label: '10+ jobs' },
  { min: 6, fill: MAP_GREENS[2], label: '6–9 jobs' },
  { min: 4, fill: MAP_GREENS[1], label: '4–5 jobs' },
  { min: 1, fill: MAP_GREENS[0], label: '1–3 jobs' },
  { min: 0, fill: MAP_NEUTRAL, label: 'None yet' },
] as const;

export type MapBins = readonly { min: number; fill: string; label: string }[];

export const coverageFill = (n: number, bins: MapBins = COVERAGE_BINS) =>
  bins.find((b) => n >= b.min)!.fill;

export const UK_COUNTY_NAMES = Object.keys(UK_COUNTY_PATHS);

/**
 * The counties as drawable shapes: path, fill and tooltip for each.
 *
 * `unit` exists because the admin map now also plots job counts, and a
 * tooltip reading "Devon — 7 contractors" over a job count is simply wrong.
 * It defaults to contractors, so every existing caller — the public map
 * included — is unchanged.
 */
export function coverageShapes(
  counts: Record<string, number>,
  {
    showCounts = false,
    unit = { one: 'contractor', many: 'contractors', none: 'no coverage yet' },
    bins = COVERAGE_BINS,
    words = { covered: 'covered', none: 'not covered yet' },
  }: {
    showCounts?: boolean;
    unit?: { one: string; many: string; none: string };
    bins?: MapBins;
    /** The public tooltip, when showCounts is off. */
    words?: { covered: string; none: string };
  } = {},
) {
  return UK_COUNTY_NAMES.map((name) => {
    const n = counts[name] ?? 0;
    return {
      name,
      d: UK_COUNTY_PATHS[name],
      fill: coverageFill(n, bins),
      /** Admin only — public pages must not reveal per-county contractor numbers. */
      title: showCounts
        ? `${name}: ${n === 0 ? unit.none : `${n} ${n === 1 ? unit.one : unit.many}`}`
        : `${name}: ${n === 0 ? words.none : words.covered}`,
    };
  });
}

/**
 * The bins the map actually uses. A legend row for a shade that appears
 * nowhere on the map — "Not covered yet" once every county is covered — sends
 * the reader hunting for something that isn't there.
 */
export function coverageBinsInUse<B extends MapBins = typeof COVERAGE_BINS>(
  counts: Record<string, number>,
  bins: B = COVERAGE_BINS as unknown as B,
): B[number][] {
  const fills = new Set(UK_COUNTY_NAMES.map((n) => coverageFill(counts[n] ?? 0, bins)));
  return bins.filter((b) => fills.has(b.fill));
}

/** Alt/aria text for the whole map. */
export function coverageMapLabel(counts: Record<string, number>, what = 'contractor coverage') {
  const covered = UK_COUNTY_NAMES.filter((n) => (counts[n] ?? 0) > 0).length;
  return `Map of the UK showing ${what}: ${covered} of ${UK_COUNTY_NAMES.length} counties covered`;
}
