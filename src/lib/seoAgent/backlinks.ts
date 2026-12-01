/**
 * Backlink targets: which pages a link-building campaign should point at,
 * and with what anchor text, from Search Console alone.
 *
 * A link helps most where a page already ranks for something but sits below
 * the clicks: positions 3–40. Pages are ranked by the clicks a quarter they
 * would gain at position 3 (impressions × the CTR difference), so a page
 * with real search volume stuck on page two outranks a page already near
 * the top. Brand searches are left out: links don't change those.
 *
 * Anchors follow the usual safe mix: mostly brand and bare URL, some partial
 * match, and the exact phrase rarely, because a profile of exact-match
 * anchors is what Google's link-spam systems look for.
 */

import { isBrandQuery } from './triage';

export type QueryPageRow = { page: string; query: string; impressions: number; clicks: number; position: number };

export type AnchorKind = 'exact' | 'partial' | 'brand' | 'url';
export type Anchor = { kind: AnchorKind; text: string; share: string };

export type BacklinkTarget = {
  page: string;
  path: string;
  impressions: number;
  clicks: number;
  position: number;
  /** Extra clicks over the period if the page averaged position 3. */
  gain: number;
  topQueries: { query: string; impressions: number; position: number }[];
  anchors: Anchor[];
  whoLinks: string;
};

/** CTR by position, extended past 5 so page-two rankings get a small value. */
export function ctrAt(position: number): number {
  const p = Math.max(1, Math.round(position));
  const top: Record<number, number> = { 1: 0.28, 2: 0.15, 3: 0.1, 4: 0.07, 5: 0.05, 6: 0.04, 7: 0.03, 8: 0.025, 9: 0.02, 10: 0.018 };
  if (top[p] !== undefined) return top[p];
  if (p <= 20) return 0.01;
  if (p <= 30) return 0.004;
  return 0.002;
}

const TARGET_POSITION = 3;
const MIN_POSITION = 3;
const MAX_POSITION = 40;
const MIN_IMPRESSIONS = 20;

// Words a phrase must not start or end on, so "for paddock topping" and
// "paddock topping near" collapse to "paddock topping".
const EDGE_STOP = new Set(
  'a an and the of for in on to me my how much is are what which who uk best cheap local services service company companies meaning definition'.split(' '),
);
// No phrase runs across these: what follows is a town ("near warboys").
const BREAK = new Set(['near', 'around', 'nearby']);

/**
 * The phrases that run through a page's searches, weighted by impressions
 * and by how many different searches use them. `avoid` drops any phrase
 * naming the page's own county (it is added back in the partial anchor).
 */
