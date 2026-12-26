// Edge Function: drain the pending_emails queue via Resend (spec §4, §8).
//
// State transitions (open_due_jobs / sealed-quote RPCs / admin actions) only
// ever INSERT into pending_emails — never make network calls. This function,
// run on a schedule (pg_cron → pg_net), does the sending, so the DB stays
// fast and transactional.
//
// Guarded by an x-cron-secret header (verify_jwt = false in config.toml) so the
// scheduler can call it without a user JWT. Transient/DNS failures keep the row
// 'pending' and increment attempts; after MAX_ATTEMPTS it becomes 'failed'.
//
// TEST MODE (sealed-quote funnel): while app_config.sq_test_contractor_allowlist
// is a non-empty array, contractor-facing sq_* emails to any other address are
// redirected to the first allowlisted address with the original recipient
// stamped in the subject. Matching already filters at distribution; this is the
// belt-and-braces layer so no code path can spam a real contractor during
// testing.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { drainSms } from './sms.ts';
import { drainPush } from './push.ts';
import { withReference } from './reline.ts';
import { withAppLine } from './appline.ts';

const MAX_ATTEMPTS = 5;
const BATCH = 50;
/** Postgres undefined_column — this function running ahead of its migration. */
const UNDEFINED_COLUMN = '42703';

type PendingEmail = {
  id: string;
  kind: string;
  to_email: string;
  payload: Record<string, unknown>;
  attempts: number;
};

const SITE_URL = (Deno.env.get('SITE_URL') ?? 'https://emmerdaleagriculture.com').replace(/\/$/, '');
// Inbound reply domain for invitation reply-parsing (§17). Unset = no reply_to
// (replies go nowhere special) until the Resend inbound MX is verified.
// The company bank account, for a balance the card route could not take.
// A copy of src/lib/site.ts (this function cannot import from the app) —
// change both together. The reference mirrors paymentReference() there.
const BANK_ACCOUNT_NAME = 'Emmerdale Agriculture Online Ltd';
const BANK_SORT_CODE = '04-00-06';
const BANK_ACCOUNT_NUMBER = '65856946';
function paymentReference(submissionId: unknown): string | null {
  if (typeof submissionId !== 'string' || !submissionId) return null;
  return `EA-${submissionId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}
/**
 * When the balance is due, from the terms the SQL side put on the payload
 * (sq_balance_terms_days). Zero since 2026-10-24: on receipt. A payload
 * without the figure (a deposit email queued before begin_acceptance
 * carried it) says nothing about timing rather than guessing either way.
 */
/** "3 days ago" / "yesterday" / "today", for the overdue alert. */
function daysSince(iso: unknown): string {
  const days = Math.floor((Date.now() - new Date(String(iso)).getTime()) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}
function balanceTerms(p: Record<string, unknown>): string | null {
  if (p.terms_days == null) return null;
  const days = Number(p.terms_days);
  return days > 0 ? `within ${days} days` : 'on receipt';
}

const REPLY_DOMAIN = (Deno.env.get('SQ_INBOUND_REPLY_DOMAIN') ?? '').trim();

// Kinds addressed to contractors within the sealed-quote funnel — the set the
// test-mode redirect applies to. (Open-access kinds like new_job belong to the
// live board and are untouched.)
// Kinds that go to a contractor, so test mode can redirect them. sq_invoice_chase
// belongs here for the same reason as the rest: during testing it must not
// reach a real contractor.
const SQ_CONTRACTOR_KINDS = new Set([
  'sq_paid_only',
  'sq_invitation', 'sq_invitation_reminder',
  'sq_award_won', 'sq_award_lost', 'sq_quote_confirm', 'sq_invoice_chase',
  'sq_invoice_request', 'sq_invoice_received', 'sq_payout_sent',
  'sq_job_amended', 'sq_message_to_contractor',
  'sq_visit_reminder', 'sq_visit_accepted', 'sq_visit_declined',
  'sq_weekly_digest', 'sq_thread_visit_to_contractor', 'sq_job_withdrawn', 'sq_price_passed',
  'sq_price_withdrawn', 'sq_contact_warning', 'directory_enquiry', 'sq_members_first_notice', 'sq_pro_offer',
  // The hay shop's supplier emails (migration 20261217120000_hay_shop).
  'hay_order_new', 'hay_fulfil_reminder', 'hay_refunded_supplier', 'hay_order_confirmed', 'hay_payout_sent',
  // Priced a hay job with no bales listed (20261226150000).
  'hay_stock_invite',
]);

/** The customer's reason for passing on a price, in the contractor's email. */
const PASS_REASON: Record<string, string> = {
  too_expensive: 'it was more than they wanted to pay',
  too_far: 'they felt you were too far away',
  visit_first: 'they wanted someone to see the site before pricing',
  terms: 'something in the price or the note didn’t suit them',
  other: 'they didn’t say why',
};

/**
 * Tom's line, for the customer-facing follow-ups that offer a call.
 *
 * Duplicated from src/lib/site.ts (PHONE_DISPLAY) because this is a Deno edge
 * function and cannot import from the Next app. If the number changes there,
 * it has to change here too — there is no build step that would catch it.
 */
const PHONE_DISPLAY = '07825 156062';

/**
 * "£1,250" / "£1,252.50" from pence, and "—" when the payload has no usable
 * figure — never "£0", which would read as a real amount of nothing.
 *
 * This used to be shadowed by a local `gbp` inside render(), so every price in
 * every email rendered as "£1250.00": no thousands separator and forced pence,
 * disagreeing with formatGBP() in the app for the same number. The local one is
 * gone; its "—" guard for a missing value moved in here.
 */
function gbp(pence: unknown): string {
  if (typeof pence !== 'number' || !Number.isFinite(pence)) return '—';
  const pounds = Math.floor(pence / 100);
  const rem = pence % 100;
  const grouped = pounds.toLocaleString('en-GB');
  return rem ? `£${grouped}.${String(rem).padStart(2, '0')}` : `£${grouped}`;
}

/**
 * " (includes VAT)" / " (no VAT)", or "" when the price was taken before the
 * tick box existed — same states as contractor_quotes.price_basis. Says only
 * whether VAT is in the figure. Returns the bracketed suffix so call sites read
 * `${gbp(x)}${vatSuffix(p.price_basis)}`.
 *
 * Duplicated from src/lib/sealedQuotes/money.ts (vatNote) for the same reason
 * as PHONE_DISPLAY above: this is a Deno edge function and cannot import from
 * the Next app. If the wording changes there it has to change here too.
 */
function vatSuffix(basis: unknown): string {
  switch (basis) {
    case 'inc_vat':
      return ' (includes VAT)';
    case 'no_vat':
      return ' (no VAT)';
    default:
      return '';
  }
}

/** "23 November 2026" in London, for a receipt. */
function receiptDate(iso: unknown): string {
  const d = new Date(typeof iso === 'string' || typeof iso === 'number' ? iso : Date.now());
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric',
  });
}

/**
 * Who was paid, at the foot of every receipt. A copy of COMPANY_LEGAL_NAME,
 * COMPANY_NUMBER and COMPANY_ADDRESS_LINES in src/lib/site.ts (this function
 * cannot import from the app) — change both together.
 */
const RECEIPT_FOOTER =
  `Paid to Emmerdale Agriculture Online Ltd, Company No. 17435453\n` +
  `The Old Poultry Shed, Upper Slackstead Farm, Farley Lane, Braishfield, ` +
  `Hampshire, SO51 0QL\n\n` +
  `Keep this email for your records. Questions about a payment: reply to this email.`;

/**
 * Hay shop wording (migration 20261217120000_hay_shop). "25 small bales of
 * hay" — mirrors balesPhrase() in src/lib/hay/catalog.ts.
 */
const HAY_SIZE: Record<string, string> = { small: 'small', round: 'round', large_square: 'large square' };
/** "wrapped_haylage" → "wrapped haylage": stored values are words joined by _. */
function hayForage(p: Record<string, unknown>): string {
  return String(p.forage || 'hay').replace(/_/g, ' ');
}
function hayBales(p: Record<string, unknown>): string {
  const n = Number(p.bales) || 0;
  return `${n} ${HAY_SIZE[String(p.bale_size)] ?? String(p.bale_size ?? '')} bale${n === 1 ? '' : 's'} of ${hayForage(p)}`;
}
function hayLines(p: Record<string, unknown>): string {
  return (
    `${hayBales(p)} at ${gbp(p.unit_price_pence)} each: ${gbp(p.goods_pence)}\n` +
    (p.fulfilment === 'delivery' ? `Delivery: ${Number(p.delivery_pence) ? gbp(p.delivery_pence) : 'free'}\n` : '') +
    `Service and card charge: ${gbp(p.fee_pence)}\n` +
    `Total paid: ${gbp(p.total_pence)}\n`
  );
}
const hayOrderLink = (p: Record<string, unknown>) => `${SITE_URL}/hay-bales/orders/${p.token ?? ''}`;

function areaLine(p: Record<string, unknown>): string {
  if (p.area_mapped_value) return `${p.area_mapped_value} acres (measured from a drawn boundary)`;
  if (p.area_value) return `${p.area_value} ${p.area_unit === 'linear_m' ? 'metres' : p.area_unit ?? ''}`;
  return 'not stated';
}

/**
 * HTML twin of the plain-text body. Escapes the text, turns URLs into real
 * anchors, keeps the text version as the fallback part.
 */
function toHtml(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const linked = escaped.replace(
    /https?:\/\/[^\s]+/g,
    (url) => `<a href="${url}" style="color:#2f6f3e;">${url}</a>`,
  );
  return (
    `<div style="font-family:-apple-system,'Segoe UI',Roboto,sans-serif;` +
    `font-size:15px;line-height:1.65;color:#1f2a1f;max-width:560px;">` +
    linked.replace(/\n/g, '<br>') +
    `</div>`
  );
}

// Returns null for an unknown kind: the row is marked failed immediately. A
// typo'd kind used to send a useless generic email — silently.
/** "Thu 9 Oct, 10:30" in London, from an ISO timestamp. */
function visitWhen(iso: unknown): string {
  if (typeof iso !== 'string') return 'the agreed time';
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * The price and link that close every Open offer, so the two emails that
 * make one (sq_contact_warning, application_approved) can't quote different
 * terms. `billedPremium` = Stripe bills them for Premium: a prorated move up;
 * anyone else (free, or a comp) is told the price and what it includes.
 */
/**
 * The Premium pitch for a free contractor at the moments the members' head
 * start is concrete: the market-open invitation, the digest's members-first
 * count and the members-first notice. One copy, so a price change is one edit
 * (stripe.ts holds the real prices: premium_monthly_2900 / premium_annual_19900).
 */
const PREMIUM_PITCH =
  `Pro members see every new job the moment it arrives, ahead of the rest of the ` +
  `network, and pay 5% commission instead of 15%. It’s £29 a month or £199 a year: ` +
  `${SITE_URL}/account/membership`;

function openOfferClose(billedPremium: boolean): string {
  return (
    (billedPremium
      ? `You’re on Pro now, so it’s a move up to £69 a month or £399 a year, prorated ` +
        `against what you’ve already paid.`
      : `It’s £69 a month or £399 a year, and it includes everything in Pro: first ` +
        `refusal on new jobs and 5% commission instead of 15%.`) +
    `\n\n` +
    `${billedPremium ? 'Move up to Premium' : 'Join Premium'}: ${SITE_URL}/account/membership`
  );
}

/** A head start in plain words: "40 minutes", "6 hours", "3 days". */
function headStart(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return 'a while';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 48) {
    const h = Math.round(hours);
    return `${h} hour${h === 1 ? '' : 's'}`;
  }
  return `${Math.round(hours / 24)} days`;
}

