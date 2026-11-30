/**
 * Tractors by make and model, for the fuel line of /info/cost-of-production.
 *
 * Why: ASABE's general sum, (0.22 x load + 0.096) x PTO kW, is fitted to
 * big tractors at full throttle. It put a John Deere 4066M mowing at 11 L/h;
 * its owner sees 2.7 to 3 (the user, 2026-11-30). So a tractor picked from
 * this list uses its own measured fuel line from an independent test, and
 * what owners report for that tractor on that job (tractor_fuel_reports)
 * comes ahead of the test once there is any.
 *
 * Every figure is copied from the test report named in its entry, in the
 * units the report uses (hp and US gallons, or kW and litres); converted
 * here, not by hand. Nothing is from memory. A model with no published test
 * is not listed: the page takes the owner's own figure instead.
 */

export type Units = 'hp_gal' | 'kw_l';

/** [PTO power, fuel an hour] in the entry's units. Power 0 is high idle. */
export type RawPoint = [number, number];

export type TractorTest = {
  id: string;
  make: string;
  model: string;
  /** Sister models the same test covers, as the report says. */
  sisters?: string[];
  /** Rated engine power as the report states it, in the entry's power unit. */
  engine?: number;
  units: Units;
  test: { lab: string; no: string; year: number; url: string };
  /** What the report says when the figures were measured on a sister tractor or a swapped engine module. */
  note?: string;
  /** Varying load at rated engine speed. */
  rated: RawPoint[];
  /** The same at an economy engine speed, where the report gives one. */
  economy?: { rpm: number; pto: string; points: RawPoint[] };
};

const KW_PER_HP = 0.7457;
const L_PER_GAL = 3.785411784;

/** Points in kW and L/h, lowest power first. */
export type Point = { kw: number; lph: number };

export function toMetric(units: Units, raw: RawPoint[]): Point[] {
  return raw
    .map(([p, f]) => (units === 'hp_gal' ? { kw: p * KW_PER_HP, lph: f * L_PER_GAL } : { kw: p, lph: f }))
    .filter((x) => Number.isFinite(x.kw) && Number.isFinite(x.lph) && x.kw >= 0 && x.lph > 0)
    .sort((a, b) => a.kw - b.kw);
}

/** The most PTO power the test measured, kW. */
export const maxKw = (pts: Point[]): number => (pts.length ? pts[pts.length - 1].kw : 0);

/**
 * Litres an hour at `kw` of PTO power, along the tested points (straight
 * lines between them). Below the lowest point it holds that point's fuel
 * when it is high idle, or runs the line through the two lowest points down
 * (never below zero); above the top it holds the top.
 */
export function fuelAtKw(pts: Point[], kw: number): number | null {
  if (!pts.length || !(kw >= 0)) return null;
  if (pts.length === 1) return pts[0].lph;
  const top = pts[pts.length - 1];
  if (kw >= top.kw) return top.lph;
  if (kw <= pts[0].kw) {
    if (pts[0].kw === 0) return pts[0].lph;
    const [a, b] = pts;
    const slope = (b.lph - a.lph) / (b.kw - a.kw);
    return Math.max(0, a.lph - slope * (a.kw - kw));
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (kw <= b.kw) return b.kw === a.kw ? b.lph : a.lph + ((b.lph - a.lph) * (kw - a.kw)) / (b.kw - a.kw);
  }
  return top.lph;
}

/** Litres an hour at a share (0-1) of the most PTO power the test measured. */
export function fuelAtShare(pts: Point[], share: number): number | null {
  if (!(share >= 0 && share <= 1)) return null;
  return fuelAtKw(pts, share * maxKw(pts));
}

/** How hard the tractor works, as a share of its tested PTO power. */
export const SHARES = [
  { id: 'quarter', label: 'Light: a quarter of its power', x: 0.25 },
  { id: 'half', label: 'Medium: half its power', x: 0.5 },
  { id: 'threeQ', label: 'Hard: three-quarters', x: 0.75 },
  { id: 'full', label: 'Flat out', x: 1 },
] as const;
export type ShareId = (typeof SHARES)[number]['id'];

/** The job's ASABE load class, as a starting share. */
export const shareForLoad = (load: 'light' | 'medium' | 'heavy'): ShareId => (load === 'light' ? 'quarter' : load === 'medium' ? 'half' : 'threeQ');

/** Engine hp for the resale curve: the stated engine power, else the tested PTO power. */
export function engineHp(t: TractorTest): number {
  if (t.engine) return Math.round(t.units === 'hp_gal' ? t.engine : t.engine / KW_PER_HP);
  return Math.round(maxKw(toMetric(t.units, t.rated)) / KW_PER_HP);
}

export const tractorLabel = (t: TractorTest) => `${t.make} ${t.model}`;

/** Owner reports for one tractor and job. */
export type OwnerFigure = {
  n: number;
  median: number;
  min: number;
  max: number;
};

export function summarise(values: number[]): OwnerFigure | null {
  const v = values.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return { n: v.length, median, min: v[0], max: v[v.length - 1] };
}

/** Bounds on an owner's figure: anything outside is a typo. */
export const OWNER_MIN_LPH = 0.3;
export const OWNER_MAX_LPH = 80;

/**
 * Whether an owner's figure is believable for this tractor: no more than a
 * quarter above what the test measured flat out.
 */
export function plausibleForTractor(t: TractorTest | undefined, lph: number): boolean {
  if (!(lph >= OWNER_MIN_LPH && lph <= OWNER_MAX_LPH)) return false;
  if (!t) return true;
  const pts = toMetric(t.units, t.rated);
  const top = pts.length ? pts[pts.length - 1].lph : 0;
  return !(top > 0) || lph <= top * 1.25;
}

