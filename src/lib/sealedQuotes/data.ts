import { createServiceRoleClient } from '@/lib/supabase/server';
import { avatarUrl } from '@/lib/avatars';
import { memoize } from '@/lib/memo';
import { isTokenFormat } from './tokens';
import type { JobSpecPhoto } from '@/components/job/JobSpecCard';

/**
 * Server-side data access for the token-addressed pages. The token IS the
 * authorisation: format-check first (rejects junk before it costs a query),
 * then an indexed equality lookup of the unguessable 192-bit value. All
 * queries are service-role — these pages have no session.
 */

export async function getInvitationByToken(token: string) {
  if (!isTokenFormat(token)) return null;
  const admin = createServiceRoleClient();
  const { data } = await admin
    .from('job_invitations')
    .select(
      `id, token, status, decline_reason, distance_miles, sent_at, opened_at, contractor_id,
       display_label, premium_offer, open_first,
       submission:job_submissions (
         id, status, expires_at, awarded_contractor_id, postcode, lat, lng, boundary,
         amended_at, market_opens_at, preferred_contractor_id, first_refusal, premium_window,
         open_first_until, premium_started_at,
         area_value, area_unit, area_mapped_value, area_source,
         urgency, target_date, access_notes, obstacles, gate_width,
         service_attributes, photo_paths, service_verbatim, also_service_ids,
         service:services (id, name, area_priced),
         county:counties (name)
       )`,
    )
    .eq('token', token)
    .maybeSingle();
  return data ?? null;
}

