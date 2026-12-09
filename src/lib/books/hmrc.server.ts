/**
 * VAT returns straight to HMRC (MTD VAT API v1.0), from Books › VAT.
 *
 * The owner connects their own Government Gateway login (OAuth authorisation
 * code, scopes read:vat write:vat); the tokens are sealed in
 * books_hmrc_connections (secrets.ts) and only ever unsealed here. Access
 * tokens last 4 hours; refresh tokens 18 months and are single use, so each
 * refresh saves the new pair before anything else happens.
 *
 * Flow: obligations from HMRC → the owner picks an open period → Books works
 * out the nine boxes for exactly those dates → they tick HMRC's declaration →
 * the server works the boxes out again, checks they're what was shown, and
 * sends them → HMRC's receipt is stored in books_vat_submissions.
 *
 * Env: HMRC_CLIENT_ID, HMRC_CLIENT_SECRET (from the HMRC Developer Hub
 * application), HMRC_ENV = 'sandbox' (default) or 'live'. The redirect URI
 * registered there must be {siteUrl}/api/books/hmrc-oauth. In the sandbox,
 * HMRC_SANDBOX_VRN (the test organisation's VRN from HMRC's Create Test User
 * API) stands in for the VAT number in Settings, since a test login can only
 * see its own made-up VRN.
 */

import { lookup } from 'node:dns/promises';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/lib/database.types';
import { siteUrl } from '@/lib/site';
import { listedFor } from './access';
import { seal, secretsConfigured, unseal } from './secrets';
import type { Ledger } from './server';
import { computeReturn, type Boxes, type Scheme } from './vatReturn';
import { vatEntries } from './vat.server';
import {
  ACCEPT,
  API_BASE,
  authorizeUrl,
  boxesKey,
  describeHmrcError,
  fraudHeaders,
  parseLiabilities,
  parseObligations,
  parsePayments,
  parseViewedReturn,
  returnBody,
  vrnOf,
  type ClientInfo,
  type HmrcEnv,
  type Liability,
  type Obligation,
  type Payment,
} from './hmrc';

export type Connection = Database['public']['Tables']['books_hmrc_connections']['Row'];
export type VatSubmission = Database['public']['Tables']['books_vat_submissions']['Row'];

export const OAUTH_COOKIE = 'books_hmrc_oauth';
export const OAUTH_PATH = '/api/books/hmrc-oauth';
const PRODUCT = 'Emmerdale Books';

/* ------------------------------------------------------------------ config */

export function hmrcEnv(): HmrcEnv {
  return process.env.HMRC_ENV === 'live' ? 'live' : 'sandbox';
}

export function hmrcReady(): boolean {
  return Boolean(process.env.HMRC_CLIENT_ID && process.env.HMRC_CLIENT_SECRET && secretsConfigured());
}

const redirectUri = () => `${siteUrl()}${OAUTH_PATH}`;

export function connectUrl(state: string): string {
  return authorizeUrl(hmrcEnv(), process.env.HMRC_CLIENT_ID!, redirectUri(), state);
}

/**
 * Filing VAT from Books: the owner's own VAT-registered books with a valid VAT
 * number, released to this account (app_config hmrc_vat_allowlist), on the
 * website (the app would be a different HMRC connection method).
 */
export async function vatFilingAvailable(
  ledger: Pick<Ledger, 'vat_registered' | 'vat_number'> | null,
  email: string | null | undefined,
  opts: { app: boolean; own: boolean },
): Promise<boolean> {
  if (!ledger || !opts.own || opts.app || !ledger.vat_registered || !vrnOf(ledger.vat_number)) return false;
  return listedFor('hmrc_vat_allowlist', email);
}

/* -------------------------------------------------------------- connection */

type Tokens = { access: string; refresh: string };

export async function getConnection(ledgerId: string): Promise<Connection | null> {
  const { data } = await createServiceRoleClient().from('books_hmrc_connections').select('*').eq('ledger_id', ledgerId).maybeSingle();
  return data;
}

function readTokens(c: Connection): Tokens | null {
  const plain = secretsConfigured() ? unseal(c.tokens, c.ledger_id) : null;
  if (!plain) return null;
  try {
    const o = JSON.parse(plain) as Partial<Tokens>;
    return typeof o.access === 'string' && typeof o.refresh === 'string' ? { access: o.access, refresh: o.refresh } : null;
  } catch {
    return null;
  }
}

type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };

