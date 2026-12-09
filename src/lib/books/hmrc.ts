/**
 * HMRC Making Tax Digital VAT API (v1.0), the pure parts: URLs, the return
 * body from Books' nine boxes, the fraud prevention headers HMRC requires on
 * every call, and plain-English errors. The network and token handling is in
 * hmrc.server.ts.
 *
 * Spec: developer.service.hmrc.gov.uk/api-documentation/docs/api/service/vat-api/1.0
 * Fraud headers: developer.service.hmrc.gov.uk/guides/fraud-prevention/connection-method/web-app-via-server/
 */

import type { Boxes } from './vatReturn';

export type HmrcEnv = 'sandbox' | 'live';

export const API_BASE: Record<HmrcEnv, string> = {
  sandbox: 'https://test-api.service.hmrc.gov.uk',
  live: 'https://api.service.hmrc.gov.uk',
};

export const SCOPE = 'read:vat write:vat';
export const ACCEPT = 'application/vnd.hmrc.1.0+json';

/** HMRC's wording, which must be shown before a return is sent. */
export const DECLARATION =
  'When you submit this VAT information you are making a legal declaration that the information is true and complete. A false declaration can result in prosecution.';

export function authorizeUrl(env: HmrcEnv, clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, scope: SCOPE, state, redirect_uri: redirectUri });
  return `${API_BASE[env]}/oauth/authorize?${q}`;
}

/** A VAT number as HMRC wants it (9 digits), from what's in Settings ("GB 123 4567 89"), or null. */
export function vrnOf(vatNumber: string | null | undefined): string | null {
  const d = (vatNumber ?? '').replace(/^\s*GB/i, '').replace(/[\s-]/g, '');
  return /^[0-9]{9}$/.test(d) ? d : null;
}

// ── The return ──────────────────────────────────────────────────────────────

export type ReturnBody = {
  periodKey: string;
  vatDueSales: number;
  vatDueAcquisitions: number;
  totalVatDue: number;
  vatReclaimedCurrPeriod: number;
  netVatDue: number;
  totalValueSalesExVAT: number;
  totalValuePurchasesExVAT: number;
  totalValueGoodsSuppliedExVAT: number;
  totalAcquisitionsExVAT: number;
  finalised: true;
};

/** Pence as pounds to 2 places, as a JSON number. */
const pounds = (p: number) => Math.round(p) / 100;

/**
 * The submission body. Boxes 1–5 in pounds and pence; boxes 6–9 whole pounds
 * (computeReturn already rounds them down); box 5 is sent as the absolute
 * difference — HMRC works out from boxes 3 and 4 whether it's owed or due back.
 */
