/**
 * Figures for /info/cost-of-production, read on 2026-11-29. Every default
 * carries the source it came from (SOURCES below); nothing is from memory.
 * Where no published figure was found the field is left out and the page
 * asks for the user's own.
 *
 * Copyright: NAAC, SAC and AHDB figures are a handful of headline numbers
 * cited with their source, not a reproduction of their tables.
 *
 * Refresh yearly: NAAC publishes in May, the SAC handbook in the autumn,
 * RB209 in March, Defra's harvest figures in October.
 */

export type SourceId =
  | 'naac'
  | 'sac'
  | 'sacArable'
  | 'asabe'
  | 'grisso'
  | 'teagasc'
  | 'ahdbFuel'
  | 'nlw'
  | 'rb209s3'
  | 'rb209s4'
  | 'defra'
  | 'ahdbGm'
  | 'ahdbFert'
  | 'ahdbHayStraw'
  | 'ahdbBale'
  | 'teagascBale'
  | 'teagascFodder'
  | 'scotHay'
  | 'ahdbGrazing'
  | 'ahdbReseed'
  | 'moleWrap';

export const SOURCES: Record<SourceId, { title: string; url: string }> = {
  naac: {
    title: 'NAAC Contracting Prices Survey 2026, as published by Farmers Weekly, May 2026 (assumes red diesel at 70p a litre)',
    url: 'https://www.fwi.co.uk/machinery/naac-contractor-price-guide-2026-27',
  },
  sac: {
    title: 'SAC Farm Management Handbook, Labour and Machinery, October 2024 (Table 2, fuel consumption)',
    url: 'https://www.fas.scot/downloads/fmh-october-2024-labour-and-machinery/',
  },
  sacArable: {
    title: 'SAC Farm Management Handbook, Arable, February 2026 update (2026 harvest budgets, Scottish prices)',
    url: 'https://www.fas.scot/downloads/fmh-february-2026-update-arable/',
  },
  asabe: {
    title: 'ASAE D497.5, Agricultural Machinery Management Data, 2006 (Tables 3 and 4)',
    url: 'https://elibrary.asabe.org/',
  },
  grisso: {
    title: 'Grisso, Predicting Tractor Diesel Fuel Consumption, Virginia Cooperative Extension 442-073, 2020 (from ASABE D497.7)',
    url: 'https://vtechworks.lib.vt.edu/bitstreams/a315bc0d-deb2-46c0-98b3-8bc555861211/download',
  },
  teagasc: {
    title: 'Forristal, Teagasc TResearch vol. 3 no. 3, 2008 (fuel use by operation from Irish farm surveys)',
    url: 'https://teagasc.ie/wp-content/uploads/media/website/publications/2010/GreenhouseGasTResearchSummer.pdf',
  },
  ahdbFuel: { title: 'AHDB fuel prices, red diesel, October 2026 (updated 11 November 2026)', url: 'https://ahdb.org.uk/fuel-prices' },
  nlw: { title: 'National Living Wage from 1 April 2026, age 21 and over', url: 'https://www.gov.uk/national-minimum-wage-rates' },
  rb209s3: {
    title: 'AHDB Nutrient Management Guide (RB209) Section 3, Grass and forage crops, March 2026',
    url: 'https://ahdb.org.uk/rb209',
  },
  rb209s4: { title: 'AHDB Nutrient Management Guide (RB209) Section 4, Arable crops, March 2026', url: 'https://ahdb.org.uk/rb209' },
  defra: {
    title: 'Defra, Cereal and oilseed production in the United Kingdom 2025 (UK average yields)',
    url: 'https://www.gov.uk/government/statistics/cereal-and-oilseed-rape-production/cereal-and-oilseed-production-in-the-united-kingdom-2025',
  },
  ahdbGm: {
    title: 'AHDB, Will wheat still lead for harvest 2027 gross margins?, 9 June 2026 (Table 1 prices)',
    url: 'https://ahdb.org.uk/news/analyst-insight-will-wheat-still-lead-for-harvest-2027-gross-margins',
  },
  ahdbFert: { title: 'AHDB GB fertiliser prices, week ending 20 November 2026 (ex VAT)', url: 'https://ahdb.org.uk/GB-fertiliser-prices' },
  ahdbHayStraw: {
    title: 'AHDB hay and straw prices (British Hay & Straw Merchants Association), 29 November 2026, ex-farm',
    url: 'https://ahdb.org.uk/dairy/hay-and-straw-prices',
  },
  ahdbBale: {
    title: 'AHDB, Outwintering livestock: implementation (4 ft round hay bale 400 to 450 kg)',
    url: 'https://ahdb.org.uk/knowledge-library/outwintering-livestock-implementation',
  },
  teagascBale: { title: 'Teagasc, Bale size (straw bale weights)', url: 'https://teagasc.ie/wp-content/uploads/2025/05/Bale_size.pdf' },
  teagascFodder: {
    title: 'Teagasc, Assessing and managing fodder stocks (round silage bale 800 to 900 kg)',
    url: 'https://teagasc.ie/wp-content/uploads/2025/05/Assessing-and-managing-fodder-stocks-on-dairy-farms.pdf',
  },
  scotHay: {
    title: 'Scottish Government, December agricultural survey 2017 (hay six to seven tonnes a hectare over ten years)',
    url: 'https://www.gov.scot/publications/results-2017-december-agricultural-survey/pages/4/',
  },
  ahdbGrazing: {
    title: 'AHDB, Planning grazing strategies for Better Returns, 2018 (Table 5)',
    url: 'https://media.ahdb.org.uk/media/Default/Imported%20Publication%20Docs/Planning-grazing-strategies-for-better-returns.pdf',
  },
  ahdbReseed: {
    title: 'AHDB, Reseeding guide, 2019 (seed rates; benefits last five to ten years)',
    url: 'https://projectblue.blob.core.windows.net/media/Default/Beef%20/Reseeding%20guide_190701_WEB.pdf',
  },
  moleWrap: {
    title: 'Mole Valley Farmers, Total Crop Performance guide (bales per reel of wrap)',
    url: 'https://mcs-img-store.s3.eu-west-2.amazonaws.com/images/advice-and-guides/SR15585+Total+Crop+Performance+A5+Guide+v8+LOW+RES.pdf',
  },
};