async function tokenRequest(params: Record<string, string>): Promise<{ ok: true; t: Required<Pick<TokenResponse, 'access_token' | 'refresh_token' | 'expires_in'>> & { scope?: string } } | { ok: false; error: string; status: number }> {
  const res = await fetch(`${API_BASE[hmrcEnv()]}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ client_id: process.env.HMRC_CLIENT_ID!, client_secret: process.env.HMRC_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || !j.access_token || !j.refresh_token) {
    return { ok: false, error: j.error ?? `http_${res.status}`, status: res.status };
  }
  return { ok: true, t: { access_token: j.access_token, refresh_token: j.refresh_token, expires_in: Number(j.expires_in) || 14_400, scope: j.scope } };
}

const EIGHTEEN_MONTHS_MS = 18 * 30 * 24 * 3600 * 1000;

/** The callback: swap the code for tokens and save them against these books. */
export async function connect(ledger: Ledger, userId: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const vrn = (hmrcEnv() === 'sandbox' ? vrnOf(process.env.HMRC_SANDBOX_VRN) : null) ?? vrnOf(ledger.vat_number);
  if (!vrn) return { ok: false, error: 'no-vrn' };
  const r = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri() });
  if (!r.ok) {
    console.error('[books/hmrc] code exchange failed', { ledgerId: ledger.id, error: r.error, status: r.status });
    return { ok: false, error: r.error };
  }
  const now = Date.now();
  const { error } = await createServiceRoleClient()
    .from('books_hmrc_connections')
    .upsert({
      ledger_id: ledger.id,
      environment: hmrcEnv(),
      vrn,
      tokens: seal(JSON.stringify({ access: r.t.access_token, refresh: r.t.refresh_token }), ledger.id),
      scope: r.t.scope ?? null,
      access_expires_at: new Date(now + r.t.expires_in * 1000).toISOString(),
      refresh_expires_at: new Date(now + EIGHTEEN_MONTHS_MS).toISOString(),
      needs_reconnect: false,
      connected_by: userId,
      connected_at: new Date(now).toISOString(),
      updated_at: new Date(now).toISOString(),
    });
  if (error) {
    console.error('[books/hmrc] saving connection failed', { ledgerId: ledger.id, error: error.message });
    return { ok: false, error: 'save' };
  }
  return { ok: true };
}

export async function disconnect(ledgerId: string): Promise<void> {
  await createServiceRoleClient().from('books_hmrc_connections').delete().eq('ledger_id', ledgerId);
}

/**
 * A working access token, refreshing if it has (nearly) run out. Refresh
 * tokens are single use: the new pair is saved only if nobody else refreshed
 * first (updated_at unchanged); if they did, theirs is used.
 */
async function accessToken(c: Connection): Promise<{ ok: true; token: string } | { ok: false; reconnect: true }> {
  if (c.needs_reconnect || c.environment !== hmrcEnv()) return { ok: false, reconnect: true };
  const t = readTokens(c);
  if (!t) return { ok: false, reconnect: true };
  if (new Date(c.access_expires_at).getTime() - Date.now() > 60_000) return { ok: true, token: t.access };

  const r = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh });
  const admin = createServiceRoleClient();
  if (!r.ok) {
    // Someone else may have used this refresh token a moment ago: take theirs.
    const fresh = await getConnection(c.ledger_id);
    if (fresh && fresh.updated_at !== c.updated_at && !fresh.needs_reconnect) {
      const ft = readTokens(fresh);
      if (ft && new Date(fresh.access_expires_at).getTime() > Date.now()) return { ok: true, token: ft.access };
    }
    if (r.status === 400 || r.status === 401) {
      await admin.from('books_hmrc_connections').update({ needs_reconnect: true }).eq('ledger_id', c.ledger_id).eq('updated_at', c.updated_at);
      return { ok: false, reconnect: true };
    }
    throw new Error(`HMRC token refresh failed: ${r.error}`);
  }
  const now = new Date();
  const { data: saved } = await admin
    .from('books_hmrc_connections')
    .update({
      tokens: seal(JSON.stringify({ access: r.t.access_token, refresh: r.t.refresh_token }), c.ledger_id),
      access_expires_at: new Date(now.getTime() + r.t.expires_in * 1000).toISOString(),
      refresh_expires_at: new Date(now.getTime() + EIGHTEEN_MONTHS_MS).toISOString(),
      updated_at: now.toISOString(),
    })
    .eq('ledger_id', c.ledger_id)
    .eq('updated_at', c.updated_at)
    .select('ledger_id');
  if (!saved?.length) console.warn('[books/hmrc] refresh raced; new tokens not saved', { ledgerId: c.ledger_id });
  return { ok: true, token: r.t.access_token };
}

/* ------------------------------------------------------------ fraud headers */

let vendorIpCache: { ip: string | null; at: number } | null = null;

/** The public IP our domain resolves to (re-looked-up hourly). */
async function vendorIp(): Promise<string | null> {
  if (vendorIpCache && Date.now() - vendorIpCache.at < 3_600_000) return vendorIpCache.ip;
  let ip: string | null = null;
  try {
    ip = (await lookup(new URL(siteUrl()).hostname, { family: 4 })).address;
  } catch {
    ip = null;
  }
  vendorIpCache = { ip, at: Date.now() };
  return ip;
}

export type Caller = { client: ClientInfo; clientIp: string | null; userId: string; email: string | null };

async function headersFor(caller: Caller): Promise<Record<string, string>> {
  const userIds: Record<string, string> = { 'emmerdale-agriculture-id': caller.userId };
  if (caller.email) userIds['emmerdale-agriculture'] = caller.email;
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev';
  return fraudHeaders(caller.client, { clientIp: caller.clientIp, ipAt: new Date(), vendorIp: await vendorIp(), userIds, productName: PRODUCT, version: sha });
}

/* -------------------------------------------------------------------- calls */

type CallResult<T> =
  | { ok: true; data: T; headers: Headers }
  | { ok: false; reconnect?: boolean; code: string | null; message: string; status: number };

async function call<T>(
  ledgerId: string,
  caller: Caller,
  path: (vrn: string) => string,
  init: { method?: 'GET' | 'POST'; body?: unknown; /** Sandbox only: HMRC's Gov-Test-Scenario. */ scenario?: string } = {},
): Promise<CallResult<T>> {
  const c = await getConnection(ledgerId);
  if (!c) return { ok: false, reconnect: true, code: null, message: 'Not connected to HMRC.', status: 0 };
  const tok = await accessToken(c);
  if (!tok.ok) return { ok: false, reconnect: true, code: 'INVALID_CREDENTIALS', message: describeHmrcError('INVALID_CREDENTIALS'), status: 401 };
  const res = await fetch(`${API_BASE[c.environment as HmrcEnv]}${path(c.vrn)}`, {
    method: init.method ?? 'GET',
    headers: {
      Accept: ACCEPT,
      Authorization: `Bearer ${tok.token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.scenario && c.environment === 'sandbox' ? { 'Gov-Test-Scenario': init.scenario } : {}),
      ...(await headersFor(caller)),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok) return { ok: true, data: j as T, headers: res.headers };
  const code = typeof j?.code === 'string' ? j.code : null;
  const detail = Array.isArray(j?.errors)
    ? (j!.errors as { message?: string; path?: string }[]).map((e) => `${e.path ?? ''} ${e.message ?? ''}`.trim()).join('; ')
    : typeof j?.message === 'string'
      ? j.message
      : null;
  return { ok: false, reconnect: res.status === 401 || code === 'INVALID_CREDENTIALS', code, message: describeHmrcError(code, detail), status: res.status };
}

