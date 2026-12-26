/**
 * The hay shop's vocabulary, shared by the customer pages, the supplier's
 * listing form and admin. Client-safe: no server imports.
 *
 * The money itself is worked out in SQL (hay_price, migration
 * 20261217120000_hay_shop) so the figure on the page is the figure charged.
 */

export const FORAGES = [
  { value: 'hay', label: 'Hay' },
  { value: 'straw', label: 'Straw' },
  // Haylage is wrapped by default: there is no separate "wrapped haylage"
  // (user, 2026-12-26; it was one for three days, see currentForage).
  { value: 'haylage', label: 'Haylage' },
] as const;

export const BALE_SIZES = [
  { value: 'small', label: 'Small (conventional)', short: 'small' },
  { value: 'round', label: 'Round', short: 'round' },
  { value: 'large_square', label: 'Large square (Heston)', short: 'large square' },
] as const;

export type Forage = (typeof FORAGES)[number]['value'];

/**
 * What the shop also shows, at the bottom, when nothing else will do: someone
 * short of hay may well feed haylage instead (user, 2026-12-24).
 */
export const FORAGE_SUBSTITUTES: Partial<Record<Forage, Forage[]>> = {
  hay: ['haylage'],
};
export type BaleSize = (typeof BALE_SIZES)[number]['value'];
export type Fulfilment = 'delivery' | 'collect';

/** Links and search records from 23–26 Dec 2026 can still say wrapped_haylage. */
export const currentForage = (v: string) => (v === 'wrapped_haylage' ? 'haylage' : v);

export const isForage = (v: unknown): v is Forage => FORAGES.some((f) => f.value === v);
export const isBaleSize = (v: unknown): v is BaleSize => BALE_SIZES.some((b) => b.value === v);

export const forageLabel = (v: string) => FORAGES.find((f) => f.value === v)?.label ?? v;
export const sizeLabel = (v: string) => BALE_SIZES.find((b) => b.value === v)?.label ?? v;

/** "25 small bales of hay" / "1 round bale of haylage". */
export function balesPhrase(bales: number, size: string, forage: string): string {
  const s = BALE_SIZES.find((b) => b.value === size)?.short ?? size;
  const what = (FORAGES.find((f) => f.value === forage.toLowerCase())?.label ?? forage).toLowerCase();
  return `${bales} ${s} bale${bales === 1 ? '' : 's'} of ${what}`;
}

/**
 * A hay enquiry as a contractor's job card should title it: "20 bales of hay,
 * customer collects" / "6 round bales of hay/straw, delivered". Read from the
 * job's service_attributes; null for any other job, or a hay job without a
 * bale count and forage, so the caller falls back to the service name.
 */
export function hayJobTitle(attrs: unknown): string | null {
  if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) return null;
  const a = attrs as Record<string, unknown>;
  const count = String(a.bale_count ?? '');
  // Several can be ticked: "hay,straw".
  const forages = String(a.forage ?? '').split(',').filter(isForage);
  if (!/^[1-9]\d{0,5}$/.test(count) || forages.length === 0) return null;
  // "not_sure" is no size, so nothing is said about it here.
  const size = BALE_SIZES.find((b) => b.value === a.bale_size)?.short;
  const what = forages.map((f) => forageLabel(f).toLowerCase()).join('/');
  const how =
    a.delivery === 'collect'
      ? ', customer collects'
      : a.delivery === 'delivered'
        ? ', delivered'
        : a.delivery === 'either'
          ? ', delivery or collection'
          : '';
  return `${count} ${size ? `${size} ` : ''}bale${count === '1' ? '' : 's'} of ${what}${how}`;
}

/**
 * The boxes on the app's opened-out job card, for a hay job: bales, size and
 * delivery in place of area, when and access. Only what was answered ("Not
 * sure" of the size is an answer); null for a job that isn't hay.
 */
export function hayJobFacts(attrs: unknown): { label: string; value: string }[] | null {
  if (!hayJobTitle(attrs)) return null;
  const a = attrs as Record<string, unknown>;
  const short = a.bale_size === 'not_sure' ? 'not sure' : BALE_SIZES.find((b) => b.value === a.bale_size)?.short;
  const delivery = { collect: 'Collected', delivered: 'Delivered', either: 'Either' }[String(a.delivery)];
  return [
    { label: 'Bales', value: String(a.bale_count) },
    ...(short ? [{ label: 'Size', value: short.charAt(0).toUpperCase() + short.slice(1) }] : []),
    ...(delivery ? [{ label: 'Delivery', value: delivery }] : []),
  ];
}