function render(kind: string, p: Record<string, unknown>): { subject: string; text: string } | null {
  const title = String(p.title ?? 'a job');
  const where = [p.town, p.postcode_district].filter(Boolean).join(', ') || String(p.county ?? '');
  const jobLink = p.job_id ? `${SITE_URL}/jobs/${p.job_id}` : `${SITE_URL}/jobs`;
  const signIn = `Sign in to view it: ${jobLink}`;
  const first = p.contact_name ? String(p.contact_name).split(/\s+/)[0] : 'there';
  const portal = `${SITE_URL}/my/${p.client_token ?? ''}`;

  switch (kind) {
    // ── Open-access board (existing) ──────────────────────────────────────
    case 'new_job':
      return {
        subject: `New job in your area: ${title}`,
        text:
          `A new job has been posted in one of your counties.\n\n` +
          `${title}\n${where}\n\n` +
          `Open it to see the full details and the customer's contact. The ` +
          `customer chooses who they hire, so it pays to get in touch early.\n\n${signIn}`,
      };
    case 'exclusive_new':
      return {
        subject: `Exclusive access (12h head start): ${title}`,
        text:
          `As a paid member you get first access to this new job${where ? ` in ${where}` : ''}, ` +
          `before it opens to the rest of the network.\n\n` +
          `${title}\n\nGet in touch with the customer before anyone else.\n\n${signIn}`,
      };
    case 'new_lead':
      return {
        subject: `New lead: ${p.full_name ?? 'enquiry'}`,
        text:
          `A new lead has arrived in the approval queue.\n\n` +
          `Name: ${p.full_name ?? '?'}\n` +
          (p.job_hint ? `Wants: ${p.job_hint}\n` : '') +
          `\nReview it at ${SITE_URL}/admin/leads: publish it as a job or dismiss it.`,
      };
    case 'booked_flag':
      return {
        subject: `Booked-in-window: ${title}`,
        text:
          `A paid member has marked "${title}" as booked during the exclusive window. ` +
          `Review it at ${SITE_URL}/admin/jobs and withdraw the job to confirm.`,
      };
    // A contractor whose address bounced, proving a working one from
    // /account. The only kind allowed through to an undeliverable address
    // (see the dead-address check below): opening this link is how that
    // address gets cleared.
    case 'contractor_email_verify':
      return {
        subject: 'Confirm your email address to start getting jobs again',
        text:
          `Hi ${first},\n\n` +
          `You asked us to send job invitations for ${p.business_name ?? 'your business'} ` +
          `to this address. Open the link below and press Confirm, and we'll start ` +
          `sending you jobs again, including any still open in your counties:\n\n` +
          `${SITE_URL}/account/confirm-email/${p.token ?? ''}\n\n` +
          `The link works for 24 hours. If you didn't ask for this, ignore it ` +
          `and nothing will change.`,
      };
    /**
     * A contractor's message to a customer before award was refused for a
     * contact detail or another channel, and their messages are now held
     * for approval (offPlatformAlert.ts holdAfterContactAttempt). Says what
     * happened and why, once, and offers the honest route to the same
     * thing: Open membership puts the customer's details on every
     * invitation. p.tier is what they hold now ('premium' or null), so the
     * invitation is worded as a move up or a join.
     */
    case 'sq_contact_warning': {
      // messageText.ts files "give me a call" and "message me on WhatsApp"
      // under the phone rule too, so that branch must not claim a number.
      const what =
        p.rule === 'phone'
          ? 'a phone number, or an invitation to talk somewhere else'
          : p.rule === 'email_or_link'
            ? 'an email address, a link or another way to get in touch'
            : p.rule === 'postcode'
              ? 'a full postcode'
              : 'a way to get in touch outside the site';
      const heldUntil = p.held_until
        ? new Date(String(p.held_until)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Europe/London' })
        : null;
      const premium = p.billed_premium === true;
      return {
        subject: 'A message to a customer was held. The proper way to swap details',
        text:
          `Hello${p.business_name ? ` ${p.business_name}` : ''},\n\n` +
          `A message you sent to a customer today included ${what}. Until a job is booked, ` +
          `messages between you and the customer go through the site, and we don't pass on ` +
          `contact details either way: it's clause 8 of the contractor terms. The message ` +
          `wasn't delivered, and ${heldUntil ? `until ${heldUntil}` : 'for the next 30 days'} your ` +
          `messages to customers will be checked by us before they're passed on, so replies may ` +
          `take a few hours to arrive.\n\n` +
          `We do it because the customer pays us, we carry the insurance on every job and we ` +
          `chase the balance, and none of that works for a job arranged privately.\n\n` +
          `If it happens a second time, you'll still receive every job, but you'll need a paid ` +
          `membership to price them or to message customers. That puts a lot at stake for the ` +
          `sake of one job. As an example: six jobs from us over the next 12 months, at an ` +
          `average of £500 a job, is £3,000 of work.\n\n` +
          `If you'd rather ring customers and agree the work directly, that's exactly what Premium ` +
          `membership is for: the customer's name, phone and email on every job you're invited ` +
          `to, the moment it arrives, and you can agree the work with them directly with ` +
          `nothing added on top, or send a price through us at 5% as usual. ` +
          openOfferClose(premium) +
          `\n\n` +
          `If the message was refused by mistake, reply to this email and we'll look at it.`,
      };
    }

    /**
     * A second attempt to pass contact details or take a job off the site
     * (offPlatformAlert.ts strikeAfterAttempt): contractors.paid_only_since
     * is set, and pricing or pre-award messages now need a paid membership.
     * Only sent to a contractor with no membership.
     */
    case 'sq_paid_only': {
      return {
        subject: 'You now need a paid membership to price jobs',
        text:
          `Hello${p.business_name ? ` ${p.business_name}` : ''},\n\n` +
          `A message of yours has been refused for a second time for trying to pass contact ` +
          `details to a customer, or to arrange work or payment outside the site. That is ` +
          `against clauses 7 and 8 of the contractor terms, and we wrote to you about it the first time.\n\n` +
          `From now on:\n` +
          `- You still receive every job in your area, as before.\n` +
          `- To send a price, or to message a customer before a job is booked, you need a paid ` +
          `membership.\n` +
          `- Jobs you have already won are not affected.\n\n` +
          `Pro is £29 a month or £199 a year: first refusal on new jobs and 5% commission ` +
          `instead of 15%. Premium is £69 a month or £399 a year: everything in Pro, plus the ` +
          `customer's name, phone and email on every job you're invited to, so you can ring ` +
          `them and agree the work directly.\n\n` +
          `Join here and you can price straight away: ${SITE_URL}/account/membership\n\n` +
          `If you think the message was refused by mistake, reply to this email and we'll look at it.`,
      };
    }

    /**
     * Approval, and the one moment a new contractor is certainly reading:
     * p.open_offer is set for anyone who doesn't hold Open (a comp counts as
     * holding it), and p.billed_premium words it as a prorated move up. Both
     * are false when the admin action couldn't look them up, so a paying
     * member is never pitched the wrong thing.
     */
    case 'application_approved': {
      const offer =
        p.open_offer === true
          ? `\n\n` +
            `One more thing. Premium membership puts the customer’s name, phone and email on ` +
            `every job you’re invited to, the moment it arrives, so you can ring them and agree ` +
            `the work directly with nothing added on top, or send a price through us at 5% as ` +
            `usual. Premium members see new jobs first, ahead of Pro, and get market data for ` +
            `their area. They’re also listed on our county pages with a link to their own ` +
            `website, which helps their site show up in Google as well as sending customers’ ` +
            `enquiries straight to them. ` +
            openOfferClose(p.billed_premium === true)
          : '';
      return {
        subject: `You’re approved: welcome to the network`,
        text:
          `Your application has been approved. You’ll now be emailed when a job is ` +
          `posted in one of your counties, and any jobs already open there are on ` +
          `their way to you now.\n\n` +
          `Sign in to see your jobs: ${SITE_URL}/invitations` +
          offer,
      };
    }

    /**
     * A contractor who applied through the app (submitApplicationAction in
     * src/app/(frontend)/app/apply). The app sells no memberships (Apple
     * 3.1.1, and Google's billing rule), so this is where they learn what the
     * tiers give and where to buy one. The perks mirror TierCard.tsx and the
     * prices MEMBERSHIP_PRICES: change them together. The link goes through
     * /go/membership, which the apps don't claim, so it opens in the browser.
     */
    case 'contractor_app_welcome': {
      const hi = p.contact_name ? `Hi ${String(p.contact_name).split(/\s+/)[0]},` : 'Hello,';
      return {
        subject: 'Welcome to Emmerdale Agriculture',
        text:
          `${hi}\n\n` +
          `Welcome aboard, and thank you for applying through the app. We check every ` +
          `application by hand, and we’ll email you as soon as yours is approved. From then ` +
          `on, jobs in your area for the work you do will arrive in the app.\n\n` +
          `You’ve joined on a free account. Here’s what each membership gives you.\n\n` +
          `FREE: nothing to pay\n` +
          `- Every job in your area for your services, once members have had first refusal\n` +
          `- Price or message on up to 4 jobs a month\n` +
          `- The customer pays 15% commission, capped at £200, plus card fees\n\n` +
          `PRO: £29 a month, or £199 a year (save £149)\n` +
          `- First refusal on new jobs in your area, ahead of the rest of the network\n` +
          `- Price as many jobs as you like, with no monthly limit\n` +
          `- The customer pays 5% commission instead of 15%, capped at £100, plus card fees\n` +
          `- Photograph a weed on the Info tab and have it named\n\n` +
          `PREMIUM: £69 a month, or £399 a year (save £429)\n` +
          `Everything in Pro, plus:\n` +
          `- First look at new jobs, up to 12 hours before Pro members in the same area\n` +
          `- The customer’s name, phone and email on every job you’re invited to, so you can ` +
          `ring them and agree the work directly\n` +
          `- 3% commission (£25 minimum, capped at £100), and we pay the card fees\n` +
          `- Expedited payouts: paid as soon as the customer’s payment goes through\n` +
          `- A listing on our county pages, with a link to your own website\n` +
          `- Market data for your area, council tenders on your patch, and Books, our ` +
          `bookkeeping for contractors\n\n` +
          `On hay, straw and haylage the customer pays £2 a bale, whichever account you’re on.\n\n` +
          `WHY YOU CAN’T UPGRADE IN THE APP\n` +
          `Apple and Google take a cut of up to 30% of every subscription sold inside an app. ` +
          `We’d rather not pass that cost on to you, so memberships are sold on our website ` +
          `only, at the prices above.\n\n` +
          `See the plans and upgrade on the website: ${SITE_URL}/go/membership\n\n` +
          (p.provider === 'apple' || p.provider === 'google'
            ? `Sign in there with ${p.provider === 'apple' ? 'Apple' : 'Google'}, as you do in the app. `
            : `Sign in there with the same email address you use in the app. If you sign in to ` +
              `the app with an emailed code, you won’t have a password yet: tap “Forgot ` +
              `password?” on the sign-in page and we’ll email you a link to set one.\n\n`) +
          `You can cancel from your ` +
          `account at any time, and if your application isn’t approved, a membership you’ve ` +
          `paid for is refunded automatically.\n\n` +
          `Any questions, just reply to this email.`,
      };
    }

    /**
     * Someone made an account and never finished signing up: no contractors
     * row, no customers row (queue_signup_chasers, migration
     * 20261219120000_signup_chaser). One per account, ever, and it says so.
     *
     * intent 'contractor': a website contractor sign-up, so it asks them to
     * finish applying. 'unknown': an app sign-in that never said which side
     * it was on, so it offers both ways rather than guessing.
     *
     * The link is /login?next=/onboarding: a signed-in visitor goes straight
     * through, the app claims /login* and its /onboarding sends app users to
     * /app/apply. "No insurance certificate or bank details" is true of both
     * forms since PR #484; change it if either form asks again.
     */
    case 'signup_chaser': {
      const name = p.full_name ? String(p.full_name).split(/\s+/)[0] : null;
      const hi = name ? `Hi ${name},` : 'Hello,';
      const finish = `${SITE_URL}/login?next=/onboarding`;
      const signIn =
        p.provider === 'apple'
          ? 'Sign in with Apple, as you did before.'
          : p.provider === 'google'
            ? 'Sign in with Google, as you did before.'
            : 'Sign in with this email address.';
      const close =
        `If you'd rather talk it through, call me on ${PHONE_DISPLAY}.\n\n` +
        `And if you've changed your mind, just ignore this. It's the only reminder we'll send.\n\n` +
        `All the best,\nTom Oswald\nEmmerdale Agriculture\n${PHONE_DISPLAY}`;
      if (p.intent === 'contractor') {
        return {
          subject: 'Finish joining Emmerdale Agriculture',
          text:
            `${hi}\n\n` +
            `It's Tom here from Emmerdale Agriculture.\n\n` +
            `You made an account with us but didn't quite get to the end of signing up, ` +
            `so we can't send you any jobs yet.\n\n` +
            `The rest takes a couple of minutes: your business name, the work you do and ` +
            `the area you cover. We don't need your insurance certificate or bank details ` +
            `to join, and it's free.\n\n` +
            `Finish here: ${finish}\n${signIn}\n\n` +
            `Once we've checked your details, jobs in your area for the work you do come ` +
            `to you to price.\n\n` +
            close,
        };
      }
      return {
        subject: 'You started signing up to Emmerdale Agriculture',
        text:
          `${hi}\n\n` +
          `It's Tom here from Emmerdale Agriculture.\n\n` +
          `You made an account with us but didn't get any further, so I wanted to check ` +
          `you found what you were after.\n\n` +
          `IF YOU RUN A CONTRACTING BUSINESS\n` +
          `Finish applying and jobs in your area for the work you do come to you to ` +
          `price. It takes a couple of minutes, it's free, and we don't need your ` +
          `insurance certificate or bank details to join.\n` +
          `${finish}\n${signIn}\n\n` +
          `IF YOU NEED WORK DONE\n` +
          `Tell us about the job and contractors who cover your area will price it. ` +
          `There's no charge for asking, and no obligation to accept.\n` +
          `${SITE_URL}/start\n\n` +
          close,
      };
    }

    // ── /start funnel: customer-facing ───────────────────────────────────

    /**
     * Someone described a job, gave us their name and email, and never
     * pressed Send. The details are on the draft because the confirm screen
     * saves them on blur; this is the one message that asks them to finish.
     *
     * Written as a hand back rather than a sales push, because that is what
     * it is: their words are still in the form, and the link puts them back
     * in front of it. One per draft — job_submissions.draft_chased_at makes
     * sure of that — and it says how to be left alone, because they never
     * completed anything and are owed the easy exit.
     */
    case 'job_draft_chaser': {
      const what = p.service ? String(p.service) : 'your job';
      const near = p.postcode ? ` at ${p.postcode}` : '';
      return {
        subject: `Your ${what} enquiry: shall we finish it off?`,
        text:
          `Hi ${first},\n\n` +
          `It's Tom here from Emmerdale Agriculture.\n\n` +
          `You started telling us about ${what}${near} but didn't quite get to the ` +
          `end, so nothing has gone out to any contractors yet.\n\n` +
          `Everything you typed is still saved. Pick it up here and it takes about ` +
          `a minute:\n${SITE_URL}/start/resume/${p.submission_id ?? ''}\n\n` +
          `Once it's sent, contractors who cover your area price it and you compare ` +
          `them on one page. There's no charge for asking, and no obligation to ` +
          `accept any of them.\n\n` +
          `If you'd rather talk it through, call me on ${PHONE_DISPLAY}.\n\n` +
          `And if you've changed your mind or sorted it elsewhere, just ignore this. ` +
          `It's the only reminder we'll send.\n\n` +
          `All the best,\nTom Oswald\nEmmerdale Agriculture\n${PHONE_DISPLAY}`,
      };
    }

    // ── Sealed-quote funnel: contractor-facing ────────────────────────────
    case 'sq_invitation': {
      const dist = p.distance_miles != null ? ` (${p.distance_miles} miles from your base)` : '';
      // late_join: invited to a job already out when they were approved or
      // added the county, so its 7 days are part-spent — give the real close.
      const closes = p.expires_at
        ? new Date(String(p.expires_at)).toLocaleDateString('en-GB', {
            weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London',
          })
        : null;
      const deadline = p.late_join && closes ? `Pricing closes ${closes}` : 'Price it within 7 days';
      // direct: offered to this contractor alone first — a repeat the customer
      // asked them for again, or (first_refusal) a new job before the market.
      const opens = p.market_opens_at
        ? new Date(String(p.market_opens_at)).toLocaleString('en-GB', {
            weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
            timeZone: 'Europe/London',
          })
        : p.first_refusal ? 'the next 24 hours' : 'the next 48 hours';
      // The no-reply deadline (reply_by, from the window's start): a member
      // invited at the Open hand-off has less than the full 24 hours.
      const replyBy = p.reply_by
        ? `by ${new Date(String(p.reply_by)).toLocaleString('en-GB', {
            weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/London',
          })}`
        : 'within 24 hours';
      const replied = p.reply_by ? 'has by then' : 'responds in 24 hours';
      const lastTime = p.last_job_at
        ? new Date(String(p.last_job_at)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Europe/London' })
        : null;
      return {
        subject: p.open_first
          ? `Premium members first: ${p.service ?? 'land work'}, ${p.county ?? ''}${dist}`
          : p.premium
          ? `Members’ first look: ${p.service ?? 'land work'}, ${p.county ?? ''}${dist}`
          : p.first_refusal
          ? `New job, offered to you first: ${p.service ?? 'land work'}, ${p.county ?? ''}${dist}`
          : p.direct
            ? `A previous customer wants you again: ${p.service ?? 'land work'}, ${p.county ?? ''}`
            : `Job to price: ${p.service ?? 'land work'}, ${p.county ?? ''}${dist}`,
        text:
          (p.open_first
            ? `A job in your area needs pricing. As a Premium member you see it before ` +
              `anyone else: Pro members in ${p.open_first_hours ?? 12} hours, everyone ` +
              `else after that.\n\n`
            : p.premium
            ? `A job in your area needs pricing. As a Pro member you see it before ` +
              `the rest of the market.\n\n`
            : p.first_refusal
            ? `A new job in your area needs pricing, and it’s offered to you before anyone else.\n\n`
            : p.direct
            ? `A customer you’ve done this job for has asked for you again, so it’s offered ` +
              `to you first.` +
              (p.last_price_pence
                ? ` Last time${lastTime ? ` (${lastTime})` : ''} you priced it at ${gbp(p.last_price_pence)}.`
                : '') +
              `\n\n`
            : p.late_join
              ? `A job in your area is still open for pricing. It went out before you joined ` +
                `this county, so you’re seeing it now.\n\n`
              // members_first (open_submission_to_market): a premium window
              // ran and ended before this contractor was invited.
              : p.members_first
                ? `A job in your area needs pricing. Members near you were offered it first, ` +
                  `and it’s now open to everyone.\n\n`
                : `A job in your area needs pricing.\n\n`) +
          `In their words: “${p.description ?? '—'}”\n\n` +
          // The label can now be the customer's own words, when they were short
          // enough to read as a service name — so it can be word-for-word the
          // description printed directly above. Don't say it twice.
          (p.service && p.service !== p.description ? `Work:      ${p.service}\n` : '') +
          // Further services the customer also wants on the same job
          // (operator-set, sq_job_facts.also_services): the contractor who
          // skims the subject line should still learn the job is bigger.
          (Array.isArray(p.also_services) && p.also_services.length
            ? `Also:      ${(p.also_services as string[]).join(', ')}\n`
            : '') +
          // Omitted entirely for work that is not measured by the acre —
          // twenty bales of hay have no area, and "not stated" reads as a
          // customer who withheld something. Only an explicit false drops it:
          // an unclassified job genuinely does not have a known area.
          // A length is the quantity a per-metre job is priced on (fencing,
          // hedges, ditches), so it shows even though the work isn't by area.
          (p.area_priced === false && !(p.area_unit === 'linear_m' && p.area_value)
            ? ''
            : `${p.area_unit === 'linear_m' ? 'Length:    ' : 'Area:      '}${areaLine(p)}\n`) +
          // The customer's answers to the service's own questions — the weeds
          // on a spraying job, the fence type and height on a fencing one.
          (p.details
            ? String(p.details)
                .split('\n')
                .map((l) => `  ${l}\n`)
                .join('')
            : '') +
          // County-only jobs (portal enquiries publish no postcode, because
          // the customer's postcode is not always the job's location) would
          // otherwise read "Where: —, Devon".
          `Where:     ${[p.postcode_district, p.county].filter(Boolean).join(', ') || 'see notes'}` +
          (p.open_member
            ? ` (the customer’s name, number and address are on the job page)\n`
            : ` (the full address comes if you win the job)\n`) +
          `When:      ${p.urgency ?? 'not stated'}${p.target_date ? ` (by ${p.target_date})` : ''}\n` +
          (p.gate_width ? `Access:    ${p.gate_width} gate\n` : '') +
          (p.access_notes ? `Notes:     ${p.access_notes}\n` : '') +
          (p.obstacles ? `Obstacles: ${p.obstacles}\n` : '') +
          (p.open_first
            ? `\nOnly Premium members have it for the next ${p.open_first_hours ?? 12} hours, ` +
              `then Pro members join, sooner if every Premium member has priced or passed. ` +
              `Price it or message the customer ${replyBy} and it stays with members ` +
              `until ${opens}, or until you’ve all priced or passed. A text left untapped for ` +
              `2 hours counts as a pass, and so does opening the job and not pricing, passing ` +
              `or messaging the customer within 6 hours. If no member ${replied} it goes to ` +
              `other contractors in the area. Your price carries 5% commission, not 15%.\n\n`
            : p.premium
            ? `\nOnly members have it. Price it or message the customer ${replyBy} ` +
              `and it stays that way until ${opens}, or until you’ve all priced or ` +
              `passed. A text left untapped for 2 hours counts as a pass, and so does opening ` +
              `the job and not pricing, passing or messaging the customer within 6 hours. If no ` +
              `member ${replied} it goes to other contractors in the area. Your price ` +
              `carries 5% commission, not 15%.\n\n`
            : p.direct
            ? `\nIt’s yours alone until ${opens}. Price it or pass by then. After that it ` +
              `goes to other contractors in the area.\n\n`
            : `\nFirst come, first served: the customer sees prices as they arrive and can ` +
              `accept at any moment. ${deadline}, but the sooner you price, ` +
              `the better your chances.\n\n`) +
          // Open members: the details are on the page, so say so before the
          // link — the point of the membership is to pick up the phone.
          (p.open_member
            ? `As a Premium member you have the customer’s contact details on the job page, so ` +
              `you can get in touch and agree the work with them directly.\n\n`
            : '') +
          `Price it: ${SITE_URL}/quote/${p.token}\n\n` +
          `Photos, a satellite view of the drawn boundary and the full spec are on that page.\n\n` +
          // Members in range had this job before it reached them: the one
          // moment the head start is concrete, so membership is offered here
          // and nowhere else in the ordinary invitation.
          (p.members_first
            ? `Members in your area saw this job before you did. ${PREMIUM_PITCH}\n\n`
            : '') +
          // The spec above is enough to know it is not for you. Until now that
          // meant nothing to click, so a deliberate no looked like an unread
          // email. One tap, no login, undo on the page it lands on.
          `Not one for you? Say so here and we'll stop chasing this one: ${SITE_URL}/quote/${p.token}/pass`,
      };
    }
    /**
     * A premium window has outlasted the untapped-text rule, so the job will
     * sit with members for the no-reply rule at least (sq_members_first_notice,
     * from the direct-window tick). The free contractors in range hear what
     * happened, as fact and not forecast: no promise it will reach them, the
     * date it opens by if it does, and the membership that would have had
     * it. sq_job_facts carries nothing about the customer.
     */
    /**
     * The standalone Pro offer (20261117150000), and the only email that is
     * about membership and nothing else. It lists the jobs this contractor
     * got after Pro members already had them, with the gap in hours. The
     * figures are from their own invitations, so every line is checkable.
     * The link goes through /go/pro/<offer id> so taps are counted per send.
     * A preview has no offer row, so it links straight to the page.
     */
    case 'sq_pro_offer': {
      const jobs = Array.isArray(p.jobs) ? (p.jobs as Record<string, unknown>[]) : [];
      const n = Number(p.job_count ?? jobs.length);
      const hi = p.contact_name ? `Hi ${String(p.contact_name).split(/\s+/)[0]},` : 'Hello,';
      const lines = jobs.map((j, i) => {
        const when = j.sent_at
          ? new Date(String(j.sent_at)).toLocaleDateString('en-GB', {
              weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London',
            })
          : null;
        return (
          `${i + 1}. ${j.service ?? 'Land work'}: ${[j.postcode_district, j.county].filter(Boolean).join(', ')}\n` +
          `   Reached you ${headStart(Number(j.hours_behind))} after members${when ? ` (${when})` : ''}`
        );
      });
      const link = p.preview || !p.offer_id
        ? `${SITE_URL}/account/membership`
        : `${SITE_URL}/go/pro/${p.offer_id}`;
      const subject = `${n} job${n === 1 ? '' : 's'} reached members before you this month`;
      const text =
        `${hi}\n\n` +
        `In the last 30 days you were invited to price ${n} job${n === 1 ? '' : 's'} that ` +
        `members of the network had already been sent. ${n === 1 ? 'They had it' : 'Typically they had each one'} ` +
        `${headStart(Number(p.median_hours))} before you did.\n\n` +
        `${lines.join('\n\n')}\n` +
        (n > jobs.length ? `   …and ${n - jobs.length} more.\n` : '') +
        `\n` +
        `Pro members are sent new jobs in their area before contractors who aren’t members, and pay 5% ` +
        `commission instead of 15% on work they win. It’s £29 a month or £199 a year, and you ` +
        `can cancel from your account whenever you like.\n\n` +
        `See Pro: ${link}\n\n` +
        `We send this at most once every two months, and only when there’s something to show. ` +
        `It comes with your job emails, so turning those off in your account stops this too.`;
      return p.preview
        ? { subject: `[Preview for ${p.business_name ?? 'a contractor'}] ${subject}`, text }
        : { subject, text };
    }
    case 'sq_members_first_notice': {
      const n = Number(p.members_invited ?? 1);
      const opens = p.market_opens_at
        ? new Date(String(p.market_opens_at)).toLocaleString('en-GB', {
            weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
            timeZone: 'Europe/London',
          })
        : null;
      return {
        subject: `Members have first look at a job in ${p.county ?? 'your area'}: ${p.service ?? 'land work'}`,
        text:
          `A new job in your area went to ${n === 1 ? 'a member' : 'members'} of the network first, ` +
          `so you haven’t been invited to price it yet.\n\n` +
          `In their words: “${p.description ?? '—'}”\n\n` +
          (p.service && p.service !== p.description ? `Work:      ${p.service}\n` : '') +
          (Array.isArray(p.also_services) && p.also_services.length
            ? `Also:      ${(p.also_services as string[]).join(', ')}\n`
            : '') +
          (p.area_priced === false && !(p.area_unit === 'linear_m' && p.area_value)
            ? ''
            : `${p.area_unit === 'linear_m' ? 'Length:    ' : 'Area:      '}${areaLine(p)}\n`) +
          `Where:     ${[p.postcode_district, p.county].filter(Boolean).join(', ') || 'see notes'}\n` +
          `When:      ${p.urgency ?? 'not stated'}${p.target_date ? ` (by ${p.target_date})` : ''}\n\n` +
          `If ${n === 1 ? 'they don’t take' : 'none of them takes'} it, the job opens to ` +
          `everyone in range${opens ? `, by ${opens} at the latest` : ''} and often sooner, and ` +
          `you’ll get the usual invitation then. There’s nothing to do now.\n\n` +
          `${PREMIUM_PITCH}\n\n` +
          `You get job emails because they’re on in your account. You can turn them off there: ` +
          `${SITE_URL}/account`,
      };
    }
    // A day on, still unopened, and the job is short of prices. Once only —
    // the SQL side keys it on (job, contractor) — and never for a job that
    // already has enough prices to give the customer a choice.
    case 'sq_invitation_reminder': {
      const dist = p.distance_miles != null ? `, ${p.distance_miles} miles from your base` : '';
      const prices = Number(p.prices_so_far ?? 0);
      // Sent a day ago at the earliest, three at the latest — say which.
      const sentDay = p.sent_at
        ? new Date(String(p.sent_at)).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/London' })
        : null;
      const closes = p.expires_at
        ? new Date(String(p.expires_at)).toLocaleDateString('en-GB', {
            weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London',
          })
        : null;
      return {
        subject: `Still open: ${p.service ?? 'land work'}, ${p.county ?? ''}${dist}`,
        text:
          `The job we sent you${sentDay ? ` on ${sentDay}` : ''} is still open` +
          (prices === 0
            ? ` and nobody has priced it yet.`
            : prices === 1
              ? ` and only one price is in.`
              : ` and only ${prices} prices are in.`) +
          ` A price now has a good chance.\n\n` +
          `In their words: “${p.description ?? '—'}”\n` +
          `Where:     ${[p.postcode_district, p.county].filter(Boolean).join(', ') || 'see notes'}\n` +
          `When:      ${p.urgency ?? 'not stated'}${p.target_date ? ` (by ${p.target_date})` : ''}\n` +
          (closes ? `Pricing closes ${closes}.\n` : '') +
          `\nPrice it: ${SITE_URL}/quote/${p.token}\n\n` +
          `Not one for you? Say so here and we'll stop chasing this one: ${SITE_URL}/quote/${p.token}/pass\n\n` +
          `This is the only reminder we'll send for this job.`,
      };
    }
    case 'sq_award_won':
      return {
        subject: `You’ve got the job: ${p.service ?? 'land work'}`,
        text:
          `The customer accepted your price and has paid their deposit. You’re paid ` +
          `your full price once the job is done, they’ve confirmed it, the balance has ` +
          `cleared and your invoice is in.\n\n` +
          `Customer:  ${p.contact_name ?? '—'}\n` +
          `Phone:     ${p.contact_phone ?? '—'}\n` +
          `Email:     ${p.contact_email ?? '—'}\n` +
          `Postcode:  ${p.postcode ?? '—'}\n` +
          (p.gate_w3w ? `Gate:      ///${p.gate_w3w}\n` : '') +
          `Your price: ${gbp(p.contractor_price_pence)}${vatSuffix(p.price_basis)}\n\n` +
          `Contact them within 24 hours to arrange the work, and log that you have ` +
          `here: ${SITE_URL}/won`,
      };
    case 'sq_award_lost':
      return {
        subject: `Job taken: ${p.service ?? 'land work'}, ${p.postcode_district ?? ''}`,
        text:
          `The customer went with another price on this one. With first-come jobs, ` +
          `that happens. Thanks for pricing it; we’ll send you the next job in your area.`,
      };
    case 'sq_quote_confirm':
      return {
        subject: `Confirm your price: ${gbp(p.amount_pence)} for ${p.service ?? 'the job'}`,
        text:
          `We read your reply as a price of ${gbp(p.amount_pence)} for the ` +
          `${p.service ? `${p.service} ` : ''}job in ${p.postcode_district ?? 'your area'}.\n\n` +
          `It won’t be shown to the customer until you confirm it:\n` +
          `${SITE_URL}/quote/confirm/${p.confirm_token}\n\n` +
          `If that figure’s wrong, use your pricing link instead and it will replace this one.`,
      };

    // ── Sealed-quote funnel: client-facing ────────────────────────────────
    case 'sq_portal_link':
      return {
        subject: `Your job page`,
        text:
          `Hi ${first},\n\n` +
          (p.direct_contractor
            ? `We’ve asked ${p.direct_contractor} to price your job first, as you asked. If ` +
              `they can’t within 48 hours we’ll send it to other contractors in your area. ` +
              `You won’t need to do anything. Their price will appear on your job page:\n${portal}\n\n`
            : (p.direct_unavailable
                ? `The contractor who did this job last time isn’t taking work through us at ` +
                  `the moment, so we’ve sent it to every contractor who covers your area.\n\n`
                : '') +
              `This is your job page. Prices from contractors will appear ` +
              `there as they come in:\n${portal}\n\n`) +
          `Keep this email; the link is your key to the page.`,
      };
    case 'sq_direct_fallback': {
      const who = p.contractor_name ?? 'Your previous contractor';
      const why = p.reason === 'declined'
        ? `${who} can’t take your job on this time`
        : `${who} hasn’t been able to price your job within 48 hours`;
      const n = Number(p.invited ?? 0);
      return {
        subject: `Your job is going out to more contractors`,
        text:
          `Hi ${first},\n\n${why}, so ` +
          (n > 0
            ? `we’ve sent it to ${n} other contractor${n === 1 ? '' : 's'} who cover your area. ` +
              `Their prices will appear on your job page as they come in:\n${portal}\n\n`
            : `we’ve opened it to other contractors, though none cover your area just now. ` +
              `We’ll keep it open, and your job page shows where it stands:\n${portal}\n\n`) +
          `Nothing is booked until you accept a price.`,
      };
    }
    case 'sq_first_quote': {
      // sole_offer: priced by the contractor holding the job under first
      // refusal, so no other prices are coming — don't promise them.
      //
      // Extra work on a booked job (extra_work_origin set) comes from a
      // contractor the customer already knows by name, so the letter would
      // be odd; and if it was the contractor's idea rather than the
      // customer's, say so — "priced the work you asked for" is wrong when
      // nobody asked.
      const price = `${gbp(p.client_price_pence)}${vatSuffix(p.price_basis)}`;
      const extra = p.extra_work_origin ? String(p.extra_work_description ?? p.service ?? 'extra work') : null;
      const name = p.contractor_name ? String(p.contractor_name) : null;
      const opening =
        extra && p.extra_work_origin === 'contractor'
          ? `${name ?? 'Your contractor'} has suggested some extra work on your job (` +
            `${extra}) and priced it at ${price}. It's entirely up to you: nothing ` +
            `happens unless you accept it.`
          : extra
            ? `${name ?? 'Your contractor'} has priced the extra work you asked for (` +
              `${extra}) at ${price}.`
            : `A contractor (${p.contractor_label ?? 'Contractor A'}) has priced your ` +
              `${p.service ? `${p.service} ` : ''}job at ${price}.`;
      return {
        subject: extra
          ? `${p.extra_work_origin === 'contractor' ? 'Extra work suggested' : 'Your extra work is priced'}: ${gbp(p.client_price_pence)}`
          : p.sole_offer
            ? `Your price is in: ${gbp(p.client_price_pence)}`
            : `Your first price is in: ${gbp(p.client_price_pence)}`,
        text:
          `Hi ${first},\n\n${opening}\n\n` +
          (p.sole_offer
            ? `See it and accept here:\n${portal}\n\n`
            : `More may follow. See them all and choose here:\n${portal}\n\n`) +
          `Nothing is booked until you accept a price and pay the deposit.`,
      };
    }
    case 'sq_new_quotes':
      return {
        subject: `${p.new_count} new price${Number(p.new_count) === 1 ? '' : 's'} on your job`,
        text:
          `Hi ${first},\n\nYour job now has ${p.total_count} price${Number(p.total_count) === 1 ? '' : 's'} ` +
          `to choose from (${p.new_count} new since we last emailed).\n\n` +
          `See them all here:\n${portal}`,
      };
    case 'sq_payment_link': {
      // p.amount_pence is the DEPOSIT. balance_pence is 0 while the deposit is
      // the whole price (sq_deposit_rate = 1.0), and the copy has to hold in
      // both cases without anyone remembering to change it.
      const bal = Number(p.balance_pence ?? 0);
      return {
        subject: bal > 0
          ? `Confirm your booking: ${gbp(p.amount_pence)} deposit`
          : `Complete your booking: ${gbp(p.amount_pence)}`,
        text:
          `Hi ${first},\n\nYou’ve accepted a price of ${gbp(p.total_pence ?? p.amount_pence)}` +
          `${vatSuffix(p.price_basis)} from ` +
          `${p.contractor_label ?? 'your chosen contractor'}.\n\n` +
          (bal > 0
            ? `Pay the ${gbp(p.amount_pence)} deposit here to confirm the booking:\n${p.checkout_url}\n\n` +
              `The remaining ${gbp(bal)} is charged to the same card once you’ve confirmed the ` +
              `work is done${balanceTerms(p) ? `, and is due ${balanceTerms(p)}` : ''}.\n\n`
            : `Pay here to confirm the booking:\n${p.checkout_url}\n\n`) +
          `The link is valid for 24 hours.\n\n` +
          `Your job page: ${portal}`,
      };
    }
    case 'sq_payment_expired':
      return {
        subject: `That payment link expired: nothing was booked`,
        text:
          `Hi ${first},\n\nThe payment link for ${p.contractor_label ?? 'your chosen contractor'} ` +
          `ran out before payment went through, so nothing was booked and no money was taken.\n\n` +
          `Your prices are still here. Accept again whenever you’re ready:\n${portal}`,
      };
    case 'sq_award_client':
      return {
        subject: `Booked: ${p.contractor_business_name ?? 'your contractor'} has your job`,
        text:
          `Hi ${first},\n\nAll confirmed: ${p.contractor_business_name ?? 'your contractor'} has ` +
          `your job and your deposit is paid. The rest is due once the work is done and ` +
          `you’ve confirmed it.\n\n` +
          // Older rows, and any queued before the migration, have no details.
          (p.contractor_phone || p.contractor_email
            ? `Your contractor’s details:\n` +
              (p.contractor_business_name ? `Business: ${p.contractor_business_name}\n` : '') +
              (p.contractor_contact_name && p.contractor_contact_name !== p.contractor_business_name
                ? `Name:     ${p.contractor_contact_name}\n`
                : '') +
              (p.contractor_phone ? `Phone:    ${p.contractor_phone}\n` : '') +
              (p.contractor_email ? `Email:    ${p.contractor_email}\n` : '') +
              `\n`
            : '') +
          `They’ll be in touch within 24 hours to arrange it. Track everything here:\n${portal}`,
      };
    case 'sq_no_matches':
      if (p.supply_gap) {
        return {
          subject: `SUPPLY GAP: no contractors for ${p.service ?? '?'} in ${p.county ?? '?'}`,
          text:
            (p.market_opened
              ? `A direct offer lapsed and nobody else is in range to price it.\n\n`
              : `A paid submission had zero matching contractors.\n\n`) +
            `Service: ${p.service ?? '—'}\nCounty:  ${p.county ?? '—'}\n` +
            // Contractors who tick the county but sit outside the invitation
            // radius: the difference between "nobody covers it" and "nobody
            // near enough does", which is a different conversation.
            (Number(p.too_far ?? 0) > 0
              ? `Outside the radius: ${p.too_far} contractor${Number(p.too_far) === 1 ? '' : 's'} tick this county but are too far from the job.\n`
              : '') +
            `\n` +
            `This is the recruitment list talking. Review: ${SITE_URL}/admin/submissions`,
        };
      }
      return {
        subject: `About your ${p.service ? `${p.service} ` : ''}job`,
        text:
          `Hi ${first},\n\nWe don’t currently have contractors covering ${p.county ?? 'your area'} ` +
          `for this kind of work, so we can’t take your job forward right now. We’re ` +
          `sorry. Coverage is growing, and we’ll let you know if that changes.`,
      };
    case 'sq_no_quotes_yet':
      if (p.submission_id) {
        return {
          subject: `48h, no prices yet: ${p.county ?? '?'}`,
          text:
            `A distributed job has had no prices for 48 hours.\n\n` +
            `Review: ${SITE_URL}/admin/submissions/${p.submission_id}`,
        };
      }
      return {
        subject: `Your job is still out with contractors`,
        text:
          `Hi ${first},\n\nJust so you know where things stand: your ${p.service ? `${p.service} ` : ''}job ` +
          `is with contractors in ${p.county ?? 'your area'}, but none has priced it yet. ` +
          `That’s usually about their diaries, not your job. Prices can arrive at any ` +
          `time over the next few days.\n\nYour job page: ${portal}`,
      };
    case 'sq_no_quotes_closed':
      return {
        subject: `About your ${p.service ? `${p.service} ` : ''}job`,
        text:
          `Hi ${first},\n\nWe’re sorry: we don’t have contractors in ${p.county ?? 'your area'} ` +
          `who can carry out ${p.service ? `this ${p.service} work` : 'this work'} at the ` +
          `moment, so after 7 days without a price your job has now closed.\n\n` +
          `We’re adding contractors every day, so please check back for future work: ` +
          `${SITE_URL}/start`,
      };
    // ── Follow-ups while the customer sits on their prices ────────────────
    // Day 3: the fuller note. Day 6: a short nudge. Both stop the moment a
    // price is accepted — the job leaves quotes_receiving and the chase query
    // no longer matches it.
    //
    // The deposit percentage comes from the payload, not a literal here: it is
    // app_config.sq_deposit_rate, and copy that hardcodes 15% would quietly
    // start lying to customers the day that changes.
    case 'sq_quotes_nudge_1': {
      const pctD3 = p.deposit_pct ?? 15;
      return {
        subject: `Your Emmerdale Agriculture prices are ready: here’s what happens next`,
        text:
          `Hi ${first},\n\n` +
          `It’s Tom here from Emmerdale Agriculture.\n\n` +
          `You’ve now received your price${Number(p.quote_count ?? 1) === 1 ? '' : 's'} for ` +
          `${p.service ?? 'your job'}. I wanted to follow up personally and answer any ` +
          `questions before you decide.\n\n` +
          `A few things worth knowing about how we work:\n\n` +
          `• Every approved operator is vetted before they’re allowed to price your job, ` +
          `and every job carries our own £5m public liability cover.\n` +
          `• We don’t release payment to the operator until you’ve confirmed you’re happy. ` +
          `Your payment sits with us until then, not with them.\n\n` +
          `If you’re ready to go ahead, open your job page and hit “Accept this price” on the ` +
          `one you’d like:\n${portal}\n\n` +
          `You only pay a ${pctD3}% deposit to book the job in and we’ll agree the date with ` +
          `you. The rest is due once it’s done and you’re satisfied.\n\n` +
          `If you’d like a hand comparing them or just want to talk it through, give me a ` +
          `call on ${PHONE_DISPLAY}, happy to help you pick the right option.\n\n` +
          `All the best,\nTom Oswald\nEmmerdale Agriculture\n${PHONE_DISPLAY}`,
      };
    }
    case 'sq_quotes_nudge_2': {
      const pctD6 = p.deposit_pct ?? 15;
      return {
        subject: `Still deciding? Your prices are waiting`,
        text:
          `Hi ${first}, it’s Tom from Emmerdale Agriculture.\n\n` +
          `Just checking in on the price${Number(p.quote_count ?? 1) === 1 ? '' : 's'} you got ` +
          `for ${p.service ?? 'your job'}. All our operators are vetted and every job is covered ` +
          `by our own insurance. We only release payment ` +
          `once you’re happy with the job.\n\n` +
          `Ready to go ahead? Open your job page and hit “Accept this price” on the one you ` +
          `want:\n${portal}\n\n` +
          `Only a ${pctD6}% deposit to book the date in, the rest due once it’s done.\n\n` +
          `Any questions, or want help choosing, just call me on ${PHONE_DISPLAY}.\n\n` +
          `All the best,\nTom`,
      };
    }
    case 'sq_rating_request':
      return {
        subject: `How did ${p.contractor_business_name ?? 'the contractor'} do?`,
        text:
          `Hi ${first},\n\nYour job is complete. If you’ve got 30 seconds, a rating ` +
          `helps the next customer:\n` +
          `${portal}/rate`,
      };

    case 'sq_completion_confirm':
      return {
        subject: `${p.contractor_business_name ?? 'Your contractor'} says your job is done`,
        text:
          `Hi ${first},\n\n${p.contractor_business_name ?? 'Your contractor'} has marked your ` +
          `job as finished. Have a look, and if you're happy, confirm it here:\n${portal}\n\n` +
          `Once you've confirmed and your contractor has sent us their invoice, we'll send ` +
          `you the balance to pay, and they're paid when it's cleared.\n\n` +
          `If it isn't finished, don't confirm. Reply to this email and we'll sort it out.`,
      };

    // Two working days after the contractor marked it done, one before
    // auto-confirm carries it. Says the deadline out loud: a job that
    // completes itself without the customer ever knowing they were asked is
    // an ambush, not a policy.
    case 'sq_completion_confirm_chase':
      return {
        subject: `Still need a yes on your job: one more working day`,
        text:
          `Hi ${first},\n\n${p.contractor_business_name ?? 'Your contractor'} marked your ` +
          `job as finished a couple of days ago, and we haven't heard from you.\n\n` +
          `If you're happy with the work, confirm it here. We then ask you for the balance ` +
          `once their invoice is in, and their payment goes out:\n` +
          `${portal}\n\n` +
          `If we don't hear anything, the job confirms itself after three working days, ` +
          `so if something isn't right, tell us now. Reply to this email and we'll ` +
          `sort it out.`,
      };

    // The job is finished, the customer has confirmed and the money is sitting
    // here. Say that plainly: it is not a demand for paperwork, it is us
    // telling them we are trying to pay them.
    // The customer has paid in full: the contractor is asked for their invoice
    // straight away, not after the chase clock. Same upload, same page.
    case 'sq_invoice_request':
      return {
        subject: `Paid in full: send your invoice for the ${p.service ?? 'job'}`,
        text:
          `${p.contact_name ?? 'The customer'} has paid in full for the ` +
          `${p.service ? `${p.service} ` : ''}job${p.postcode_district ? ` in ${p.postcode_district}` : ''}.\n\n` +
          `Send us your invoice for ${gbp(p.amount_pence)} and we'll pay it. A PDF or a photo ` +
          `of a paper one is fine. Upload it on the job:\n${SITE_URL}/won\n\n` +
          `Already sent it another way? Reply and tell us and we'll match it up.`,
      };

    // The invoice has landed. Says so, and says when the money comes: once
    // the customer's funds have cleared into our account — Stripe pays out a
    // few working days after the card goes through — so nobody is left
    // wondering whether "received" means "paid". A replacement invoice sends
    // this again, which is right: it confirms the one we now hold.
    case 'sq_invoice_received':
      return {
        subject: `Invoice received${p.amount_pence ? ` (${gbp(p.amount_pence)})` : ''} for the ${p.service ?? 'job'}`,
        text:
          `Thanks. We have your invoice${p.invoice_name ? ` (${p.invoice_name})` : ''} for the ` +
          `${p.service ? `${p.service} ` : ''}job${p.contact_name ? ` for ${p.contact_name}` : ''}.\n\n` +
          (p.member
            ? `As a member, ${p.amount_pence ? `the ${gbp(p.amount_pence)} is` : 'it’s'} paid as soon as the ` +
              `customer’s payment has gone through, without waiting for the funds to reach our account. `
            : `${p.amount_pence ? `The ${gbp(p.amount_pence)} is` : 'It’s'} paid as soon as the customer’s ` +
              `funds have cleared into our account, typically 7 days or less from now. `) +
          `You’ll get a note from us when it has been sent.\n\n` +
          `Your won jobs: ${SITE_URL}/won`,
      };

    // The payout has gone: recorded by an operator on the job once the
    // transfer was made. This is the note sq_invoice_received promised.
    case 'sq_payout_sent':
      return {
        subject: `Payment sent: ${gbp(p.amount_pence)} for the ${p.service ?? 'job'}`,
        text:
          `We’ve sent ${gbp(p.amount_pence)} to you${p.paid_on ? ` on ${p.paid_on}` : ''} for the ` +
          `${p.service ? `${p.service} ` : ''}job${p.contact_name ? ` for ${p.contact_name}` : ''}. ` +
          `It should show in your account within a working day or two, depending on your bank.\n\n` +
          `If the amount doesn’t match your invoice, reply to this email and we’ll sort it out.\n\n` +
          `Your won jobs: ${SITE_URL}/won`,
      };

    case 'sq_invoice_chase':
      return {
        subject: `We owe you for the ${p.service ?? 'job'}: send your invoice`,
        text:
          `Your ${p.service ? `${p.service} ` : ''}job${p.postcode_district ? ` in ${p.postcode_district}` : ''}` +
          `${p.contact_name ? ` for ${p.contact_name}` : ''} is finished and confirmed.\n\n` +
          `We just need your invoice. The customer isn't asked for the balance until we ` +
          `have it, so nothing moves until it's in. A PDF or a photo of a paper one is ` +
          `fine. Upload it on the job:\n${SITE_URL}/won\n\n` +
          `Already sent it another way? Reply and tell us and we'll match it up.`,
      };

    // Sign-off. Since 29 Oct 2026 the customer is not asked for the balance
    // until the contractor's invoice is in and its total confirmed, so this
    // is the ask: the invoice is what starts the money moving.
    case 'sq_completion_confirmed':
      return {
        subject: `Job confirmed complete: send your invoice`,
        text:
          `${p.contact_name ?? 'The customer'} has confirmed the work is done.\n\n` +
          `Send us your invoice now. We ask the customer for the balance once it's in, and ` +
          `pay you as soon as that has cleared. A PDF or a photo of a paper one is fine. ` +
          `Upload it on the job:\n${SITE_URL}/won\n\n` +
          // A rate quote's figure was worked out from the mapped area, so the
          // real job can honestly differ; a total is what they said it costs.
          (p.amount_pence
            ? `The customer booked at ${gbp(p.amount_pence)}${p.quote_type === 'rate' ? ', worked out from your rate and the mapped area' : ''}. `
            : '') +
          `If your invoice comes to a different figure, say so on the upload and we'll sort ` +
          `it out with the customer before anyone is asked to pay.`,
      };

    // ── The balance (terms 7.2) ──────────────────────────────────────────────
    case 'sq_balance_due':
      return {
        subject: `Balance due: ${gbp(p.amount_pence)}`,
        text:
          `Hi ${first},\n\nThanks for confirming the work is done.\n\n` +
          // The total carries the qualifier; deposit and balance are shares of it.
          `Job total:     ${gbp(p.total_pence)}${vatSuffix(p.price_basis)}\n` +
          `Deposit paid:  ${gbp(p.deposit_pence)}\n` +
          `Balance:       ${gbp(p.amount_pence)}\n\n` +
          `We’ll take the balance from the card you paid the deposit with. It’s due ` +
          `${balanceTerms(p) ?? 'on receipt'}.\n\n` +
          `Your job page: ${portal}`,
      };

    // The balance, asked for rather than taken (sq_balance_auto_charge = 0):
    // the customer pays by card on the job page, present for any bank
    // check, or by transfer with the job's reference. This replaces
    // sq_balance_due, which promised a charge that banks kept refusing.
    case 'sq_balance_request':
      return {
        subject: `Balance to pay: ${gbp(p.amount_pence)}`,
        text:
          `Hi ${first},\n\n` +
          // invoice_in comes from sq_open_balance: the normal path now follows
          // the contractor's invoice, but an operator can ask without one.
          (p.invoice_in
            ? `${p.contractor_business_name ?? 'Your contractor'} has sent us their invoice for ` +
              `the job, so here's the balance.\n\n`
            : `Thanks for confirming the work is done.\n\n`) +
          `Job total:     ${gbp(p.total_pence)}${vatSuffix(p.price_basis)}\n` +
          `Deposit paid:  ${gbp(p.deposit_pence)}\n` +
          `Balance:       ${gbp(p.amount_pence)}\n\n` +
          `The balance is due ${balanceTerms(p) ?? 'on receipt'}. Pay by card on your job page:\n` +
          `${portal}\n\n` +
          `Or by bank transfer:\n` +
          `Account name:   ${BANK_ACCOUNT_NAME}\n` +
          `Sort code:      ${BANK_SORT_CODE}\n` +
          `Account number: ${BANK_ACCOUNT_NUMBER}\n` +
          (paymentReference(p.submission_id)
            ? `Reference:      ${paymentReference(p.submission_id)}\n`
            : '') +
          `\nIf something about the job isn’t right, reply to this email before paying and we’ll ` +
          `sort it out first.`,
      };

    // The contractor's invoice came to more than the quote and an operator
    // accepted it (sq_apply_invoice_amount): the job is re-priced and the
    // customer is asked for what the new total leaves unpaid.
    case 'sq_balance_revised':
      return {
        subject: `Updated balance for your job: ${gbp(p.amount_pence)} to pay`,
        text:
          `Hi ${first},\n\n` +
          `${p.contractor_business_name ?? 'Your contractor'}’s invoice for the job came to ` +
          `${Number(p.total_pence) < Number(p.old_total_pence) ? 'less' : 'more'} ` +
          `than their quote${p.reason ? `. They told us: “${p.reason}”` : ''}.\n\n` +
          `Quoted total:  ${gbp(p.old_total_pence)}\n` +
          `New total:     ${gbp(p.total_pence)}${vatSuffix(p.price_basis)}\n` +
          `Already paid:  ${gbp(p.paid_pence)}\n` +
          `To pay now:    ${gbp(p.amount_pence)}\n\n` +
          `Pay by card on your job page:\n${portal}\n\n` +
          `Or by bank transfer:\n` +
          `Account name:   ${BANK_ACCOUNT_NAME}\n` +
          `Sort code:      ${BANK_SORT_CODE}\n` +
          `Account number: ${BANK_ACCOUNT_NUMBER}\n` +
          (paymentReference(p.submission_id)
            ? `Reference:      ${paymentReference(p.submission_id)}\n`
            : '') +
          `\nIf that doesn’t match the work you asked for, reply to this email before paying and ` +
          `we’ll sort it out with them first.`,
      };

    // A receipt for one payment on a job (20261123120000_payment_receipts):
    // deposit, card balance or bank transfer. Sent alongside the "Booked" /
    // "Paid in full" emails, which say what happens next; this one is the
    // record to keep.
    // ── Hay shop ───────────────────────────────────────────────────────
    // The customer's receipt and what happens next.
    case 'hay_order_customer': {
      const name = p.customer_name ? String(p.customer_name).split(/\s+/)[0] : 'there';
      const collect = p.fulfilment === 'collect';
      return {
        subject: `Receipt ${p.ref}: ${hayBales(p)}, ${gbp(p.total_pence)} paid`,
        text:
          `Hi ${name},\n\nThank you for your order. This is your receipt.\n\n` +
          `Order: ${p.ref}\n` +
          hayLines(p) +
          `\nYour supplier: ${p.supplier_name ?? ''}${p.supplier_phone ? `, ${p.supplier_phone}` : ''}\n` +
          (collect
            ? `Collect from: ${p.yard_postcode ?? ''}${p.yard_place ? ` (${p.yard_place})` : ''}\n` +
              (p.collect_notes ? `${p.collect_notes}\n` : '') +
              `\nRing them to arrange a time to collect.`
            : `Delivering to: ${p.address ?? ''}, ${p.postcode ?? ''}\n\nThey have your number and will be in touch to arrange delivery.`) +
          `\n\nWe hold your money until you’ve had your bales. If they haven’t been ` +
          `${collect ? 'ready to collect' : 'delivered'} within ${p.refund_days ?? 7} days, we refund you in full. ` +
          `Something wrong? Tell us on your order page and we’ll hold the supplier’s payment while we sort it out:\n` +
          `${hayOrderLink(p)}\n\n` +
          (p.schedule_token
            ? `This is a regular order: the same again every ${Number(p.every_weeks) === 1 ? 'week' : `${p.every_weeks} weeks`}. ` +
              `A few days before each one we’ll send you a link to pay for it; nothing is taken automatically. ` +
              `Pause or stop it here: ${SITE_URL}/hay-bales/regular/${p.schedule_token}\n\n`
            : '') +
          RECEIPT_FOOTER,
      };
    }

    // One payment, several suppliers (migration 20261224150000_hay_split_orders).
    case 'hay_split_customer': {
      const name = p.customer_name ? String(p.customer_name).split(/\s+/)[0] : 'there';
      const collect = p.fulfilment === 'collect';
      const shares = (Array.isArray(p.shares) ? p.shares : []) as Record<string, unknown>[];
      return {
        subject: `Receipt ${p.ref}: ${hayBales(p)}, ${gbp(p.total_pence)} paid`,
        text:
          `Hi ${name},\n\nThank you for your order. This is your receipt.\n\n` +
          `Order: ${p.ref}\n${hayBales(p)} from ${shares.length} suppliers\nTotal paid: ${gbp(p.total_pence)}\n\n` +
          shares
            .map(
              (s, i) =>
                `${i + 1}. ${s.supplier_name ?? 'Supplier'}${s.supplier_phone ? `, ${s.supplier_phone}` : ''} (${s.ref})\n` +
                hayLines(s).replace('Total paid:', 'This part:') +
                (collect
                  ? `Collect from: ${s.yard_postcode ?? ''}${s.yard_place ? ` (${s.yard_place})` : ''}\n` +
                    (s.collect_notes ? `${s.collect_notes}\n` : '')
                  : ''),
            )
            .join('\n') +
          (collect
            ? `\nRing each of them to arrange a time to collect.`
            : `\nDelivering to: ${shares[0]?.address ?? ''}, ${shares[0]?.postcode ?? ''}\n` +
              `Each supplier has your number and will be in touch to arrange their own delivery, so the bales won’t all come at once.`) +
          `\n\nWe hold your money until you’ve had your bales. If one supplier’s share hasn’t been ` +
          `${collect ? 'ready to collect' : 'delivered'} within ${p.refund_days ?? 7} days, we refund you for that share in full. ` +
          `Something wrong? Tell us on your order page and we’ll hold that supplier’s payment while we sort it out:\n` +
          `${SITE_URL}/hay-bales/orders/split/${p.group_token ?? ''}\n\n` +
          RECEIPT_FOOTER,
      };
    }

    // The supplier's new order: everything they need to deliver or hand over.
    // Once per contractor, on their first hay price with nothing listed.
    case 'hay_stock_invite': {
      const name = p.contact_name ? String(p.contact_name).trim().split(/\s+/)[0] : '';
      return {
        subject: 'Got bales to sell? List them in our hay shop',
        text:
          `${name ? `Hi ${name}` : 'Hello'},\n\n` +
          // Backdated: they priced before this email existed, and the job may be long closed.
          (p.backdated
            ? `You’ve priced hay, straw or haylage work through us, so we thought you’d want to know about this.\n\n`
            : `Thanks for pricing this job. Your price has gone to the customer, and there’s nothing more to do on it for now.\n\n`) +
          `You don’t have any bales listed in our hay shop at the moment. Customers put in their postcode, see the hay, ` +
          `straw and haylage they can have delivered or collect, and buy it there and then, so you can sell ` +
          `without pricing each job.\n\n` +
          `- You set your price per bale, any discounts for bigger orders, and how far you deliver.\n` +
          `- Our fee is added to the customer’s price, not taken from yours.\n` +
          `- The customer pays us up front, and we pay you once they’ve had their bales.\n\n` +
          `${p.has_yard ? 'Your yard is already set up, so you only need to add your bales' : 'It takes about five minutes to set up'}:\n` +
          `${SITE_URL}/account/hay\n\n` +
          `You can change your stock or pause your listings whenever you like. We’ll only send this once.`,
      };
    }

    case 'hay_order_new':
      return {
        subject: `New order: ${hayBales(p)}, ${p.fulfilment === 'delivery' ? `deliver to ${p.postcode_district ?? ''}` : 'for collection'}`,
        text:
          `You have a new paid order (${p.ref}).\n\n` +
          `${hayBales(p)}, ${p.fulfilment === 'delivery' ? 'to deliver' : 'for collection from your yard'}.\n\n` +
          `Customer: ${p.customer_name ?? ''}\nPhone: ${p.customer_phone ?? ''}\n` +
          (p.fulfilment === 'delivery' ? `Address: ${p.address ?? ''}, ${p.postcode ?? ''}\n` : `Their postcode: ${p.postcode ?? ''}\n`) +
          (p.notes ? `Their note: ${p.notes}\n` : '') +
          `\nYou’re paid ${gbp(p.supplier_pence)} (${gbp(p.goods_pence)} for the bales` +
          (Number(p.delivery_pence) ? ` + ${gbp(p.delivery_pence)} delivery` : '') +
          `). The customer has already paid us.\n\n` +
          `Give them a ring to arrange ${p.fulfilment === 'delivery' ? 'delivery' : 'a time to collect'}, then mark it ` +
          `${p.fulfilment === 'delivery' ? 'delivered' : 'collected'}:\n${SITE_URL}/account/hay\n\n` +
          `If it isn’t done within ${p.refund_days ?? 7} days of payment, the customer is refunded automatically.` +
          (p.schedule_token
            ? `\n\nThis customer has a regular order with you, every ${Number(p.every_weeks) === 1 ? 'week' : `${p.every_weeks} weeks`}. ` +
              `Each one comes to you as a new paid order like this, once they’ve paid for it.`
            : ''),
      };

    case 'hay_fulfil_reminder':
      return {
        subject: `Reminder: ${hayBales(p)} for ${p.customer_name ?? 'your customer'} (${p.ref})`,
        text:
          `${p.customer_name ?? 'Your customer'} paid 2 days ago for ${hayBales(p)}, ` +
          `${p.fulfilment === 'delivery' ? `to be delivered to ${p.postcode ?? ''}` : 'to collect from your yard'}. ` +
          `Their number is ${p.customer_phone ?? ''}.\n\n` +
          `Already done? Mark it ${p.fulfilment === 'delivery' ? 'delivered' : 'collected'} so we can pay you:\n` +
          `${SITE_URL}/account/hay\n\n` +
          `Orders not done within ${p.refund_days ?? 7} days of payment are refunded to the customer automatically.`,
      };

    // The supplier says it's done: the customer has a few days to say otherwise.
    case 'hay_fulfilled_customer': {
      const name = p.customer_name ? String(p.customer_name).split(/\s+/)[0] : 'there';
      return {
        subject: `${p.supplier_name ?? 'Your supplier'} says your bales have been ${p.fulfilment === 'delivery' ? 'delivered' : 'collected'}`,
        text:
          `Hi ${name},\n\n${p.supplier_name ?? 'Your supplier'} has marked your order ${p.ref} (${hayBales(p)}) as ` +
          `${p.fulfilment === 'delivery' ? 'delivered' : 'collected'}.\n\n` +
          `All good? You don’t need to do anything. If something’s wrong (bales missing, damp or not what you ordered), ` +
          `tell us within ${p.confirm_days ?? 3} days, before we pay the supplier:\n${hayOrderLink(p)}\n\n` +
          `Thanks for buying through Emmerdale Agriculture.`,
      };
    }

    case 'hay_order_confirmed':
      return {
        subject: `Order ${p.ref} complete: ${gbp(p.supplier_pence)} owed to you`,
        text:
          `${p.confirmed_by === 'customer' ? `${p.customer_name ?? 'The customer'} has confirmed they’ve had their bales` : p.confirmed_by === 'admin' ? 'We’ve closed the problem on this order in your favour' : 'The customer hasn’t raised any problem'}, ` +
          `so order ${p.ref} (${hayBales(p)}) is complete.\n\n` +
          `We owe you ${gbp(p.supplier_pence)}. It’s paid to the account on your Bank details page as soon as ` +
          `the customer’s funds have cleared into our account, typically within 7 days. You’ll get a note from us when it’s sent.\n\n` +
          `${SITE_URL}/account/hay`,
      };

    case 'hay_payout_sent':
      return {
        subject: `Payment sent: ${gbp(p.payout_pence)} for order ${p.ref}`,
        text:
          `We’ve sent ${gbp(p.payout_pence)} to you for order ${p.ref} (${hayBales(p)} for ${p.customer_name ?? 'your customer'}). ` +
          `It should show in your account within a working day or two, depending on your bank.\n\n` +
          `If the amount isn’t right, reply to this email and we’ll sort it out.\n\n${SITE_URL}/account/hay`,
      };

    case 'hay_refunded_customer': {
      const name = p.customer_name ? String(p.customer_name).split(/\s+/)[0] : 'there';
      return {
        subject: `Refund: ${gbp(p.total_pence)} for order ${p.ref}`,
        text:
          `Hi ${name},\n\nWe’ve refunded ${gbp(p.total_pence)} to your card for order ${p.ref} (${hayBales(p)}).` +
          (p.refund_reason ? `\n\nReason: ${p.refund_reason}` : '') +
          `\n\nIt usually shows on your statement within 5 to 10 working days. Still need bales? ` +
          `Search again or send us an enquiry: ${SITE_URL}/hay-bales\n\n` +
          `Questions: reply to this email or ring ${PHONE_DISPLAY}.`,
      };
    }

    // A regular order's next delivery: the pay link, a few days ahead.
    case 'hay_repeat_due': {
      const name = p.customer_name ? String(p.customer_name).split(/\s+/)[0] : 'there';
      const link = `${SITE_URL}/hay-bales/regular/${p.schedule_token ?? ''}`;
      const due = p.next_due
        ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' })
            .format(new Date(`${p.next_due}T12:00:00Z`))
        : 'soon';
      return p.available
        ? {
            subject: `Your regular ${hayForage(p)}: pay for ${due}’s ${p.fulfilment === 'delivery' ? 'delivery' : 'collection'}`,
            text:
              `Hi ${name},\n\nYour next ${hayBales(p)} is due around ${due}. It’s ${gbp(p.total_pence)} this time, ` +
              `delivery and our service charge included.\n\nPay for it here and the supplier gets the order straight away:\n${link}\n\n` +
              `Nothing is taken until you pay. Don’t need this one? Just leave it; you can pause or stop the regular order on the same page.`,
          }
        : {
            subject: `Your regular ${hayForage(p)} can’t be filled this time`,
            text:
              `Hi ${name},\n\nYour next ${hayBales(p)} is due around ${due}, but the supplier can’t fill it at the moment` +
              `${p.reason === 'stock' ? ' (not enough in stock)' : ''}. Nothing has been charged.\n\n` +
              `See who else has bales near you: ${SITE_URL}/hay-bales\nYour regular order: ${link}\n\n` +
              `Or ring us on ${PHONE_DISPLAY} and we’ll help find some.`,
          };
    }

    case 'hay_refunded_supplier':
      return {
        subject: `Order ${p.ref} refunded to the customer`,
        text:
          `We’ve refunded ${p.customer_name ?? 'the customer'} in full for order ${p.ref} (${hayBales(p)}), so nothing is owed to you for it.` +
          (p.refund_reason ? `\n\nReason: ${p.refund_reason}` : '') +
          `\n\nIf you think that’s wrong, reply to this email.\n\n${SITE_URL}/account/hay`,
      };

    case 'sq_receipt': {
      const what = p.payment_kind === 'deposit' ? 'Deposit' : 'Balance';
      const paidToDate = Number(p.paid_to_date_pence ?? 0);
      const outstanding = Number(p.outstanding_pence ?? 0);
      const job = [p.service, p.postcode_district].filter(Boolean).join(', ');
      return {
        subject: `Receipt ${p.receipt_no}: ${gbp(p.amount_pence)} paid`,
        text:
          `Hi ${first},\n\nThank you for your payment. This is your receipt.\n\n` +
          `Receipt number: ${p.receipt_no}\n` +
          `Date paid:      ${receiptDate(p.paid_at)}\n` +
          `Amount paid:    ${gbp(p.amount_pence)}${vatSuffix(p.price_basis)}\n` +
          `For:            ${what}${job ? ` for ${job}` : ''}\n` +
          (p.contractor_business_name ? `Contractor:     ${p.contractor_business_name}\n` : '') +
          `Paid by:        ${p.method === 'bank_transfer' ? 'Bank transfer' : 'Card or online payment'}\n` +
          (paymentReference(p.submission_id) ? `Job reference:  ${paymentReference(p.submission_id)}\n` : '') +
          `\n` +
          `Paid so far:    ${gbp(paidToDate)}\n` +
          (outstanding > 0
            ? `Still to pay:   ${gbp(outstanding)}\n`
            : p.payment_kind === 'deposit'
              ? `The balance is due once the work is done and you’ve confirmed it.\n`
              : `Nothing more to pay on this job.\n`) +
          `\nYour job page: ${portal}\n\n` +
          RECEIPT_FOOTER,
      };
    }

    // A receipt for a membership payment: the first payment and every renewal,
    // from the Stripe invoice (src/lib/receipts.ts).
    case 'sq_membership_receipt':
      return {
        subject: `Receipt ${p.receipt_no}: ${gbp(p.amount_pence)} paid`,
        text:
          `Hi ${first},\n\nThank you for your payment. This is your receipt.\n\n` +
          `Receipt number: ${p.receipt_no}\n` +
          `Date paid:      ${receiptDate(p.paid_at)}\n` +
          `Amount paid:    ${gbp(p.amount_pence)}\n` +
          `For:            ${p.description ?? 'Membership'}\n` +
          (p.period_start && p.period_end
            ? `Period:         ${receiptDate(p.period_start)} to ${receiptDate(p.period_end)}\n`
            : '') +
          (p.business_name ? `Billed to:      ${p.business_name}\n` : '') +
          `Paid by:        Card or online payment\n` +
          (p.invoice_pdf ? `\nA PDF copy: ${p.invoice_pdf}\n` : '') +
          `\nManage your membership: ${SITE_URL}/account/membership\n\n` +
          RECEIPT_FOOTER,
      };

    case 'sq_balance_paid':
      return {
        subject: `Paid in full. Thank you`,
        text:
          `Hi ${first},\n\nThe balance of ${gbp(p.amount_pence)}${vatSuffix(p.price_basis)} ` +
          `has gone through and the ` +
          `job is settled in full. Nothing further to do.\n\nThanks for using Emmerdale.`,
      };

    // The off-session charge has given up. This is the only email that asks
    // the customer to do something about money after the job is done, so it
    // says why, and gives them the link rather than an instruction to call.
    case 'sq_balance_action_needed':
      return {
        subject: `We couldn’t take your balance: ${gbp(p.amount_pence)}`,
        text:
          `Hi ${first},\n\nWe tried to take the ${gbp(p.amount_pence)}` +
          `${vatSuffix(p.price_basis)} balance on your ` +
          `completed job from the card you used for the deposit, and the payment didn’t ` +
          `go through. That’s usually an expired card or a check your bank wants you to ` +
          `approve.\n\n` +
          `You can settle it by card here:\n${portal}\n\n` +
          `Or by bank transfer:\n` +
          `Account name:   ${BANK_ACCOUNT_NAME}\n` +
          `Sort code:      ${BANK_SORT_CODE}\n` +
          `Account number: ${BANK_ACCOUNT_NUMBER}\n` +
          (paymentReference(p.submission_id)
            ? `Reference:      ${paymentReference(p.submission_id)}\n`
            : '') +
          `\nIf something about the job isn’t right, reply to this email instead and we’ll ` +
          `sort it out before taking anything.`,
      };

    case 'sq_balance_stuck':
      return {
        subject: `BALANCE STUCK: ${gbp(p.amount_pence)} could not be charged`,
        text:
          `The off-session charge for submission ${p.submission_id} failed its last ` +
          `attempt and the customer has been sent a link, plus the bank details ` +
          `(reference ${paymentReference(p.submission_id) ?? '?'}). If a transfer lands, ` +
          `mark it on the job's Payments table so the payout can go.\n\n` +
          `Error: ${p.error ?? '(none recorded)'}\n\n` +
          `${SITE_URL}/admin/submissions/${p.submission_id}`,
      };

    case 'sq_balance_overdue':
      return {
        subject: `BALANCE OVERDUE: ${gbp(p.amount_pence)}`,
        // requested_at arrives from 20261024200000 on; before that only the
        // due date, which under on-receipt terms is the request itself.
        text:
          (p.requested_at
            ? `The balance on submission ${p.submission_id} was requested ` +
              `${daysSince(p.requested_at)} and is still unsettled.`
            : `The balance on submission ${p.submission_id} passed its due date ` +
              `(${p.due_at ?? '?'}) without being settled.`) +
          `\n\n${SITE_URL}/admin/submissions/${p.submission_id}`,
      };

    // ── Monday round-up for contractors (20260930180000) ─────────────
    case 'sq_weekly_digest': {
      const jobs = Array.isArray(p.jobs) ? (p.jobs as Record<string, unknown>[]) : [];
      const openCount = Number(p.open_count ?? jobs.length);
      const areaNew = Number(p.area_new ?? 0);
      const counties = Array.isArray(p.counties) ? (p.counties as string[]) : [];
      const countyCount = Number(p.county_count ?? counties.length);
      const where =
        counties.length === 0 ? 'your counties'
          : countyCount > counties.length ? `${counties.slice(0, 3).join(', ')} and your other counties`
            : counties.length === 1 ? counties[0]
              : `${counties.slice(0, -1).join(', ')} and ${counties[counties.length - 1]}`;
      const hi = p.contact_name ? `Hi ${String(p.contact_name).split(/\s+/)[0]},` : 'Hello,';
      // Jobs in their counties that went to members first this week
      // (sq_weekly_digest_payload.members_first, 0 for a member). A subset
      // of area_new: distribute_submission stamps distributed_at as it starts
      // the window, so a job still held is already in the week's count.
      const membersFirst = Math.min(Number(p.members_first ?? 0), areaNew);
      const membersLine =
        membersFirst === 0 ? ''
          : areaNew === 1 ? 'It went to members first. '
            : membersFirst === areaNew ? 'All of them went to members first. '
              : `${membersFirst} of them went to members first. `;
      const messages = Array.isArray(p.messages) ? (p.messages as Record<string, unknown>[]) : [];
      const won = Array.isArray(p.won) ? (p.won as Record<string, unknown>[]) : [];
      const day = (iso: unknown) =>
        new Date(String(iso)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' });
      const messageLines = messages.map((m) => {
        const what = `${m.service ?? 'Your job'} in ${m.postcode_district ?? 'your area'}`;
        const n = Number(m.unread ?? 1);
        const snippet = String(m.snippet ?? '').replace(/\s+/g, ' ').trim();
        return (
          `• ${what}: ${m.from ?? 'The customer'} sent ${n === 1 ? 'a message' : `${n} messages`}:\n` +
          `  “${snippet}${snippet.length >= 120 ? '…' : ''}”\n` +
          `  Reply: ${SITE_URL}/quote/${m.token}#messages`
        );
      });
      const wonLines = won.map((w) => {
        const what = `${w.service ?? 'Job'} for ${w.customer ?? 'the customer'} (${w.postcode_district ?? ''})`;
        const next =
          w.next === 'visit'
            ? `confirm or revise the price after your site visit${w.due_at ? ` (it stands as quoted on ${day(w.due_at)})` : ''}`
            : w.next === 'invoice'
              ? 'send us your invoice so we can pay you'
              : 'mark it done when the work is finished';
        return `• ${what}: ${next}`;
      });
      const lines = jobs.map((j, i) => {
        const acres = typeof j.acres === 'number' ? ` · ${j.acres < 1 ? 'under an acre' : `${Math.round(j.acres * 10) / 10} acres`}` : '';
        const dist = j.distance_miles != null ? ` · ${j.distance_miles} miles away` : '';
        const closes = j.expires_at
          ? new Date(String(j.expires_at)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' })
          : null;
        const prices = Number(j.prices_so_far ?? 0);
        const competition = prices === 0 ? 'no prices yet' : prices === 1 ? '1 price in' : `${prices} prices in`;
        return (
          `${i + 1}. ${j.service ?? 'Land work'}: ${[j.postcode_district, j.county].filter(Boolean).join(', ')}${acres}${dist}\n` +
          `   ${competition}${closes ? ` · closes ${closes}` : ''}\n` +
          `   ${SITE_URL}/quote/${j.token}`
        );
      });
      const subject =
        messages.length > 0
          ? `${messages.length === 1 ? 'A customer is' : `${messages.length} customers are`} waiting for your reply`
          : won.some((w) => w.next === 'visit' || w.next === 'invoice')
            ? 'Your booked jobs need you this week'
            : openCount === 0 && areaNew === 0 && won.length > 0
              ? 'Your booked jobs this week'
              : openCount > 0
          ? `${openCount} job${openCount === 1 ? '' : 's'} waiting for your price this week`
          : `${areaNew} new job${areaNew === 1 ? '' : 's'} in ${counties.length === 1 ? counties[0] : 'your counties'} this week`;
      const text =
        `${hi}\n\n` +
        (messageLines.length > 0
          ? `WAITING FOR YOUR REPLY\n\n${messageLines.join('\n\n')}\n\n`
          : '') +
        (wonLines.length > 0
          ? `YOUR BOOKED JOBS\n\n${wonLines.join('\n')}\nAll on your won jobs page: ${SITE_URL}/won\n\n`
          : '') +
        (messageLines.length > 0 || wonLines.length > 0 ? 'JOBS TO PRICE\n\n' : '') +
        (openCount > 0
          ? `Here’s what you can still price. A price only takes a minute from the link, and jobs ` +
            `with few prices in are the ones worth a look.\n\n${lines.join('\n\n')}\n\n`
          : `No jobs are waiting for your price right now, but work is coming in.\n\n`) +
        `In ${where}: ${areaNew} new job${areaNew === 1 ? '' : 's'} this week. ` +
        membersLine +
        `${Number(p.national_open ?? 0)} jobs are open across the country.\n\n` +
        (membersFirst > 0 ? `${PREMIUM_PITCH}\n\n` : '') +
        `Cover more counties or services to see more work: ${SITE_URL}/account\n\n` +
        `You get this once a week because job emails are on in your account. You can turn them off there.`;
      return p.preview
        ? { subject: `[Preview for ${p.business_name ?? 'a contractor'}] ${subject}`, text }
        : { subject, text };
    }

    // ── Booking with a site visit (20260930160000) ──────────────────
    case 'sq_visit_revised':
      return {
        subject: `New price after the site visit: ${gbp(p.new_pence)}`,
        text:
          `Hi ${first},\n\n` +
          `${p.contractor_business_name ?? 'Your contractor'} has been to look at the job and ` +
          `has revised the price.\n\n` +
          `Was:  ${gbp(p.old_pence)}\n` +
          `Now:  ${gbp(p.new_pence)}\n\n` +
          `Their reason: “${p.reason ?? ''}”\n\n` +
          `You can accept the new price, or decline it and have your deposit refunded in ` +
          `full. Either way, it’s on your job page:\n${portal}`,
      };

    case 'sq_visit_confirmed':
      return {
        subject: `Your price is confirmed`,
        text:
          `Hi ${first},\n\n` +
          (p.auto
            ? `${p.contractor_business_name ?? 'Your contractor'} hasn’t asked to change the price ` +
              `since booking, so it now stands as quoted.`
            : `${p.contractor_business_name ?? 'Your contractor'} has seen the site and confirmed the ` +
              `price you booked at.`) +
          `\n\nThey’ll arrange the work with you. Your job page: ${portal}`,
      };

    case 'sq_visit_reminder':
      return {
        subject: `Confirm or revise the price for ${p.contact_name ?? 'your customer'}`,
        text:
          `You booked ${p.contact_name ?? 'this customer'}’s job subject to a site visit.\n\n` +
          `Once you’ve seen it, confirm the price or revise it on your won jobs page. If we ` +
          `don’t hear from you in the next two days, the price you quoted stands.\n\n` +
          `${SITE_URL}/won`,
      };

    case 'sq_visit_accepted':
      return {
        subject: `${p.contact_name ?? 'The customer'} accepted your revised price`,
        text:
          `${p.contact_name ?? 'The customer'} has accepted your revised price of ` +
          `${gbp(p.contractor_pence)}. The job is back on. Arrange the work with them.\n\n` +
          `${SITE_URL}/won`,
      };

    case 'sq_visit_declined':
      return {
        subject: `${p.contact_name ?? 'The customer'} declined the revised price`,
        text:
          `${p.contact_name ?? 'The customer'} has decided not to go ahead at the revised price, ` +
          `so the job is cancelled and their deposit has been refunded. You don’t need to do ` +
          `anything.\n\nThanks for going to look at it.`,
      };

    case 'sq_job_cancelled_contractor':
      return {
        subject: `Job cancelled: ${p.contact_name ?? 'the customer'}`,
        text:
          `${p.contact_name ?? 'The customer'} has cancelled the job you were booked ` +
          `for, before work started. You don't need to do anything, and nothing is ` +
          `owed by you.\n\nIf you'd already set aside a date, let us know. We'll ` +
          `look at what else is going out in your area.\n\n${SITE_URL}/won`,
      };

    // A one-off announcement to existing contractors. Deliberately NOT an
    // sq_ contractor kind: those are redirected to the test allowlist, and
    // this one is meant to reach the real list.
    // Words an admin (or the database, for an admin alert) wrote in full: a
    // held message waiting for approval, or a one-off note to a contractor.
    // Not an sq_ kind, so it is never redirected to the test allowlist.
    case 'admin_direct':
      if (typeof p.subject !== 'string' || typeof p.text !== 'string') return null;
      return { subject: p.subject, text: p.text };

    // A customer writing to an Open member through their county-page
    // listing (components/directory). Theirs alone: reply-to is the
    // customer, and nothing about it is priced through us.
    case 'directory_enquiry':
      return {
        subject: `Enquiry from your listing: ${p.customer_name ?? 'a customer'}${p.county ? `, ${p.county}` : ''}`,
        text:
          `Hello${p.business_name ? ` ${p.business_name}` : ''},\n\n` +
          `A customer has written to you through your listing on our ${p.county ?? 'county'} ` +
          `page. This has come to you alone: nobody else has it, and it is not a job to ` +
          `price through us. Reply to this email or call them, and agree the work between you.\n\n` +
          `Name:      ${p.customer_name ?? '—'}\n` +
          `Phone:     ${p.customer_phone ?? '—'}\n` +
          `Email:     ${p.customer_email ?? '—'}\n` +
          `Postcode:  ${p.postcode ?? '—'}${p.town ? ` (${p.town})` : ''}\n\n` +
          `In their words: “${p.details ?? '—'}”\n\n` +
          `Work you agree directly is between you and the customer: our deposit, cover and ` +
          `payment protection do not apply to it. You can switch the listing off, or change ` +
          `your website and the line under your name, under Your settings on your dashboard: ` +
          `${SITE_URL}/account#settings\n`,
      };

    case 'contractor_announcement':
      return {
        subject: `Changes to how Emmerdale Agriculture sends you work`,
        text:
          `Hello${p.business_name ? ` ${p.business_name}` : ''},\n\n` +
          `We've secured investment from a partner who has come in to help us build ` +
          `this out properly and faster. Part of that has been rebuilding how the ` +
          `site works, and it changes things for you in three ways.\n\n` +
          `1. Jobs arrive with far more detail.\n` +
          `Location, acreage (often measured from a boundary the customer drew on a ` +
          `map), access notes, gate width, what3words for the gateway, and photos. ` +
          `Enough to price it without a site visit or a phone call.\n\n` +
          `2. You price it only if you want it.\n` +
          `Each job comes with a link. Open it, send a price, or pass. No obligation ` +
          `and no cost to you: you keep the price you quote, and our margin sits on ` +
          `top and is paid by the customer.\n\n` +
          `3. We handle the money.\n` +
          `The customer pays us a deposit to book the job and the balance when it's ` +
          `done and they've confirmed it, and if they don't respond, the job confirms ` +
          `itself after three working days. You're paid your full price once that ` +
          `balance has cleared. You never chase the customer for money.\n\n` +
          `We're starting in Dorset and Oxfordshire before opening it up nationally, ` +
          `and we have advertising running, so we expect a fair volume of work.\n\n` +
          `You don't need to do anything: your account and the counties you cover ` +
          `are as they were. The next job in your area will just arrive.\n\n` +
          `Any questions, reply to this email or write to tom@emmerdaleagriculture.com.\n\n` +
          `Tom\nEmmerdale Agriculture`,
      };

    // ── Sealed-quote funnel: operator alerts ──────────────────────────────
    case 'sq_unmatched_needs_classification':
      return {
        subject: `Submission needs a service classification`,
        text:
          `A paid submission confirmed with no matched service, so it can’t be ` +
          `distributed. In their words: “${p.service_verbatim ?? '—'}”.\n\n` +
          `Classify it: ${SITE_URL}/admin/submissions/${p.submission_id}`,
      };
    case 'sq_job_cancelled_admin':
      return {
        subject: Number(p.refund_pence) > 0
          ? `Cancelled after payment: refund of ${gbp(p.refund_pence)} sent`
          : `Cancelled: deposit of ${gbp(p.fee_pence)} retained`,
        text:
          `A customer cancelled a booked job on their job page (terms 9.1).\n\n` +
          `Retained (the deposit): ${gbp(p.fee_pence)}\n` +
          `Refunded to them:       ${gbp(p.refund_pence)}\n\n` +
          (Number(p.refund_pence) > 0
            ? `The Stripe refund was requested automatically. Check it cleared, and `
            : `Nothing to refund and no balance will be taken. Check `) +
          `that the contractor has been stood down.\n` +
          `${SITE_URL}/admin/submissions/${p.submission_id}`,
      };

    // A message in a customer↔contractor thread (20260925140000). The words
    // go in the email — they were checked before they were stored, and
    // making someone click through to read one line is how replies stop.
    // Replying to the email does not reach the other side, so it says so.
    // A site visit arranged in the messages (20261001120000_thread_visits).
    // Addresses and phone numbers stay on the page, not in the email.
    case 'sq_thread_visit_to_contractor': {
      const when = visitWhen(p.starts_at);
      const job = `${p.service ?? 'land work'}${p.postcode_district ? `, ${p.postcode_district}` : ''}`;
      const link = `${SITE_URL}/quote/${p.token}#messages`;
      switch (p.event) {
        case 'proposed':
          return {
            subject: `Site visit suggested: ${job}`,
            text:
              `The customer has suggested you visit the site on ${when}.\n\n` +
              `Accept it, decline it, or suggest another time on the job page. If you accept, ` +
              `you get their address and phone number.\n\n${link}`,
          };
        case 'accepted':
          return {
            subject: `Site visit agreed: ${when}`,
            text:
              `The customer has agreed to your site visit on ${when}. Their address and phone ` +
              `number are on the job page.\n\n${link}`,
          };
        case 'declined':
          return {
            subject: `Site visit declined: ${job}`,
            text: `The customer can’t do ${when}. You can suggest another time on the job page.\n\n${link}`,
          };
        case 'withdrawn':
          return {
            subject: `Site visit withdrawn: ${job}`,
            text: `The customer has withdrawn the visit they suggested for ${when}. Nothing is needed from you.\n\n${link}`,
          };
        case 'cancelled':
          return {
            subject: `Site visit called off: ${when}`,
            text:
              `The customer has called off the site visit on ${when}. Please don’t go. You can ` +
              `suggest another time on the job page.\n\n${link}`,
          };
        default: // 'off': the job moved on
          return {
            subject: `Site visit off: ${job}`,
            text:
              (p.reason === 'booked_elsewhere'
                ? `The customer has booked another contractor, so the site visit on ${when} is off. Please don’t go.`
                : `The job has closed, so the site visit on ${when} is off. Please don’t go.`) +
              `\n\nThanks for making the time.`,
          };
      }
    }

    case 'sq_thread_visit_to_client': {
      const when = visitWhen(p.starts_at);
      const who = String(p.from ?? 'The contractor');
      const link = `${portal}#messages`;
      switch (p.event) {
        case 'proposed':
          return {
            subject: `${who} would like to see the site`,
            text:
              `Hi ${first},\n\n${who} would like to visit the site on ${when} before confirming a price.\n\n` +
              `Accept it, decline it, or suggest another time on your job page. If you accept, they get ` +
              `your address and phone number, and you get their name and number.\n\n${link}`,
          };
        case 'accepted':
          return {
            subject: `Site visit agreed: ${when}`,
            text:
              `Hi ${first},\n\n${who} has agreed to visit on ${when}. Their name and phone number are ` +
              `on your job page.\n\n${link}`,
          };
        case 'declined':
          return {
            subject: `${who} can’t make that time`,
            text: `Hi ${first},\n\n${who} can’t do ${when}. You can suggest another time on your job page.\n\n${link}`,
          };
        case 'withdrawn':
          return {
            subject: `Site visit withdrawn`,
            text: `Hi ${first},\n\n${who} has withdrawn the visit they suggested for ${when}.\n\n${link}`,
          };
        case 'cancelled':
          return {
            subject: `Site visit called off: ${when}`,
            text:
              `Hi ${first},\n\n${who} has called off the site visit on ${when}. You can suggest ` +
              `another time on your job page.\n\n${link}`,
          };
        default: // 'off': the job moved on
          return {
            subject: `Site visit off: ${when}`,
            text:
              `Hi ${first},\n\n` +
              (p.reason === 'contractor_passed'
                ? `${who} has passed on the job, so their site visit on ${when} is off.`
                : p.reason === 'booked_elsewhere'
                  ? `As you’ve booked another contractor, the site visit from ${who} on ${when} is off. We’ve told them.`
                  : `Your job has closed, so the site visit from ${who} on ${when} is off. We’ve told them.`) +
              `\n\n${link}`,
          };
      }
    }

    // The customer withdrew a job this contractor had priced
    // (20261002140000_withdraw_and_close). Short: there is nothing to do.
    case 'sq_job_withdrawn':
      return {
        subject: `Job withdrawn: ${p.service ?? 'land work'}${p.postcode_district ? `, ${p.postcode_district}` : ''}`,
        text:
          `The customer has withdrawn their ${p.service ?? 'land work'} job` +
          `${p.postcode_district ? ` in ${p.postcode_district}` : ''}, so it won’t be going ahead through us. ` +
          `Nothing else is needed from you. Thanks for pricing it.\n\n` +
          `We’ll be in touch when the next job in your area comes up.`,
      };

    // The customer passed on this contractor's price (20261002170000). The
    // category only, and the way back in: a revised price is what the
    // customer sees next.
    case 'sq_price_passed':
      return {
        subject: `The customer passed on your price: ${p.service ?? 'land work'}${p.postcode_district ? `, ${p.postcode_district}` : ''}`,
        text:
          `The customer has passed on your price for their ${p.service ?? 'land work'} job` +
          `${p.postcode_district ? ` in ${p.postcode_district}` : ''}: ${PASS_REASON[String(p.reason)] ?? PASS_REASON.other}.\n\n` +
          `The job is still open. If you can do it for less, or want to add a word about what’s ` +
          `included, send a revised price and they’ll see it as new:\n${SITE_URL}/quote/${p.token}\n\n` +
          `If not, nothing else is needed. Thanks for pricing it.`,
      };

    // An admin took this contractor's price off the customer's list
    // (sq_withdraw_client_quote, 20261128120000), with the admin's own
    // reason. Their invitation is back to 'viewed', so the way back in is a
    // fresh price, while the job is still taking them.
    case 'sq_price_withdrawn': {
      const where = `${p.service ?? 'land work'}${p.postcode_district ? `, ${p.postcode_district}` : ''}`;
      const reason = typeof p.reason === 'string' && p.reason.trim() ? p.reason.trim() : null;
      return {
        subject: `We’ve withdrawn your price: ${where}`,
        text:
          `We’ve taken your price for the ${p.service ?? 'land work'} job` +
          `${p.postcode_district ? ` in ${p.postcode_district}` : ''} off the customer’s list, ` +
          `so they can no longer see or accept it.

` +
          (reason ? `Why: ${reason}

` : '') +
          (p.job_open && p.token
            ? `The job is still open. You can send a new price here and the customer will see it as new:\n${SITE_URL}/quote/${p.token}\n\n`
            : '') +
          `If you think we’ve got this wrong, reply to this email.`,
      };
    }

    case 'sq_message_to_contractor':
      return {
        subject: `Message from the customer: ${p.service ?? 'land work'}${p.postcode_district ? `, ${p.postcode_district}` : ''}`,
        text:
          `${p.from ?? 'The customer'} wrote:\n\n${p.body ?? ''}\n\n` +
          `Reply on the job page (replies to this email don’t reach them):\n` +
          `${SITE_URL}/quote/${p.token}#messages`,
      };
    case 'sq_message_to_client':
      return {
        subject: `Message from ${p.from ?? 'your contractor'} about your ${p.service ?? 'job'}`,
        text:
          `${p.from ?? 'Your contractor'} has sent you a message about your ${p.service ?? 'job'}.\n\n` +
          `Read it and reply on your job page (replies to this email don’t reach them):\n` +
          `${SITE_URL}/my/${p.client_token}#messages`,
      };

    // A day on, the customer still hasn't read what a contractor sent. One
    // email per job, every contractor waiting; sq_message_reminder_tick
    // decides who and when.
    case 'sq_message_reminder_to_client': {
      const threads = Array.isArray(p.threads)
        ? (p.threads as { from?: string; count?: number; since?: string; body?: string }[])
        : [];
      const day = (iso?: string) =>
        iso
          ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/London' })
          : null;
      const one = threads.length === 1 ? threads[0] : null;
      const blocks = threads.map((t) => {
        const n = Number(t.count ?? 1);
        const when = day(t.since);
        return (
          `${t.from ?? 'A contractor'} (${n === 1 ? 'a message' : `${n} messages`}` +
          `${when ? `, since ${when}` : ''})`
        );
      });
      return {
        subject: one
          ? `${one.from ?? 'A contractor'} is waiting for your reply about your ${p.service ?? 'job'}`
          : `${threads.length} contractors are waiting for your reply about your ${p.service ?? 'job'}`,
        text:
          `You have unread ${threads.length === 1 && Number(one?.count ?? 1) === 1 ? 'message' : 'messages'} ` +
          `about your ${p.service ?? 'job'}. They may need your answer before they can price or plan the work.\n\n` +
          blocks.join('\n') +
          `\n\nRead and reply on your job page (replies to this email don’t reach them):\n` +
          `${SITE_URL}/my/${p.client_token}#messages\n\n` +
          `If you no longer need the work, you can withdraw the job from the same page ` +
          `and we’ll stop the messages.`,
      };
    }

    case 'sq_award_admin':
      return {
        subject: `Job won: ${p.service ?? 'land work'}${p.county ? `, ${p.county}` : ''} (${gbp(p.client_price_pence)})`,
        text:
          `A customer accepted a price and paid their deposit. The job is awarded.\n\n` +
          `Service:    ${p.service ?? '—'}\n` +
          `Where:      ${p.postcode ?? '—'}${p.county ? `, ${p.county}` : ''}\n` +
          `Customer:   ${p.contact_name ?? '—'}\n` +
          `Contractor: ${p.contractor ?? '—'}\n\n` +
          `Customer price:   ${gbp(p.client_price_pence)}${vatSuffix(p.price_basis)}\n` +
          `Contractor price: ${gbp(p.contractor_price_pence)}\n` +
          `Deposit paid:     ${gbp(p.deposit_pence)}\n\n` +
          `${SITE_URL}/admin/submissions/${p.submission_id}`,
      };

    case 'sq_payment_needs_refund':
      return {
        subject: `MANUAL REFUND NEEDED: payment into a closed job`,
        text:
          `A client payment (${gbp(p.amount_pence)}) cleared for a job that is no ` +
          `longer awardable (status: ${p.job_status ?? '?'}). Nothing was awarded; ` +
          `the money is sitting in Stripe.\n\n` +
          `Decide and refund manually in Stripe. Session: ${p.session_id ?? '—'}\n` +
          `Submission: ${SITE_URL}/admin/submissions/${p.submission_id}`,
      };

    // The customer has corrected a job this contractor has already priced.
    // The point of the mail is the second paragraph: their price is untouched.
    // Anything that reads as "re-price this" would cost them a quote they were
    // happy with — on a small job the area can move a long way without moving
    // the price at all, because the minimum charge decides it.
    case 'sq_job_amended': {
      const changes = Array.isArray(p.changes) ? (p.changes as string[]) : [];
      const list = changes.length
        ? changes.map((c) => `  - ${c}`).join('\n')
        : '  - the job details';
      return {
        subject: `Job details changed: ${p.service ?? 'land work'}${p.county ? `, ${p.county}` : ''}`,
        text:
          `A customer has corrected a job you have already priced.\n\n` +
          `What changed:\n${list}\n\n` +
          (p.current_price_pence
            ? `Your price of ${gbp(p.current_price_pence)}${vatSuffix(p.price_basis)} ` +
              `still stands. We have not ` +
              `withdrawn it and the customer can still accept it. If the correction ` +
              `makes no difference to what you would charge, there is nothing to do.\n\n`
            : `Your price still stands. We have not withdrawn it. If the correction ` +
              `makes no difference to what you would charge, there is nothing to do.\n\n`) +
          `If it does change your price, send a new one and that is what the ` +
          `customer sees:\n${SITE_URL}/quote/${p.token}\n`,
      };
    }

    default:
      return null; // unknown kind → fail loudly (marked failed, no retries)
  }
}

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (cronSecret && req.headers.get('x-cron-secret') !== cronSecret) {
    return new Response('Forbidden', { status: 403 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('EMAIL_FROM') ?? 'onboarding@resend.dev';
  const admins = (Deno.env.get('ADMIN_EMAILS') ?? '')
    .split(',').map((s) => s.trim()).filter(Boolean);

  if (!resendKey) {
    return new Response(JSON.stringify({ error: 'RESEND_API_KEY not set' }), { status: 500 });
  }

  // Test-mode allowlist for sealed-quote contractor emails (read once per drain).
  let sqAllowlist: string[] = [];
  try {
    const { data } = await supabase
      .from('app_config').select('value').eq('key', 'sq_test_contractor_allowlist').maybeSingle();
    if (Array.isArray(data?.value)) sqAllowlist = data.value.map((v: unknown) => String(v).toLowerCase());
  } catch { /* table may not exist yet — no redirect */ }

  // Addresses proven undeliverable, read once per drain.
  const dead = new Set<string>();
  try {
    // Paged: the API returns 1000 rows per call at most, and a truncated
    // list here means mailing addresses already known to bounce.
    for (let from = 0; from < 50_000; from += 1000) {
      const { data } = await supabase
        .from('undeliverable_emails').select('email').order('email').range(from, from + 999);
      for (const r of data ?? []) dead.add(String(r.email).toLowerCase());
      if ((data ?? []).length < 1000) break;
    }
  } catch { /* table may not exist yet — send as before */ }

  // `send_after` holds a row back. It is set only by the delivery webhook
  // when it queues a retry, so it is null on every ordinary send and this
  // filter changes nothing for them — but a retry of a message that bounced
  // off a full mailbox must not go out on the next drain, sixty seconds
  // later, when the mailbox is certain to still be full.
  const sendable = await supabase
    .from('pending_emails')
    .select('id, kind, to_email, payload, attempts')
    .eq('status', 'pending')
    .or(`send_after.is.null,send_after.lte.${new Date().toISOString()}`)
    .limit(BATCH);

  // If send_after isn't there yet — this function deployed ahead of its
  // migration — PostgREST rejects the whole query, and `data ?? []` would
  // read as an empty queue. That is the worst possible failure here: every
  // email in the system silently stops going out while this returns 200 and
  // /admin/email reports a healthy drain. Fall back to the query without the
  // hold, which is exactly correct in that window, because nothing can have
  // been held back by a column that does not exist.
  let pending = sendable.data;
  if (sendable.error) {
    console.error('[send-emails] sendable query failed:', sendable.error.message);
    if (sendable.error.code !== UNDEFINED_COLUMN) throw sendable.error;
    const fallback = await supabase
      .from('pending_emails')
      .select('id, kind, to_email, payload, attempts')
      .eq('status', 'pending')
      .limit(BATCH);
    if (fallback.error) throw fallback.error;
    pending = fallback.data;
  }

  let sent = 0, failed = 0, retried = 0;

  for (const e of (pending ?? []) as PendingEmail[]) {
    let to = e.to_email === '__admin__' ? admins[0] : e.to_email;
    if (!to) {
      await supabase.from('pending_emails').update({ status: 'failed' }).eq('id', e.id);
      failed++;
      continue;
    }

    const rendered = render(e.kind, e.payload ?? {});
    if (!rendered) {
      // Unknown kind: a bug, not a retry candidate.
      await supabase.from('pending_emails').update({ status: 'failed' }).eq('id', e.id);
      failed++;
      continue;
    }
    let { subject } = rendered;
    // "Re: <the job>" above every job email (20261009180000): the queue
    // stamps job_title as the row is inserted; the digest and announcements
    // have none and open as before.
    const text = withAppLine(withReference(rendered.text, e.payload ?? {}), e.kind, e.to_email, SITE_URL);

    // TEST MODE redirect (sealed-quote contractor kinds only).
    if (
      sqAllowlist.length > 0 &&
      SQ_CONTRACTOR_KINDS.has(e.kind) &&
      !sqAllowlist.includes(to.toLowerCase())
    ) {
      subject = `[TEST, was: ${to}] ${subject}`;
      to = sqAllowlist[0];
    }

    // Invitation replies route back through the inbound parser when the
    // reply domain is live (§17).
    // An admin's own note to someone else is answered to the admin.
    const replyTo =
      (e.kind === 'sq_invitation' || e.kind === 'sq_invitation_reminder') && REPLY_DOMAIN && e.payload?.token
        ? `quotes+${e.payload.token}@${REPLY_DOMAIN}`
        : e.kind === 'admin_direct' && e.to_email !== '__admin__' && admins[0]
          ? admins[0]
          : e.kind === 'directory_enquiry' && typeof e.payload?.reply_to === 'string'
            ? e.payload.reply_to
            : undefined;

    // An address that has already bounced for good will bounce again.
    // Sending anyway costs reputation and buries the real failures. The one
    // exception is the confirmation a contractor asks for from /account: it
    // is a single message they requested, and delivering it is the only way
    // the address can prove it works again.
    if (dead.has(to.toLowerCase()) && e.kind !== 'contractor_email_verify') {
      await supabase
        .from('pending_emails')
        .update({ status: 'failed', delivery_status: 'bounced',
                  delivery_detail: 'not sent: address is marked undeliverable',
                  delivery_at: new Date().toISOString() })
        .eq('id', e.id);
      failed++;
      continue;
    }

    // A header cannot hold a line break, and a subject built from the
    // customer's own words can: two draft chasers died this way (Resend
    // rejected them, five attempts each) with nothing recorded to say so.
    subject = subject.replace(/\s+/g, ' ').trim();

    let success = false;
    let messageId: string | null = null;
    // Why the provider said no, for the row and the errors page. Nothing was
    // kept before, so a rejected message showed a dash for a reason.
    let sendError: string | null = null;
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from, to, subject, text, html: toHtml(text),
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
      });
      success = res.ok;
      // The id is how a later bounce webhook finds its way back to this row.
      // Losing it costs the delivery record, not the send.
      if (success) {
        try {
          const body = await res.json();
          messageId = typeof body?.id === 'string' ? body.id : null;
        } catch { /* accepted but unparseable — still sent */ }
      } else {
        let body = '';
        try { body = (await res.text()).replace(/\s+/g, ' ').slice(0, 300); } catch { /* no body */ }
        sendError = `send rejected (HTTP ${res.status})${body ? `: ${body}` : ''}`;
      }
    } catch (err) {
      success = false;
      sendError = `send threw: ${String(err).slice(0, 300)}`;
    }

    if (success) {
      // The message is gone whatever happens next, so this row MUST come off
      // the queue. If provider_message_id isn't there yet — this function
      // deployed ahead of its migration — the write would fail, the row would
      // stay pending, and the drain would send the whole batch again a minute
      // later. Retry without the new column rather than mail everyone twice.
      const marked = await supabase
        .from('pending_emails')
        .update({ status: 'sent', sent_at: new Date().toISOString(),
                  provider_message_id: messageId })
        .eq('id', e.id);
      if (marked.error) {
        console.error('[send-emails] marking sent failed, retrying minimal:', marked.error.message);
        await supabase
          .from('pending_emails')
          .update({ status: 'sent', sent_at: new Date().toISOString() })
          .eq('id', e.id);
      }
      sent++;
    } else {
      const attempts = (e.attempts ?? 0) + 1;
      await supabase
        .from('pending_emails')
        .update({ attempts, status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
                  delivery_detail: sendError })
        .eq('id', e.id);
      attempts >= MAX_ATTEMPTS ? failed++ : retried++;
    }
  }

  // Pushes after the emails, so a Firebase problem can't hold mail up; and
  // before the texts, because a text for someone with the app waits for its
  // push to go (migration 20261104120000_push_first_texts). At 08:00 a
  // night-held push and its text are both due: the push goes and its
  // text is released only then (pending_push_settle_sms), and the drain's
  // answer says whether the push channel is working at all.
  let push: Record<string, unknown>;
  try {
    push = await drainPush(supabase, SITE_URL, sqAllowlist, SQ_CONTRACTOR_KINDS);
  } catch (err) {
    console.error('[send-emails] push drain failed:', err);
    push = { error: String(err).slice(0, 300) };
  }

  let sms: Record<string, unknown>;
  try {
    // Texts wait for pushes only when the push drain actually worked this
    // run. drainPush stops starting pushes after 25s and caps each request
    // at 8s, so a slow Firebase delays texts by seconds, not the whole run.
    const pushLive = push.configured !== false && !('error' in push);
    sms = await drainSms(supabase, SITE_URL, sqAllowlist, pushLive);
  } catch (err) {
    console.error('[send-emails] sms drain failed:', err);
    sms = { error: String(err).slice(0, 300) };
  }

  return new Response(
    JSON.stringify({ processed: (pending ?? []).length, sent, retried, failed, sms, push }),
    { headers: { 'Content-Type': 'application/json' } },
  );
});