export type Sourced<T> = { value: T; source: SourceId };

// ---------------------------------------------------------------------------
// Running costs

/** Red diesel, £ a litre. */
export const FUEL_PRICE: Sourced<number> = { value: 1.204, source: 'ahdbFuel' };
/** The red diesel price NAAC's 2026 rates assume, £ a litre. */
export const NAAC_FUEL_BASIS = 0.7;
/** Labour, £ an hour (the legal minimum; add employer's costs if you pay them). */
export const LABOUR_RATE: Sourced<number> = { value: 12.71, source: 'nlw' };
/** NAAC: tractor 100-150 hp with driver, and labour only, £ an hour. */
export const TRACTOR_HIRE_PER_HOUR: Sourced<number> = { value: 51.98, source: 'naac' };
export const LABOUR_ONLY_PER_HOUR: Sourced<number> = { value: 21.07, source: 'naac' };

// ---------------------------------------------------------------------------
// Machinery classes (ASAE D497.5)

export type RvClass =
  | 'tractorSmall'
  | 'tractorMedium'
  | 'tractorLarge'
  | 'combine'
  | 'mower'
  | 'baler'
  | 'harvest'
  | 'plough'
  | 'tillage'
  | 'drill'
  | 'misc';

/** Remaining-value coefficients, Table 4: value % = 100 x (c1 - c2 x years^0.5 - c3 x hours-a-year^0.5)^2. */
export const RV: Record<RvClass, { label: string; c1: number; c2: number; c3: number }> = {
  tractorSmall: { label: 'Tractor under 80 hp', c1: 0.981, c2: 0.093, c3: 0.0058 },
  tractorMedium: { label: 'Tractor 80 to 150 hp', c1: 0.942, c2: 0.1, c3: 0.0008 },
  tractorLarge: { label: 'Tractor over 150 hp', c1: 0.976, c2: 0.119, c3: 0.0019 },
  combine: { label: 'Combines', c1: 1.132, c2: 0.165, c3: 0.0079 },
  mower: { label: 'Mowers', c1: 0.756, c2: 0.067, c3: 0 },
  baler: { label: 'Balers', c1: 0.852, c2: 0.101, c3: 0 },
  harvest: { label: 'Other harvest equipment', c1: 0.791, c2: 0.091, c3: 0 },
  plough: { label: 'Ploughs', c1: 0.738, c2: 0.051, c3: 0 },
  tillage: { label: 'Discs and other tillage', c1: 0.891, c2: 0.11, c3: 0 },
  drill: { label: 'Drills', c1: 0.883, c2: 0.078, c3: 0 },
  misc: { label: 'Sprayers, spreaders and the rest', c1: 0.943, c2: 0.111, c3: 0 },
};

