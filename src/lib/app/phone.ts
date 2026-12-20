import { createServiceRoleClient } from '@/lib/supabase/server';

/**
 * Bookkeeping around phone verification (PRD task 5): the resend timer, the
 * wrong-code lockout, and what to write where once a number is verified.
 * The verifying itself is Supabase Auth's (updateUser + verifyOtp
 * phone_change); see supabase/migrations/20261018120000_app_phone_verification.sql.
 */
export {
  RESEND_AFTER_S,
  MAX_FAILURES,
  LOCKOUT_MINUTES,
  lockedMinutes,
  resendWaitSeconds,
  maskEmail,
  type PhoneVerification,
} from './phoneRules';
import { LOCKOUT_MINUTES, MAX_FAILURES, MAX_SENDS_PER_DAY, maskEmail, type PhoneVerification } from './phoneRules';

export async function getVerification(userId: string): Promise<PhoneVerification | null> {
  const { data } = await createServiceRoleClient()
    .from('phone_verifications')
    .select('phone, last_sent_at, failures, locked_until, verified_at, match_user_id, sends_today, sends_day')
    .eq('user_id', userId)
    .maybeSingle();
  return data ?? null;
}

export async function setVerification(userId: string, patch: Partial<PhoneVerification>): Promise<void> {
  const { error } = await createServiceRoleClient()
    .from('phone_verifications')
    .upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) console.error('[phone] verification upsert failed:', error);
}

/**
 * A wrong code: one more failure, and the fifth locks the number for ten
 * minutes. Returns what to tell the person.
 */
export async function recordFailure(
  userId: string,
  v: PhoneVerification | null,
): Promise<{ message: string; lockedUntil: string | null }> {
  const failures = (v?.failures ?? 0) + 1;
  if (failures >= MAX_FAILURES) {
    const until = new Date(Date.now() + LOCKOUT_MINUTES * 60000).toISOString();
    await setVerification(userId, { failures: 0, locked_until: until });
    return { message: `That's ${MAX_FAILURES} wrong codes. For safety, try again in ${LOCKOUT_MINUTES} minutes.`, lockedUntil: until };
  }
  await setVerification(userId, { failures });
  const left = MAX_FAILURES - failures;
  return { message: `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left before a ${LOCKOUT_MINUTES}-minute wait.`, lockedUntil: null };
}

/** Today's send count after one more, and whether that is over the cap. */
export function nextSendCount(v: PhoneVerification | null, now = new Date()): { sends_today: number; sends_day: string; capped: boolean } {
  const day = now.toISOString().slice(0, 10);
  const sends_today = (v?.sends_day === day ? v?.sends_today ?? 0 : 0) + 1;
  return { sends_today, sends_day: day, capped: sends_today > MAX_SENDS_PER_DAY };
}

/**
 * The number is verified: write it to whichever profile rows exist, stamp
 * when, and clear the counters. Customers and contractors keep the number
 * in the same columns the rest of the site already reads (customers.phone,
 * contractors.phone), so nothing downstream — texts, the masking rules,
 * what a booked contractor sees — changes.
 */
export async function recordVerifiedPhone(userId: string, phone: string): Promise<void> {
  const admin = createServiceRoleClient();
  const at = new Date().toISOString();
  await Promise.all([
    admin.from('customers').update({ phone, phone_verified_at: at }).eq('id', userId),
    admin.from('contractors').update({ phone, phone_verified_at: at }).eq('id', userId),
    setVerification(userId, { phone, verified_at: at, failures: 0, locked_until: null }),
  ]);
}

export type PhoneMatch = { userId: string; emailMasked: string; kind: 'customer' | 'contractor' };

export type PhoneOwner = {
  id: string;
  email: string;
  kind: 'customer' | 'contractor';
  business_name: string | null;
  verified: boolean;
  created_at: string;
};

/**
 * Every other contractor or customer holding this number, compared in one
 * national form ("+44 7700…" = "07700 …"), verified ones first. Website
 * numbers are stored as typed and never verified, so both matter
 * (a contractor, 2026-12-20: website account, then an Apple one).
 * Empty on any error: a lookup failure must never block a sign-up.
 */
export async function phoneOwners(phone: string, excludeUserId: string | null): Promise<PhoneOwner[]> {
  if (!phone.trim()) return [];
  const { data, error } = await createServiceRoleClient().rpc('phone_owners', {
    p_phone: phone,
    p_exclude: excludeUserId,
  });
  if (error) {
    console.error('[phone] phone_owners failed:', error.message);
    return [];
  }
  return (data ?? []) as PhoneOwner[];
}

/**
 * Another account with the same number: the Apple case, where the address
 * Apple gave us (a relay, or just a different one) matched nothing at sign-in
 * and the phone is the only thing that can. The person has just proved the
 * number is theirs by text, so the other account's masked email may be shown.
 * Only ever offered, never acted on without the person saying yes and
 * proving the other account's email (match screen).
 *
 * Which owners count: a verified number on anyone, or a number a contractor
 * typed as their own business phone at sign-up. Not an unverified customer
 * number: those can come from a job's contact phone, typed by someone else,
 * and would offer a stranger's account. `verifiedOnly` is for when Supabase
 * has refused the number as already registered: then only a verified owner
 * can be the account that holds it.
 */
export async function findPhoneMatch(
  userId: string,
  phone: string,
  { verifiedOnly = false }: { verifiedOnly?: boolean } = {},
): Promise<PhoneMatch | null> {
  const hit = (await phoneOwners(phone, userId)).find(
    (o) => o.email && (o.verified || (!verifiedOnly && o.kind === 'contractor')),
  );
  if (!hit) return null;
  return { userId: hit.id, emailMasked: maskEmail(hit.email), kind: hit.kind };
}

/** A line for the admin email when a new application shares a number. */
export function duplicateNote(owners: PhoneOwner[]): string {
  const contractors = owners.filter((o) => o.kind === 'contractor');
  if (contractors.length === 0) return '';
  return (
    `\n\nPOSSIBLE DUPLICATE: the same phone number is already on ` +
    contractors.map((o) => `${o.business_name || 'a contractor'} (${o.email})`).join(', ') +
    `. Check before approving.`
  );
}

/**
 * Whether the signed-in account is empty enough to be set aside in favour
 * of the matched one: no jobs, no contractor profile. A fresh Apple sign-in
 * is; anything with history is not, and the two stay separate.
 */
export async function isEmptyAccount(userId: string): Promise<boolean> {
  const admin = createServiceRoleClient();
  const [contractor, jobs] = await Promise.all([
    admin.from('contractors').select('id').eq('id', userId).maybeSingle(),
    admin.from('job_submissions').select('id', { count: 'exact', head: true }).eq('customer_id', userId),
  ]);
  return !contractor.data && (jobs.count ?? 0) === 0;
}
