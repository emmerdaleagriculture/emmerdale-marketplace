import { describe, expect, it } from 'vitest';
import {
  cancellationSplit,
  computeClientPricePence,
  depositSplitPence,
  formatGBP,
  formatRate,
  formatUnitPrice,
  poundsInputToPence,
  QUOTABLE_PRICE_BASES,
  vatNote,
} from './money';
import { generateToken, isTokenFormat, tokensEqual } from './tokens';
import { haversineMiles } from './geo';
import { sortClientQuotes, isNewContractor, type SortableQuote } from './quoteSort';
import { isOverdue } from './opsThresholds';

describe('depositSplitPence — terms 7.2 deposit and balance', () => {
  // The property that matters more than any single figure: a customer must
  // never be charged a penny more or less than the price they accepted.
  it('always sums back to the total, at every rate and price', () => {
    for (const total of [1, 99, 999, 10000, 12345, 44000, 250000]) {
      for (const rate of [0, 0.15, 0.5, 1]) {
        const { deposit, balance } = depositSplitPence(total, rate);
        expect(deposit + balance).toBe(total);
        expect(deposit).toBeGreaterThanOrEqual(0);
        expect(balance).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('takes 15% by default', () => {
    expect(depositSplitPence(10000)).toEqual({ deposit: 1500, balance: 8500 });
    expect(depositSplitPence(44000)).toEqual({ deposit: 6600, balance: 37400 });
  });

  // The rollout flag. At 1.0 there is no balance at all, so no balance row is
  // opened and no off-session charge is ever attempted — the old behaviour.
  it('rate 1.0 leaves no balance', () => {
    expect(depositSplitPence(44000, 1)).toEqual({ deposit: 44000, balance: 0 });
  });

  // Fixture parity with SQL sq_deposit_pence() — verified against the DB in a
  // rollback transaction; update both together.
  it('SQL parity fixtures', () => {
    const fixtures: [number, number, number][] = [
      [10000, 0.15, 1500],
      [999, 0.15, 150],
      [12345, 0.15, 1852],
      [1, 0.15, 0],
      [50000, 0.15, 7500],
    ];
    for (const [total, rate, deposit] of fixtures) {
      expect(depositSplitPence(total, rate).deposit).toBe(deposit);
    }
  });

  it('rejects negative and non-integer input', () => {
    expect(() => depositSplitPence(-1)).toThrow();
    expect(() => depositSplitPence(10.5)).toThrow();
  });
});

describe('cancellationSplit — the deposit is the fee', () => {
  it('keeps 15% of the price and refunds the rest of what was paid', () => {
    // Normal case: only the deposit has been paid, so nothing comes back.
    expect(cancellationSplit(10000, 1500)).toEqual({ fee: 1500, refund: 0 });
  });

  it('never keeps more than was actually handed over', () => {
    expect(cancellationSplit(10000, 500)).toEqual({ fee: 500, refund: 0 });
    expect(cancellationSplit(10000, 0)).toEqual({ fee: 0, refund: 0 });
  });

  // While sq_deposit_rate is still 1.0 the customer has paid everything, and
  // cancelling must not confiscate it.
  it('refunds the balance when the whole price was taken up front', () => {
    expect(cancellationSplit(10000, 10000)).toEqual({ fee: 1500, refund: 8500 });
  });
});

describe('computeClientPricePence — §18 markup, ceil to £5', () => {
  it('adds 10%, then card costs, and rounds UP to the nearest 500p', () => {
    expect(computeClientPricePence(40000)).toBe(45000); // (£400 + £40 + 40p) / 0.985 = £447.11 → £450
    expect(computeClientPricePence(45455)).toBe(51000); // (£454.55 + £45.46 + 40p) / 0.985 = £508.03 → £510
  });

  it('never charges under £20 or over £100, after card costs (20261129)', () => {
    expect(computeClientPricePence(100)).toBe(2500); // (£1 + £20 + 40p) / 0.985 = £21.73 → £25
    expect(computeClientPricePence(10000, 0.15)).toBe(12500); // £100 + £20 → £122.23 → £125
    expect(computeClientPricePence(40000, 0.05)).toBe(43000); // member: £420.40 / 0.985 → £430
    expect(computeClientPricePence(40000, 0.15)).toBe(47000); // £460.40 / 0.985 → £470
    expect(computeClientPricePence(200000, 0.15)).toBe(213500); // £2,100.40 / 0.985 → £2,135
  });

  it('keeps at least the fee once Stripe has taken 1.5% + 40p', () => {
    for (const [c, r, fee] of [[700000, 0.15, 10000], [10000, 0.15, 2000], [40000, 0.05, 2000]] as const) {
      const t = computeClientPricePence(c, r);
      expect(t - c - (0.015 * t + 40)).toBeGreaterThanOrEqual(fee);
    }
  });

  it('free accounts are capped at £200, members at £100 (20261129170000)', () => {
    expect(computeClientPricePence(200000, 0.15, null, 20000)).toBe(223500); // (£2,000 + £200 + 40p) / 0.985 → £2,235
    expect(computeClientPricePence(200000, 0.05, null, 10000)).toBe(213500); // member: £100 cap
    expect(computeClientPricePence(40000, 0.15, null, 20000)).toBe(47000); // under both caps: unchanged
  });

  it('Premium: 3%, £25 minimum, card costs paid by us below the cap (20261129190000)', () => {
    expect(computeClientPricePence(40000, 0.03, null, 10000, 2500, true)).toBe(42500); // £400 + £25
    expect(computeClientPricePence(100000, 0.03, null, 10000, 2500, true)).toBe(103000); // £1,000 + £30
    expect(computeClientPricePence(330000, 0.03, null, 10000, 2500, true)).toBe(340000); // £3,300 + £99 → £3,400
    expect(computeClientPricePence(340000, 0.03, null, 10000, 2500, true)).toBe(355500); // capped: card costs added
    expect(computeClientPricePence(522000, 0.03, 58, 10000, 2500, true)).toBe(542000); // hay: card costs added
  });

  it('hay is £2 a bale, no floor or cap', () => {
    expect(computeClientPricePence(522000, 0.15, 58)).toBe(542000); // (£5,220 + £116 + 40p) / 0.985 → £5,420
    expect(computeClientPricePence(15000, 0.15, 5)).toBe(16500); // (£150 + £10 + 40p) / 0.985 = £162.84 → £165
  });

  it('never rounds down and lands on £5', () => {
    for (const p of [12345, 99999, 50000, 1, 200000]) {
      const out = computeClientPricePence(p);
      expect(out).toBeGreaterThanOrEqual(p + 2000);
      expect(out % 500).toBe(0);
    }
  });

  // Fixture parity with SQL client_price_pence() — verified manually against
  // the DB after migration push; update both together.
  it('SQL parity fixtures', () => {
    const fixtures: [number, number][] = [
      [40000, 45000],
      [40001, 45000],
      [45455, 51000],
      [123456, 136000],
      [250000, 264000],
    ];
    for (const [input, expected] of fixtures) {
      expect(computeClientPricePence(input)).toBe(expected);
    }
  });

  it('rejects non-positive and non-integer input', () => {
    expect(() => computeClientPricePence(0)).toThrow();
    expect(() => computeClientPricePence(-5)).toThrow();
    expect(() => computeClientPricePence(10.5)).toThrow();
  });
});

describe('formatGBP / formatRate / poundsInputToPence', () => {
  it('formats whole pounds without pence, fractional with', () => {
    expect(formatGBP(125000)).toBe('£1,250');
    expect(formatGBP(125250)).toBe('£1,252.50');
    expect(formatGBP(500)).toBe('£5');
  });

  it('formats rates', () => {
    expect(formatRate(9000, 25000)).toBe('£90/acre (£250 minimum)');
    expect(formatRate(9000, null)).toBe('£90/acre');
  });

  it('parses form input', () => {
    expect(poundsInputToPence('450')).toBe(45000);
    expect(poundsInputToPence('£450.50')).toBe(45050);
    expect(poundsInputToPence('1,200')).toBe(120000);
    expect(poundsInputToPence('0')).toBeNull();
    expect(poundsInputToPence('abc')).toBeNull();
    expect(poundsInputToPence('45.999')).toBeNull();
  });
});

describe('vatNote — is VAT present in the figure shown?', () => {
  it('labels both states the tick box can set', () => {
    expect(vatNote('inc_vat')).toBe('includes VAT');
    expect(vatNote('no_vat')).toBe('no VAT');
  });

  it('gives each state a distinct label and leaves no state unlabelled', () => {
    const labels = QUOTABLE_PRICE_BASES.map(vatNote);
    expect(labels.every((l) => l !== null)).toBe(true);
    expect(new Set(labels).size).toBe(QUOTABLE_PRICE_BASES.length);
  });

  it('never claims VAT on a price nobody was asked about', () => {
    expect(vatNote('plus_vat')).toBeNull();
  });

  it('says nothing when nobody was asked', () => {
    // Every quote taken before the form had the tick box, and every one parsed
    // out of an email reply. A bare price is the honest rendering, not a guess.
    expect(vatNote('unspecified')).toBeNull();
    expect(vatNote(null)).toBeNull();
    expect(vatNote(undefined)).toBeNull();
    expect(vatNote('something_new')).toBeNull();
  });
});

describe('tokens', () => {
  it('generates valid 48-hex tokens, unique across a small sample', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const t = generateToken();
      expect(isTokenFormat(t)).toBe(true);
      seen.add(t);
    }
    expect(seen.size).toBe(100);
  });

  it('rejects wrong formats', () => {
    expect(isTokenFormat('abc')).toBe(false);
    expect(isTokenFormat('G'.repeat(48))).toBe(false);
    expect(isTokenFormat(generateToken().toUpperCase())).toBe(false);
    expect(isTokenFormat(null)).toBe(false);
  });

  it('constant-time equality', () => {
    const t = generateToken();
    expect(tokensEqual(t, t)).toBe(true);
    expect(tokensEqual(t, generateToken())).toBe(false);
    expect(tokensEqual(t, t.slice(1))).toBe(false);
  });
});

describe('haversineMiles', () => {
  it('matches known UK distances within 0.5%', () => {
    // Winchester (51.0632,-1.308) to Salisbury (51.0693,-1.7945): ~21.2 miles
    const ws = haversineMiles(51.0632, -1.308, 51.0693, -1.7945)!;
    expect(ws).toBeGreaterThan(20.5);
    expect(ws).toBeLessThan(21.9);
    // London (51.5074,-0.1278) to Birmingham (52.4862,-1.8904): ~100.5 miles
    const lb = haversineMiles(51.5074, -0.1278, 52.4862, -1.8904)!;
    expect(lb).toBeGreaterThan(99);
    expect(lb).toBeLessThan(102);
  });

  it('null on missing coords', () => {
    expect(haversineMiles(null, 0, 51, -1)).toBeNull();
  });
});

describe('sortClientQuotes — §18a option C', () => {
  const q = (
    id: string,
    price: number,
    avg: number | null,
    count: number,
  ): SortableQuote => ({
    id,
    client_price_pence: price,
    contractor_rating_avg: avg,
    contractor_rating_count: count,
  });

  const quotes = [
    q('cheap-new', 40000, null, 0),
    q('mid-great', 45000, 4.9, 12),
    q('dear-great', 60000, 5.0, 30),
    q('cheap-poor', 41000, 2.0, 8),
  ];

  it('price mode is strictly ascending', () => {
    expect(sortClientQuotes(quotes, 'price', { ratingWeight: 0.3 }).map((x) => x.id)).toEqual([
      'cheap-new',
      'cheap-poor',
      'mid-great',
      'dear-great',
    ]);
  });

  it('rating mode ranks unrated last', () => {
    const ids = sortClientQuotes(quotes, 'rating', { ratingWeight: 0.3 }).map((x) => x.id);
    expect(ids[0]).toBe('dear-great');
    expect(ids[ids.length - 1]).toBe('cheap-new');
  });

  it('recommended boosts well-rated over slightly-cheaper poorly-rated', () => {
    const ids = sortClientQuotes(quotes, 'recommended', { ratingWeight: 0.3 }).map((x) => x.id);
    expect(ids.indexOf('mid-great')).toBeLessThan(ids.indexOf('cheap-poor'));
  });

  it('new contractors are neither penalised nor boosted', () => {
    expect(isNewContractor(q('x', 1, 4.5, 2))).toBe(true);
    expect(isNewContractor(q('x', 1, 4.5, 3))).toBe(false);
    // cheapest new contractor still leads when nothing outscores plain price
    const ids = sortClientQuotes(quotes, 'recommended', { ratingWeight: 0.1 }).map((x) => x.id);
    expect(ids[0]).toBe('cheap-new');
  });
});

describe('isOverdue — §30 thresholds', () => {
  const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
  it('flags past-threshold states', () => {
    expect(isOverdue('confirmed', at(16 * 60 * 1000))).toBe(true);
    expect(isOverdue('confirmed', at(10 * 60 * 1000))).toBe(false);
    // Contact is assumed after award, not chased (2026-09-23).
    expect(isOverdue('awarded', at(999 * 3600 * 1000))).toBe(false);
    expect(isOverdue('quotes_receiving', at(999 * 3600 * 1000))).toBe(false); // never flagged
    expect(isOverdue('unknown_state', at(999 * 3600 * 1000))).toBe(false);
  });
});

describe('formatUnitPrice — how a per-unit quote reads to the customer', () => {
  // The point is that the customer can see how the total was arrived at
  // rather than being handed a figure.
  it('names the rate, the unit and how many', () => {
    expect(formatUnitPrice(1200, 'bale', 20)).toBe('£12 per bale × 20 bales');
    expect(formatUnitPrice(45000, 'day', 2)).toBe('£450 per day × 2 days');
  });

  it('does not pluralise a single unit', () => {
    expect(formatUnitPrice(45000, 'day', 1)).toBe('£450 per day × 1 day');
  });

  it('carries a fractional quantity rather than rounding it away', () => {
    expect(formatUnitPrice(10000, 'tonne', 2.5)).toBe('£100 per tonne × 2.5 tonnes');
  });
});