export type Machine = {
  label: string;
  /** Field efficiency %, [low, typical, high]. */
  fe?: [number, number, number];
  /** Speed km/h, [low, typical, high]. */
  speed?: [number, number, number];
  /** Hours it lasts. */
  lifeH: number;
  /** Accumulated repairs = price x rf1 x (hours/1000)^rf2. */
  rf1: number;
  rf2: number;
  rv: RvClass;
};

/** Table 3. Machines the standard does not list (power harrow, tedder, wrapper...) are left out. */
export const MACHINES = {
  tractor2wd: { label: 'Tractor, two-wheel drive', lifeH: 12000, rf1: 0.007, rf2: 2.0, rv: 'tractorMedium' },
  tractor4wd: { label: 'Tractor, four-wheel drive', lifeH: 16000, rf1: 0.003, rf2: 2.0, rv: 'tractorMedium' },
  plough: { label: 'Mouldboard plough', fe: [70, 85, 90], speed: [5, 7, 10], lifeH: 2000, rf1: 0.29, rf2: 1.8, rv: 'plough' },
  disc: { label: 'Disc harrow', fe: [70, 80, 90], speed: [6.5, 10, 11], lifeH: 2000, rf1: 0.18, rf2: 1.7, rv: 'tillage' },
  chisel: { label: 'Chisel plough', fe: [70, 85, 90], speed: [6.5, 8, 10.5], lifeH: 2000, rf1: 0.28, rf2: 1.4, rv: 'tillage' },
  cultivator: { label: 'Field cultivator', fe: [70, 85, 90], speed: [8, 11, 13], lifeH: 2000, rf1: 0.27, rf2: 1.4, rv: 'tillage' },
  harrow: { label: 'Spring-tine harrow', fe: [70, 85, 90], speed: [8, 11, 13], lifeH: 2000, rf1: 0.27, rf2: 1.4, rv: 'tillage' },
  roller: { label: 'Roller', fe: [70, 85, 90], speed: [7, 10, 12], lifeH: 2000, rf1: 0.16, rf2: 1.3, rv: 'tillage' },
  rotaryTiller: { label: 'Rotary cultivator', fe: [70, 85, 90], speed: [2, 5, 7], lifeH: 1500, rf1: 0.36, rf2: 2.0, rv: 'tillage' },
  drill: { label: 'Grain drill', fe: [55, 70, 80], speed: [6.5, 8, 11], lifeH: 1500, rf1: 0.32, rf2: 2.1, rv: 'drill' },
  combine: { label: 'Combine, self-propelled', fe: [65, 70, 80], speed: [3, 5, 6.5], lifeH: 3000, rf1: 0.04, rf2: 2.1, rv: 'combine' },
  mower: { label: 'Rotary mower', fe: [75, 80, 90], speed: [8, 11, 19], lifeH: 2000, rf1: 0.44, rf2: 2.0, rv: 'mower' },
  mowerConditioner: { label: 'Mower-conditioner', fe: [75, 80, 90], speed: [8, 11, 19], lifeH: 2500, rf1: 0.16, rf2: 2.0, rv: 'mower' },
  rake: { label: 'Rake', fe: [70, 80, 90], speed: [6.5, 10, 13], lifeH: 2500, rf1: 0.17, rf2: 1.4, rv: 'harvest' },
  smallBaler: { label: 'Small square baler', fe: [60, 75, 85], speed: [4, 6.5, 10], lifeH: 2000, rf1: 0.23, rf2: 1.8, rv: 'baler' },
  bigSquareBaler: { label: 'Big square baler', fe: [70, 80, 90], speed: [6.5, 8, 13], lifeH: 3000, rf1: 0.1, rf2: 1.8, rv: 'baler' },
  roundBaler: { label: 'Round baler', fe: [55, 65, 75], speed: [5, 8, 13], lifeH: 1500, rf1: 0.43, rf2: 1.8, rv: 'baler' },
  forageHarvester: { label: 'Forage harvester, self-propelled', fe: [60, 70, 85], speed: [2.5, 5.5, 10], lifeH: 4000, rf1: 0.03, rf2: 2.0, rv: 'harvest' },
  spreader: { label: 'Fertiliser spreader', fe: [60, 70, 80], speed: [8, 11, 16], lifeH: 1200, rf1: 0.63, rf2: 1.3, rv: 'misc' },
  sprayer: { label: 'Boom sprayer', fe: [50, 65, 80], speed: [5, 10.5, 11.5], lifeH: 1500, rf1: 0.41, rf2: 1.3, rv: 'misc' },
  trailer: { label: 'Trailer', lifeH: 3000, rf1: 0.19, rf2: 1.3, rv: 'misc' },
} satisfies Record<string, Machine>;