/**
 * Our fee per bale, on top of the supplier's price: 50p a small bale, £2 a
 * round or large square one (app_config hay_fee_small_bale_pence /
 * hay_fee_per_bale_pence; hay_price in SQL is what charges it).
 */
export const HAY_FEE_SMALL_BALE_PENCE = 50;
export const HAY_FEE_PER_BALE_PENCE = 200;
export const hayFeePerBale = (size: string) => (size === 'small' ? HAY_FEE_SMALL_BALE_PENCE : HAY_FEE_PER_BALE_PENCE);
/** Most bales one order can be for: a sanity bound, not a business rule. */
export const MAX_ORDER_BALES = 2000;

/** services.id of "Hay, straw & haylage": a contractor who ticks it is a supplier to bring to /account/hay. */
export const HAY_SERVICE_ID = 16;

export type DiscountTier = { min_bales: number; price_pence: number };

/** Price breaks a listing can have: hay_valid_discounts allows 5. */
export const MAX_PRICE_BREAKS = 5;

/**
 * The price break just above what the customer asked for, worth offering
 * them: "buy 3 more and pay £X a bale". Only one in stock, under the order
 * cap, actually cheaper than what they'd pay now, and not absurdly far off.
 * At most doubling the order, or 10 more bales, whichever is more: a buyer
 * of 20 isn't asked to take 500.
 */
export function nextPriceBreak(
  tiers: DiscountTier[],
  bales: number,
  unitPricePence: number,
  stock: number,
): DiscountTier | null {
  const reach = Math.max(10, bales);
  return (
    [...tiers]
      .sort((a, b) => a.min_bales - b.min_bales)
      .find(
        (t) =>
          t.min_bales > bales &&
          t.price_pence < unitPricePence &&
          t.min_bales <= stock &&
          t.min_bales <= MAX_ORDER_BALES &&
          t.min_bales - bales <= reach,
      ) ?? null
  );
}

/**
 * Discount tiers from the form's paired fields (tier_min_N / tier_price_N,
 * price in pounds). Blank pairs are skipped. Returns an error sentence for
 * anything a supplier would want told: a tier that isn't cheaper, or one at
 * a count no bigger than the one before.
 */
export function parseTiers(
  form: FormData,
  basePence: number,
  max = MAX_PRICE_BREAKS,
): { tiers: DiscountTier[] } | { error: string } {
  const tiers: DiscountTier[] = [];
  for (let i = 0; i < max; i++) {
    const rawMin = String(form.get(`tier_min_${i}`) ?? '').trim();
    const rawPrice = String(form.get(`tier_price_${i}`) ?? '').trim();
    if (!rawMin && !rawPrice) continue;
    const min = Number(rawMin);
    const price = poundsToPence(rawPrice);
    if (!Number.isInteger(min) || min < 2) return { error: 'A discount needs a number of bales, 2 or more.' };
    if (price == null) return { error: 'A discount needs a price per bale.' };
    tiers.push({ min_bales: min, price_pence: price });
  }
  tiers.sort((a, b) => a.min_bales - b.min_bales);
  let last = basePence;
  for (let i = 0; i < tiers.length; i++) {
    if (i > 0 && tiers[i].min_bales === tiers[i - 1].min_bales) return { error: 'Two discounts start at the same number of bales.' };
    if (tiers[i].price_pence >= last) return { error: 'Each discount should be cheaper per bale than the price before it.' };
    last = tiers[i].price_pence;
  }
  return { tiers };
}

/** "4.50" / "£4.50" / "4" → pence; null if not a positive amount. */
export function poundsToPence(raw: string): number | null {
  const t = raw.replace(/[£,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const p = Math.round(Number(t) * 100);
  return p > 0 ? p : null;
}

/** Pence → "4.50" for an input's value. */
export const penceToPounds = (p: number | null | undefined) => (p == null ? '' : (p / 100).toFixed(2));

export type HayOrderStatus = 'pending' | 'paid' | 'fulfilled' | 'confirmed' | 'problem' | 'refunded' | 'void';

/** What each status means to the customer, in a word or two. */
export const CUSTOMER_STATUS: Record<HayOrderStatus, string> = {
  pending: 'Waiting for payment',
  paid: 'Paid: with the supplier',
  fulfilled: 'Delivered or collected',
  confirmed: 'Complete',
  problem: 'Problem reported',
  refunded: 'Refunded',
  void: 'Not paid',
};

/** The reference on emails and the admin page: HAY-1A2B3C4D. */
export const orderRef = (id: string) => `HAY-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
