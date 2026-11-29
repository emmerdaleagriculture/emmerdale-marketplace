/**
 * Money for the sealed-quote funnel. Everything is pence integers; the
 * canonical markup computation lives in SQL (client_price_pence()) — this TS
 * twin exists for display and tests, and a fixture test keeps the two in
 * lockstep.
 */

/** The fee's floor and cap, and the hay rate (20261129120000). */
export const FEE_MIN_PENCE = 2000;
/** Members' cap (Pro and Premium); free accounts are capped at FEE_MAX_FREE_PENCE (20261129170000). */
export const FEE_MAX_PENCE = 10000;
export const FEE_MAX_FREE_PENCE = 20000;
export const FEE_PER_BALE_PENCE = 200;
/** Premium (the 'open' tier): 3%, £25 minimum, card costs paid by us below the cap (20261129190000). */
export const OPEN_RATE = 0.03;
export const FEE_MIN_OPEN_PENCE = 2500;

/** How a price's fee is worked out, beyond the rate and any bales. */
export type FeeTerms = { capPence?: number; floorPence?: number; absorbCard?: boolean };

/** The fee terms for a contractor: free, Pro (member) or Premium (open). */
export function feeTermsFor(tier: 'free' | 'member' | 'open'): Required<FeeTerms> {
  if (tier === 'open') return { capPence: FEE_MAX_PENCE, floorPence: FEE_MIN_OPEN_PENCE, absorbCard: true };
  if (tier === 'member') return { capPence: FEE_MAX_PENCE, floorPence: FEE_MIN_PENCE, absorbCard: false };
  return { capPence: FEE_MAX_FREE_PENCE, floorPence: FEE_MIN_PENCE, absorbCard: false };
}
/** Card costs carried in the customer's price (20261129150000): Stripe's 1.5% + 20p on each of two charges. */
export const CARD_RATE = 0.015;
export const CARD_FIXED_PENCE = 40;

/**
 * Our fee on a contractor price, in pence (SQL sq_fee_pence): the job's
 * percentage, never under £20 or over £100; for hay, straw and haylage
 * (`bales` given) £2 a bale with no floor or cap. May be fractional.
 */
export function computeFeePence(
  contractorPence: number,
  rate = 0.1,
  bales: number | null = null,
  capPence: number = FEE_MAX_PENCE,
  floorPence: number = FEE_MIN_PENCE,
): number {
  if (bales != null && bales > 0) return FEE_PER_BALE_PENCE * bales;
  // rate as an exact rational: 0.1 → 1/10 via a scaled integer numerator.
  const SCALE = 1_000_000;
  const pct = (contractorPence * Math.round(rate * SCALE)) / SCALE;
  return Math.min(Math.max(pct, floorPence), capPence);
}

/**
 * Client price = contractor price + our fee (computeFeePence), grossed up so
 * the card costs come out of the customer's total rather than our fee, then
 * rounded UP to the nearest £5 (spec §18: deterministic, applied once at
 * creation, stored). The TS twin of SQL sq_client_price / client_price_pence.
 */
export function computeClientPricePence(
  contractorPence: number,
  rate = 0.1,
  bales: number | null = null,
  capPence: number = FEE_MAX_PENCE,
  floorPence: number = FEE_MIN_PENCE,
  absorbCard = false,
): number {
  if (!Number.isInteger(contractorPence) || contractorPence <= 0) {
    throw new Error('contractorPence must be a positive integer');
  }
  const fee = computeFeePence(contractorPence, rate, bales, capPence, floorPence);
  // Premium: we pay the card costs, unless the fee is capped or it's hay.
  const absorbed = absorbCard && !(bales != null && bales > 0) && fee < capPence;
  // ÷ (1 − 1.5%) as × 1000 / 985, so whole-pence inputs stay exact.
  const gross = absorbed ? contractorPence + fee : ((contractorPence + fee + CARD_FIXED_PENCE) * 1000) / 985;
  const marked = Math.ceil(gross - 1e-9);
  return Math.ceil(marked / 500) * 500;
}

/** "15%, £20 minimum, £100 maximum" or "£2 a bale × 60" — how a fee was worked out. */
export function feeBasis(
  rate: number,
  bales: number | null = null,
  capPence: number = FEE_MAX_PENCE,
  floorPence: number = FEE_MIN_PENCE,
): string {
  if (bales != null && bales > 0) return `£2 a bale × ${bales}`;
  return `${Math.round(rate * 100)}%, £${floorPence / 100} min, £${capPence / 100} max`;
}