export type MachineId = keyof typeof MACHINES;

/** Tractor size class for the resale curve, from PTO-ish horsepower. */
export const tractorRvClass = (hp: number): RvClass => (hp < 80 ? 'tractorSmall' : hp <= 150 ? 'tractorMedium' : 'tractorLarge');

/** Load on the tractor for the D497.7 fuel sum: share of rated PTO power the job uses. */
export const LOADS = [
  { id: 'light', label: 'Light (rolling, spreading, raking)', x: 0.4 },
  { id: 'medium', label: 'Medium (drilling, mowing, baling)', x: 0.6 },
  { id: 'heavy', label: 'Heavy (ploughing, power harrowing)', x: 0.85 },
] as const;

// ---------------------------------------------------------------------------
// Operations

export type ChargeUnit = 'ha' | 'bale' | 't' | 'hour';

export type Operation = {
  id: string;
  label: string;
  group: 'Cultivation' | 'Drilling and rolling' | 'Crop care' | 'Grass and forage' | 'Harvest' | 'Paddocks';
  machine?: MachineId;
  /** Litres a hectare of diesel. */
  fuelLHa?: Sourced<number>;
  /** Hectares an hour for the machine the fuel figure was measured on. */
  haPerHour?: Sourced<number>;
  /** Working width the work rate assumes, m (SAC's machine), for the own-kit form to start from. */
  widthM?: number;
  load: (typeof LOADS)[number]['id'];
  /** What a contractor charges. */
  contractor?: Sourced<{ price: number; per: ChargeUnit }>;
};

const naac = (price: number, per: ChargeUnit = 'ha'): Sourced<{ price: number; per: ChargeUnit }> => ({ value: { price, per }, source: 'naac' });
const sac = (lHa: number, hHa: number) => ({
  fuelLHa: { value: lHa, source: 'sac' as const },
  haPerHour: { value: Math.round((1 / hHa) * 100) / 100, source: 'sac' as const },
});

