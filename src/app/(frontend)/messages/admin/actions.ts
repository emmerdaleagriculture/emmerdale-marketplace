'use server';

import { revalidatePath } from 'next/cache';
import { getUser } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { markAdminThreadRead, replyToAdmin } from '@/lib/adminMessages';
import type { FormState } from '@/lib/form';

/** Their reply to us, from /messages/admin. Only ever into their own thread. */
export async function replyToAdminAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getUser();
  if (!user) return { error: 'You have been signed out. Sign in and try again.' };

  const admin = createServiceRoleClient();
  const [c, k] = await Promise.all([
    admin.from('contractors').select('business_name').eq('id', user.id).maybeSingle(),
    admin.from('customers').select('contact_name').eq('id', user.id).maybeSingle(),
  ]);
  const who = c.data?.business_name || k.data?.contact_name || user.email || 'Someone';

  const res = await replyToAdmin({ userId: user.id, body: String(formData.get('body') ?? ''), who });
  if (!res.ok) return { error: res.error };
  revalidatePath('/messages/admin');
  revalidatePath('/messages');
  return { ok: true, message: 'Sent. We’ll reply here, and by email.' };
}

/** Called from the browser once the thread is on screen. */
export async function markAdminMessagesReadAction(): Promise<void> {
  const user = await getUser();
  if (!user) return;
  await markAdminThreadRead(user.id, 'user');
}