/** "£1,250" — pence shown only when non-zero ("£1,252.50"). */
export function formatGBP(pence: number): string {
  const pounds = pence / 100;
  const hasPence = pence % 100 !== 0;
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: hasPence ? 2 : 0,
    maximumFractionDigits: hasPence ? 2 : 0,
  }).format(pounds);
}

/** "£90/acre (£250 minimum)" */
export function formatRate(ratePence: number, minimumPence: number | null): string {
  const rate = `${formatGBP(ratePence)}/acre`;
  return minimumPence ? `${rate} (${formatGBP(minimumPence)} minimum)` : rate;
}

/**
 * "£12 per bale × 20" — a unit-priced quote, shown so the customer can see
 * how the total was arrived at rather than being handed a figure. The
 * quantity is the contractor's own: nobody measures twenty bales, so they
 * state what they are quoting for.
 */
export function formatUnitPrice(
  ratePence: number,
  unitLabel: string,
  quantity: number,
): string {
  const qty = Number.isInteger(quantity) ? String(quantity) : String(quantity);
  const plural = quantity === 1 ? unitLabel : `${unitLabel}s`;
  return `${formatGBP(ratePence)} per ${unitLabel} × ${qty} ${plural}`;
}

/**
 * Whether a quoted figure has VAT in it (contractor_quotes.price_basis).
 * 'unspecified' covers every price taken before the form asked, and every one
 * parsed out of an email reply — we genuinely don't know, so we don't claim.
 */
export type PriceBasis = 'unspecified' | 'inc_vat' | 'no_vat';

/** The two states the tick box can set. */
export const QUOTABLE_PRICE_BASES = ['inc_vat', 'no_vat'] as const;

/**
 * The VAT qualifier to show beside a price, or null to show it bare.
 *
 * Says only whether VAT is present in the figure shown. Both states mean the
 * figure IS the whole charge — the difference is whether a business customer
 * has VAT in it to reclaim. No arithmetic anywhere: the deposit and balance are
 * shares of this same figure, exactly as before.
 */
export function vatNote(basis: string | null | undefined): string | null {
  switch (basis) {
    case 'inc_vat':
      return 'includes VAT';
    case 'no_vat':
      return 'no VAT';
    default:
      return null;
  }
}

/**
 * Parse a price typed into a form ("450", "£450.50", "1,200") into pence.
 * Null when it isn't a usable positive amount.
 */
export function poundsInputToPence(raw: string): number | null {
  const cleaned = raw.trim().replace(/[£,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const pence = Math.round(Number(cleaned) * 100);
  return pence > 0 ? pence : null;
}

/**
 * The deposit / balance split (terms 7.2).
 *
 * TS twin of sq_deposit_pence(). SQL is canonical — the server action reads
 * the plan from sq_payment_plan() before opening a Checkout session, and
 * begin_acceptance re-derives it and refuses a mismatch. This exists for
 * display and for the fixture test that keeps the two in lockstep.
 *
 * round(), not ceil-to-£5 like computeClientPricePence: two amounts that have
 * to sum back to the price exactly cannot both be rounded outward.
 */
export const DEFAULT_DEPOSIT_RATE = 0.15;

export type DepositSplit = { deposit: number; balance: number };

export function depositSplitPence(
  totalPence: number,
  rate: number = DEFAULT_DEPOSIT_RATE,
): DepositSplit {
  if (!Number.isInteger(totalPence) || totalPence < 0) {
    throw new Error('totalPence must be a non-negative integer');
  }
  const deposit = Math.min(Math.max(Math.round(totalPence * rate), 0), totalPence);
  return { deposit, balance: totalPence - deposit };
}

/**
 * Cancellation before work starts (terms 9.1/9.2): the deposit is the fee.
 *
 * It used to be 15% of our MARGIN plus the Stripe fee, refunding the rest —
 * arithmetic that only made sense while the customer had handed over the whole
 * price up front. Now they put down 15% and that is what they forfeit, so the
 * fee is a share of the price and the refund is whatever they paid above it
 * (normally nothing, and everything above the deposit while sq_deposit_rate is
 * still 1.0 for the rollout).
 */
export const DEFAULT_CANCELLATION_FEE_RATE = 0.15;

export type CancellationSplit = {
  /** Retained: the deposit, or its equivalent share of the price. */
  fee: number;
  /** Refunded to the customer's card — zero once only a deposit has been paid. */
  refund: number;
};

export function cancellationSplit(
  totalPence: number,
  paidPence: number,
  rate: number = DEFAULT_CANCELLATION_FEE_RATE,
): CancellationSplit {
  // Never keep more than they actually handed over.
  const fee = Math.min(Math.max(Math.round(Math.max(0, totalPence) * rate), 0), Math.max(0, paidPence));
  return { fee, refund: Math.max(0, paidPence) - fee };
}