export const OPERATIONS: Operation[] = [
  { id: 'plough', label: 'Ploughing', group: 'Cultivation', machine: 'plough', load: 'heavy', ...sac(29.75, 1.11), contractor: naac(80.02) },
  { id: 'subsoil', label: 'Subsoiling', group: 'Cultivation', machine: 'chisel', load: 'heavy', ...sac(21.0, 1.11) },
  { id: 'heavyCult', label: 'Heavy cultivation', group: 'Cultivation', machine: 'cultivator', load: 'heavy', ...sac(19.13, 0.71) },
  { id: 'lightCult', label: 'Light cultivation', group: 'Cultivation', machine: 'harrow', load: 'light', ...sac(4.02, 0.47) },
  { id: 'powerHarrow', label: 'Power harrowing', group: 'Cultivation', load: 'heavy', ...sac(26.78, 1.0), contractor: naac(71.41) },
  { id: 'drill', label: 'Drilling', group: 'Drilling and rolling', machine: 'drill', load: 'medium', ...sac(9.95, 0.53), widthM: 3, contractor: naac(67.11) },
  {
    id: 'comboDrill',
    label: 'Power harrow and drill in one pass',
    group: 'Drilling and rolling',
    load: 'heavy',
    fuelLHa: { value: 13.56, source: 'teagasc' },
    contractor: naac(86.13),
  },
  { id: 'directDrill', label: 'Direct drilling', group: 'Drilling and rolling', machine: 'drill', load: 'medium', fuelLHa: { value: 6.89, source: 'teagasc' } },
  { id: 'roll', label: 'Rolling', group: 'Drilling and rolling', machine: 'roller', load: 'light', ...sac(2.88, 0.33), widthM: 7.3, contractor: naac(35.19) },
  { id: 'grassSeed', label: 'Broadcasting grass seed', group: 'Drilling and rolling', load: 'light', contractor: naac(35.93) },
  { id: 'fert', label: 'Spreading fertiliser', group: 'Crop care', machine: 'spreader', load: 'light', ...sac(1.57, 0.18), contractor: naac(16.25) },
  { id: 'lime', label: 'Spreading lime', group: 'Crop care', load: 'light', contractor: naac(7.47, 't') },
  { id: 'sprayArable', label: 'Spraying, arable', group: 'Crop care', machine: 'sprayer', load: 'light', ...sac(1.96, 0.18), widthM: 24, contractor: naac(16.97) },
  { id: 'sprayGrass', label: 'Spraying, grassland', group: 'Crop care', machine: 'sprayer', load: 'light', ...sac(1.96, 0.18), widthM: 24, contractor: naac(25.79) },
  { id: 'mow', label: 'Mowing', group: 'Grass and forage', machine: 'mowerConditioner', load: 'medium', ...sac(9.01, 0.49), widthM: 3, contractor: naac(38.14) },
  { id: 'ted', label: 'Tedding', group: 'Grass and forage', load: 'light', contractor: naac(23.89) },
  { id: 'rake', label: 'Raking', group: 'Grass and forage', machine: 'rake', load: 'light', contractor: naac(24.45) },
  { id: 'baleSmall', label: 'Baling, small bales', group: 'Grass and forage', machine: 'smallBaler', load: 'medium', contractor: naac(1.18, 'bale') },
  {
    id: 'baleRound',
    label: 'Baling, 1.2 m round bales',
    group: 'Grass and forage',
    machine: 'roundBaler',
    load: 'medium',
    ...sac(13.39, 0.5),
    contractor: naac(4.27, 'bale'),
  },
  { id: 'baleSquare', label: 'Baling, 120 x 90 big square bales', group: 'Grass and forage', machine: 'bigSquareBaler', load: 'medium', contractor: naac(7.52, 'bale') },
  { id: 'wrap', label: 'Wrapping, six layers', group: 'Grass and forage', load: 'light', contractor: naac(7.33, 'bale') },
  { id: 'chase', label: 'Bale chasing', group: 'Grass and forage', load: 'light', contractor: naac(3.56, 'bale') },
  { id: 'forage', label: 'Forage harvesting', group: 'Grass and forage', machine: 'forageHarvester', load: 'heavy', ...sac(24.48, 0.4), contractor: naac(84.16) },
  {
    id: 'silageService',
    label: 'Silage, complete service (mow, rake, harvest, cart, clamp)',
    group: 'Grass and forage',
    load: 'heavy',
    contractor: naac(197.64),
  },
  { id: 'combine', label: 'Combining', group: 'Harvest', machine: 'combine', load: 'heavy', ...sac(11.63, 0.31), contractor: naac(122.25) },
  { id: 'cart', label: 'Carting with a trailer', group: 'Harvest', machine: 'trailer', load: 'medium', ...sac(6.48, 0.4) },
  { id: 'top', label: 'Topping', group: 'Paddocks', machine: 'mower', load: 'medium', contractor: naac(48.14) },
  { id: 'flail', label: 'Flail mowing', group: 'Paddocks', load: 'medium', contractor: naac(52.65) },
  { id: 'chainHarrow', label: 'Chain harrowing', group: 'Paddocks', machine: 'harrow', load: 'light', contractor: naac(34.06) },
];

export const operationById = (id: string) => OPERATIONS.find((o) => o.id === id);

// ---------------------------------------------------------------------------
// Inputs

/** Fertiliser products, £ a tonne. */
export const FERTILISERS = {
  an: { label: 'Ammonium nitrate 34.5% N', n: 34.5, p: 0, k: 0, price: 490 },
  urea: { label: 'Urea 46% N', n: 46, p: 0, k: 0, price: 484 },
  tsp: { label: 'Triple superphosphate 46% P₂O₅', n: 0, p: 46, k: 0, price: 641 },
  mop: { label: 'Muriate of potash 60% K₂O', n: 0, p: 0, k: 60, price: 366 },
} as const;
export const FERTILISER_SOURCE: SourceId = 'ahdbFert';

