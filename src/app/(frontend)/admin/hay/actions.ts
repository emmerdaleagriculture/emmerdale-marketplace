'use server';

import { revalidatePath } from 'next/cache';
import { getUser, isAdminEmail } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { refundHayOrder } from '@/lib/hay/refund.server';
import { poundsToPence } from '@/lib/hay/catalog';
import type { FormState } from '@/lib/form';

async function assertAdmin() {
  const user = await getUser();
  if (!user || !isAdminEmail(user.email)) throw new Error('Not authorised');
  return user;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Refund in full through Stripe; emails both sides. */
export async function refundHayOrderAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await assertAdmin();
  const id = String(fd.get('order_id') ?? '');
  const reason = String(fd.get('reason') ?? '').trim();
  if (!UUID.test(id)) return { error: 'Missing the order.' };
  if (reason.length < 3) return { error: 'Give a reason: the customer and the supplier both see it.' };
  const res = await refundHayOrder(id, reason.slice(0, 300), fd.get('restock') === 'on');
  if (!res.ok) return { error: `Not refunded: ${res.error}.` };
  revalidatePath('/admin/hay');
  return { ok: true, message: 'Refunded. Both sides have been emailed.' };
}

/** A reported problem resolved in the supplier's favour: the payout is owed. */
export async function resolveHayProblemAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await assertAdmin();
  const id = String(fd.get('order_id') ?? '');
  if (!UUID.test(id)) return { error: 'Missing the order.' };
  const { data, error } = await createServiceRoleClient().rpc('hay_confirm', { p_order_id: id, p_by: 'admin' });
  if (error || !(data as { ok?: boolean })?.ok) return { error: 'Couldn’t confirm it: refresh and check its status.' };
  revalidatePath('/admin/hay');
  return { ok: true, message: 'Confirmed: the payout is now owed.' };
}

/** The supplier has been paid, by hand. Emails them. */
export async function recordHayPayoutAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await assertAdmin();
  const id = String(fd.get('order_id') ?? '');
  const pence = poundsToPence(String(fd.get('amount') ?? ''));
  if (!UUID.test(id)) return { error: 'Missing the order.' };
  if (pence == null) return { error: 'Put the amount sent, in pounds.' };
  const { data, error } = await createServiceRoleClient().rpc('hay_record_payout', { p_order_id: id, p_pence: pence });
  if (error || !(data as { ok?: boolean })?.ok) return { error: 'Couldn’t record it: the order must be confirmed and not already paid.' };
  revalidatePath('/admin/hay');
  return { ok: true, message: 'Recorded, and the supplier has been emailed.' };
}
