/**
 * A contractor's paid tier, read the one way everywhere it is shown: the
 * dashboard badge, the header bar, the menu. Mirrors contractor_tier() in SQL
 * (20261019120000).
 *
 * "Live" is an active subscription or one whose card is being retried
 * (past_due). Open outranks premium: an Open comp on top of a premium
 * subscription is Open, since Open is premium plus the customer's details.
 *
 * Client-safe: no Supabase, no server imports.
 */
export type Membership = 'premium' | 'open' | null;

type SubLike = { status: string | null; tier?: string | null } | null | undefined;
type CompLike = { premium_comped_until?: string | null; open_comped_until?: string | null };

/** The subscriptions row as the account pages read it. */
export type SubRow = {
  status: string;
  plan: string | null;
  tier?: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  /** What Stripe bills them, in pence; can be below the list price for a
   *  member who joined before a rise (20261129230000). */
  price_pence?: number | null;
} | null;

/** Stripe is billing them: active, or a card being retried. */
export function isLiveSub(sub: SubLike): boolean {
  return sub?.status === 'active' || sub?.status === 'past_due';
}

/** The tier Stripe bills for, or null when nothing is being billed. Can
 *  differ from membershipOf: an Open comp on top of a paid premium. */
export function billedTier(sub: SubLike): MembershipTier | null {
  if (!isLiveSub(sub)) return null;
  return sub?.tier === 'open' ? 'open' : 'premium';
}

/** The plan on the row; anything unknown reads as monthly. */
export function subPlan(sub: { plan?: string | null } | null | undefined): MembershipPlan {
  return sub?.plan === 'annual' ? 'annual' : 'monthly';
}

function inFuture(until: string | null | undefined, now: number): boolean {
  return Boolean(until && new Date(until).getTime() > now);
}

export function membershipOf(sub: SubLike, contractor: CompLike, now = Date.now()): Membership {
  const live = isLiveSub(sub);
  if ((live && sub?.tier === 'open') || inFuture(contractor.open_comped_until, now)) return 'open';
  if (live || inFuture(contractor.premium_comped_until, now)) return 'premium';
  return null;
}

/** The two tiers' prices, in pounds. Stripe's prices are looked up by tier
 *  and plan (membershipPriceId); these are what the pages print. */
export type MembershipTier = 'premium' | 'open';
export type MembershipPlan = 'monthly' | 'annual';
export const MEMBERSHIP_PRICES: Record<MembershipTier, Record<MembershipPlan, number>> = {
  premium: { monthly: 29, annual: 199 },
  open: { monthly: 69, annual: 399 },
};
export const MEMBERSHIP_NAMES: Record<MembershipTier, string> = { premium: 'Pro', open: 'Premium' };
/** The tier's mark, wherever its name is shown: a star for Premium, a diamond for Open. */
export const MEMBERSHIP_GLYPHS: Record<MembershipTier, string> = { premium: '★', open: '◆' };

/** "£29 a month" / "£199 a year". Pass the member's own price (pence) to
 *  show what they pay rather than the list price. */
export function priceLabel(tier: MembershipTier, plan: MembershipPlan, pence?: number | null): string {
  const n = pence != null && pence > 0
    ? (pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2))
    : MEMBERSHIP_PRICES[tier][plan];
  return plan === 'monthly' ? `£${n} a month` : `£${n} a year`;
}
/** What a year saves over twelve months: £149 on Pro, £429 on Premium at
 *  list prices. Pass a monthly member's own price (pence) to get their
 *  saving, which is less for someone who joined before the rise. */
export function annualSaving(tier: MembershipTier, monthlyPence?: number | null): number {
  const monthly = monthlyPence != null && monthlyPence > 0 ? monthlyPence / 100 : MEMBERSHIP_PRICES[tier].monthly;
  return Math.max(0, Math.round(monthly * 12 - MEMBERSHIP_PRICES[tier].annual));
}
/** "12 November 2026", in UK time. */
export function membershipDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/London',
  });
}
