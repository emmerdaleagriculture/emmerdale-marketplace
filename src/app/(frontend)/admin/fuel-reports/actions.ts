'use server';

import { revalidatePath } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { getUser, isAdminEmail } from '@/lib/auth';

/** Hide an owner's fuel figure from the page's counts, or put it back. */
export async function setFuelReportHiddenAction(formData: FormData) {
  const user = await getUser();
  if (!user || !isAdminEmail(user.email)) throw new Error('Not authorised');
  const id = String(formData.get('id') ?? '');
  if (!id) return;
  const hidden = formData.get('hidden') === 'yes';
  const { error } = await createServiceRoleClient()
    .from('tractor_fuel_reports')
    .update({ hidden_at: hidden ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) {
    console.error('[fuel-reports] hide toggle failed:', error);
    throw new Error(`Couldn’t ${hidden ? 'hide' : 'show'} that figure: ${error.message}`);
  }
  revalidatePath('/admin/fuel-reports');
}
