import { DOMAIN, EMAIL, LINK, MONEY, OFF_PLATFORM, OFF_PLATFORM_REFUSAL, hasPhoneNumber, plainText } from './clientNote';

/**
 * A message between a customer and a contractor, checked before it is stored.
 *
 * Same reasoning as the quote note (clientNote.ts), applied to a thread:
 *
 * - **Before award, no way to reach each other**, in either direction. The
 *   contractor is "Contractor B" and the customer is a postcode district
 *   until the deposit is paid; a phone number in a message walks round both,
 *   and round clause 8 of the contractor terms and 5.5 of the customer terms.
 * - **Never a contractor's own figure**, before or after award. The customer
 *   sees our price, not theirs, so "£400 all in" hands them the margin — and
 *   after award an "extra £50 for the bank" is extra work agreed off the
 *   books. The customer may mention money; it tells the contractor nothing
 *   about ours.
 *
 * - **Never paying some other way**, from either side, before or after
 *   award: cash, a transfer, VAT off (clientNote.ts OFF_PLATFORM). After
 *   award is exactly when "cash for the balance" gets suggested.
 *
 * After award contact details are fine: the contractor already has the
 * customer's, and the customer is welcome to theirs.
 *
 * Refused, not stripped, for the same reason as the note: someone who thinks
 * the other side read words they never saw is worse off than someone asked to
 * reword.
 */

export const MESSAGE_MAX = 2000;

/**
 * A full UK postcode — "DH1 3SS", not the "DH1" contractors already see.
 * Before award it is the customer's front door: on 29 Sep 2026 one sent their
 * whole address, which nothing checked for.
 */
const FULL_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i;

/**
 * Asking to carry on somewhere else, with or without a number in the same
 * message: "Do u want to message me on WhatsApp" (5 Oct 2026) came after a
 * refused number and was followed by one disguised as model numbers.
 */
const CONTACT_ELSEWHERE = new RegExp(
  [
    '\\bwhats\\s*app\\b',
    '\\bwa\\s+me\\b',
    '\\b(?:text|call|ring|phone|bell)\\s+(?:me|us)\\b',
    '\\bgive\\s+(?:me|us)\\s+a\\s+(?:call|ring|bell|text)\\b',
    '\\b(?:my|our)\\s+(?:mobile|mob)\\b',
    '\\b(?:message|msg|contact|find)\\s+(?:me|us)\\s+on\\b',
    '\\b(?:facebook|messenger|instagram|insta|snapchat|telegram|signal)\\b',
    '\\bdm\\s+(?:me|us)\\b',
  ].join('|'),
  'i',
);

/**
 * An email address in pieces. On 7 Oct 2026 a contractor asked for the
 * customer's email "and I'll send the quotation over"; EMAIL refused the
 * address, so she sent "Fielding.natalie@", "Yahoo" and ". co . uk" as three
 * messages, none of which looked like an address on its own. So: an @ touching
 * a word, an address spelled out ("at yahoo dot com"), a mail provider's name,
 * a spaced or spelled domain ending, and asking for or offering an email.
 * "Outlook", "live" and "sky" are left out — they are ordinary words here.
 */
const EMAIL_PIECE = new RegExp(
  [
    '[a-z0-9._%+-]@',
    '@[a-z0-9]',
    '[(\\[]\\s*at\\s*[)\\]]',
    '\\bat\\s+[a-z0-9-]+\\s*(?:\\.|[(\\[]?\\s*dot\\s*[)\\]]?)\\s*(?:com|co|net|org|uk)\\b',
    '\\b(?:g\\s?mail|googlemail|yahoo|hotmail|icloud|btinternet|btopenworld|aol|protonmail|virginmedia|talktalk|ntlworld|msn)\\b',
    '(?:^|\\s)\\.\\s*(?:co\\s*\\.\\s*uk|com|net|org)\\b',
    '\\bdot\\s+(?:com|co|net|org|uk)\\b',
    '\\b(?:your|ur|my|our)\\s+e-?mail\\b',
    '\\be-?mail\\s+(?:me|us)\\b',
    '\\b(?:send|drop)\\s+(?:me|us)\\s+an?\\s+e-?mail\\b',
  ].join('|'),
  'i',
);

export type MessageSender = 'client' | 'contractor';
export type ThreadState = 'pre_award' | 'post_award' | 'closed';

/**
 * Why a message was refused. The `flag` rules are the ones that count
 * against a contractor's standing (platform_flags); the rest are shape and
 * tidiness, nobody's record.
 */
export type MessageRefusal = {
  text: string;
  flag: 'off_platform' | 'phone' | 'email_or_link' | 'postcode' | null;
};

/** null when the message can be sent, otherwise what to say and why. */
export function messageRefusal(
  body: string,
  sender: MessageSender,
  state: ThreadState,
  /** A photo on its own is a message; words are then optional. */
  hasPhotos = false,
  /**
   * The sender's own last few messages in this thread, oldest first. A
   * number or address sent in pieces is only visible joined up, so the new
   * message is checked with them as well as alone.
   */
  recent: string[] = [],
  /**
   * An Open member (contractor side only): they already have the customer's
   * details and may deal with them directly, so nothing about contact,
   * money or paying elsewhere applies. Length and emptiness still do.
   */
  open = false,
): MessageRefusal | null {
  const t = body.trim();
  if (!t) return hasPhotos ? null : { text: 'Write a message or add a photo first.', flag: null };
  if (t.length > MESSAGE_MAX) {
    return { text: `That message is too long. Keep it under ${MESSAGE_MAX} characters.`, flag: null };
  }
  if (open && sender === 'contractor') return null;
  return contentRefusal(plainText(t), sender, state, recent.map(plainText));
}