/** Bale weights, kg fresh. Small hay and haylage bales: no published figure found, so the user's own. */
export const BALES = {
  roundHay: { label: '4 ft round hay bale', kg: 425, note: '400 to 450 kg', source: 'ahdbBale' as SourceId },
  roundSilage: { label: 'Round silage bale', kg: 850, note: '800 to 900 kg', source: 'teagascFodder' as SourceId },
  squareStraw: { label: '8 x 4 x 3 ft straw bale', kg: 400, note: '', source: 'teagascBale' as SourceId },
};

/** Six-layer wrap on 1.2 m round bales: 21 bales to a 750 mm x 1,500 m reel. */
export const BALES_PER_WRAP_REEL_SIX: Sourced<number> = { value: 21, source: 'moleWrap' };

// ---------------------------------------------------------------------------
// Crop templates

export type CropUnit = 't' | 't DM' | 'bale' | 'none';

/**
 * A crop's starting point. Spray passes follow the SAC handbook's programme
 * for the crop (herbicides plus fungicides, e.g. wheat: two herbicides and
 * four fungicides); fertiliser passes and the cultivations are a plough-based
 * example to edit. Everything is changeable on the page.
 */
export type CropTemplate = {
  id: string;
  label: string;
  group: 'Grass and forage' | 'Arable';
  unit: CropUnit;
  /** Main product a hectare. */
  yieldPerHa?: Sourced<number>;
  /** £ per unit of the main product. */
  price?: Sourced<number>;
  seed?: { kgHa: number; pricePerT: number; source: SourceId; /** Spread over a ley's life, years. */ years?: number };
  /** Nutrients to put on, kg/ha of N, P₂O₅ and K₂O for the season. */
  nutrients?: { n: number; p: number; k: number; source: SourceId; note: string };
  /** The season's spray programme in one figure, £/ha. */
  spraysPerHa?: Sourced<number>;
  /** Grain drying, £/ha. */
  dryingPerHa?: Sourced<number>;
  /** Straw: tonnes per tonne of grain, £ a tonne baled ex-farm. */
  straw?: { ratio: number; pricePerT: number; source: SourceId };
  /** Bale used to count bales from the yield, for per-bale charges. */
  bale?: keyof typeof BALES;
  ops: { op: string; passes: number }[];
  note?: string;
};

