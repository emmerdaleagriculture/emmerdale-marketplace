'use server';

import { contractorHasHistory } from '@/lib/deleteAccount';

import { revalidatePath } from 'next/cache';
import { revalidateDirectory } from '@/lib/directory';
import { redirect } from 'next/navigation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getUser, isAdminEmail } from '@/lib/auth';
import { refundUnapprovedPremium } from '@/lib/stripe';
import { billedTier } from '@/lib/membership';
import { giftTokens } from '@/lib/books/askTokens.server';
import { WARNING_SUBJECT } from '@/lib/sealedQuotes/contractorWarning';

async function assertAdmin() {
  const user = await getUser();
  if (!user || !isAdminEmail(user.email)) {
    throw new Error('Not authorised');
  }
  return user;
}

/**
 * Approve, suspend or reinstate a contractor (spec §7.1 approval queue). Uses
 * the service role (bypasses RLS) after re-checking the caller is an admin.
 * Approving a pending application queues the "application approved" email
 * (spec §8); reinstating a suspended contractor does not, since they have had
 * it. Every distribution path filters on status = 'approved', so suspension
 * stops the emails and the job list without touching their history.
 *
 * Approval also vets (contractors_stamp_vetted) and invites them to every job
 * still open in their counties (contractors_invite_on_eligible), in the same
 * update — see 20260912170000_invite_new_contractors_to_open_jobs.sql.
 */
export async function setContractorStatus(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  const status = String(formData.get('status') || '');
  if (!id || !['pending', 'approved', 'suspended'].includes(status)) {
    throw new Error('Invalid request');
  }

  const admin = createServiceRoleClient();

  const { data: before } = await admin
    .from('contractors')
    .select('status, email, business_name')
    .eq('id', id)
    .maybeSingle();

  // Suspending an application that was never approved is turning it down:
  // anything paid for premium at sign-up goes back first. (A no-op for
  // everyone else, including approved members.)
  if (status === 'suspended') await refundUnapprovedPremium(id);

  // An admin's decision replaces "back because of premium": a lapse no
  // longer suspends someone the admin reinstated, or re-suspends someone the
  // admin already suspended (20261007200000).
  const { error } = await admin.from('contractors').update({ status, premium_reinstated_at: null }).eq('id', id);
  if (error) throw new Error(error.message);

  // Their live prices come off customers' lists too: suspension also refuses
  // acceptance (20261005200000), and a price that can't be taken shouldn't show.
  if (status === 'suspended') {
    const { error: cqErr } = await admin
      .from('client_quotes')
      .update({ status: 'closed' })
      .eq('contractor_id', id)
      .eq('status', 'active');
    if (cqErr) console.error('[admin] suspend: live prices not closed:', cqErr.message);
  }

  if (status === 'approved' && before?.status === 'pending') {
    // The email offers Open to anyone who doesn't hold it (a comp counts),
    // as a prorated move up only when Stripe bills them for Premium — the
    // same rule as the contact warning (offPlatformAlert.ts). If either
    // lookup fails the email goes without the offer rather than pitch a
    // paying member the wrong thing.
    const [tierRes, subRes] = await Promise.all([
      admin.rpc('contractor_tier', { p_contractor_id: id }),
      admin
        .from('subscriptions')
        .select('status, tier, plan, current_period_end, cancel_at_period_end')
        .eq('contractor_id', id)
        .maybeSingle(),
    ]);
    if (tierRes.error) console.error('[admin] approval: tier lookup failed:', tierRes.error.message);
    if (subRes.error) console.error('[admin] approval: subscription lookup failed:', subRes.error.message);
    const known = !tierRes.error && !subRes.error;
    const { error: qErr } = await admin.from('pending_emails').insert({
      kind: 'application_approved',
      to_email: before.email,
      payload: {
        contractor_id: id,
        business_name: before.business_name,
        open_offer: known && tierRes.data !== 'open',
        billed_premium: known && billedTier(subRes.data) === 'premium',
      },
    });
    if (qErr) console.error('[admin] approval email not queued:', qErr.message);
  }

  // Approval, vetting, suspension and a comp all change who is listed.
  revalidateDirectory();
  revalidatePath('/admin/contractors');
  revalidatePath(`/admin/contractors/${id}`);
}