// ---------------------------------------------------------------------------
// The list. Each entry: one published test, numbers as in the report.

export const TRACTORS: TractorTest[] = [
  {
    id: 'john-deere-5055e',
    make: 'John Deere',
    model: '5055E',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2137',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%205055E%20FT4.pdf',
    },
    rated: [
      [50.45, 3.86],
      [43.9, 3.58],
      [33.32, 3.21],
      [22.54, 2.69],
      [11.33, 2.01],
      [1.67, 1.48],
    ],
  },
  {
    id: 'john-deere-5065e',
    make: 'John Deere',
    model: '5065E',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2138',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%205065E%20FT4.pdf',
    },
    rated: [
      [59.54, 4.32],
      [51.86, 3.97],
      [39.5, 3.52],
      [26.46, 2.96],
      [13.31, 2.2],
      [0.83, 1.46],
    ],
  },
  {
    id: 'john-deere-5075e',
    make: 'John Deere',
    model: '5075E',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2140',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%205075E%20FT4%20Cab.pdf',
    },
    rated: [
      [61.67, 4.68],
      [53.56, 4.34],
      [40.84, 3.75],
      [27.44, 3.24],
      [13.64, 2.49],
      [1.06, 1.77],
    ],
    economy: {
      rpm: 1587,
      pto: '540E',
      points: [
        [61.66, 4.0],
        [45.97, 3.25],
        [30.85, 2.44],
        [15.34, 1.54],
        [0.67, 0.94],
      ],
    },
  },
  {
    id: 'john-deere-5100e',
    make: 'John Deere',
    model: '5100E',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2142',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%205100E%20FT4.pdf',
    },
    rated: [
      [87.3, 5.72],
      [75.55, 5.16],
      [57.21, 4.36],
      [38.56, 3.69],
      [19.33, 2.99],
      [0.71, 2.11],
    ],
    economy: {
      rpm: 1721,
      pto: '540E',
      points: [
        [82.25, 4.38],
        [61.83, 3.43],
        [41.15, 2.55],
        [20.61, 1.74],
        [0.68, 1.14],
      ],
    },
  },
  {
    id: 'john-deere-5075m',
    make: 'John Deere',
    model: '5075M',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2114A',
      year: 2015,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205075M%20FT4%20MY18.pdf',
    },
    rated: [
      [60.58, 4.7],
      [52.54, 4.4],
      [39.67, 3.87],
      [26.69, 3.37],
      [13.49, 2.76],
      [1.02, 2.02],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [60.85, 4.04],
        [46.09, 3.37],
        [30.65, 2.63],
        [15.27, 1.71],
        [0.89, 1.05],
      ],
    },
  },
  {
    id: 'john-deere-5100m',
    make: 'John Deere',
    model: '5100M',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2116A',
      year: 2015,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205100M%20FT4%20MY18.pdf',
    },
    rated: [
      [87.25, 5.36],
      [75.79, 4.92],
      [57.63, 4.1],
      [38.88, 3.34],
      [19.4, 2.5],
      [0.75, 1.9],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [79.95, 4.31],
        [60.16, 3.39],
        [40.21, 2.53],
        [20.06, 1.65],
        [0.72, 1.11],
      ],
    },
  },
  {
    id: 'john-deere-5115m',
    make: 'John Deere',
    model: '5115M',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2117A',
      year: 2015,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205115M%20FT4%20MY%2018.pdf',
    },
    rated: [
      [100.41, 6.01],
      [87.18, 5.46],
      [66.25, 4.48],
      [44.52, 3.57],
      [22.27, 2.59],
      [0.78, 1.93],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [100.2, 5.31],
        [75.21, 4.08],
        [50.3, 2.95],
        [25.1, 1.86],
        [0.69, 1.15],
      ],
    },
  },
  {
    id: 'john-deere-5090r',
    make: 'John Deere',
    model: '5090R',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2191',
      year: 2018,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205090R%20OC.pdf',
    },
    rated: [
      [77.17, 4.84],
      [67.66, 4.52],
      [50.88, 3.77],
      [34.11, 3.13],
      [17.18, 2.43],
      [1.08, 1.85],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [81.86, 4.37],
        [61.44, 3.38],
        [41.04, 2.5],
        [20.46, 1.74],
        [0.95, 1.09],
      ],
    },
  },
  {
    id: 'john-deere-5100r',
    make: 'John Deere',
    model: '5100R',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2193',
      year: 2018,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205100R%20OC.pdf',
    },
    rated: [
      [88.17, 5.31],
      [77.1, 4.89],
      [58.2, 4.1],
      [39.12, 3.32],
      [19.74, 2.46],
      [0.72, 1.84],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [93.59, 4.86],
        [70.17, 3.74],
        [46.79, 2.72],
        [23.43, 1.8],
        [0.61, 1.11],
      ],
    },
  },
  {
    id: 'john-deere-5115r',
    make: 'John Deere',
    model: '5115R',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2195',
      year: 2018,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205115R%20OC.pdf',
    },
    rated: [
      [101.43, 5.99],
      [88.86, 5.51],
      [67.05, 4.5],
      [44.93, 3.6],
      [22.65, 2.61],
      [0.66, 1.83],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [107.56, 5.63],
        [80.53, 4.22],
        [53.81, 3.06],
        [26.9, 1.95],
        [0.6, 1.09],
      ],
    },
  },
  {
    id: 'john-deere-6110m-powrquad-plus',
    make: 'John Deere',
    model: '6110M PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3058',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206110M.pdf',
    },
    rated: [
      [88.8, 5.83],
      [77.5, 5.39],
      [58.7, 4.76],
      [39.8, 3.96],
      [20.1, 3.12],
      [0, 2.17],
    ],
  },
  {
    id: 'john-deere-6120m-powrquad-plus',
    make: 'John Deere',
    model: '6120M PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3059',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206120M.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the John Deere 6110M with the John Deere 6120M module.',
    rated: [
      [98.2, 6.21],
      [85.4, 5.73],
      [64.8, 5.02],
      [43.9, 4.15],
      [22.2, 3.25],
      [0, 2.17],
    ],
  },
  {
    id: 'john-deere-6130m-powrquad-plus',
    make: 'John Deere',
    model: '6130M PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3051',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206130M.pdf',
    },
    rated: [
      [103.6, 6.62],
      [90.3, 6.13],
      [68.5, 5.28],
      [46.2, 4.36],
      [23.3, 3.43],
      [0, 2.4],
    ],
  },
  {
    id: 'john-deere-6145m-powrquad-plus',
    make: 'John Deere',
    model: '6145M PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3050',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206145M.pdf',
    },
    rated: [
      [117.1, 7.39],
      [101.8, 6.76],
      [77.4, 5.68],
      [52.3, 4.68],
      [26.4, 3.54],
      [0, 2.38],
    ],
  },
  {
    id: 'john-deere-6155m-powrquad-plus',
    make: 'John Deere',
    model: '6155M PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3073',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206155M.pdf',
    },
    rated: [
      [131.8, 8.03],
      [114.4, 7.34],
      [86.5, 6.16],
      [58.6, 5.1],
      [29.7, 3.84],
      [0, 2.75],
    ],
  },
  {
    id: 'john-deere-6175m-autoquad-plus',
    make: 'John Deere',
    model: '6175M AutoQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3021',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206175M.pdf',
    },
    rated: [
      [149.1, 8.84],
      [130.1, 8.08],
      [99.0, 6.84],
      [67.0, 5.49],
      [33.9, 4.07],
      [0, 2.78],
    ],
  },
  {
    id: 'john-deere-6110r-powrquad-plus',
    make: 'John Deere',
    model: '6110R PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3084',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206110R-DLG.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the John Deere 6120R with the John Deere 6110R module.',
    rated: [
      [91.4, 5.87],
      [79.6, 5.54],
      [60.3, 4.83],
      [40.9, 4.07],
      [20.6, 3.16],
      [0, 2.17],
    ],
  },
  {
    id: 'john-deere-6120r-powrquad-plus',
    make: 'John Deere',
    model: '6120R PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3085',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206120R-DLG.pdf',
    },
    rated: [
      [99.5, 6.26],
      [86.9, 5.88],
      [65.8, 5.12],
      [44.5, 4.23],
      [22.5, 3.21],
      [0, 2.11],
    ],
  },
  {
    id: 'john-deere-6130r-powrquad-plus',
    make: 'John Deere',
    model: '6130R PowrQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3083',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%206130R-DLG.pdf',
    },
    rated: [
      [111.7, 6.94],
      [95.9, 6.29],
      [72.5, 5.36],
      [48.8, 4.36],
      [24.5, 3.3],
      [0, 2.14],
    ],
  },
  {
    id: 'john-deere-6145r-autoquad-plus',
    make: 'John Deere',
    model: '6145R AutoQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2146',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%206145R.pdf',
    },
    rated: [
      [116.42, 7.31],
      [101.75, 6.76],
      [77.06, 5.74],
      [52.26, 4.86],
      [26.65, 3.69],
      [2.38, 2.73],
    ],
  },
  {
    id: 'john-deere-6155r-autoquad-plus',
    make: 'John Deere',
    model: '6155R AutoQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2147',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%206155R.pdf',
    },
    rated: [
      [130.1, 8.32],
      [113.38, 7.67],
      [85.7, 6.54],
      [58.1, 5.59],
      [29.56, 4.24],
      [0.65, 3.03],
    ],
  },
  {
    id: 'john-deere-6175r-autoquad-plus',
    make: 'John Deere',
    model: '6175R AutoQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2136',
      year: 2015,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%206175R.pdf',
    },
    rated: [
      [143.91, 8.82],
      [125.8, 8.16],
      [95.88, 6.84],
      [64.88, 5.66],
      [33.06, 4.42],
      [0.52, 3.04],
    ],
  },
  {
    id: 'john-deere-6195r-autoquad-plus',
    make: 'John Deere',
    model: '6195R AutoQuad Plus',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2105',
      year: 2015,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/John%20Deere%206195R.pdf',
    },
    rated: [
      [164.56, 9.68],
      [143.61, 8.82],
      [109.05, 7.29],
      [74.35, 6.03],
      [37.5, 4.41],
      [2.86, 2.9],
    ],
  },
  {
    id: 'john-deere-4320-ehydro',
    make: 'John Deere',
    model: '4320 eHydro',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '1853',
      year: 2005,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/Deere/JD_4320EHydro.pdf',
    },
    rated: [
      [41.58, 2.87],
      [37.56, 2.78],
      [28.53, 2.3],
      [19.28, 1.81],
      [9.62, 1.36],
      [0.85, 1.01],
    ],
  },
  {
    id: 'john-deere-4720-ehydro',
    make: 'John Deere',
    model: '4720 eHydro (2005 test)',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '1855',
      year: 2005,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/Deere/JD_4720EHydro.pdf',
    },
    rated: [
      [51.77, 3.29],
      [46.48, 3.13],
      [35.22, 2.52],
      [23.59, 1.91],
      [12.01, 1.4],
      [0.6, 0.95],
    ],
  },
  {
    id: 'john-deere-4720-ehydro-2009',
    make: 'John Deere',
    model: '4720 eHydro (2009 test, serial 670001 on)',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '1946',
      year: 2009,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/4720ehydro2.pdf',
    },
    rated: [
      [58.66, 4.01],
      [51.69, 3.61],
      [39.47, 2.83],
      [26.8, 2.07],
      [13.5, 1.33],
      [1.49, 0.78],
    ],
  },
  {
    id: 'kubota-m5-111',
    make: 'Kubota',
    model: 'M5-111',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2152',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Kubota%20M5-111.pdf',
    },
    rated: [
      [97.09, 6.11],
      [83.77, 5.54],
      [63.64, 4.59],
      [42.95, 3.68],
      [21.62, 2.77],
      [2.72, 1.92],
    ],
    economy: {
      rpm: 1519,
      pto: '540E',
      points: [
        [70.69, 3.83],
        [53.48, 2.99],
        [35.59, 2.09],
        [17.82, 1.33],
        [2.07, 0.69],
      ],
    },
  },
  {
    id: 'kubota-m6-111',
    make: 'Kubota',
    model: 'M6-111',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2153',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Kubota%20M6-111.pdf',
    },
    rated: [
      [93.5, 6.09],
      [80.77, 5.57],
      [60.75, 4.58],
      [40.47, 3.63],
      [20.39, 2.74],
      [1.63, 1.86],
    ],
  },
  {
    id: 'kubota-m6-131',
    make: 'Kubota',
    model: 'M6-131',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2154',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Kubota%20M6-131.pdf',
    },
    rated: [
      [113.31, 7.22],
      [97.82, 6.59],
      [74.5, 5.85],
      [50.46, 4.72],
      [25.6, 3.61],
      [0.81, 2.46],
    ],
  },
  {
    id: 'kubota-m6-141',
    make: 'Kubota',
    model: 'M6-141',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2155',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Kubota%20M6-141.pdf',
    },
    rated: [
      [125.37, 7.86],
      [108.5, 7.11],
      [82.44, 6.11],
      [55.85, 5.01],
      [28.27, 3.76],
      [1.42, 2.48],
    ],
  },
  {
    id: 'kubota-m7-131',
    make: 'Kubota',
    model: 'M7-131',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2176',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Kubota%20M7-131.pdf',
    },
    rated: [
      [126.25, 8.29],
      [109.36, 7.57],
      [83.06, 6.39],
      [55.94, 5.59],
      [28.48, 4.36],
      [1.31, 3.16],
    ],
    economy: {
      rpm: 1600,
      pto: '1000E',
      points: [
        [114.46, 6.74],
        [85.77, 5.33],
        [57.01, 4.08],
        [28.65, 2.8],
        [1.09, 1.59],
      ],
    },
  },
  {
    id: 'kubota-m7-151',
    make: 'Kubota',
    model: 'M7-151',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2189',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Kubota%20M7-151.pdf',
    },
    rated: [
      [140.07, 9.13],
      [121.54, 8.22],
      [92.27, 6.84],
      [62.17, 5.92],
      [31.52, 4.47],
      [3.45, 3.17],
    ],
    economy: {
      rpm: 1600,
      pto: '1000E',
      points: [
        [132.64, 7.63],
        [99.49, 5.94],
        [66.53, 4.41],
        [33.17, 2.95],
        [2.94, 1.53],
      ],
    },
  },
  {
    id: 'kubota-m7-171',
    make: 'Kubota',
    model: 'M7-171',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2178',
      year: 2017,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Kubota%20M7-171.pdf',
    },
    rated: [
      [145.93, 9.56],
      [126.62, 8.61],
      [96.22, 7.2],
      [64.88, 6.15],
      [32.98, 4.66],
      [1.31, 3.2],
    ],
    economy: {
      rpm: 1600,
      pto: '1000E',
      points: [
        [136.59, 7.91],
        [102.43, 6.17],
        [68.62, 4.58],
        [33.98, 3.09],
        [1.06, 1.53],
      ],
    },
  },
  {
    id: 'kubota-m7-132',
    make: 'Kubota',
    model: 'M7-132',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2214',
      year: 2019,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Kubota%20M7-132.pdf',
    },
    rated: [
      [104.73, 7.03],
      [89.88, 6.41],
      [68.24, 5.49],
      [45.92, 4.59],
      [23.38, 3.57],
      [2.55, 2.61],
    ],
    economy: {
      rpm: 1600,
      pto: '1000E',
      points: [
        [111.07, 6.37],
        [83.29, 5.1],
        [55.63, 3.89],
        [27.89, 2.66],
        [2.17, 1.59],
      ],
    },
  },
  {
    id: 'kubota-m7-152',
    make: 'Kubota',
    model: 'M7-152',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2215',
      year: 2019,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Kubota%20M7-152.pdf',
    },
    rated: [
      [125.21, 8.06],
      [107.74, 7.25],
      [81.54, 6.08],
      [55.29, 4.97],
      [28.03, 3.8],
      [2.61, 2.57],
    ],
    economy: {
      rpm: 1600,
      pto: '1000E',
      points: [
        [135.48, 7.5],
        [101.55, 5.92],
        [67.69, 4.38],
        [33.8, 2.92],
        [2.28, 1.62],
      ],
    },
  },
  {
    id: 'kubota-m135gx',
    make: 'Kubota',
    model: 'M135GX',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2064',
      year: 2013,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Kubota%20M135GX.pdf',
    },
    rated: [
      [119.6, 7.58],
      [104.11, 6.8],
      [79.15, 5.82],
      [53.48, 4.61],
      [27.01, 3.42],
      [1.95, 2.3],
    ],
  },
  {
    id: 'kubota-m110gx',
    make: 'Kubota',
    model: 'M110GX',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2063',
      year: 2013,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Kubota%20M110GX.pdf',
    },
    rated: [
      [97.5, 6.08],
      [83.89, 5.53],
      [63.89, 4.62],
      [43.13, 3.72],
      [21.83, 2.78],
      [1.43, 1.85],
    ],
  },
  {
    id: 'kubota-m5700dt',
    make: 'Kubota',
    model: 'M5700DT',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '1907',
      year: 2000,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Kubota%20M5700.pdf',
    },
    rated: [
      [52.6, 3.79],
      [46.3, 3.42],
      [35.0, 2.78],
      [23.6, 2.21],
      [11.8, 1.71],
      [0, 1.26],
    ],
  },
  {
    id: 'kubota-m108s',
    make: 'Kubota',
    model: 'M108S',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '1944',
      year: 2008,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Kubota-M108S.pdf',
    },
    rated: [
      [101.74, 6.27],
      [87.84, 5.58],
      [66.93, 4.57],
      [45.2, 3.45],
      [22.81, 2.38],
      [1.17, 1.39],
    ],
  },
  {
    id: 'new-holland-workmaster-60',
    make: 'New Holland',
    model: 'Workmaster 60',
    sisters: ['Case IH Farmall 60A'],
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2208A',
      year: 2019,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20Workmaster%2060-2019.pdf',
    },
    note: 'The performance results on this report were obtained from tests carried out on the Case IH Farmall 60A Diesel.',
    rated: [
      [58.48, 4.45],
      [50.72, 4.1],
      [38.3, 3.34],
      [25.83, 2.37],
      [12.96, 1.7],
      [1.29, 1.21],
    ],
  },
  {
    id: 'new-holland-workmaster-70',
    make: 'New Holland',
    model: 'Workmaster 70',
    sisters: ['Case IH Farmall 70A'],
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2209A',
      year: 2019,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20Workmaster%2070-2019.pdf',
    },
    note: 'The performance results on this report were obtained from tests carried out on the Case IH Farmall 70A Diesel.',
    rated: [
      [63.99, 4.69],
      [55.17, 4.22],
      [41.62, 3.49],
      [28.2, 2.64],
      [14.16, 1.94],
      [1.06, 1.35],
    ],
  },
  {
    id: 'new-holland-t4-75-powerstar',
    make: 'New Holland',
    model: 'T4.75 PowerStar',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2054',
      year: 2013,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/New%20Holland%20T4%2075.pdf',
    },
    rated: [
      [67.92, 4.49],
      [61.5, 4.25],
      [46.6, 3.63],
      [31.4, 2.76],
      [16.1, 1.76],
      [0.6, 1.14],
    ],
  },
  {
    id: 'new-holland-t4-90',
    make: 'New Holland',
    model: 'T4.90',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3003',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T4.90.pdf',
    },
    note: 'The data on this summary was obtained from OECD report 3002 conducted on the Case IH Farmall 90C Diesel.',
    rated: [
      [66.6, 4.69],
      [57.1, 4.33],
      [43.2, 3.63],
      [29.0, 2.99],
      [14.6, 2.44],
      [0, 1.87],
    ],
  },
  {
    id: 'new-holland-t4-100',
    make: 'New Holland',
    model: 'T4.100',
    sisters: ['Case IH Farmall 100C'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3005',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T4.100.pdf',
    },
    note: 'The data on this summary was obtained from OECD report 3004 conducted on the Case IH Farmall 100C Diesel.',
    rated: [
      [79.3, 5.16],
      [68.1, 4.73],
      [51.6, 3.95],
      [34.7, 3.2],
      [17.5, 2.5],
      [0, 1.84],
    ],
  },
  {
    id: 'new-holland-t4-110',
    make: 'New Holland',
    model: 'T4.110',
    sisters: ['Case IH Farmall 110C'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3007',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T4.110.pdf',
    },
    rated: [
      [87.6, 5.77],
      [75.2, 5.04],
      [56.9, 4.24],
      [38.4, 3.41],
      [19.3, 2.56],
      [0, 1.9],
    ],
  },
  {
    id: 'new-holland-t4-120',
    make: 'New Holland',
    model: 'T4.120',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3009',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T4.120.pdf',
    },
    rated: [
      [100.3, 5.91],
      [86.2, 5.25],
      [65.3, 4.38],
      [44.0, 3.35],
      [22.2, 2.3],
      [0, 1.44],
    ],
  },
  {
    id: 'new-holland-t6-155',
    make: 'New Holland',
    model: 'T6.155',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2999',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T6.155%20FT4.pdf',
    },
    rated: [
      [111.0, 6.28],
      [96.0, 5.6],
      [72.8, 4.54],
      [48.9, 3.52],
      [24.8, 2.53],
      [0, 1.87],
    ],
  },
  {
    id: 'new-holland-t6-165',
    make: 'New Holland',
    model: 'T6.165',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2980',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T6.165%20FT4.pdf',
    },
    rated: [
      [117.7, 6.86],
      [102.3, 6.21],
      [77.5, 5.15],
      [52.3, 4.06],
      [26.4, 2.99],
      [0, 2.07],
    ],
  },
  {
    id: 'new-holland-t6-175',
    make: 'New Holland',
    model: 'T6.175',
    sisters: ['Case IH Maxxum 145'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2981',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/New%20Holland%20T6.175%20FT4.pdf',
    },
    rated: [
      [121.9, 7.46],
      [105.3, 6.67],
      [79.8, 5.47],
      [53.6, 4.4],
      [27.2, 3.24],
      [0, 2.32],
    ],
  },
  {
    id: 'new-holland-ts6-110',
    make: 'New Holland',
    model: 'TS6.110',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2156',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/New%20Holland%20TS6.110-FT4.pdf',
    },
    // Doubt: Varying-load row at 20.84 hp: report prints 3.05 gal/h and 6.38 hp.h/gal, which disagree (20.84/3.05 = 6.83). l/h (11.55) agrees with 3.05 gal/h, so the hp.h/gal figure looks like a transposition in the report; numbers kept as printed.
    rated: [
      [92.57, 5.9],
      [79.84, 5.36],
      [60.86, 4.57],
      [41.15, 3.75],
      [20.84, 3.05],
      [1.69, 2.25],
    ],
  },
  {
    id: 'new-holland-ts6-120',
    make: 'New Holland',
    model: 'TS6.120',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2157A',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/New%20Holland%20TS6.120-FT4.pdf',
    },
    note: 'The performance results on this report were obtained from tests carried out on the Case IH Farmall 120A Diesel.',
    rated: [
      [102.55, 6.4],
      [88.78, 5.94],
      [67.59, 4.86],
      [45.61, 3.93],
      [23.09, 3.19],
      [0.91, 2.27],
    ],
  },
  {
    id: 'new-holland-t2330',
    make: 'New Holland',
    model: 'T2330',
    sisters: ['Boomer 3050', 'TC 50'],
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '1938',
      year: 2008,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/documents/Boomer%203050.pdf',
    },
    // Doubt: Varying-load row at 19.48 hp: report prints 1.63 gal/h but (5.17) l/h; 1.63 gal/h = 6.17 l/h, and lb/hp.h and hp.h/gal both agree with 1.63 gal/h, so the l/h figure looks like a misprint; kept as printed.
    rated: [
      [43.62, 3.29],
      [37.95, 2.69],
      [28.85, 2.11],
      [19.48, 1.63],
      [9.78, 1.22],
      [0.9, 0.85],
    ],
  },
  {
    id: 'new-holland-t2420',
    make: 'New Holland',
    model: 'T2420',
    sisters: ['Boomer 4060'],
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '1939',
      year: 2008,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Boomer%204060.pdf',
    },
    rated: [
      [51.57, 3.76],
      [45.27, 3.3],
      [34.37, 2.66],
      [23.06, 2.12],
      [11.66, 1.66],
      [0.63, 1.22],
    ],
  },
  {
    id: 'case-ih-farmall-50a',
    make: 'Case IH',
    model: 'Farmall 50A',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2190',
      year: 2018,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Farmall%2050A.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the Case IH Farmall 70A with the Case IH Farmall 50A module.',
    rated: [
      [46.39, 3.72],
      [39.85, 3.48],
      [30.35, 2.95],
      [20.36, 2.43],
      [10.26, 1.94],
      [0.66, 1.53],
    ],
  },
  {
    id: 'case-ih-farmall-60a',
    make: 'Case IH',
    model: 'Farmall 60A',
    sisters: ['New Holland Workmaster 60'],
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2208',
      year: 2019,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Farmall%2060A-2019.pdf',
    },
    rated: [
      [58.48, 4.45],
      [50.72, 4.1],
      [38.3, 3.34],
      [25.83, 2.37],
      [12.96, 1.7],
      [1.29, 1.21],
    ],
  },
  {
    id: 'case-ih-farmall-70a',
    make: 'Case IH',
    model: 'Farmall 70A',
    sisters: ['New Holland Workmaster 70'],
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2209',
      year: 2019,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Farmall%2070A-2019.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the Case IH Farmall 60A with the Case IH Farmall 70A module.',
    rated: [
      [63.99, 4.69],
      [55.17, 4.22],
      [41.62, 3.49],
      [28.2, 2.64],
      [14.16, 1.94],
      [1.06, 1.35],
    ],
  },
  {
    id: 'case-ih-farmall-75c',
    make: 'Case IH',
    model: 'Farmall 75C',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2456 & 2459',
      year: 2008,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Farmall75C.pdf',
    },
    rated: [
      [66.5, 4.33],
      [59.7, 4.01],
      [45.5, 3.39],
      [30.8, 2.61],
      [15.4, 1.99],
      [0, 1.46],
    ],
  },
  {
    id: 'case-ih-farmall-100c',
    make: 'Case IH',
    model: 'Farmall 100C',
    sisters: ['New Holland T4.100'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3004',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Farmall%20100C-FT4.pdf',
    },
    rated: [
      [79.3, 5.16],
      [68.1, 4.73],
      [51.6, 3.95],
      [34.7, 3.2],
      [17.5, 2.5],
      [0, 1.84],
    ],
  },
  {
    id: 'case-ih-farmall-110c',
    make: 'Case IH',
    model: 'Farmall 110C',
    sisters: ['New Holland T4.110'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3006',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Farmall%20110C-FT4.pdf',
    },
    note: 'The performance results on this report were obtained from tests carried out on the New Holland T4.110 Diesel.',
    rated: [
      [87.6, 5.77],
      [75.2, 5.04],
      [56.9, 4.24],
      [38.4, 3.41],
      [19.3, 2.56],
      [0, 1.9],
    ],
  },
  {
    id: 'case-ih-maxxum-115',
    make: 'Case IH',
    model: 'Maxxum 115',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2996',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Maxxum%20115%20FT4.pdf',
    },
    rated: [
      [106.7, 6.18],
      [91.1, 5.44],
      [68.9, 4.51],
      [46.8, 3.56],
      [23.5, 2.63],
      [0, 1.87],
    ],
  },
  {
    id: 'case-ih-maxxum-145',
    make: 'Case IH',
    model: 'Maxxum 145',
    sisters: ['New Holland T6.175'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2967',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Maxxum%20145%20CVT.pdf',
    },
    rated: [
      [121.9, 7.46],
      [105.3, 6.67],
      [79.8, 5.47],
      [53.6, 4.4],
      [27.2, 3.24],
      [0, 2.32],
    ],
  },
  {
    id: 'case-ih-maxxum-150',
    make: 'Case IH',
    model: 'Maxxum 150',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2974',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Case%20IH%20Maxxum%20150.pdf',
    },
    rated: [
      [126.2, 7.2],
      [108.0, 6.39],
      [81.9, 5.27],
      [55.1, 4.16],
      [27.8, 3.06],
      [0, 2.06],
    ],
  },
  {
    id: 'case-ih-puma-165',
    make: 'Case IH',
    model: 'Puma 165',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2971',
      year: 2015,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Case%20IH%20Puma%20165%20FT4-1.pdf',
    },
    note: 'The data on this summary was obtained from OECD report 2963 conducted on the New Holland T7.210 AC Diesel.',
    rated: [
      [140.7, 8.38],
      [121.5, 7.38],
      [91.9, 6.13],
      [62.0, 4.89],
      [31.2, 3.62],
      [0, 2.4],
    ],
  },
  {
    id: 'massey-ferguson-4245',
    make: 'Massey Ferguson',
    model: '4245',
    sisters: ['4243', '4345'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '1802',
      year: 1998,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/Massey%20Ferguson%204345.pdf',
    },
    rated: [
      [73.1, 5.07],
      [63.6, 4.7],
      [48.3, 4.01],
      [32.5, 3.38],
      [16.4, 2.63],
      [0, 1.77],
    ],
  },
  {
    id: 'massey-ferguson-5435',
    make: 'Massey Ferguson',
    model: '5435',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2274 & 2275',
      year: 2005,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/MF5435.pdf',
    },
    rated: [
      [61.0, 4.02],
      [53.3, 3.7],
      [40.6, 3.18],
      [27.4, 2.71],
      [13.8, 2.12],
      [0, 1.59],
    ],
  },
  {
    id: 'massey-ferguson-5455',
    make: 'Massey Ferguson',
    model: '5455',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2288 & 2289',
      year: 2004,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/MF5455.pdf',
    },
    rated: [
      [80.2, 5.22],
      [70.4, 4.87],
      [52.6, 4.25],
      [34.9, 3.28],
      [17.4, 2.5],
      [0, 1.59],
    ],
  },
  {
    id: 'massey-ferguson-5470-dyna-4',
    make: 'Massey Ferguson',
    model: '5470 Dyna 4',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2358 & 2359',
      year: 2006,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/mf5470.pdf',
    },
    rated: [
      [108.0, 6.25],
      [92.9, 5.57],
      [71.6, 4.69],
      [47.9, 3.49],
      [24.5, 2.55],
      [0, 1.74],
    ],
  },
  {
    id: 'massey-ferguson-6465',
    make: 'Massey Ferguson',
    model: '6465',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2152 & 2153',
      year: 2004,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/MF6465.pdf',
    },
    rated: [
      [96.7, 6.71],
      [83.1, 5.86],
      [62.6, 4.92],
      [41.8, 3.97],
      [21.1, 3.05],
      [0, 2.18],
    ],
  },
  {
    id: 'massey-ferguson-6480',
    make: 'Massey Ferguson',
    model: '6480',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2222 & 2223',
      year: 2004,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/MF6480.pdf',
    },
    rated: [
      [115.7, 8.0],
      [99.5, 7.19],
      [74.2, 5.88],
      [50.2, 4.73],
      [26.4, 3.5],
      [0, 2.33],
    ],
  },
  {
    id: 'massey-ferguson-6614-dyna-vt',
    make: 'Massey Ferguson',
    model: '6614 Dyna VT',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2793',
      year: 2013,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Massey%20Ferguson%206614%20Dyna%20VT.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the Massey Ferguson 6616 with the Massey Ferguson 6614 module.',
    rated: [
      [110.0, 6.79],
      [94.4, 5.97],
      [71.2, 4.81],
      [47.8, 3.69],
      [23.9, 2.61],
      [0, 1.74],
    ],
  },
  {
    id: 'massey-ferguson-6616-dyna-vt',
    make: 'Massey Ferguson',
    model: '6616 Dyna VT',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2792',
      year: 2013,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Massey%20Ferguson%206616%20Dyna%20VT.pdf',
    },
    rated: [
      [127.5, 7.55],
      [109.3, 6.83],
      [82.5, 5.53],
      [55.1, 4.17],
      [27.8, 2.96],
      [0, 1.79],
    ],
  },
  {
    id: 'massey-ferguson-6715s-dyna-vt',
    make: 'Massey Ferguson',
    model: '6715S Dyna VT',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3034',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Massey%20Ferguson%206715S%20Dyna%20VT.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the Massey Ferguson 6716S Dyna VT with the Massey Ferguson 6715S Dyna VT module.',
    rated: [
      [130.7, 8.03],
      [111.8, 7.11],
      [84.5, 5.7],
      [56.5, 4.31],
      [28.3, 2.96],
      [0, 1.82],
    ],
  },
  {
    id: 'massey-ferguson-6714s-dyna-vt',
    make: 'Massey Ferguson',
    model: '6714S Dyna VT',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '3033',
      year: 2016,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/Massey%20Ferguson%206714S%20Dyna%20VT.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the Massey Ferguson 6716S Dyna VT with the Massey Ferguson 6714S Dyna VT module.',
    rated: [
      [126.2, 7.67],
      [108.0, 6.77],
      [81.3, 5.43],
      [54.4, 4.13],
      [27.4, 2.86],
      [0, 1.88],
    ],
  },
  {
    id: 'fendt-410-vario',
    make: 'Fendt',
    model: '410 Vario',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2069',
      year: 2002,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/AGCO/Fendt%20410.pdf',
    },
    note: 'The performance figures on this report are the result of adjusting the Fendt 411 fuel injection system to the 410 specifications.',
    rated: [
      [85.4, 5.07],
      [74.4, 4.59],
      [56.3, 3.75],
      [37.8, 2.97],
      [19.2, 2.13],
      [0, 1.38],
    ],
  },
  {
    id: 'fendt-412-vario',
    make: 'Fendt',
    model: '412 Vario',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2071',
      year: 2003,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/AGCO/Fendt%20412.pdf',
    },
    rated: [
      [107.3, 6.3],
      [94.3, 5.67],
      [71.2, 4.59],
      [48.0, 3.49],
      [24.4, 2.43],
      [0, 1.39],
    ],
  },
  {
    id: 'fendt-712-vario',
    make: 'Fendt',
    model: '712 Vario',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2138',
      year: 2003,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/AGCO/Fendt712.pdf',
    },
    note: 'The performance figures on this report are the result of replacing the electronic engine control module of the Fendt 716 with the 712 module.',
    rated: [
      [110.0, 6.95],
      [94.7, 6.28],
      [71.7, 5.19],
      [48.3, 4.02],
      [24.4, 2.85],
      [0, 1.85],
    ],
  },
  {
    id: 'fendt-716-vario',
    make: 'Fendt',
    model: '716 Vario',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2136',
      year: 2003,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/AGCO/Fendt716.pdf',
    },
    rated: [
      [141.5, 8.84],
      [121.9, 7.81],
      [92.2, 6.29],
      [62.1, 4.63],
      [31.2, 3.2],
      [0, 1.86],
    ],
  },
  {
    id: 'mccormick-mtx-110',
    make: 'McCormick',
    model: 'MTX 110',
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '2097',
      year: 2002,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu:80/McCormick/MTX110.pdf',
    },
    rated: [
      [101.8, 6.77],
      [89.0, 6.35],
      [67.6, 5.53],
      [45.7, 4.41],
      [22.7, 3.24],
      [0, 2.11],
    ],
  },
  {
    id: 'zetor-10641',
    make: 'Zetor',
    model: '10641',
    sisters: ['10741'],
    units: 'hp_gal',
    test: {
      lab: 'OECD',
      no: '1774',
      year: 1998,
      url: 'https://web.archive.org/web/2024id_/http://tractortestlab.unl.edu/documents/Zetor10641.pdf',
    },
    rated: [
      [90.3, 5.95],
      [78.3, 5.45],
      [59.4, 4.62],
      [40.2, 3.83],
      [20.4, 2.99],
      [0, 2.14],
    ],
  },
  {
    id: 'john-deere-5125r',
    make: 'John Deere',
    model: '5125R',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2197',
      year: 2018,
      url: 'https://web.archive.org/web/2024id_/https://tractortestlab.unl.edu/John%20Deere%205125R%20OC.pdf',
    },
    rated: [
      [112.32, 6.52],
      [98.25, 5.98],
      [74.22, 4.87],
      [49.88, 3.81],
      [25.08, 2.79],
      [0.72, 1.91],
    ],
    economy: {
      rpm: 1645,
      pto: '540E',
      points: [
        [116.48, 6.06],
        [87.26, 4.6],
        [58.28, 3.25],
        [29.14, 2.01],
        [0.64, 1.1],
      ],
    },
  },
  {
    id: 'claas-arion-630',
    make: 'Claas',
    model: 'Arion 630',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2304',
      year: 2026,
      url: 'https://web.archive.org/web/20261128155228id_/https://digitalcommons.unl.edu/cgi/viewcontent.cgi?article=4487&context=tractormuseumlit',
    },
    // Doubt: Engine spec block says 'Rated engine speed 2100' but the rated-speed PTO points were run at ~2200 rpm; values copied as printed.
    rated: [
      [143.8, 9.02],
      [123.0, 8.2],
      [92.7, 6.72],
      [61.93, 5.44],
      [31.12, 4.1],
      [1.27, 2.74],
    ],
  },
  {
    id: 'claas-arion-660',
    make: 'Claas',
    model: 'Arion 660',
    units: 'hp_gal',
    test: {
      lab: 'Nebraska',
      no: '2305',
      year: 2026,
      url: 'https://web.archive.org/web/20261128155237id_/https://digitalcommons.unl.edu/cgi/viewcontent.cgi?article=4488&context=tractormuseumlit',
    },
    // Doubt: Engine spec block says 'Rated engine speed 2100' but the rated-speed PTO points were run at ~2200 rpm; values copied as printed.
    rated: [
      [146.2, 9.05],
      [125.11, 8.08],
      [94.18, 6.7],
      [63.0, 5.34],
      [31.71, 4.02],
      [1.0, 2.89],
    ],
  },
];

const BY_ID = new Map(TRACTORS.map((t) => [t.id, t]));
export const tractorById = (id: string | null | undefined) => (id ? BY_ID.get(id) : undefined);

export const MAKES = [...new Set(TRACTORS.map((t) => t.make))].sort();
