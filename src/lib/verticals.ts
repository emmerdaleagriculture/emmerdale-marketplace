import { getCounties } from '@/lib/reference';

/**
 * Config for the customer-facing marketplace verticals (hay, tractor hire).
 * Drives both the top-level pages and the per-county landing pages, so a new
 * vertical or new copy lives in one place.
 */
export type VerticalKey = 'hay-bales' | 'tractor-hire';

/**
 * Path segments that have per-county pages beneath them. Paddock maintenance
 * has county pages too, but it isn't an EnquiryForm vertical — it feeds the
 * /start flow — so it lives outside VerticalKey.
 */
export type CountyPageBase = VerticalKey | 'paddock-maintenance';

export type VerticalConfig = {
  /** services.id the page is about — its index gate and "N contractors" line
   *  count only contractors who offer this (county_service_coverage). */
  serviceId: number;
  slug: VerticalKey;
  category: 'hay' | 'tractor-hire';
  eyebrow: string;
  /** Breadcrumb label for the top-level page (the eyebrow is too decorative). */
  crumbLabel: string;
  /** metadata (the layout appends " | Emmerdale Agriculture") */
  metaTitle: (county: string) => string;
  metaDescription: (county: string) => string;
  /** hero heading, split so the last phrase can be italicised */
  h1Main: (county: string) => string;
  h1Em: string;
  intro: (county: string) => string;
  /** Service structured data */
  serviceName: string;
  serviceType: string[];
  serviceDescription: (county: string) => string;
  /** enquiry form labels */
  detailsLabel: string;
  detailsPlaceholder: string;
  submitLabel: string;
  faqs: (county: string) => { q: string; a: string }[];
};

export const VERTICALS: Record<VerticalKey, VerticalConfig> = {
  'hay-bales': {
    slug: 'hay-bales',
    serviceId: 16,
    category: 'hay',
    eyebrow: 'Hay · Straw · Haylage',
    crumbLabel: 'Hay, straw & haylage',
    // Short enough to survive the brand suffix on long county names.
    metaTitle: (c) => `Hay, Straw & Haylage in ${c}`,
    metaDescription: (c) =>
      `Hay, straw or haylage in ${c}: tell us what you need and we’ll match you with a supplier near you. Any bale size, delivered or collected.`,
    h1Main: (c) => `Hay, straw & haylage in ${c},`,
    h1Em: 'matched to a supplier near you.',
    intro: (c) =>
      `Whether it’s a few small bales for the ponies or a full load of big bales for the yard, tell us what you need and we’ll match you with a hay, straw or haylage supplier in ${c}. Delivered or collected, no obligation.`,
    serviceName: 'Hay, straw & haylage supply',
    serviceType: ['Hay supply', 'Straw supply', 'Haylage supply'],
    serviceDescription: (c) =>
      `Sourcing hay, straw and haylage for horse owners, smallholders, farms and equestrian yards in ${c}, matched to local suppliers.`,
    detailsLabel: 'Anything else the supplier should know?',
    detailsPlaceholder: 'e.g. good meadow hay for two horses, needed by the end of the month. Access is fine for a tractor and trailer',
    submitLabel: 'Send hay enquiry',
    faqs: (c) => [
      {
        q: `Can you supply hay in ${c}?`,
        a: `Yes: we match hay, straw and haylage enquiries with suppliers across ${c}. Tell us the forage type, quantity and how you’d like it delivered or collected, and we’ll connect you with someone local who has it.`,
      },
      {
        q: 'What types can I get?',
        a: 'Meadow and seed hay, barley and wheat straw, and haylage, in big square or round bales, or conventional small bales, by the load or the trailer-full.',
      },
      {
        q: 'How much does it cost?',
        a: 'Price depends on the forage type, bale size, quantity and distance, and it’s agreed directly with the supplier. Send an enquiry and we’ll come back with options, no obligation.',
      },
    ],
  },
  'tractor-hire': {
    slug: 'tractor-hire',
    serviceId: 17,
    category: 'tractor-hire',
    eyebrow: 'Tractor hire · Events',
    crumbLabel: 'Tractor hire',
    metaTitle: (c) => `Wedding & Event Tractor Hire in ${c}`,
    metaDescription: (c) =>
      `Hire a tractor and trailer in ${c} for a wedding, prom or parade, with an experienced driver. Matched to an operator near you, no obligation.`,
    h1Main: (c) => `Tractor hire in ${c}`,
    h1Em: 'for weddings, proms & events.',
    intro: (c) =>
      `Arriving at your wedding on a tractor and trailer, a vintage tractor for the prom, or a proper farm tractor for a photoshoot: tell us the occasion and we’ll match you with an experienced operator in ${c}. Driver included, no obligation.`,
    serviceName: 'Tractor & trailer hire for events',
    serviceType: ['Wedding tractor hire', 'Prom tractor hire', 'Event tractor hire'],
    serviceDescription: (c) =>
      `Tractor and trailer hire with an experienced operator for weddings, proms, photoshoots and events in ${c}.`,
    detailsLabel: 'What’s the occasion?',
    detailsPlaceholder: 'e.g. Vintage tractor + trailer to bring the bride to a wedding on 14 June, about 2 miles',
    submitLabel: 'Send tractor enquiry',
    faqs: (c) => [
      {
        q: `Can I hire a tractor in ${c}?`,
        a: `Yes: we match tractor-hire enquiries with operators across ${c}. Tell us the date, the place and the occasion, and we’ll connect you with someone local who can help.`,
      },
      {
        q: 'What can I hire one for?',
        a: 'Weddings, proms, photoshoots, parades, farm-themed parties and promotional events. An experienced operator drives it. You’re not expected to drive it yourself.',
      },
      {
        q: 'How much does it cost?',
        a: 'It depends on the tractor, distance and duration, and it’s agreed directly with the operator. Send an enquiry with the date and location and we’ll come back with options.',
      },
    ],
  },
};