/**
 * Permanently remove a contractor — used both to reject a pending application
 * and to delete an existing contractor. Deletes the underlying auth user, which
 * cascades (contractors.id references auth.users on delete cascade) to the
 * contractor row, their county coverage, notifications and any sealed-quote
 * invitations; their job-open history stays in contact_reveals with
 * contractor_id set null.
 *
 * Quotes, ratings and awarded jobs do not cascade: they carry customer prices
 * and payments, and the database refuses to drop them. A contractor with any
 * of those is suspended rather than deleted, and the admin is sent back to
 * the contractor page with that explanation instead of a masked server error.
 */
export async function deleteContractor(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  if (!id) throw new Error('Invalid request');

  const admin = createServiceRoleClient();

  if (await contractorHasHistory(id)) {
    redirect(`/admin/contractors/${id}?blocked=history`);
  }

  // Rejecting someone who paid for premium at sign-up: refund before the
  // delete, which cascades away the subscription row that records the payment.
  // If Stripe refuses, this throws and nothing is deleted.
  await refundUnapprovedPremium(id);

  // Since 20261018170000 the contractors row no longer cascades from the
  // auth user (a contractor with history keeps a tombstone row when they
  // delete their own login), so both are removed here, row first.
  const { error: rowErr } = await admin.from('contractors').delete().eq('id', id);
  if (rowErr) throw new Error(rowErr.message);
  // Coverage changed the moment the row went, whatever the login removal does.
  revalidateDirectory();
  const { error: authErr } = await admin.auth.admin.deleteUser(id);
  if (authErr) throw new Error(`The contractor row is gone but their login could not be removed: ${authErr.message}`);

  revalidatePath('/admin/contractors');
  redirect('/admin/contractors');
}

/**
 * Give a contractor premium without a subscription (comp), or take it back.
 * `months` 0 removes it. Granting catches them up on jobs already in a
 * premium window, as a paid sign-up does (syncSubscription).
 */
export async function setPremiumComp(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  const months = Number(formData.get('months') || 0);
  // 'open' comps the Open tier (20261019120000): premium plus the customer's
  // details on every invitation. Anything else is a premium comp.
  const tier = formData.get('tier') === 'open' ? 'open' : 'premium';
  if (!id || !Number.isFinite(months) || months < 0 || months > 36) return;

  const until = months > 0 ? new Date(Date.now() + months * 30.44 * 24 * 60 * 60 * 1000).toISOString() : null;
  const admin = createServiceRoleClient();
  const { error } = await admin
    .from('contractors')
    .update(tier === 'open' ? { open_comped_until: until } : { premium_comped_until: until })
    .eq('id', id);
  if (error) throw new Error(error.message);
  if (until) await admin.rpc('invite_contractor_to_open_jobs', { p_contractor_id: id });

  // Approval, vetting, suspension and a comp all change who is listed.
  revalidateDirectory();
  revalidatePath(`/admin/contractors/${id}`);
}

/**
 * Give a contractor Ask tokens (questions of their books and business). A
 * gift doesn't lapse; it can only be spent while they're on Premium.
 */
export async function giveAskTokens(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  const tokens = Math.floor(Number(formData.get('tokens') || 0));
  if (!id || !Number.isFinite(tokens) || tokens < 1 || tokens > 1000) return;

  await giftTokens(id, tokens, 'Given by admin');
  revalidatePath(`/admin/contractors/${id}`);
}

/**
 * Warn a contractor that trying to take work off the platform again means
 * removal. Queued as an admin_direct email in the admin's own words (the
 * page pre-fills a draft); warning_contractor_id in the payload is what the
 * contractor page lists past warnings by, and submission_id the job it was
 * about.
 */
