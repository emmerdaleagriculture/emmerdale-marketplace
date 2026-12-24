import type { MouseEvent, ReactNode } from 'react';
import { annualSaving, MEMBERSHIP_GLYPHS, MEMBERSHIP_NAMES, MEMBERSHIP_PRICES, type MembershipTier } from '@/lib/membership';
import s from './tierCard.module.css';

/**
 * The membership tiers as cards, shared by the membership page (where the
 * foot holds Stripe buttons) and the application form (where it holds the
 * pick). One place for the names, prices, blurbs and benefits, so the two
 * pages make the same offer in the same words.
 */

/** Free is not a MembershipTier — nothing is billed — but it is a card. */
export type CardTier = MembershipTier | 'free';

export const gbp = (n: number) => `£${n}`;

export const PREMIUM_BENEFITS: ReactNode[] = [
  <><b>First refusal on new jobs</b> in your area, for up to 7 days before the rest of the market sees them (not hay, straw and haylage, which go to every supplier at once).</>,
  <><b>Price as many jobs as you like.</b> No monthly limit.</>,
  <><b>Customer pays 5% commission</b> capped at £100 + card fees.</>,
  <><b>Hay, straw and haylage:</b> customer pays £2 a bale + card fees.</>,
  <><b>Photograph a weed and have it named</b> on the Info tab, then go straight to what controls it. Up to 20 a day.</>,
  <><b>Cancel any time.</b> You keep it to the end of the period you’ve paid for.</>,
];
export const OPEN_BENEFITS: ReactNode[] = [
  <><b>First look ahead of Pro.</b> New jobs reach Premium members up to 12 hours before Pro members in the same area.</>,
  <><b>Expedited payouts.</b> We pay you as soon as the customer’s payment goes through, up to 3 days sooner than other accounts.</>,
  <><b>The customer’s name, phone and email</b> on every job you’re invited to, the moment it arrives.</>,
  <><b>Customer pays 3% commission</b> (£25 minimum) capped at £100, and we pay the card fees.</>,
  <><b>Agree the work directly</b> with nothing added on top, or send a price through us at 3%.</>,
  <><b>A listing in Find a contractor</b> and on our county pages, with a link to your website and customers’ enquiries sent straight to you.</>,
  <><b>Market data for your area:</b> jobs month by month, what each kind of work goes for, and your win rate against the field.</>,
  <><b>Council tenders on your patch:</b> grass cutting, verge, hedge and grounds contracts from Contracts Finder and Find a Tender every morning, and running contracts coming up for renewal.</>,
  <><b>Books, your bookkeeping done for you:</b> snap receipts and AI posts them, send invoices customers can pay by card, claim mileage, and see your VAT, profit and loss at any time. Your accountant can have read-only access.</>,
  <><b>Ask your books a question, or tell them what to do:</b> “What did I spend on fuel last month?”, “Who owes me money?”, “Record £40 of diesel”, “Invoice Mrs Field for 6 acres of topping”. Answered from your own records, nothing changed until you confirm, 100 questions a year included.</>,
];
export const FREE_BENEFITS: ReactNode[] = [
  <><b>Every job in your area for your services</b> once members have had first refusal.</>,
  <><b>Customer pays 15% commission</b> capped at £200 + card fees.</>,
  <><b>Hay, straw and haylage:</b> customer pays £2 a bale + card fees.</>,
  <><b>Price or message on up to 4 jobs a month.</b> Each job counts once, however many messages or revisions.</>,
  <><b>Nothing to pay</b>, no card, no commitment.</>,
];
/** The Info tab (src/lib/info/topics.ts), free to every account; keep in step when a tool is added. */
export const FREE_INFO_BENEFITS: ReactNode[] = [
  <><b>Work windows:</b> when to spray, spread fertiliser or sow, hour by hour from the forecast for your postcode.</>,
  <><b>The year, month by month:</b> which jobs belong in which month, and the dates the law closes for hedges, slurry and nitrogen.</>,
  <><b>Area map:</b> tap round a field on the satellite map, or walk its edge, for the acres, hectares and the length round it.</>,
  <><b>Name that weed:</b> pick it from the list, say whether horses or livestock graze the field, and see what controls it.</>,
  <><b>Spray rates:</b> water volumes, dose per hectare and per acre, and how much to put in the tank.</>,
  <><b>Coverage map:</b> set the working width and watch the field fill in as you spray or spread, overlap and all.</>,
  <><b>Spray diary:</b> the record the law asks you to keep, saved as you finish the job.</>,
  <><b>Fertilising and seeding:</b> what grass needs and when, bags per acre, seed rates and the mixtures that suit horses.</>,
];

