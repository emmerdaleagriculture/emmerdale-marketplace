'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getUser, isAdminEmail } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { markAdminThreadRead, sendAdminMessage } from '@/lib/adminMessages';
import type { FormState } from '@/lib/form';

async function assertAdmin() {
  const user = await getUser();
  if (!user || !isAdminEmail(user.email)) throw new Error('Not authorised');
  return user;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Admin writes into someone's admin messages, and by default emails it too. */
export async function sendAdminMessageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await assertAdmin();
  const userId = String(formData.get('user_id') ?? '');
  if (!UUID.test(userId)) return { error: 'Missing who it is for.' };
  const email = formData.get('email') === '1';
  const res = await sendAdminMessage({ userId, body: String(formData.get('body') ?? ''), authorId: user.id, email });
  if (!res.ok) return { error: res.error };
  revalidatePath(`/admin/messages/${userId}`);
  revalidatePath('/admin/messages');
  return {
    ok: true,
    message: res.emailed ? 'Sent, and emailed.' : email ? 'Sent on the site. No email address to send it to.' : 'Sent on the site.',
  };
}

/** Their replies read, once the admin thread is on screen. */
export async function markRepliesReadAction(userId: string): Promise<void> {
  await assertAdmin();
  if (!UUID.test(userId)) return;
  await markAdminThreadRead(userId, 'admin');
  revalidatePath('/admin/messages');
}

/** Start a conversation: find the contractor or customer by email. */
export async function findByEmailAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await assertAdmin();
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!email.includes('@')) return { error: 'Enter an email address.' };
  const admin = createServiceRoleClient();
  const [c, k] = await Promise.all([
    admin.from('contractors').select('id').ilike('email', email).limit(1).maybeSingle(),
    admin.from('customers').select('id').ilike('email', email).limit(1).maybeSingle(),
  ]);
  const id = c.data?.id ?? k.data?.id;
  if (!id) return { error: 'No contractor or customer has that email address.' };
  redirect(`/admin/messages/${id}`);
}
