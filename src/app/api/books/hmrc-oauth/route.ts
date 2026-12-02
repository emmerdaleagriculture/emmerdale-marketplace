import { NextResponse, type NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isAppRequest } from '@/lib/appMode.server';
import { requireBooksWriter } from '@/lib/books/server';
import { connect, hmrcReady, OAUTH_COOKIE, OAUTH_PATH, vatFilingAvailable } from '@/lib/books/hmrc.server';
import { siteUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

/**
 * GET /api/books/hmrc-oauth — where HMRC sends the business owner after they
 * sign in with their Government Gateway login and grant (or refuse) access to
 * their VAT. The state must match the cookie set when they pressed Connect,
 * and the tokens go onto the books of whoever is signed in.
 */
export async function GET(request: NextRequest) {
  const back = (outcome: string) => {
    const res = NextResponse.redirect(`${siteUrl()}/account/books/vat?hmrc_connect=${outcome}`);
    res.cookies.set(OAUTH_COOKIE, '', { path: OAUTH_PATH, maxAge: 0 });
    return res;
  };
  const q = request.nextUrl.searchParams;
  const expected = request.cookies.get(OAUTH_COOKIE)?.value;
  const state = q.get('state');
  if (!hmrcReady() || !expected || !state || state !== expected) return back('failed');
  if (q.get('error')) return back(q.get('error') === 'access_denied' ? 'cancelled' : 'failed');
  const code = q.get('code');
  if (!code) return back('failed');
  const gate = await requireBooksWriter();
  if (!gate.ok || !gate.ledger) return back('failed');
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!(await vatFilingAvailable(gate.ledger, user?.email, { app: await isAppRequest(), own: true }))) return back('failed');
  try {
    const r = await connect(gate.ledger, gate.userId, code);
    if (!r.ok) return back('failed');
  } catch (err) {
    console.error('[books/hmrc] connect failed', { ledgerId: gate.ledger.id, error: err instanceof Error ? err.message : err });
    return back('failed');
  }
  revalidatePath('/account/books/vat');
  return back('connected');
}
