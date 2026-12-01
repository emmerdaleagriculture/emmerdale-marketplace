/**
 * Site-wide constants for Emmerdale Marketplace.
 *
 * The marketplace is the parent brand: Emmerdale Agriculture Ltd — the company
 * behind Hampshire Paddock Management. Copy register mirrors the HPM site
 * (confident, concrete, italic emphasis on the final phrase of headings).
 */
export const SITE_NAME = 'Emmerdale Agriculture';
export const SITE_STRAPLINE = 'The contractor network';

// Footer strapline, in the HPM register ("Paddocks, put right.").
export const SITE_FOOTER_STRAPLINE = 'Work, passed on properly.';

// Emmerdale Agriculture Online Ltd — the company this project belongs to,
// confirmed by Tom 2026-09-10 (it was drafted here as "Group Ltd", number
// pending, before incorporation). NOT Emmerdale Agriculture Ltd (14950816),
// which is a different, pre-existing company. Every "Company No." line on the
// site, the legal pages and the structured data read these two constants.
export const COMPANY_LEGAL_NAME = 'Emmerdale Agriculture Online Ltd';
export const COMPANY_NUMBER: string | null = '17435453';

/** "Emmerdale Agriculture Group Ltd · Company No. 12345678" (number omitted while pending). */
export const COMPANY_REG_LINE = COMPANY_NUMBER
  ? `${COMPANY_LEGAL_NAME} · Company No. ${COMPANY_NUMBER}`
  : COMPANY_LEGAL_NAME;

/** "Emmerdale Agriculture Group Ltd (Company No. 12345678)" for running prose. */
export const COMPANY_REG_PROSE = COMPANY_NUMBER
  ? `${COMPANY_LEGAL_NAME} (Company No. ${COMPANY_NUMBER})`
  : COMPANY_LEGAL_NAME;

// The sibling site the network exists alongside.
export const HPM_URL = 'https://hampshirepaddockmanagement.com';
export const HPM_CONTACT_URL = 'https://hampshirepaddockmanagement.com/contact';

export const SITE_LOCATION_LINE = 'Made with care in Hampshire';

// Front-page contact details. Display form and tel: form kept together so the
// two can't drift apart.
// The address the site tells people to write to. One constant so the footer,
// the contact page and the funnel can't drift apart.
export const CONTACT_EMAIL = 'tom@emmerdaleagriculture.com';

export const PHONE_DISPLAY = '07825 156062';
export const PHONE_TEL = '+447825156062';

export const COMPANY_ADDRESS_LINES = [
  'The Old Poultry Shed, Upper Slackstead Farm,',
  'Farley Lane, Braishfield, Hampshire, SO51 0QL',
] as const;

/**
 * Where the network actually operates. One constant because the claim appears
 * in schema.org `areaServed`, page metadata, FAQ answers and body copy — it
 * read "England and Wales" in twenty places while the counties table has
 * carried 32 Scottish council areas (with an approved contractor covering all
 * of them) and every one has had an indexable county page. Structured data
 * that contradicts the pages it sits on is worse than no structured data.
 *
 * The whole UK since 2026-10-10, when Northern Ireland's 11 districts joined
 * the counties table (it read "England, Wales and Scotland" before that, and
 * "England and Wales" before Scotland).
 */
export const SERVICE_AREA = 'England, Wales, Scotland and Northern Ireland';

/** The same claim where a sentence needs it short — "across the UK". */
export const SERVICE_AREA_SHORT = 'the UK';

// www, matching the canonical tag, the sitemap and the apex→www redirect. It
// was the apex until 2026-09-06; that mismatch had every JSON-LD block on the
// site telling Google the entity lived at the address we redirect away from.
const FALLBACK_SITE_URL = 'https://www.emmerdaleagriculture.com';

/**
 * The one identifier for the company in structured data. Every Service
 * provider, Article publisher and the home page's Organization block carry
 * it, so search engines read one entity, not a dozen near-duplicates with
 * different names (the home page alone used to describe two). Built on the
 * canonical origin, not siteUrl(): an identifier must not change per
 * environment.
 */
export const ORG_ID = `${FALLBACK_SITE_URL}/#organization`;

/** Tom's LinkedIn profile: the author entity on every article, and the
 *  founder on the home page's Organization. */
export const LINKEDIN_URL = 'https://www.linkedin.com/in/tom-oswald-a7233619/';

/**
 * The site's canonical origin, without a trailing slash.
 *
 * Every canonical URL, JSON-LD `url`, sitemap entry and absolute email link is
 * built from this one variable, so an unset or dev value in a production build
 * silently points the whole site at the wrong origin — the sort of failure
 * that costs weeks of indexing before anyone notices. A localhost value in a
 * production build is therefore ignored (loudly) rather than honoured.
 */
export function siteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw) return FALLBACK_SITE_URL;
  if (
    process.env.NODE_ENV === 'production' &&
    /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(raw)
  ) {
    console.warn(
      `[site] NEXT_PUBLIC_SITE_URL is "${raw}" in a production build — ignoring it ` +
        `and using ${FALLBACK_SITE_URL}. Set it correctly in the hosting environment.`,
    );
    return FALLBACK_SITE_URL;
  }
  return raw;
}

// The company bank account, for customers who settle a balance by transfer
// rather than card. Shown only where the card route has already failed (the
// balance-action-needed email and the Pay panel on the job page), with the
// job's payment reference, so a transfer can be matched to its job. The
// send-emails edge function cannot import this file and carries its own copy
// of the three values — change both together.
export const BANK_ACCOUNT_NAME = 'Emmerdale Agriculture Online Ltd';
export const BANK_SORT_CODE = '04-00-06';
export const BANK_ACCOUNT_NUMBER = '65856946';

/**
 * The reference a customer puts on a bank transfer: "EA-" plus the first
 * eight characters of the job id, upper-cased. Short enough for any bank's
 * reference field, unique enough to find the job from a statement line, and
 * derivable from the id alone so the email, the job page and the admin page
 * cannot disagree.
 */
export function paymentReference(submissionId: string): string {
  return `EA-${submissionId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

// The iPhone app, live on the App Store since 2026-11-06. The id feeds the
// Smart App Banner (root layout); the URL is what links point at.
export const IOS_APP_ID = '6824264882';
export const IOS_APP_URL = `https://apps.apple.com/gb/app/emmerdale-agriculture/id${IOS_APP_ID}`;

// The Android app, live on Google Play since 2026-11-09.
export const ANDROID_APP_ID = 'com.emmerdaleagriculture.app';
export const ANDROID_APP_URL = `https://play.google.com/store/apps/details?id=${ANDROID_APP_ID}`;

// The newest version in each store. Bump on every release once the store
// has it live: anyone on an older frame is told an update is out
// (AppNudge). Must match app-shell/package.json's version at release.
export const LATEST_APP_VERSION = { ios: '1.0.2', android: '1.0.1' } as const;

// One link for both: /apps sends a phone to its own store and shows a
// desktop both. Emails and texts carry this one.
export const APPS_PATH = '/apps';
