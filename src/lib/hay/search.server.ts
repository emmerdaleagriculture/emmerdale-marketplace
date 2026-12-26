import { resolveCounty, normalisePostcode } from '@/lib/postcodes';
import { currentForage, isBaleSize, isForage, MAX_ORDER_BALES, type BaleSize, type Forage } from './catalog';

export type HayQuery = {
  postcode: string;
  forage: Forage;
  size: BaleSize;
  bales: number;
  lat: number;
  lng: number;
  place: string | null;
};

/**
 * The search's inputs, checked, with the postcode turned into a point.
 * Returns the sentence to show when anything is wrong; `partial` keeps what
 * was typed so the form can be put back as it was.
 */
export async function readHayQuery(sp: Record<string, string | string[] | undefined>): Promise<
  | { ok: true; q: HayQuery }
  | { ok: false; error: string | null; partial: { postcode: string; forage: string; size: string; bales: string } }
> {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v ?? '').trim();
  };
  const partial = { postcode: one('pc'), forage: currentForage(one('forage')) || 'hay', size: one('size') || 'small', bales: one('bales') };
  // No bale count yet is a form to fill in, not a mistake: the box is
  // required, so only a hand-off (the home page, /start) arrives without one.
  if (!partial.bales) return { ok: false, error: null, partial };

  const bales = Number(partial.bales);
  if (!Number.isInteger(bales) || bales < 1) return { ok: false, error: 'How many bales do you need? Put a whole number.', partial };
  if (bales > MAX_ORDER_BALES) {
    return { ok: false, error: `For more than ${MAX_ORDER_BALES} bales, send an enquiry below and we’ll find a supplier for the load.`, partial };
  }
  if (!isForage(partial.forage) || !isBaleSize(partial.size)) return { ok: false, error: 'Pick what you need and the bale size.', partial };

  const norm = normalisePostcode(partial.postcode);
  if (!norm.full && !norm.outcode) return { ok: false, error: 'That doesn’t look like a UK postcode. Check it and try again.', partial };
  const res = await resolveCounty(partial.postcode);
  if (res.lat == null || res.lng == null) {
    return { ok: false, error: res.error ?? 'We couldn’t find that postcode. Check it and try again.', partial };
  }
  return {
    ok: true,
    q: {
      postcode: norm.full ?? norm.outcode ?? partial.postcode.toUpperCase(),
      forage: partial.forage,
      size: partial.size,
      bales,
      lat: res.lat,
      lng: res.lng,
      place: res.town ?? null,
    },
  };
}

/** The query string that gets back to the same search. */
export function hayQueryString(q: Pick<HayQuery, 'postcode' | 'forage' | 'size' | 'bales'>): string {
  return new URLSearchParams({ pc: q.postcode, forage: q.forage, size: q.size, bales: String(q.bales) }).toString();
}
