import { HOME_SERVICES } from '@/lib/home/services';
import { CANONICAL_SERVICES, type CanonicalService } from './services';

/**
 * Cards whose name is not a canonical service but whose pick still means
 * one. "Weed control & spraying" covers two rows; the customer picking it is
 * asking for weeds to be dealt with, which is Weed control — and both rows ask
 * the same weed question, so nothing depends on which one it lands in.
 */
const CARD_SERVICE: Partial<Record<string, CanonicalService>> = {
  'weed-control': 'Weed control',
  'muck-sweeping': 'Manure sweeping',
};

/**
 * Cards that genuinely cover two jobs, where a pick must not quietly choose
 * one. They are offered back as a choice instead.
 */
const CARD_CHOICES: Partial<Record<string, CanonicalService[]>> = {
  'land-clearance': ['Land clearance', 'Ditch clearance'],
};

const CANONICAL: ReadonlySet<string> = new Set(CANONICAL_SERVICES);

/**
 * The canonical service a home-page pick (`?service=<card slug>`) stands for,
 * or null. A pick is the customer telling us, not us guessing, so it
 * classifies the job outright.
 *
 * It used to classify only the services with a question flow, and every
 * other pick arrived as words with no service at all: on 26 Sep a Hedge
 * cutting pick went to contractors as unmatched, and 23 of 32 jobs since 14
 * Sep carried no service. A merged card (CARD_CHOICES) still returns null.
 */
export function serviceFromPick(slug: string | null | undefined): CanonicalService | null {
  if (!slug) return null;
  const card = HOME_SERVICES.find((c) => c.slug === slug);
  if (!card) return null;
  const name = CARD_SERVICE[slug] ?? card.name;
  return CANONICAL.has(name) ? (name as CanonicalService) : null;
}

/** The services a merged card's pick is offered as, or none. */
export function choicesFromPick(slug: string | null | undefined): CanonicalService[] {
  return (slug && CARD_CHOICES[slug]) || [];
}

/**
 * Services the description itself names clearly enough to offer as a choice.
 * Offered, never assumed: "top the paddock, the fence is down one side"
 * mentions a fence and is not a fencing job, so this fills the alternatives
 * the customer picks from rather than the service they are asked to confirm.
 */
// Topping is here for the jobs that mention weeds without being weed jobs:
// "orchard topping to control bracken and thistle" must not be offered
// Weed control alone. Same stems jobs_in_progress uses (topping/topped/top the).
const MENTIONS: [CanonicalService, RegExp][] = [
  ['Fencing', /\bfenc(?:e|es|ing)\b/i],
  ['Paddock topping', /\b(?:topp(?:ing|ed)|top the)\b/i],
  // A weed wiper (18 Dec 2026). Not bare "wipe": only a wiper, or wiping
  // the weeds it is used on. Ahead of Weed control so "weed wiping" leads
  // with it (same position, and a tie keeps this order).
  [
    'Weed wiping',
    /\b(?:(?:weed|rush|contact)[- ]?wip(?:e|es|er|ers|ing)|wip(?:e|ing) (?:off |out |down )?(?:the |our |my )?(?:rushes|thistles?|docks|weeds|nettles|bracken|ragwort))\b/i,
  ],
  ['Weed control', /\b(?:weeds?|ragwort|thistles?|docks|nettles|bracken|buttercups?|horsetail)\b/i],
  ['Spraying', /\bspray(?:s|ed|ing)?\b/i],
  // Hay typed straight into /start had nothing to be offered, so it went out
  // unclassified and missed the hay invite radius (12 Nov, EH23). "Cut and
  // bale my hay" is grass work, not a purchase; offered, the customer says no.
  ['Hay, straw & haylage', /\b(?:hay|haylage|straw|bales?)\b/i],
  // A sycamore-seed paddock (22 Nov, TD1) found nothing to pick and was
  // refused four times describing it under "None of these". What falls from
  // the trees, not bare "leaves" ("he leaves the gate open"): offered only,
  // so "fell the sycamore" being offered sweeping too costs one tap.
  ['Paddock sweeping', /\b(?:sycamores?|acorns?|conkers?|leaf|(?:fallen|dead|autumn) leaves|leaves (?:off|from|up))\b/i],
  // Not bare "muck" or "manure": spreading a heap is Muck spreading.
  ['Manure sweeping', /\b(?:droppings|poo|poo[- ]?pick(?:ing|er)?|manure (?:sweep(?:ing|er)?|collect(?:ion|ing)?|vac(?:uum)?))\b/i],
  // The drone services (17 Dec 2026): what someone with the job would say,
  // offered only. Not bare "solar", "peat" or "forest".
  ['Polytunnel cleaning & shading', /\bpoly[- ]?tunnels?\b/i],
  ['Glasshouse cleaning & shading', /\b(?:glass ?houses?|greenhouses?)\b/i],
  ['Solar panel cleaning', /\b(?:solar (?:panels?|arrays?|farms?)|pv panels?)\b/i],
  ['Forestry work', /\bforestry\b/i],
  ['Drone heavy lift', /\b(?:heavy[- ]lift|drone (?:lift|deliver(?:y|ies)|carry))\b/i],
  ['Vineyard spraying', /\b(?:vineyards?|vines)\b/i],
  ['Peatland restoration', /\b(?:peatland|peat bogs?|blanket bogs?|sphagnum)\b/i],
  // A building to be put up (17 Dec 2026). Not a bare shed, shelter or stable:
  // "level the floor of our field shelter" and "move the shed" are not builds.
  [
    'Shed & shelter building',
    /\b(?:(?:build|erect|put up|construct)(?:ing|ed)? (?:a |an |the |some |new |two |\d+ )*(?:\w+ )?(?:sheds?|barns?|field shelters?|shelters?|stables?|stable block)|(?:new|timber|steel|wooden|portal[- ]frame) (?:sheds?|barns?|field shelters?|stables?|stable block)|pole barns?|stable blocks?|shed build(?:ing|er)?)\b/i,
  ],
];

/**
 * Sweeping is one machine and two jobs: a paddock sweeper or vacuum picks up
 * droppings and leaves, acorns and sycamore seeds alike, but they are priced
 * and ticked as separate services. Offering one puts the other beside it, so
 * the customer chooses rather than us (decided 22 Nov 2026).
 */
const OFFERED_TOGETHER: CanonicalService[][] = [['Paddock sweeping', 'Manure sweeping']];

/** In the order the customer mentioned them: the first thing they asked for leads. */
export function servicesMentioned(text: string): CanonicalService[] {
  return MENTIONS.flatMap(([name, re]) => {
    const at = text.search(re);
    return at < 0 ? [] : [{ name, at }];
  })
    .sort((a, b) => a.at - b.at)
    .map((m) => m.name)
    .flatMap((name) => [name, ...(OFFERED_TOGETHER.find((g) => g.includes(name)) ?? [])])
    .filter((name, i, all) => all.indexOf(name) === i);
}