export const CROPS: CropTemplate[] = [
  {
    id: 'hayRound',
    label: 'Hay, round bales',
    group: 'Grass and forage',
    unit: 't',
    yieldPerHa: { value: 6, source: 'scotHay' },
    price: { value: 111, source: 'ahdbHayStraw' },
    nutrients: { n: 70, p: 30, k: 65, source: 'rb209s3', note: 'One cut, moderate soil nitrogen; phosphate and potash at index 2 (2+ for potash)' },
    bale: 'roundHay',
    ops: [
      { op: 'fert', passes: 1 },
      { op: 'mow', passes: 1 },
      { op: 'ted', passes: 2 },
      { op: 'rake', passes: 1 },
      { op: 'baleRound', passes: 1 },
      { op: 'chase', passes: 1 },
    ],
  },
  {
    id: 'haySmall',
    label: 'Hay, small bales',
    group: 'Grass and forage',
    unit: 'bale',
    nutrients: { n: 70, p: 30, k: 65, source: 'rb209s3', note: 'One cut, moderate soil nitrogen; phosphate and potash at index 2 (2+ for potash)' },
    ops: [
      { op: 'fert', passes: 1 },
      { op: 'mow', passes: 1 },
      { op: 'ted', passes: 2 },
      { op: 'rake', passes: 1 },
      { op: 'baleSmall', passes: 1 },
    ],
    note: 'No published weight for a small bale was found, so put in your own bales a hectare and price a bale.',
  },
  {
    id: 'silageBale',
    label: 'Baled silage or haylage',
    group: 'Grass and forage',
    unit: 'bale',
    nutrients: { n: 100, p: 40, k: 60, source: 'rb209s3', note: 'First cut at 9 to 12 t DM/ha a year; phosphate and potash at index 2 (2+ for potash)' },
    ops: [
      { op: 'fert', passes: 1 },
      { op: 'mow', passes: 1 },
      { op: 'rake', passes: 1 },
      { op: 'baleRound', passes: 1 },
      { op: 'wrap', passes: 1 },
      { op: 'chase', passes: 1 },
    ],
    note: 'Bale counts vary with the dry matter: put in your own bales a hectare.',
  },
  {
    id: 'silageClamp',
    label: 'Clamp silage, first cut',
    group: 'Grass and forage',
    unit: 't',
    yieldPerHa: { value: 23, source: 'rb209s3' },
    nutrients: { n: 100, p: 40, k: 60, source: 'rb209s3', note: 'First cut at 9 to 12 t DM/ha a year; phosphate and potash at index 2 (2+ for potash)' },
    ops: [
      { op: 'fert', passes: 1 },
      { op: 'silageService', passes: 1 },
    ],
    note: 'Tonnes fresh at 25% dry matter. Sheeting, tyres and additive are not counted: add them as your own lines.',
  },
  {
    id: 'grazing',
    label: 'Grazing',
    group: 'Grass and forage',
    unit: 't DM',
    yieldPerHa: { value: 4.3, source: 'ahdbGrazing' },
    nutrients: { n: 80, p: 20, k: 0, source: 'rb209s3', note: '6 to 8 t DM/ha grown; phosphate and potash at index 2' },
    ops: [
      { op: 'fert', passes: 2 },
      { op: 'top', passes: 1 },
      { op: 'chainHarrow', passes: 1 },
    ],
    note: 'Tonnes of dry matter eaten: set stocking grows about 6 t DM/ha and stock eat half of it. Rotational grazing grows more and wastes less.',
  },
  {
    id: 'paddock',
    label: 'Horse paddock upkeep',
    group: 'Grass and forage',
    unit: 'none',
    ops: [
      { op: 'chainHarrow', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'top', passes: 3 },
      { op: 'sprayGrass', passes: 1 },
      { op: 'fert', passes: 1 },
    ],
    note: 'A year’s upkeep, with no crop sold. Add the herbicide and fertiliser you use as your own lines.',
  },
  {
    id: 'reseed',
    label: 'Grass reseed',
    group: 'Grass and forage',
    unit: 'none',
    seed: { kgHa: 35, pricePerT: 0, source: 'ahdbReseed', years: 7 },
    ops: [
      { op: 'sprayGrass', passes: 1 },
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'grassSeed', passes: 1 },
      { op: 'roll', passes: 1 },
    ],
    note: 'Put in your seed price. AHDB puts a new ley’s benefits at five to ten years; the cost is spread over the years you set.',
  },
  {
    id: 'winterWheat',
    label: 'Winter wheat, feed',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 7.2, source: 'defra' },
    price: { value: 196, source: 'ahdbGm' },
    seed: { kgHa: 230, pricePerT: 485, source: 'sacArable' },
    nutrients: { n: 220, p: 55, k: 85, source: 'rb209s4', note: 'Medium soil, SNS index 1; phosphate and potash at index 2 (2- for potash) with the straw taken off' },
    spraysPerHa: { value: 188, source: 'sacArable' },
    dryingPerHa: { value: 94, source: 'sacArable' },
    straw: { ratio: 0.5, pricePerT: 73, source: 'ahdbHayStraw' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 3 },
      { op: 'sprayArable', passes: 6 },
      { op: 'combine', passes: 1 },
    ],
  },
  {
    id: 'winterBarley',
    label: 'Winter barley, feed',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 6.8, source: 'defra' },
    price: { value: 176, source: 'ahdbGm' },
    seed: { kgHa: 220, pricePerT: 470, source: 'sacArable' },
    nutrients: { n: 170, p: 55, k: 70, source: 'rb209s4', note: 'Medium soil, SNS index 1; phosphate and potash at index 2 (2- for potash) with the straw taken off' },
    spraysPerHa: { value: 119, source: 'sacArable' },
    dryingPerHa: { value: 74, source: 'sacArable' },
    straw: { ratio: 0.5, pricePerT: 90, source: 'ahdbHayStraw' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 2 },
      { op: 'sprayArable', passes: 5 },
      { op: 'combine', passes: 1 },
    ],
  },
  {
    id: 'springBarleyFeed',
    label: 'Spring barley, feed',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 5.4, source: 'defra' },
    price: { value: 176, source: 'ahdbGm' },
    seed: { kgHa: 190, pricePerT: 505, source: 'sacArable' },
    nutrients: { n: 140, p: 45, k: 65, source: 'rb209s4', note: 'SNS index 1; phosphate and potash at index 2 (2- for potash) with the straw taken off' },
    spraysPerHa: { value: 66, source: 'sacArable' },
    dryingPerHa: { value: 14, source: 'sacArable' },
    straw: { ratio: 0.5, pricePerT: 90, source: 'ahdbHayStraw' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 2 },
      { op: 'sprayArable', passes: 3 },
      { op: 'combine', passes: 1 },
    ],
  },
  {
    id: 'springBarleyMalting',
    label: 'Spring barley, malting',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 5.4, source: 'defra' },
    price: { value: 194, source: 'ahdbGm' },
    seed: { kgHa: 190, pricePerT: 505, source: 'sacArable' },
    nutrients: { n: 110, p: 45, k: 65, source: 'rb209s4', note: 'SNS index 1, for 1.8% grain nitrogen; phosphate and potash at index 2 (2- for potash) with the straw taken off' },
    spraysPerHa: { value: 66, source: 'sacArable' },
    dryingPerHa: { value: 14, source: 'sacArable' },
    straw: { ratio: 0.5, pricePerT: 90, source: 'ahdbHayStraw' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 2 },
      { op: 'sprayArable', passes: 3 },
      { op: 'combine', passes: 1 },
    ],
  },
  {
    id: 'osr',
    label: 'Winter oilseed rape',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 3.7, source: 'defra' },
    price: { value: 426, source: 'ahdbGm' },
    seed: { kgHa: 4, pricePerT: 15200, source: 'sacArable' },
    nutrients: { n: 220, p: 50, k: 40, source: 'rb209s4', note: '30 kg N in the autumn and 190 in spring (SNS index 1); phosphate and potash at index 2 (2- for potash), straw left' },
    spraysPerHa: { value: 162, source: 'sacArable' },
    dryingPerHa: { value: 18, source: 'sacArable' },
    ops: [
      { op: 'subsoil', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 3 },
      { op: 'sprayArable', passes: 5 },
      { op: 'combine', passes: 1 },
    ],
    note: 'Hybrid seed at 4 kg/ha.',
  },
  {
    id: 'winterOats',
    label: 'Winter oats',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 4.9, source: 'defra' },
    price: { value: 160, source: 'sacArable' },
    seed: { kgHa: 190, pricePerT: 550, source: 'sacArable' },
    nutrients: { n: 120, p: 55, k: 100, source: 'rb209s4', note: '6 t/ha expected, SNS index 1; phosphate and potash at index 2 (2- for potash) with the straw taken off' },
    spraysPerHa: { value: 85, source: 'sacArable' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 2 },
      { op: 'sprayArable', passes: 4 },
      { op: 'combine', passes: 1 },
    ],
    note: 'The yield is Defra’s for all UK oats, winter and spring together.',
  },
  {
    id: 'springBeans',
    label: 'Spring field beans',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 3.6, source: 'ahdbGm' },
    price: { value: 240, source: 'ahdbGm' },
    seed: { kgHa: 250, pricePerT: 590, source: 'sacArable' },
    nutrients: { n: 0, p: 40, k: 40, source: 'rb209s4', note: 'Beans need no nitrogen; phosphate and potash at index 2 (2- for potash)' },
    spraysPerHa: { value: 154, source: 'sacArable' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'roll', passes: 1 },
      { op: 'fert', passes: 1 },
      { op: 'sprayArable', passes: 4 },
      { op: 'combine', passes: 1 },
    ],
  },
  {
    id: 'maize',
    label: 'Forage maize',
    group: 'Arable',
    unit: 't',
    yieldPerHa: { value: 40, source: 'rb209s3' },
    nutrients: { n: 100, p: 55, k: 145, source: 'rb209s3', note: 'SNS index 1; phosphate and potash at index 2 (2+ for potash), for 40 t/ha fresh' },
    ops: [
      { op: 'plough', passes: 1 },
      { op: 'powerHarrow', passes: 1 },
      { op: 'drill', passes: 1 },
      { op: 'fert', passes: 1 },
      { op: 'sprayArable', passes: 2 },
      { op: 'forage', passes: 1 },
    ],
    note: 'Tonnes fresh. No published seed, spray or price figures were found: put in your own. Drilling is costed at the cereal drill rate.',
  },
];

export const cropById = (id: string) => CROPS.find((c) => c.id === id);
