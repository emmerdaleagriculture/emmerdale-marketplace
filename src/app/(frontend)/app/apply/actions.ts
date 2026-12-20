'use server';

import { z } from 'zod';
import { redirect } from 'next/navigation';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { getUser } from '@/lib/auth';
import { notifyAdmins } from '@/lib/adminNotify';
import { getCounties } from '@/lib/reference';
import { resolveCounty } from '@/lib/postcodes';
import { countiesWithinMiles } from '@/lib/radiusCoverage';
import { cleanSignupSource } from '@/lib/signupSource';
import type { FormState } from '@/lib/form';
import { CONDUCT_VERSION } from '@/lib/contractors/conduct';
import { duplicateNote, phoneOwners } from '@/lib/app/phone';


export type LookupState = FormState & { lat?: number; lng?: number; county?: string; counties?: string[] };

/** The base postcode → a position and the counties a radius from it reaches. */
export async function baseLookupAction(_prev: LookupState, formData: FormData): Promise<LookupState> {
  const postcode = String(formData.get('base_postcode') || '').trim();
  const miles = Math.min(200, Math.max(5, Number(formData.get('radius')) || 25));
  if (!postcode) return { error: 'Enter your base postcode.' };
  // A radius change on a postcode already placed needs no second geocode.
  const knownLat = Number(formData.get('lat'));
  const knownLng = Number(formData.get('lng'));
  if (String(formData.get('placed') || '') === postcode && Number.isFinite(knownLat) && Number.isFinite(knownLng) && knownLat !== 0) {
    return { ok: true, lat: knownLat, lng: knownLng, county: String(formData.get('county') || '') || undefined, counties: countiesWithinMiles(knownLat, knownLng, miles) };
  }
  const geo = await resolveCounty(postcode);
  if (geo.lat == null || geo.lng == null) {
    return {
      error:
        'That postcode didn’t resolve. Check it and try again. Outside the UK? We only cover the UK for now: tell us where you are at emmerdaleagriculture.com/outside-the-uk?side=contractor',
    };
  }
  return { ok: true, lat: geo.lat, lng: geo.lng, county: geo.county_name, counties: countiesWithinMiles(geo.lat, geo.lng, miles) };
}

const ApplySchema = z.object({
  business_name: z.string().trim().min(1, 'Your trading name is required.'),
  contact_name: z.string().trim().min(1, 'Your name is required.'),
  base_postcode: z.string().trim().min(3, 'Your base postcode is required.'),
  radius: z.coerce.number().int().min(5).max(200).catch(25),
  nationwide: z.enum(['on']).optional(),
  service_ids: z.array(z.coerce.number().int()).min(1, 'Pick at least one service.'),
  conduct: z.literal('on', { message: 'Please agree to the terms and Code of Conduct.' }),
});

/**
 * The app's application (PRD task 9): the same contractors row /onboarding
 * creates, plus the Code of Conduct version and counties derived from a
 * travel radius (or nationwide for the services picked). No insurance
 * certificate or bank details at sign-up: they cost most app sign-ups their
 * finish, and bank details are added from /account/bank before a payout.
 */
export async function submitApplicationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) redirect('/app');
  const parsed = ApplySchema.safeParse({
    business_name: formData.get('business_name'),
    contact_name: formData.get('contact_name'),
    base_postcode: formData.get('base_postcode'),
    radius: formData.get('radius'),
    nationwide: formData.get('nationwide') || undefined,
    service_ids: formData.getAll('service_ids'),
    conduct: formData.get('conduct'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Please check the form.' };
  const d = parsed.data;
  // One application per account: an existing contractor (approved,
  // suspended or rejected) edits coverage and details from their account,
  // not by applying again.
  if ((await createServiceRoleClient().from('contractors').select('id').eq('id', user.id).maybeSingle()).data) {
    return { error: 'You already have a contractor account. Change your details from your dashboard.' };
  }

  const geo = await resolveCounty(d.base_postcode);
  const nationwide = d.nationwide === 'on';
  const allCounties = await getCounties();
  const countyNames = nationwide || geo.lat == null || geo.lng == null
    ? null
    : new Set(countiesWithinMiles(geo.lat, geo.lng, d.radius));
  let countyIds = nationwide
    ? allCounties.map((c) => c.id)
    : allCounties.filter((c) => countyNames?.has(c.name)).map((c) => c.id);
  if (countyIds.length === 0 && geo.county_id) countyIds = [geo.county_id];
  if (countyIds.length === 0) return { error: 'We couldn’t work out which counties you cover from that postcode. Check it and try again.' };

  const verifiedPhone = user.phone && user.phone_confirmed_at ? `+${user.phone.replace(/^\+/, '')}` : '';
  const supabase = await createClient();
  const { error: profErr } = await supabase.from('contractors').insert({
    id: user.id,
    business_name: d.business_name,
    contact_name: d.contact_name,
    phone: verifiedPhone,
    email: user.email ?? '',
    base_postcode: d.base_postcode.toUpperCase(),
    services: d.service_ids,
    base_lat: geo.lat ?? null,
    base_lng: geo.lng ?? null,
    status: 'pending',
    invite_radius_miles: nationwide ? 1000 : d.radius,
    services_only: nationwide,
    phone_verified_at: verifiedPhone ? user.phone_confirmed_at : null,
    conduct_version: CONDUCT_VERSION,
    conduct_accepted_at: new Date().toISOString(),
    signup_source: cleanSignupSource({ ...(user.user_metadata?.signup_source ?? {}), landing: 'app' }),
  });
  if (profErr) {
    return { error: `Could not save your application: ${profErr.message}` };
  }

  const admin = createServiceRoleClient();
  await admin.from('contractor_counties').upsert(
    countyIds.map((county_id) => ({ contractor_id: user.id, county_id })),
    { onConflict: 'contractor_id,county_id', ignoreDuplicates: true },
  );

  // Someone who said "No, keep this account" on the match screen still gets
  // in, but whoever approves them should know.
  const dup = verifiedPhone ? duplicateNote(await phoneOwners(verifiedPhone, user.id)) : '';
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  await notifyAdmins(
    `New contractor application (app): ${d.business_name}${dup ? ' (possible duplicate)' : ''}`,
    `A contractor applied through the app and is awaiting approval.\n\n` +
      `Business:  ${d.business_name}\nContact:   ${d.contact_name}\nEmail:     ${user.email ?? '—'}\n` +
      `Phone:     ${verifiedPhone ? `${verifiedPhone} (verified by text)` : '—'}\nPostcode:  ${d.base_postcode}\n` +
      `Covers:    ${nationwide ? 'nationwide, for their services only' : `${d.radius} miles (${countyIds.length} counties)`}\n` +
      `Code of Conduct ${CONDUCT_VERSION} agreed.${dup}\n\nReview and approve: ${siteUrl}/admin/contractors`,
  );

  // Welcome email: the plans and where to buy one. The app sells no
  // memberships (Apple/Google take their cut of in-app sales), so the email
  // points them at the website. Best-effort: never blocks the application.
  if (user.email) {
    const { error: mailErr } = await admin.from('pending_emails').insert({
      kind: 'contractor_app_welcome',
      to_email: user.email,
      payload: {
        contractor_id: user.id,
        contact_name: d.contact_name,
        business_name: d.business_name,
        // apple | google | email. An email-code account has no password, and
        // the website's sign-in asks for one: the email says how to set it.
        provider: user.app_metadata?.provider ?? null,
      },
    });
    if (mailErr) console.error('[apply] welcome email not queued:', mailErr.message);
  }

  redirect('/app/apply/done');
}
