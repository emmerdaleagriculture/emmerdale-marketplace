'use server';

import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { operationById } from '@/lib/info/costData';
import { OWNER_MAX_LPH, OWNER_MIN_LPH, plausibleForTractor, summarise, tractorById, type OwnerFigure } from '@/lib/info/tractors';

/**
 * Owner-reported fuel (tractor_fuel_reports). Anyone can read the figures
 * for a tractor, as counts and ranges by job; a signed-in account can give
 * one figure per tractor per job, and giving it again replaces it. The
 * table is service-role only, so nobody can read who said what.
 */

export type OwnerFigures = { byOp: Record<string, OwnerFigure>; mine: Record<string, number> };

const cleanName = (s: unknown) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

export async function ownerFuelAction(tractorId: string): Promise<OwnerFigures> {
  const empty: OwnerFigures = { byOp: {}, mine: {} };
  if (!tractorById(tractorId)) return empty;
  const admin = createServiceRoleClient();
  const [{ data, error }, user] = await Promise.all([
    admin.from('tractor_fuel_reports').select('user_id, operation_id, litres_per_hour, hidden_at').eq('tractor_id', tractorId).limit(1000),
    currentUserId(),
  ]);
  if (error) {
    console.error('[cost-of-production] fuel reports read failed:', error);
    return empty;
  }
  const byOp = new Map<string, number[]>();
  const mine: Record<string, number> = {};
  for (const r of data ?? []) {
    const v = Number(r.litres_per_hour);
    // Your own figure shows as yours even when hidden, so you replace it rather than add a second.
    if (user && r.user_id === user) mine[r.operation_id] = v;
    if (r.hidden_at) continue;
    byOp.set(r.operation_id, [...(byOp.get(r.operation_id) ?? []), v]);
  }
  const out: Record<string, OwnerFigure> = {};
  for (const [op, vals] of byOp) {
    const s = summarise(vals);
    if (s) out[op] = s;
  }
  return { byOp: out, mine };
}

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

export type ReportInput = { tractorId?: string | null; tractorName?: string | null; operationId: string; litresPerHour: number };

export async function reportFuelAction(input: ReportInput): Promise<{ ok: true; held: boolean } | { error: string }> {
  const userId = await currentUserId();
  if (!userId) return { error: 'Sign in to add your figure.' };
  if (!operationById(input.operationId)) return { error: 'That job isn’t one we know.' };
  const tractor = tractorById(input.tractorId);
  const name = tractor ? null : cleanName(input.tractorName);
  if (!tractor && (!name || name.length < 2)) return { error: 'Say which tractor it is.' };
  const lph = Math.round(Number(input.litresPerHour) * 100) / 100;
  if (!(lph >= OWNER_MIN_LPH && lph <= OWNER_MAX_LPH)) return { error: `Give litres an hour between ${OWNER_MIN_LPH} and ${OWNER_MAX_LPH}.` };
  if (!plausibleForTractor(tractor, lph)) return { error: 'That is more than this tractor burnt flat out in its test. Check the figure is litres an hour.' };

  const admin = createServiceRoleClient();
  // One per account, tractor and job (the unique index is on an expression, so find it first;
  // an unlisted name is matched exactly, case and spacing aside, not by pattern).
  let q = admin.from('tractor_fuel_reports').select('id, tractor_name, hidden_at').eq('user_id', userId).eq('operation_id', input.operationId);
  q = tractor ? q.eq('tractor_id', tractor.id) : q.is('tractor_id', null);
  const { data: rows, error: findErr } = await q.limit(200);
  const key = (n: string | null) => cleanName(n).toLowerCase();
  const existing = tractor ? rows?.[0] : rows?.find((r) => key(r.tractor_name) === key(name));
  if (findErr) {
    console.error('[cost-of-production] fuel report lookup failed:', findErr);
    return { error: 'That didn’t save. Please try again.' };
  }
  const now = new Date().toISOString();
  const { error } = existing
    ? await admin.from('tractor_fuel_reports').update({ litres_per_hour: lph, updated_at: now }).eq('id', existing.id)
    : await admin.from('tractor_fuel_reports').insert({
        user_id: userId,
        tractor_id: tractor?.id ?? null,
        tractor_name: name,
        operation_id: input.operationId,
        litres_per_hour: lph,
      });
  if (error) {
    console.error('[cost-of-production] fuel report save failed:', error);
    return { error: 'That didn’t save. Please try again.' };
  }
  // A figure we hid stays hidden when changed: we look again rather than let a resend undo it.
  return { ok: true, held: Boolean(existing?.hidden_at) };
}