const BLURB: Record<CardTier, string> = {
  free: 'Every job in your area for the work you do, after members have seen it, at our standard commission. Price up to 4 a month.',
  premium: 'Every job in your area for the work you do, ahead of the market, with no limit on how many you price and 5% commission instead of 15%.',
  open: 'Everything in Pro, plus 3% commission with the card fees on us, first look, the customer’s details, expedited payouts, a county-page listing, market data, council tenders and Books.',
};
const GLYPH: Record<CardTier, string> = { free: '', ...MEMBERSHIP_GLYPHS };
/** A page that centres everything on a phone puts this on a wrapper round the grid. */
export const TIER_CENTRED = s.centred;
/* The header band's colour, one shade a tier. */
const HEAD: Record<CardTier, string> = { free: s.headFree, premium: s.headPremium, open: s.headOpen };

function Tick() {
  return (
    <svg className={s.tick} viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

export function Benefits({ items, plus, flush = false }: { items: ReactNode[]; plus?: string; flush?: boolean }) {
  return (
    <ul className={flush ? `${s.benefits} ${s.benefitsFlush}` : s.benefits}>
      {plus && <li className={s.plus}>{plus}</li>}
      {items.map((b, i) => (
        <li key={i} className={s.benefit}>
          <Tick />
          <span>{b}</span>
        </li>
      ))}
    </ul>
  );
}

/** The grid the three cards sit in. */
export function TierGrid({ children }: { children: ReactNode }) {
  return <div className={s.tiers}>{children}</div>;
}

/**
 * One card. `current` paints it green (theirs, or their pick); `tag` is the
 * pill on its top edge; Open is the featured card unless it is current.
 * `onSelect` makes the whole card clickable — clicks on a control inside
 * are left to the control.
 */
export function TierCard({
  tier,
  current = false,
  tag,
  onSelect,
  children,
}: {
  tier: CardTier;
  current?: boolean;
  tag?: string;
  onSelect?: () => void;
  children: ReactNode;
}) {
  const featured = tier === 'open' && !current;
  const price = tier === 'free' ? null : MEMBERSHIP_PRICES[tier];
  const name = tier === 'free' ? 'Free' : MEMBERSHIP_NAMES[tier];
  const click = onSelect
    ? (e: MouseEvent<HTMLElement>) => {
        if ((e.target as HTMLElement).closest('label, button, a, input')) return;
        onSelect();
      }
    : undefined;
  return (
    <article
      className={[s.tier, current ? s.tierCurrent : featured ? s.tierFeatured : '', onSelect ? s.tierClickable : '']
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={`tier-${tier}`}
      onClick={click}
    >
      {tag ? (
        <span className={current ? `${s.tierTag} ${s.tagCurrent}` : s.tierTag}>{tag}</span>
      ) : featured ? (
        <span className={s.tierTag}>Deal direct</span>
      ) : null}
      <div className={`${s.tierHead} ${HEAD[tier]}`}>
        <h2 id={`tier-${tier}`} className={s.tierName}>
          {GLYPH[tier] && <span className={s.glyph} aria-hidden="true">{GLYPH[tier]}</span>}
          {name}
        </h2>
      </div>
      <p className={s.tierBlurb}>{BLURB[tier]}</p>
      <p className={s.price}>
        <span className={s.priceAmount}>{gbp(price?.monthly ?? 0)}</span>
        <span className={s.pricePer}>a month</span>
      </p>
      {tier === 'free' ? (
        // No yearly line on Free; an empty one keeps the cards' lists level.
        <p className={s.priceAlt} aria-hidden="true">&nbsp;</p>
      ) : (
        <p className={s.priceAlt}>
          or {gbp(price!.annual)} a year, <b>save {gbp(annualSaving(tier))}</b>
        </p>
      )}
      {tier === 'open' ? (
        <Benefits plus="Everything in Pro, plus" items={OPEN_BENEFITS} />
      ) : tier === 'premium' ? (
        <Benefits items={PREMIUM_BENEFITS} />
      ) : (
        <>
          <Benefits items={FREE_BENEFITS} />
          <Benefits plus="Plus every tool on the Info tab" items={FREE_INFO_BENEFITS} />
        </>
      )}
      <div className={s.actions}>{children}</div>
    </article>
  );
}

/** The foot's two plain states, for pages that have nothing to press. */
export function ActionNote({ children }: { children: ReactNode }) {
  return <p className={s.actionNote}>{children}</p>;
}
export function ActionCurrent({ children }: { children: ReactNode }) {
  return <span className={s.actionCurrent}>{children}</span>;
}