/** Obligations over the last year (HMRC allows a range of at most 366 days), newest first. */
export async function obligations(ledgerId: string, caller: Caller, today: string): Promise<{ ok: true; list: Obligation[] } | { ok: false; reconnect?: boolean; message: string }> {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 365);
  const q = new URLSearchParams({ from: from.toISOString().slice(0, 10), to: today });
  const r = await call<unknown>(ledgerId, caller, (vrn) => `/organisations/vat/${vrn}/obligations?${q}`);
  if (!r.ok) {
    // No obligations in the range comes back as 404 NOT_FOUND.
    if (r.status === 404 && (r.code === 'NOT_FOUND' || r.code === 'MATCHING_RESOURCE_NOT_FOUND')) return { ok: true, list: [] };
    return { ok: false, reconnect: r.reconnect, message: r.message };
  }
  const list = parseObligations(r.data);
  // HMRC can take a while to mark a period fulfilled (and its test service never
  // does), so a period with an accepted or in-flight return from Books counts as sent.
  const open = list.filter((o) => o.status === 'O').map((o) => o.periodKey);
  if (open.length) {
    const { data } = await createServiceRoleClient()
      .from('books_vat_submissions')
      .select('period_key, status')
      .eq('ledger_id', ledgerId)
      .eq('environment', hmrcEnv())
      .in('status', ['sending', 'accepted'])
      .in('period_key', open);
    for (const s of data ?? []) {
      const o = list.find((x) => x.periodKey === s.period_key);
      if (o) o.fromBooks = s.status === 'accepted' ? 'accepted' : 'sending';
    }
  }
  return { ok: true, list };
}

const NO_DATA = new Set(['NOT_FOUND', 'MATCHING_RESOURCE_NOT_FOUND']);