/** Latest live quote for this invitation's contractor on this job. */
export async function getLiveQuote(submissionId: string, contractorId: string) {
  const admin = createServiceRoleClient();
  const { data } = await admin
    .from('contractor_quotes')
    .select('id, quote_type, contractor_price_pence, rate_value_pence, rate_minimum_pence, price_basis, site_visit_required, valid_until, confirmed_by_contractor, created_at')
    .eq('submission_id', submissionId)
    .eq('contractor_id', contractorId)
    .is('superseded_by', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export async function getSubmissionByClientToken(token: string) {
  if (!isTokenFormat(token)) return null;
  const admin = createServiceRoleClient();
  const { data } = await admin
    .from('job_submissions')
    .select(
      `id, status, expires_at, awarded_at, accepted_client_quote_id, awarded_contractor_id, customer_id, contact_name,
       contact_phone, notify_sms, sms_phone,
       visit_status, visit_due_at, visit_revised_client_pence, visit_revision_reason,
       market_opens_at, preferred_contractor_id, first_refusal, extra_work_of, extra_work_origin,
       postcode, lat, lng, boundary, area_value, area_unit, area_mapped_value, area_source,
       urgency, target_date, access_notes, obstacles, gate_width, gate_w3w,
       service_attributes, photo_paths, service_verbatim,
       service:services (id, name),
       county:counties (name)`,
    )
    .eq('client_token', token)
    .is('client_token_revoked_at', null)
    .maybeSingle();
  return data ?? null;
}

/**
 * Swaps each quote's contractor_id for the public URL of their profile
 * picture (20261117120000), so the id still never leaves the server. A
 * failed lookup means no pictures, never no prices: the letter shows instead.
 */
async function withAvatars<T extends { contractor_id: string | null }>(
  admin: ReturnType<typeof createServiceRoleClient>,
  rows: T[],
): Promise<Array<Omit<T, 'contractor_id'> & { contractor_avatar_url: string | null }>> {
  const ids = [...new Set(rows.map((r) => r.contractor_id).filter((x): x is string => Boolean(x)))];
  const paths = new Map<string, string | null>();
  if (ids.length) {
    const { data, error } = await admin.from('contractors').select('id, avatar_path').in('id', ids);
    if (error) console.error('[sq] quote avatars lookup failed:', error.message);
    for (const c of data ?? []) paths.set(c.id, c.avatar_path);
  }
  return rows.map(({ contractor_id, ...rest }) => ({
    ...rest,
    contractor_avatar_url: avatarUrl(contractor_id ? paths.get(contractor_id) : null),
  }));
}

/**
 * The prices a client may see — columns picked explicitly; contractor_id (swapped for
 * a picture URL by withAvatars) and contractor_quote_id never leave the server (§22 criterion 1 by construction).
 */
export async function getClientQuotes(submissionId: string) {
  const admin = createServiceRoleClient();
  const { data, error } = await admin
    .from('client_quotes')
    .select(
      'id, client_price_pence, client_rate_value_pence, client_rate_minimum_pence, price_basis, contractor_display_label, contractor_real_name, contractor_rating_avg, contractor_rating_count, distance_miles, site_visit_required, valid_until, status, contractor_note, unit_label, unit_quantity, premium, contractor_id',
    )
    .eq('submission_id', submissionId)
    .in('status', ['active', 'accepted'])
    .gte('valid_until', new Date().toISOString().slice(0, 10));
  // Never swallow this one. `data ?? []` on a failed query renders the portal
  // with an empty price list under "Nothing is booked until you accept one" —
  // a customer who has prices is told, calmly and wrongly, that nobody quoted,
  // and walks. An error page they can reload is the lesser harm, and the throw
  // reaches Sentry through global-error instead of going unrecorded.
  // Caught in the wild: adding a column to this select before the migration
  // ran returned 42703 and showed live jobs as having no prices at all.
  if (error) {
    console.error('[sq] getClientQuotes failed:', error);
    throw new Error(`Could not load prices for submission ${submissionId}: ${error.message}`);
  }
  return withAvatars(admin, data ?? []);
}

/**
 * One quote by id, same explicit column set — used for the accepted quote on
 * awarded/paid jobs, where validity filtering must NOT apply (an award
 * outlives its quote's valid-until date).
 */
export async function getClientQuoteById(id: string) {
  const admin = createServiceRoleClient();
  const { data, error } = await admin
    .from('client_quotes')
    .select(
      'id, client_price_pence, client_rate_value_pence, client_rate_minimum_pence, price_basis, contractor_display_label, contractor_real_name, contractor_rating_avg, contractor_rating_count, distance_miles, site_visit_required, valid_until, status, contractor_note, unit_label, unit_quantity, premium, contractor_id',
    )
    .eq('id', id)
    .maybeSingle();
  // Same reasoning as getClientQuotes: this backs the price on an awarded or
  // paid job, where a silent null is a job page that has lost its price.
  if (error) {
    console.error('[sq] getClientQuoteById failed:', error);
    throw new Error(`Could not load client quote ${id}: ${error.message}`);
  }
  return data ? (await withAvatars(admin, [data]))[0] : null;
}

/**
 * The contractor who won the job, as their customer sees them. Only for a job
 * that is booked: before award a contractor is a letter, so callers pass
 * awarded_contractor_id and never an invitation's or a quote's contractor.
 */
export async function getAwardedContractorContact(contractorId: string) {
  const { data, error } = await createServiceRoleClient()
    .from('contractors')
    .select('business_name, contact_name, phone, email')
    .eq('id', contractorId)
    .maybeSingle();
  // The rest of the job page is worth having without it.
  if (error) console.error('[sq] getAwardedContractorContact failed:', error.message);
  return data;
}

const PHOTO_LABELS: Record<string, string> = {
  field: 'The field',
  access: 'Gateway / access',
};

export async function signPhotos(paths: string[] | null): Promise<JobSpecPhoto[]> {
  if (!paths?.length) return [];
  // One request for the lot, not one per photo.
  const { data } = await createServiceRoleClient().storage.from('job-photos').createSignedUrls(paths, 3600);
  return (data ?? []).flatMap((row) => {
    if (!row.signedUrl || !row.path) return [];
    const stem = row.path.split('/').pop()?.split('.')[0] ?? 'photo';
    return [{ url: row.signedUrl, label: PHOTO_LABELS[stem] ?? 'Photo' }];
  });
}

/**
 * The share taken at acceptance (terms 7.2). 1.0 during the rollout means the
 * deposit IS the price and every "deposit" affordance disappears on its own —
 * the pages read this rather than assuming 0.15, so the flag moves the copy
 * too and nothing has to be remembered at switch-on.
 */
// Both are flags that change on deploy days, read on every customer page view:
// held for a minute rather than fetched each time.
export const getDepositRate = memoize(async (): Promise<number> => {
  const admin = createServiceRoleClient();
  const { data } = await admin
    .from('app_config').select('value').eq('key', 'sq_deposit_rate').maybeSingle();
  const n = Number(data?.value);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : 1;
}, 60_000);

export const getCompositeWeight = memoize(async (): Promise<number> => {
  const admin = createServiceRoleClient();
  const { data } = await admin
    .from('app_config').select('value').eq('key', 'sq_composite_weight').maybeSingle();
  const n = Number(data?.value);
  return Number.isFinite(n) ? n : 0.3;
}, 60_000);