export function returnBody(periodKey: string, b: Boxes): ReturnBody {
  if (!/^[A-Za-z0-9#]{4}$/.test(periodKey)) throw new Error('Bad period key');
  return {
    periodKey,
    vatDueSales: pounds(b[1]),
    vatDueAcquisitions: pounds(b[2]),
    totalVatDue: pounds(b[3]),
    vatReclaimedCurrPeriod: pounds(b[4]),
    netVatDue: pounds(Math.abs(b[3] - b[4])),
    totalValueSalesExVAT: Math.floor(b[6] / 100),
    totalValuePurchasesExVAT: Math.floor(b[7] / 100),
    totalValueGoodsSuppliedExVAT: Math.floor(b[8] / 100),
    totalAcquisitionsExVAT: Math.floor(b[9] / 100),
    finalised: true,
  };
}

/** The boxes as shown, in a form the page can send back and the server compare (pence). */
export function boxesKey(b: Boxes): string {
  return ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map((k) => b[k]).join(',');
}

// ── Obligations ─────────────────────────────────────────────────────────────

export type Obligation = { start: string; end: string; due: string; status: 'O' | 'F'; periodKey: string; received?: string;
  /** Set from our own records: a return for this period was sent from Books. */
  fromBooks?: 'accepted' | 'sending';
};

export function parseObligations(json: unknown): Obligation[] {
  const list = (json as { obligations?: unknown })?.obligations;
  if (!Array.isArray(list)) return [];
  const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const out: Obligation[] = [];
  for (const o of list as Record<string, unknown>[]) {
    const start = date(o.start);
    const end = date(o.end);
    const due = date(o.due);
    const status = o.status === 'O' || o.status === 'F' ? o.status : null;
    const periodKey = typeof o.periodKey === 'string' ? o.periodKey : null;
    if (!start || !end || !due || !status || !periodKey) continue;
    out.push({ start, end, due, status, periodKey, ...(date(o.received) ? { received: date(o.received)! } : {}) });
  }
  // Newest first.
  return out.sort((a, b) => b.end.localeCompare(a.end));
}

// ── Looking back: a sent return, what's owed, payments ──────────────────────

const isoDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
/** HMRC's pounds (a JSON number, 2dp) as whole pence, or null. */
const toPence = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : null);

/**
 * A return as HMRC holds it, in pence like Books' own boxes. Box 5 is what
 * HMRC stores: the size of the difference, not its direction.
 */
export function parseViewedReturn(json: unknown): Boxes | null {
  const o = json as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return null;
  const b = {
    1: toPence(o.vatDueSales),
    2: toPence(o.vatDueAcquisitions),
    3: toPence(o.totalVatDue),
    4: toPence(o.vatReclaimedCurrPeriod),
    5: toPence(o.netVatDue),
    6: toPence(o.totalValueSalesExVAT),
    7: toPence(o.totalValuePurchasesExVAT),
    8: toPence(o.totalValueGoodsSuppliedExVAT),
    9: toPence(o.totalAcquisitionsExVAT),
  };
  return Object.values(b).every((v) => v !== null) ? (b as Boxes) : null;
}

/** Something HMRC says the business owes (or owed), amounts in pence. */
export type Liability = { type: string; original: number; outstanding: number | null; due: string | null; from: string | null; to: string | null };

export function parseLiabilities(json: unknown): Liability[] {
  const list = (json as { liabilities?: unknown })?.liabilities;
  if (!Array.isArray(list)) return [];
  const out: Liability[] = [];
  for (const l of list as Record<string, unknown>[]) {
    const original = toPence(l?.originalAmount);
    if (original === null || typeof l.type !== 'string') continue;
    const period = (l.taxPeriod ?? {}) as Record<string, unknown>;
    out.push({ type: l.type.slice(0, 60), original, outstanding: toPence(l.outstandingAmount), due: isoDate(l.due), from: isoDate(period.from), to: isoDate(period.to) });
  }
  // Newest first; anything without a due date last.
  return out.sort((a, b) => (b.due ?? '').localeCompare(a.due ?? ''));
}

/** A payment HMRC has received, in pence. */
export type Payment = { amount: number; received: string | null };

export function parsePayments(json: unknown): Payment[] {
  const list = (json as { payments?: unknown })?.payments;
  if (!Array.isArray(list)) return [];
  const out: Payment[] = [];
  for (const p of list as Record<string, unknown>[]) {
    const amount = toPence(p?.amount);
    if (amount !== null) out.push({ amount, received: isoDate(p.received) });
  }
  return out.sort((a, b) => (b.received ?? '').localeCompare(a.received ?? ''));
}

/** The total still owed across liabilities, in pence (0 if nothing outstanding). */
export function totalOutstanding(list: Liability[]): number {
  return list.reduce((n, l) => n + (l.outstanding && l.outstanding > 0 ? l.outstanding : 0), 0);
}

// ── Fraud prevention headers (WEB_APP_VIA_SERVER) ───────────────────────────

/** What the browser reports about itself (FraudCollector.tsx), as sent to the server. Untrusted. */
export type ClientInfo = {
  deviceId: string;
  userAgent: string;
  screens: { width: number; height: number; scalingFactor: number; colourDepth: number }[];
  window: { width: number; height: number };
  /** Minutes east of UTC (the negative of Date#getTimezoneOffset). */
  tzOffset: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const posInt = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 100_000 ? v : null);

/** The browser's report, checked and trimmed; null if it's missing or malformed. */
export function parseClientInfo(raw: unknown): ClientInfo | null {
  let o: Record<string, unknown>;
  try {
    o = typeof raw === 'string' ? JSON.parse(raw) : (raw as Record<string, unknown>);
  } catch {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  const deviceId = typeof o.deviceId === 'string' && UUID.test(o.deviceId) ? o.deviceId.toLowerCase() : null;
  const userAgent = typeof o.userAgent === 'string' ? o.userAgent.slice(0, 1000) : '';
  const w = o.window as Record<string, unknown> | undefined;
  const win = w && posInt(w.width) && posInt(w.height) ? { width: w.width as number, height: w.height as number } : null;
  const tz = typeof o.tzOffset === 'number' && Number.isInteger(o.tzOffset) && Math.abs(o.tzOffset) <= 14 * 60 ? o.tzOffset : null;
  const screens = (Array.isArray(o.screens) ? o.screens : [])
    .slice(0, 8)
    .map((s: Record<string, unknown>) => {
      const width = posInt(s?.width);
      const height = posInt(s?.height);
      const scalingFactor = typeof s?.scalingFactor === 'number' && s.scalingFactor > 0 && s.scalingFactor < 20 ? s.scalingFactor : null;
      const colourDepth = posInt(s?.colourDepth);
      return width && height && scalingFactor && colourDepth ? { width, height, scalingFactor, colourDepth } : null;
    })
    .filter((s): s is ClientInfo['screens'][number] => s !== null);
  if (!deviceId || !userAgent || !win || tz === null || !screens.length) return null;
  return { deviceId, userAgent, screens, window: win, tzOffset: tz };
}

/** UTC±hh:mm from minutes east of UTC. */
export function utcOffset(minutesEast: number): string {
  const sign = minutesEast < 0 ? '-' : '+';
  const m = Math.abs(minutesEast);
  return `UTC${sign}${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Percent encoding for header key/values (RFC 3986 unreserved left alone). */
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const kv = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `${enc(k)}=${enc(v)}`)
    .join('&');

export type ServerInfo = {
  /** The client's public IP as our server saw it (x-forwarded-for, first hop). */
  clientIp: string | null;
  /** When that IP was collected. */
  ipAt: Date;
  /** The public IP our domain resolves to (Vercel's edge), which the browser connected to. */
  vendorIp: string | null;
  /** Identifiers the person signs in with here. */
  userIds: Record<string, string>;
  productName: string;
  version: string;
};

/**
 * The headers for one call. Left out because they can't be collected here
 * (HMRC's "missing data" rule: omit, and say why when applying for
 * production): Gov-Client-Public-Port (Vercel doesn't pass the client's
 * source port), Gov-Client-Multi-Factor (sign-in is password or one code, no
 * second factor), Gov-Vendor-License-IDs (no licence keys on the device).
 */
export function fraudHeaders(c: ClientInfo, s: ServerInfo): Record<string, string> {
  const h: Record<string, string> = {
    'Gov-Client-Connection-Method': 'WEB_APP_VIA_SERVER',
    'Gov-Client-Browser-JS-User-Agent': c.userAgent,
    'Gov-Client-Device-ID': c.deviceId,
    'Gov-Client-Screens': c.screens
      .map((x) => kv({ width: String(x.width), height: String(x.height), 'scaling-factor': String(x.scalingFactor), 'colour-depth': String(x.colourDepth) }))
      .join(','),
    'Gov-Client-Timezone': utcOffset(c.tzOffset),
    'Gov-Client-User-IDs': kv(s.userIds),
    'Gov-Client-Window-Size': kv({ width: String(c.window.width), height: String(c.window.height) }),
    'Gov-Vendor-Product-Name': enc(s.productName),
    'Gov-Vendor-Version': kv({ [s.productName.toLowerCase().replace(/\s+/g, '-')]: s.version }),
  };
  if (s.clientIp) {
    h['Gov-Client-Public-IP'] = s.clientIp;
    h['Gov-Client-Public-IP-Timestamp'] = s.ipAt.toISOString();
  }
  if (s.vendorIp) h['Gov-Vendor-Public-IP'] = s.vendorIp;
  if (s.vendorIp && s.clientIp) h['Gov-Vendor-Forwarded'] = kv({ by: s.vendorIp, for: s.clientIp });
  return h;
}

// ── Errors ──────────────────────────────────────────────────────────────────

const MESSAGES: Record<string, string> = {
  DUPLICATE_SUBMISSION: 'HMRC already has a return for this period.',
  TAX_PERIOD_NOT_ENDED: 'This VAT period hasn’t ended yet. You can send it from the day after it ends.',
  NOT_FINALISED: 'The return wasn’t marked as final.',
  VRN_INVALID: 'HMRC doesn’t recognise the VAT number. Check it in Settings.',
  PERIOD_KEY_INVALID: 'HMRC didn’t recognise that period. Refresh and pick it again.',
  INVALID_REQUEST: 'HMRC said some figures were in the wrong form.',
  INVALID_DATE_RANGE: 'HMRC refused the date range.',
  CLIENT_OR_AGENT_NOT_AUTHORISED:
    'The Government Gateway login you connected isn’t the one for this VAT number. Disconnect, then connect again with the business’s own login.',
  INSOLVENT_TRADER: 'HMRC has this business marked as insolvent, so returns can’t be sent online. Contact HMRC.',
  MATCHING_RESOURCE_NOT_FOUND: 'HMRC has nothing for this VAT number. Check the number in Settings, and that it is signed up for Making Tax Digital.',
  NOT_FOUND: 'HMRC has nothing for this VAT number. Check the number in Settings, and that it is signed up for Making Tax Digital.',
  INVALID_CREDENTIALS: 'HMRC no longer accepts the connection. Connect again.',
  FORBIDDEN: 'HMRC refused the request.',
  MESSAGE_THROTTLED_OUT: 'HMRC is busy. Try again in a minute.',
};

export function describeHmrcError(code: string | null | undefined, fallback?: string | null): string {
  if (code && MESSAGES[code]) return MESSAGES[code];
  return fallback ? `HMRC said: ${fallback}` : 'HMRC didn’t accept the request.';
}