/** A return already sent for this period, as HMRC holds it. */
export async function viewReturn(
  ledgerId: string,
  caller: Caller,
  periodKey: string,
): Promise<{ ok: true; boxes: Boxes } | { ok: false; reconnect?: boolean; notFound?: boolean; message: string }> {
  if (!/^[A-Za-z0-9#]{4}$/.test(periodKey)) return { ok: false, message: 'That isn’t a VAT period HMRC knows.' };
  const r = await call<unknown>(ledgerId, caller, (vrn) => `/organisations/vat/${vrn}/returns/${encodeURIComponent(periodKey)}`);
  if (!r.ok) {
    if (r.status === 404 && (!r.code || NO_DATA.has(r.code))) return { ok: false, notFound: true, message: 'HMRC couldn’t find a return for this period.' };
    return { ok: false, reconnect: r.reconnect, message: r.message };
  }
  const boxes = parseViewedReturn(r.data);
  return boxes ? { ok: true, boxes } : { ok: false, message: 'HMRC sent back a return Books couldn’t read.' };
}

/**
 * What HMRC says is owed and what it has received over the last year (its
 * limit is 365 days). In the sandbox, HMRC_SANDBOX_SCENARIOS=1 asks for its
 * canned 2017 examples, since a test business otherwise has neither.
 */
export async function vatAccount(
  ledgerId: string,
  caller: Caller,
  today: string,
): Promise<{ ok: true; liabilities: Liability[]; payments: Payment[] } | { ok: false; reconnect?: boolean; message: string }> {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 364);
  const yearAgo = from.toISOString().slice(0, 10);
  const canned = hmrcEnv() === 'sandbox' && process.env.HMRC_SANDBOX_SCENARIOS === '1';
  const range = (f: string, t: string) => new URLSearchParams({ from: f, to: t });
  const [l, p] = await Promise.all([
    call<unknown>(ledgerId, caller, (vrn) => `/organisations/vat/${vrn}/liabilities?${canned ? range('2017-04-05', '2017-12-21') : range(yearAgo, today)}`, {
      scenario: canned ? 'MULTIPLE_LIABILITIES' : undefined,
    }),
    call<unknown>(ledgerId, caller, (vrn) => `/organisations/vat/${vrn}/payments?${canned ? range('2017-02-27', '2017-12-21') : range(yearAgo, today)}`, {
      scenario: canned ? 'MULTIPLE_PAYMENTS' : undefined,
    }),
  ]);
  // No liabilities or payments in the range comes back as a 404.
  const empty = (r: CallResult<unknown>) => !r.ok && r.status === 404 && (!r.code || NO_DATA.has(r.code));
  for (const r of [l, p]) if (!r.ok && !empty(r)) return { ok: false, reconnect: r.reconnect, message: r.message };
  return { ok: true, liabilities: l.ok ? parseLiabilities(l.data) : [], payments: p.ok ? parsePayments(p.data) : [] };
}

/**
 * Sandbox only: HMRC's Test Fraud Prevention Headers API on the headers this
 * caller would send, for the evidence HMRC asks for before going live.
 * Application-restricted, so it uses a client-credentials token.
 */
export async function checkFraudHeaders(caller: Caller): Promise<{ code: string; message: string; problems: string[] } | null> {
  if (hmrcEnv() !== 'sandbox') return null;
  const base = API_BASE.sandbox;
  const tok = await fetch(`${base}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.HMRC_CLIENT_ID!, client_secret: process.env.HMRC_CLIENT_SECRET!, grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(15_000),
  }).then((r) => r.json() as Promise<{ access_token?: string }>);
  if (!tok.access_token) return null;
  const res = await fetch(`${base}/test/fraud-prevention-headers/validate`, {
    headers: { Accept: ACCEPT, Authorization: `Bearer ${tok.access_token}`, ...(await headersFor(caller)) },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  const j = (await res.json().catch(() => null)) as { code?: string; message?: string; errors?: { message?: string; headers?: string[] }[]; warnings?: { message?: string; headers?: string[] }[] } | null;
  if (!j?.code) return null;
  const problems = [...(j.errors ?? []), ...(j.warnings ?? [])].map((e) => `${(e.headers ?? []).join(', ')}: ${e.message ?? ''}`);
  return { code: j.code, message: j.message ?? '', problems };
}

/* -------------------------------------------------------------- the return */

/** The boxes for an HMRC period: from the registration date if it's later than the start. */
export async function boxesForPeriod(ledger: Ledger, start: string, end: string): Promise<{ from: string; boxes: Boxes }> {
  const reg = ledger.vat_registration_date;
  const from = reg && start < reg ? reg : start;
  const scheme: Scheme = {
    vat_scheme: ledger.vat_scheme as Scheme['vat_scheme'],
    flat_rate_percent: ledger.flat_rate_percent == null ? null : Number(ledger.flat_rate_percent),
  };
  return { from, boxes: computeReturn(await vatEntries(ledger.id, from, end), scheme).boxes };
}

export async function listSubmissions(ledgerId: string): Promise<VatSubmission[]> {
  const { data } = await createServiceRoleClient()
    .from('books_vat_submissions')
    .select('*')
    .eq('ledger_id', ledgerId)
    .order('created_at', { ascending: false })
    .limit(40);
  return data ?? [];
}

export type SubmitResult = { ok: true; submission: VatSubmission } | { ok: false; error: string; reconnect?: boolean };

/**
 * Send the return for one open obligation. `shown` is boxesKey() of the
 * figures on the owner's screen when they ticked the declaration; if the
 * books have changed since, nothing is sent.
 */
export async function submitReturn(
  ledger: Ledger,
  caller: Caller,
  input: { periodKey: string; shown: string; declaredAt: Date; today: string },
): Promise<SubmitResult> {
  const obs = await obligations(ledger.id, caller, input.today);
  if (!obs.ok) return { ok: false, error: obs.message, reconnect: obs.reconnect };
  const ob = obs.list.find((o) => o.periodKey === input.periodKey);
  if (!ob) return { ok: false, error: 'HMRC has no such period for this VAT number. Refresh and pick it again.' };
  if (ob.status !== 'O') return { ok: false, error: 'HMRC already has the return for this period.' };
  if (ob.end >= input.today) return { ok: false, error: describeHmrcError('TAX_PERIOD_NOT_ENDED') };

  const { boxes } = await boxesForPeriod(ledger, ob.start, ob.end);
  if (boxesKey(boxes) !== input.shown) {
    return { ok: false, error: 'Your books have changed since this page loaded, so the figures are different. Check the new figures and send again.' };
  }
  const body = returnBody(ob.periodKey, boxes);
  const c = await getConnection(ledger.id);
  if (!c) return { ok: false, error: 'Not connected to HMRC.', reconnect: true };

  const admin = createServiceRoleClient();
  const { data: row, error: insErr } = await admin
    .from('books_vat_submissions')
    .insert({
      ledger_id: ledger.id,
      environment: c.environment,
      vrn: c.vrn,
      period_key: ob.periodKey,
      period_start: ob.start,
      period_end: ob.end,
      due: ob.due,
      status: 'sending',
      body: body as unknown as Json,
      declared_at: input.declaredAt.toISOString(),
      submitted_by: caller.userId,
    })
    .select('*')
    .single();
  if (insErr || !row) {
    // The unique index: one in flight or accepted per period.
    if (insErr?.code === '23505') return { ok: false, error: 'This return is already being sent, or has been. Refresh the page.' };
    console.error('[books/hmrc] recording submission failed', { ledgerId: ledger.id, error: insErr?.message });
    return { ok: false, error: 'Couldn’t record the return, so it wasn’t sent. Try again.' };
  }

  const finish = async (patch: Database['public']['Tables']['books_vat_submissions']['Update']) => {
    const { data } = await admin
      .from('books_vat_submissions')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .select('*')
      .single();
    return data ?? row;
  };

  let r: CallResult<Record<string, unknown>>;
  try {
    r = await call<Record<string, unknown>>(ledger.id, caller, (vrn) => `/organisations/vat/${vrn}/returns`, { method: 'POST', body });
  } catch (err) {
    console.error('[books/hmrc] submit: no answer', { ledgerId: ledger.id, periodKey: ob.periodKey, error: err instanceof Error ? err.message : err });
    await finish({ status: 'unknown', error: 'No answer from HMRC.' });
    return {
      ok: false,
      error: 'HMRC didn’t answer, so we can’t tell whether the return arrived. Refresh in a few minutes: if the period no longer shows as open, it did.',
    };
  }
  if (r.ok) {
    const receipt = {
      ...r.data,
      receiptId: r.headers.get('Receipt-ID'),
      receiptTimestamp: r.headers.get('Receipt-Timestamp'),
      correlationId: r.headers.get('X-CorrelationId'),
    };
    return { ok: true, submission: await finish({ status: 'accepted', receipt: receipt as Json, error: null, error_code: null }) };
  }
  const unclear = r.status === 0 || r.status >= 500;
  await finish({ status: unclear ? 'unknown' : 'rejected', error: r.message, error_code: r.code });
  return { ok: false, error: r.message, reconnect: r.reconnect };
}