export function corePhrases(
  queries: { query: string; impressions: number }[],
  count = 2,
  avoid: string[] = [],
  minSeenOverride?: number,
): string[] {
  const score = new Map<string, number>();
  const seen = new Map<string, number>();
  const whole = new Set<string>();
  const banned = avoid.map((w) => w.toLowerCase());
  for (const { query, impressions } of queries) {
    const words = query.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
    whole.add(words.join(' '));
    const mine = new Set<string>();
    for (let n = 2; n <= 5; n++) {
      for (let i = 0; i + n <= words.length; i++) {
        const gram = words.slice(i, i + n);
        if (EDGE_STOP.has(gram[0]) || EDGE_STOP.has(gram[n - 1])) continue;
        if (gram.some((w) => BREAK.has(w))) continue;
        const text = gram.join(' ');
        if (banned.some((b) => text.includes(b))) continue;
        mine.add(text);
      }
    }
    for (const g of mine) {
      score.set(g, (score.get(g) ?? 0) + impressions);
      seen.set(g, (seen.get(g) ?? 0) + 1);
    }
  }
  // A phrase in one search only is that search, not a theme; allow it only
  // when the page has a single search.
  const minSeen = minSeenOverride ?? (queries.length > 1 ? 2 : 1);
  // A whole search is a natural phrase; a piece of one may not be.
  const weight = (g: string) => (score.get(g) ?? 0) * Math.sqrt(seen.get(g) ?? 1) * (whole.has(g) ? 1.5 : 1);
  const contains = (h: string, g: string) => h !== g && ` ${h} `.includes(` ${g} `);
  const keys = [...score.keys()];
  const ranked = keys
    .filter((g) => (seen.get(g) ?? 0) >= minSeen)
    // Never seen outside a longer phrase ("cutting prices" only ever inside
    // "hedge cutting prices"): the longer one is the phrase.
    .filter((g) => !keys.some((h) => contains(h, g) && (seen.get(h) ?? 0) >= (seen.get(g) ?? 0)))
    .sort((a, b) => weight(b) - weight(a) || b.split(' ').length - a.split(' ').length);
  const out: string[] = [];
  for (const g of ranked) {
    if (out.length >= count) break;
    if (out.some((o) => o.includes(g) || g.includes(o))) continue;
    // Prefer the longest phrase used nearly as much ("agricultural hedge
    // cutting" over "hedge cutting", "hedge cutting prices" over "cutting
    // prices"); skip ones that only restate a phrase already chosen.
    const longer = ranked
      .filter((h) => h !== g && h.includes(g) && (score.get(h) ?? 0) >= (score.get(g) ?? 0) * 0.8)
      .filter((h) => !out.some((o) => o.includes(h) || h.includes(o)))
      .sort((a, b) => b.split(' ').length - a.split(' ').length)[0];
    const pick = longer ?? g;
    if (out.some((o) => o.includes(pick) || pick.includes(o))) continue;
    out.push(pick);
  }
  // Every search is its own: take the best pieces of them instead.
  if (out.length === 0 && minSeen > 1) return corePhrases(queries, count, avoid, 1);
  if (out.length === 0 && queries[0]) out.push(queries[0].query.toLowerCase());
  return out;
}

