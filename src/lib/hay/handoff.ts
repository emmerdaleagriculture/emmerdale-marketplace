/**
 * Hay requests that arrive anywhere but the hay pages (the home page's card
 * and widget, /start's free text) go to the hay shop's search first, filled in
 * with whatever we already know. Where nothing is for sale in reach, that page
 * offers the enquiry, pre-filled, so the old route is the fallback rather than
 * the front door. Client-safe.
 */
import { isBaleSize, isForage } from './catalog';

/** The canonical service name (jobParse) and the home page's card slug. */
export const HAY_SERVICE = 'Hay, straw & haylage';
export const HAY_CARD_SLUG = 'hay-straw';

/**
 * What the customer's own words say about the bales, for the search's boxes.
 * /start has no model reading the text (removed 2026-09-04), so "30 small
 * bales of hay" arrives with no attributes at all; this fills the gaps, and
 * anything the customer answered outranks it.
 */
export function baleHints(text: string | null | undefined): Record<string, string> {
  const t = ` ${(text ?? '').toLowerCase()} `;
  const out: Record<string, string> = {};
  const n = t.match(/\b(\d{1,4})\s*(?:x\s*)?(?:[a-z()]+\s+){0,3}?bales?\b/);
  if (n) out.bale_count = String(Number(n[1]));
  // The first named wins: "hay, and some straw" searches for hay.
  // "wrapped haylage" is its own product, and starts earlier than the
  // "haylage" inside it, so it wins the tie the sort would otherwise give it.
  const forage = ([['wrapped_haylage', 'wrapped haylage'], ['haylage', 'haylage'], ['straw', 'straw'], ['hay', 'hay']] as const)
    .map(([w, word]) => ({ w, at: t.search(new RegExp(`\\b${word}\\b`)) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at)[0];
  if (forage) out.forage = forage.w;
  if (/\b(heston|hesston|large square|big square)/.test(t)) out.bale_size = 'large_square';
  else if (/\b(round|rounds|big bales?)\b/.test(t)) out.bale_size = 'round';
  else if (/\b(small|conventional|little|square)\b/.test(t)) out.bale_size = 'small';
  return out;
}

export function hayShopHref(known: { postcode?: string | null; attrs?: Record<string, string | null | undefined> } = {}): string {
  const p = new URLSearchParams();
  const pc = known.postcode?.trim().toUpperCase();
  if (pc) p.set('pc', pc.slice(0, 10));
  const a = known.attrs ?? {};
  // A multi-pick ("hay,straw") searches for the first; the page lets them switch.
  const forage = (a.forage ?? '').split(',').map((x) => x.trim()).find(isForage);
  if (forage) p.set('forage', forage);
  // "not_sure" is no size: the search starts at small bales and they can change it.
  if (isBaleSize(a.bale_size)) p.set('size', a.bale_size as string);
  const n = Number(a.bale_count);
  if (Number.isInteger(n) && n > 0) p.set('bales', String(n));
  const qs = p.toString();
  return qs ? `/hay-bales/buy?${qs}` : '/hay-bales/buy';
}
