'use server';

import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { FormState } from '@/lib/form';
import { createClient } from '@/lib/supabase/server';
import { isAppRequest } from '@/lib/appMode.server';
import { requireBooksWriter, type Ledger } from '@/lib/books/server';
import { todayUk } from '@/lib/books/period';
import { parseClientInfo, type Liability, type Obligation, type Payment } from '@/lib/books/hmrc';
import type { Boxes } from '@/lib/books/vatReturn';
import {
  checkFraudHeaders,
  connectUrl,
  disconnect,
  hmrcReady,
  obligations,
  OAUTH_COOKIE,
  OAUTH_PATH,
  submitReturn,
  vatAccount,
  vatFilingAvailable,
  viewReturn,
  type Caller,
} from '@/lib/books/hmrc.server';

const PATH = '/account/books/vat';

/** The owner, on their own VAT-registered books, with filing released to them. */
async function gate(): Promise<{ error: string } | { ledger: Ledger; userId: string; email: string | null }> {
  const g = await requireBooksWriter();
  if (!g.ok) return { error: g.error };
  if (!g.ledger) return { error: 'Set up your books first.' };
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  const email = user?.email ?? null;
  if (!hmrcReady() || !(await vatFilingAvailable(g.ledger, email, { app: await isAppRequest(), own: true }))) {
    return { error: 'Sending VAT returns to HMRC isn’t available on your account.' };
  }
  return { ledger: g.ledger, userId: g.userId, email };
}

/** Who's calling, for HMRC's fraud prevention headers: what the browser reported plus what we saw. */
async function callerFrom(raw: unknown, userId: string, email: string | null): Promise<Caller | null> {
  const client = parseClientInfo(raw);
  if (!client) return null;
  const h = await headers();
  const clientIp = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null;
  return { client, clientIp, userId, email };
}

const NO_CLIENT = 'Your browser didn’t give the details HMRC asks for. Reload the page and try again.';

/** Off to HMRC to sign in with the business's Government Gateway login. */
export async function connectHmrcAction(): Promise<FormState> {
  const g = await gate();
  if ('error' in g) return { error: g.error };
  // Checked when HMRC sends them back, so the connection can't be started by someone else.
  const state = randomBytes(24).toString('hex');
  (await cookies()).set(OAUTH_COOKIE, state, { httpOnly: true, secure: true, sameSite: 'lax', path: OAUTH_PATH, maxAge: 900 });
  redirect(connectUrl(state));
}

export async function disconnectHmrcAction(): Promise<FormState> {
  const g = await gate();
  if ('error' in g) return { error: g.error };
  await disconnect(g.ledger.id);
  revalidatePath(PATH);
  return { ok: true, message: 'Disconnected from HMRC.' };
}

type HeaderCheck = { code: string; message: string; problems: string[] } | null;
export type ObligationsState = { ok: true; list: Obligation[]; headerCheck?: HeaderCheck } | { ok: false; error: string; reconnect?: boolean };

/** HMRC's VAT periods for these books (called from the page once the browser has reported itself). */
export async function loadObligationsAction(clientJson: string): Promise<ObligationsState> {
  const g = await gate();
  if ('error' in g) return { ok: false, error: g.error };
  const caller = await callerFrom(clientJson, g.userId, g.email);
  if (!caller) return { ok: false, error: NO_CLIENT };
  try {
    const [r, headerCheck] = await Promise.all([
      obligations(g.ledger.id, caller, todayUk()),
      checkFraudHeaders(caller).catch(() => null),
    ]);
    return r.ok ? { ...r, headerCheck } : { ok: false, error: r.message, reconnect: r.reconnect };
  } catch (err) {
    console.error('[books/hmrc] obligations failed', { ledgerId: g.ledger.id, error: err instanceof Error ? err.message : err });
    return { ok: false, error: 'HMRC couldn’t be reached. Try again in a minute.' };
  }
}

export type ViewReturnState = { ok: true; boxes: Boxes } | { ok: false; error: string; reconnect?: boolean };

/** A return already sent, as HMRC holds it. */
export async function viewReturnAction(clientJson: string, periodKey: string): Promise<ViewReturnState> {
  const g = await gate();
  if ('error' in g) return { ok: false, error: g.error };
  const caller = await callerFrom(clientJson, g.userId, g.email);
  if (!caller) return { ok: false, error: NO_CLIENT };
  try {
    const r = await viewReturn(g.ledger.id, caller, periodKey);
    return r.ok ? r : { ok: false, error: r.message, reconnect: r.reconnect };
  } catch (err) {
    console.error('[books/hmrc] view return failed', { ledgerId: g.ledger.id, periodKey, error: err instanceof Error ? err.message : err });
    return { ok: false, error: 'HMRC couldn’t be reached. Try again in a minute.' };
  }
}

export type AccountState = { ok: true; liabilities: Liability[]; payments: Payment[] } | { ok: false; error: string; reconnect?: boolean };

/** What HMRC says is owed, and the payments it has had, over the last year. */
export async function loadVatAccountAction(clientJson: string): Promise<AccountState> {
  const g = await gate();
  if ('error' in g) return { ok: false, error: g.error };
  const caller = await callerFrom(clientJson, g.userId, g.email);
  if (!caller) return { ok: false, error: NO_CLIENT };
  try {
    const r = await vatAccount(g.ledger.id, caller, todayUk());
    return r.ok ? r : { ok: false, error: r.message, reconnect: r.reconnect };
  } catch (err) {
    console.error('[books/hmrc] account failed', { ledgerId: g.ledger.id, error: err instanceof Error ? err.message : err });
    return { ok: false, error: 'HMRC couldn’t be reached. Try again in a minute.' };
  }
}

export async function submitVatAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const g = await gate();
  if ('error' in g) return { error: g.error };
  if (fd.get('declare') !== 'on') return { error: 'Tick the declaration to send the return.' };
  const caller = await callerFrom(fd.get('client'), g.userId, g.email);
  if (!caller) return { error: NO_CLIENT };
  const periodKey = String(fd.get('period_key') ?? '');
  const shown = String(fd.get('shown') ?? '');
  let r;
  try {
    r = await submitReturn(g.ledger, caller, { periodKey, shown, declaredAt: new Date(), today: todayUk() });
  } catch (err) {
    console.error('[books/hmrc] submit failed', { ledgerId: g.ledger.id, periodKey, error: err instanceof Error ? err.message : err });
    return { error: 'HMRC couldn’t be reached, so nothing was sent. Try again in a minute.' };
  }
  revalidatePath(PATH);
  if (!r.ok) return { error: r.error };
  redirect(`${PATH}?sent=${r.submission.id}`);
}