/** The rules about what a message says, on text already folded to plain characters. */
function contentRefusal(t: string, sender: MessageSender, state: ThreadState, recent: string[]): MessageRefusal | null {
  if (OFF_PLATFORM.test(t)) {
    return {
      flag: 'off_platform',
      text:
        sender === 'contractor'
          ? OFF_PLATFORM_REFUSAL
          : 'Please leave payment arrangements out. You pay for the job through us, and the contractor is paid by us.',
    };
  }
  if (state === 'pre_award') {
    const pieces = [...recent, t];
    const joined = pieces.join(' ');
    const squashed = pieces.join('').replace(/\s+/g, '');
    if (
      LINK.test(t) ||
      DOMAIN.test(t) ||
      EMAIL.test(t) ||
      EMAIL_PIECE.test(t) ||
      (recent.length > 0 && (EMAIL.test(squashed) || DOMAIN.test(squashed) || EMAIL_PIECE.test(joined)))
    ) {
      return {
        flag: 'email_or_link',
        text:
          sender === 'contractor'
            ? 'Please take the link or email address out. The customer deals with us until they accept a price.'
            : 'Please take the link or email address out. Contractors get your details once you accept a price.',
      };
    }
    if (FULL_POSTCODE.test(t)) {
      return {
        flag: 'postcode',
        text:
          sender === 'contractor'
            ? 'Please take the full postcode out. The customer gets your details once they accept your price.'
            : 'Please take the full postcode or address out. The contractor sees your area now, and gets your address once you accept a price.',
      };
    }
    if (hasPhoneNumber(t) || CONTACT_ELSEWHERE.test(t) || (recent.length > 0 && hasPhoneNumber(joined))) {
      return {
        flag: 'phone',
        text:
          sender === 'contractor'
            ? 'Please keep the conversation here: no phone numbers or other apps until the customer accepts your price, and then we pass your details on.'
            : 'Please keep the conversation here: no phone numbers or other apps until you accept a price, and the contractor you book gets your details then.',
      };
    }
  }
  if (sender === 'contractor' && MONEY.test(t)) {
    return {
      flag: null,
      text:
        state === 'pre_award'
          ? 'Please leave amounts out. The customer sees our price, not yours. Put a figure in the price box instead.'
          : 'Please leave amounts out. The customer’s price is fixed and includes our fee. If the job has changed and the price should too, get in touch with us.',
    };
  }
  return null;
}

/** null when the message can be sent, otherwise the sentence to show. */
export function messageProblem(
  body: string,
  sender: MessageSender,
  state: ThreadState,
  hasPhotos = false,
): string | null {
  return messageRefusal(body, sender, state, hasPhotos)?.text ?? null;
}

/**
 * What gets checked and stored: trimmed, with CRLF folded to LF. Browsers
 * submit textarea line breaks as CRLF but count them as one character
 * against maxLength, so without this a message the box accepted could fail
 * the length check.
 */
export function normaliseMessage(body: string): string {
  return body.replace(/\r\n?/g, '\n').trim();
}

/**
 * After a second attempt to pass contact details or take a job off the site
 * (contractors.paid_only_since): jobs still arrive, but pricing them and
 * writing to the customer before award need a paid membership.
 */
export const PAID_ONLY_PRICE =
  'Pricing jobs now needs a paid membership, after a second attempt to pass contact details or take work off the site. Join Pro or Premium on your membership page and you can price this job straight away.';
/** A free account has used its jobs for the month: priced or messaged on (sq_free_job_limit_reached). */
export const FREE_JOB_LIMIT = 4;
export const MONTHLY_LIMIT_PRICE =
  `Free accounts can price or message on ${FREE_JOB_LIMIT} jobs a calendar month, and you’ve used all ${FREE_JOB_LIMIT} this month. Join Pro or Premium on your membership page and you can price this job straight away, or it resets on the 1st.`;
/** At the monthly limit, a free account writes only on jobs it has already priced or messaged on (20261129220000). */
export const MONTHLY_LIMIT_MESSAGE =
  `Free accounts can price or message on ${FREE_JOB_LIMIT} jobs a calendar month, and you’ve used all ${FREE_JOB_LIMIT} this month. Jobs you’ve already priced or messaged on stay open to you. Join Pro or Premium on your membership page to message on this one, or it resets on the 1st.`;
export const PAID_ONLY_MESSAGE =
  'Messaging customers before a job is booked now needs a paid membership, after a second attempt to pass contact details or take work off the site. Join Pro or Premium on your membership page.';

/** The sentence for each refusal sq_post_message can return. */
export function postRefusal(reason: string | undefined): string {
  switch (reason) {
    case 'closed':
      return 'This conversation has closed: the job has moved on.';
    case 'too_many':
      return 'That’s a lot of messages in an hour. Please wait a little before sending more.';
    case 'state_changed':
      return 'The job has just changed. Please check your message still fits and send it again.';
    case 'too_many_photos':
      return 'That’s too many photos for one message. Send up to four at a time.';
    case 'no_thread':
      return 'You can message a contractor once they’ve sent a price or a question.';
    case 'upgrade_required':
      return PAID_ONLY_MESSAGE;
    case 'monthly_limit':
      return MONTHLY_LIMIT_MESSAGE;
    default:
      return 'That didn’t send. Please try again.';
  }
}