function titleCase(slug: string): string {
  return slug
    .split('-')
    .map((w, i) => (i > 0 && ['and', 'of', 'on', 'upon'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** The county a local page is about, from its path. */
export function placeOf(path: string): string | null {
  const m = path.match(/^\/(?:paddock-maintenance|tractor-hire|hay-bales)\/([a-z-]+)$/);
  return m ? titleCase(m[1]) : null;
}

function whoLinks(path: string): string {
  const section = path.split('/')[1] ?? '';
  if (section === 'notes' || section === 'cost-per-acre')
    return 'Writers who need a figure: equestrian and smallholding bloggers, farming and horse press, forum threads asking “what should this cost?”. Offer the real prices as the reason to cite it.';
  if (section === 'services')
    return 'Trade and hobby sites: equestrian and smallholder forums and blogs, machinery dealers’ “find a contractor” pages, rural business directories.';
  if (placeOf(path))
    return 'Local: county pony clubs, riding clubs and livery yard listings, smallholder groups, county farming or equestrian news, village and parish sites.';
  return 'General rural and equestrian directories and resource pages.';
}

/** A title cut to an anchor: up to its first colon or question mark. */
export function titleAnchor(title: string): string {
  return title.split(/[:?|·–—]/)[0].trim();
}

/**
 * The four anchors for a page. The descriptive one is the page's own name
 * where it has a good one (an article's title, a service page's heading,
 * "<phrase> in <County>"), since that is how a person linking would
 * naturally write it; the exact phrase comes from the searches.
 */
export function anchorsFor(path: string, phrases: string[], siteHost: string, title?: string): Anchor[] {
  const place = placeOf(path);
  const [main, second] = phrases;
  const section = path.split('/')[1];
  let partial: string | null = null;
  if (place && main) partial = main.includes(place.toLowerCase()) ? main : `${main} in ${place}`;
  else if (section === 'notes' && title) partial = titleAnchor(title);
  else if (section === 'services' && title) partial = `${title.charAt(0).toLowerCase()}${title.slice(1)} contractors`;
  else partial = second ?? (main ? `${main} contractors` : null);
  if (partial && main && partial.toLowerCase() === main.toLowerCase()) partial = second ?? null;
  const out: Anchor[] = [];
  out.push({ kind: 'brand', text: 'Emmerdale Agriculture', share: 'most links' });
  out.push({ kind: 'url', text: `${siteHost}${path}`, share: 'some' });
  if (partial) out.push({ kind: 'partial', text: partial, share: 'about 1 in 4' });
  if (main) out.push({ kind: 'exact', text: main, share: 'at most 1 in 10' });
  return out;
}

/** Rank the pages worth building links to. Pure: GSC rows in, targets out. */
export function backlinkTargets(
  rows: QueryPageRow[],
  { siteHost, limit = 15, titleOf }: { siteHost: string; limit?: number; titleOf?: (path: string) => string | undefined },
): BacklinkTarget[] {
  const byPage = new Map<string, QueryPageRow[]>();
  for (const r of rows) {
    if (isBrandQuery(r.query)) continue;
    const list = byPage.get(r.page) ?? [];
    list.push(r);
    byPage.set(r.page, list);
  }
  const targets: BacklinkTarget[] = [];
  for (const [page, list] of byPage) {
    let path: string;
    try {
      path = new URL(page).pathname;
    } catch {
      continue;
    }
    if (path === '/' || /^\/(?:admin|account|my|quote|i|won|jobs)(?:\/|$)/.test(path)) continue;
    const impressions = list.reduce((n, r) => n + r.impressions, 0);
    if (impressions < MIN_IMPRESSIONS) continue;
    const clicks = list.reduce((n, r) => n + r.clicks, 0);
    const position = list.reduce((n, r) => n + r.position * r.impressions, 0) / impressions;
    if (position < MIN_POSITION || position > MAX_POSITION) continue;
    // Gain per search, so one page's long tail at position 30 does not look
    // as close as a head term at 8.
    const gain = list.reduce((n, r) => n + r.impressions * Math.max(0, ctrAt(TARGET_POSITION) - ctrAt(r.position)), 0);
    const sorted = [...list].sort((a, b) => b.impressions - a.impressions);
    const place = placeOf(path);
    const phrases = corePhrases(sorted, 2, place ? [place, ...place.split(' ').filter((w) => w.length > 3)] : []);
    targets.push({
      page,
      path,
      impressions,
      clicks,
      position,
      gain,
      topQueries: sorted.slice(0, 4).map((r) => ({ query: r.query, impressions: r.impressions, position: r.position })),
      anchors: anchorsFor(path, phrases, siteHost, titleOf?.(path)),
      whoLinks: whoLinks(path),
    });
  }
  return targets.sort((a, b) => b.gain - a.gain).slice(0, limit);
}

export type LinkCounts = Record<AnchorKind, number>;
export const NO_LINKS: LinkCounts = { brand: 0, url: 0, partial: 0, exact: 0 };

/** Most a kind may hold of all links, after adding one more. */
const CAP: Partial<Record<AnchorKind, number>> = { partial: 1 / 4, exact: 1 / 10 };

/** Whether one more link of this kind keeps it within its share. */
export function fits(kind: AnchorKind, counts: LinkCounts): boolean {
  const cap = CAP[kind];
  if (cap === undefined) return true;
  const total = counts.brand + counts.url + counts.partial + counts.exact;
  return counts[kind] + 1 <= (total + 1) * cap;
}

/**
 * The anchor the next link should use: the exact phrase once it fits one in
 * ten, the descriptive one once it fits one in four, otherwise the brand (or
 * the bare URL when brand has twice as many). So the 4th link is the first
 * descriptive one and the 10th the first exact.
 */
export function nextAnchor(counts: LinkCounts, available: AnchorKind[]): AnchorKind {
  if (available.includes('exact') && fits('exact', counts)) return 'exact';
  if (available.includes('partial') && fits('partial', counts)) return 'partial';
  return counts.brand >= 2 * Math.max(1, counts.url) ? 'url' : 'brand';
}