// The slug rule lives in its own import-free module (the client-side cost
// map needs it); re-exported here for the many callers that know it by this path.
import { countySlug } from '@/lib/slug';
export { countySlug };

export type CountyRef = { name: string; slug: string; region: string };

/**
 * A region in the form that reads correctly after "in", "across" or "the rest
 * of". Most of the English regions take a definite article — "in the South
 * East" — but the nations and the two that already carry their own wording do
 * not: "in Wales", "in Yorkshire and the Humber", not "in the Wales".
 */
const REGIONS_WITHOUT_ARTICLE = new Set([
  'London',
  'Wales',
  'Scotland',
  'Northern Ireland',
  'Yorkshire and the Humber',
]);

export function regionPhrase(region: string): string {
  return REGIONS_WITHOUT_ARTICLE.has(region) ? region : `the ${region}`;
}

/**
 * Counties that exist in the reference table (so a postcode can still resolve
 * to them, and a contractor can still tick them) but must not get a landing
 * page of their own. The City of London is 1.12 square miles of offices: an
 * indexable page telling its readers that overgrazing and poaching are the
 * common problems there is the definition of a thin doorway page.
 *
 * Deliberately narrow. Greater London, Bristol and the metropolitan counties
 * keep their pages — green-belt and urban-fringe paddocks are real, and the
 * copy already says so.
 */
const NO_LANDING_PAGE = new Set(['City of London']);

/**
 * All counties as slug refs (for generateStaticParams and sitemaps).
 *
 * Page layer only — `getCounties()` stays complete, so postcode matching and
 * contractor coverage are unaffected by the exclusion above.
 */
export async function allCountyRefs(): Promise<CountyRef[]> {
  const counties = await getCounties();
  // Empty only when the read failed. Without this a county page rebuilt at
  // that moment is cached as a 404.
  if (counties.length === 0) throw new Error('counties could not be read');
  return counties
    .filter((c) => !NO_LANDING_PAGE.has(c.name))
    .map((c) => ({ name: c.name, slug: countySlug(c.name), region: c.region }));
}

/** Resolve a county slug to its name/region plus its same-region siblings. */
export async function resolveCountyBySlug(
  slug: string,
): Promise<{ county: CountyRef; siblings: CountyRef[] } | null> {
  const refs = await allCountyRefs();
  const county = refs.find((c) => c.slug === slug);
  if (!county) return null;
  const siblings = refs.filter((c) => c.region === county.region && c.slug !== county.slug);
  return { county, siblings };
}
