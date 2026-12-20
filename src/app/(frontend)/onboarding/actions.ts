'use server';

import { z } from 'zod';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { notifyAdmins } from '@/lib/adminNotify';
import { getCounties } from '@/lib/reference';
import { resolveCounty } from '@/lib/postcodes';
import type { FormState } from '@/lib/form';
import { cleanSignupSource } from '@/lib/signupSource';
import { premiumCheckoutUrl, type MembershipTier, type PremiumPlan } from '@/lib/stripe';
import { HAY_SERVICE_ID } from '@/lib/hay/catalog';
import { duplicateNote, phoneOwners } from '@/lib/app/phone';

/** `duplicate`: the number is already on another contractor account (see below). */
export type OnboardingState = FormState & { duplicate?: boolean };

const OnboardingSchema = z.object({
  business_name: z.string().trim().min(1, 'Business name is required.'),
  contact_name: z.string().trim().min(1, 'Contact name is required.'),
  phone: z.string().trim().min(5, 'Phone number is required.'),
  base_postcode: z.string().trim().min(3, 'Base postcode is required.'),
  county_ids: z.array(z.coerce.number().int()).min(1, 'Select at least one county.'),
  service_ids: z.array(z.coerce.number().int()).min(1, 'Pick at least one service.'),
  membership: z.enum(['free', 'monthly', 'annual', 'open_monthly', 'open_annual']).catch('free'),
});

export async function completeOnboardingAction(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'You are not signed in. Please log in and try again.' };

  const parsed = OnboardingSchema.safeParse({
    business_name: formData.get('business_name'),
    contact_name: formData.get('contact_name'),
    phone: formData.get('phone'),
    base_postcode: formData.get('base_postcode'),
    county_ids: formData.getAll('county_ids'),
    service_ids: formData.getAll('service_ids'),
    membership: formData.get('membership') ?? 'free',
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please check the form.' };
  }
  const d = parsed.data;

  // Base coords for display-only distance in invitations (§15) — never a
  // match filter. An unresolvable postcode just stores no coords.
  const geo = await resolveCounty(d.base_postcode);

  // Create the pending contractor profile as the signed-in user
  // (RLS: contractors_insert_self requires id = auth.uid()).
  // A number verified by text in the app wins over whatever is in the form:
  // the form shows it read-only, but a form is only a form.
  const verifiedPhone =
    user.phone && user.phone_confirmed_at ? `+${user.phone.replace(/^\+/, '')}` : null;

  // The same number already on another contractor account is nearly always
  // the same business signing up twice under a second email (nine pairs by
  // 2026-12-20). Stop once and say so; a
  // separate business sharing the number ticks the box and carries on, and
  // whoever approves it is told either way. The other account's email is not
  // shown: nothing here proves the number is theirs.
  const owners = (await phoneOwners(verifiedPhone ?? d.phone, user.id)).filter((o) => o.kind === 'contractor');
  if (owners.length > 0 && formData.get('separate_business') !== 'on') {
    return {
      duplicate: true,
      error:
        'That phone number is already on another contractor account, under a different email. ' +
        'If it’s yours, log out and sign in with that email instead.',
    };
  }
  const { error: profErr } = await supabase.from('contractors').insert({
    id: user.id,
    business_name: d.business_name,
    contact_name: d.contact_name,
    phone: verifiedPhone ?? d.phone,
    phone_verified_at: verifiedPhone ? user.phone_confirmed_at : null,
    email: user.email ?? '',
    base_postcode: d.base_postcode,
    services: d.service_ids,
    base_lat: geo.lat ?? null,
    base_lng: geo.lng ?? null,
    status: 'pending',
    // Captured at sign-up and carried on the auth user until now — which the
    // user can rewrite, so it is cleaned again rather than copied.
    signup_source: cleanSignupSource(user.user_metadata?.signup_source),
  });
  // A duplicate means onboarding already ran (double submit / back button) —
  // treat that as done rather than an error.
  if (profErr && !profErr.message.includes('duplicate')) {
    return { error: `Could not save your profile: ${profErr.message}` };
  }

  const { error: ccErr } = await supabase
    .from('contractor_counties')
    .upsert(
      d.county_ids.map((county_id) => ({ contractor_id: user.id, county_id })),
      { onConflict: 'contractor_id,county_id', ignoreDuplicates: true },
    );
  if (ccErr) return { error: `Could not save your counties: ${ccErr.message}` };

  // 'open_monthly' is the Open tier on the monthly plan; the premium values
  // predate tiers and carry no prefix.
  const membershipTier: MembershipTier = d.membership.startsWith('open_') ? 'open' : 'premium';
  const membershipPlan: PremiumPlan = d.membership.endsWith('annual') ? 'annual' : 'monthly';

  // Tell the admins a new application is waiting. Best-effort — never blocks
  // or fails onboarding.
  const counties = await getCounties();
  const countyNames = counties
    .filter((c) => d.county_ids.includes(c.id))
    .map((c) => c.name)
    .join(', ');
  const dup = duplicateNote(owners);
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  await notifyAdmins(
    `New contractor signup: ${d.business_name}${dup ? ' (possible duplicate)' : ''}`,
    `A new contractor has completed onboarding and is awaiting approval.\n\n` +
      `Business:  ${d.business_name}\n` +
      `Contact:   ${d.contact_name}\n` +
      `Email:     ${user.email ?? '—'}\n` +
      `Phone:     ${d.phone}\n` +
      `Postcode:  ${d.base_postcode}\n` +
      `Counties:  ${countyNames || d.county_ids.length}\n` +
      `Plan:      ${d.membership === 'free' ? 'Free' : `${membershipTier === 'open' ? 'Premium' : 'Pro'} (${membershipPlan}), sent to Stripe to pay; refunded automatically if rejected`}` +
      `${dup}\n\n` +
      `Review and approve: ${siteUrl}/admin/contractors`,
  );

  // Premium chosen: straight to Stripe. The application is already in, so
  // backing out of Checkout lands them on the dashboard, under the
  // "application under review" banner, as a free applicant who can pay from
  // the membership card. A Stripe failure must not lose the application.
  if (d.membership !== 'free' && process.env.STRIPE_SECRET_KEY) {
    let url: string | null = null;
    try {
      url = await premiumCheckoutUrl(user.id, membershipPlan, '/account', membershipTier);
    } catch (err) {
      console.error('[onboarding] premium checkout failed:', err);
    }
    if (url) redirect(url);
    redirect('/account?sub=unconfigured#premium');
  }

  // Ticked hay, straw & haylage: straight to the hay shop's form, so their
  // bales are listed and go on sale the moment they're approved. (A paid
  // plan goes to Stripe first; the dashboard then offers the same form.)
  redirect(d.service_ids.includes(HAY_SERVICE_ID) ? '/account/hay?welcome=1' : '/account');
}