export async function sendContractorWarning(formData: FormData) {
  const user = await assertAdmin();

  const id = String(formData.get('id') || '');
  const text = String(formData.get('text') || '').replace(/\r\n?/g, '\n').trim();
  const submissionId = String(formData.get('submission_id') || '') || null;
  if (!id || text.length < 20) throw new Error('Invalid request');

  const admin = createServiceRoleClient();
  const { data: c } = await admin.from('contractors').select('email').eq('id', id).maybeSingle();
  if (!c?.email) throw new Error('No email address for this contractor');

  const { error } = await admin.from('pending_emails').insert({
    kind: 'admin_direct',
    to_email: c.email,
    payload: { subject: WARNING_SUBJECT, text, warning_contractor_id: id, submission_id: submissionId },
  });
  if (error) throw new Error(error.message);
  // On the site too, in their admin messages (lib/adminMessages.ts).
  const { error: amErr } = await admin.from('admin_messages').insert({
    user_id: id,
    sender: 'admin',
    body: text,
    kind: 'warning',
    submission_id: submissionId,
    author_id: user.id,
  });
  if (amErr) console.error('[admin] warning admin message failed:', amErr);

  revalidatePath(`/admin/contractors/${id}`);
  redirect(`/admin/contractors/${id}?warned=1#warning`);
}

/**
 * Strict. Every contractor is only invited to jobs for the services they tick
 * (sq_contractor_wants_job, 20261105120000); services_only also skips jobs
 * that can't be matched to any service. Switching it on does not withdraw
 * invitations already sent.
 */
export async function setServicesOnly(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  const on = String(formData.get('services_only') || '') === '1';
  if (!id) throw new Error('Invalid request');

  const admin = createServiceRoleClient();
  const { error } = await admin.from('contractors').update({ services_only: on }).eq('id', id);
  if (error) throw new Error(error.message);

  // Services-only contractors are left out of the county coverage counts.
  revalidateDirectory();
  revalidatePath('/admin/contractors');
  revalidatePath(`/admin/contractors/${id}`);
}

/**
 * Paid accounts only: after a second contact attempt a contractor still
 * receives jobs but can't price them or message customers before award
 * without a paid membership (contractor_paid_only, 20261126200000). Set
 * automatically by strikeAfterAttempt; here to lift it, or set it by hand.
 * No email either way.
 */
export async function setPaidOnly(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  const on = String(formData.get('paid_only') || '') === '1';
  if (!id) throw new Error('Invalid request');

  const admin = createServiceRoleClient();
  const { error } = await admin
    .from('contractors')
    .update({ paid_only_since: on ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePath(`/admin/contractors/${id}`);
}

/** Further than any two points in the UK: a radius that never excludes a job. */
const NATIONWIDE_RADIUS_MILES = 1000;

/**
 * Cover the whole country: every county, and a per-contractor radius no UK
 * job can exceed (the default is sq_invite_radius_miles, 40). Ticking the
 * counties fires contractor_counties_invite, which catches them up on every
 * open job they qualify for. Without services_only (strict) that includes
 * every open job in the country with no service set, so the page asks for
 * strict first and says why.
 */
export async function coverWholeCountry(formData: FormData) {
  await assertAdmin();

  const id = String(formData.get('id') || '');
  if (!id) throw new Error('Invalid request');

  const admin = createServiceRoleClient();
  const { error: radiusErr } = await admin
    .from('contractors')
    .update({ invite_radius_miles: NATIONWIDE_RADIUS_MILES })
    .eq('id', id);
  if (radiusErr) throw new Error(radiusErr.message);

  const { data: counties, error: cErr } = await admin.from('counties').select('id');
  if (cErr) throw new Error(cErr.message);
  const { error: ccErr } = await admin
    .from('contractor_counties')
    .upsert((counties ?? []).map((c) => ({ contractor_id: id, county_id: c.id })), {
      onConflict: 'contractor_id,county_id',
      ignoreDuplicates: true,
    });
  if (ccErr) throw new Error(ccErr.message);

  revalidateDirectory();
  revalidatePath('/admin/contractors');
  revalidatePath(`/admin/contractors/${id}`);
}
