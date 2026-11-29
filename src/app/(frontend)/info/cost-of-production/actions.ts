'use server';

import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { membershipOf } from '@/lib/membership';
import { trialBalance } from '@/lib/books/server';
import { diarySeasons, type DiarySeason } from '@/lib/info/costModel';
import { cropById } from '@/lib/info/costData';

/**
 * Cost of production, signed in. The page itself is static and works for
 * anyone; these add what is the member's own (the user's decision,
 * 2026-11-29: saving and filling from records is Pro and Premium):
 * saved budgets (cost_budgets, owner-only RLS), the spray diary grouped by
 * field and year, work rates from saved coverage runs, and the last twelve
 * months from Books.
 */

export type SavedBudget = {
  id: string;
  name: string;
  crop_id: string;
  season: number | null;
  area_acres: number | null;
  total_per_ha: number | null;
  cost_per_unit: number | null;
  updated_at: string;
};

export type RunRate = { task: 'spray' | 'fertiliser' | 'seed' | 'other'; runs: number; ha: number; hours: number };

export type BooksYear = { from: string; to: string; fuel: number; seed: number; fertSprays: number; contractors: number; cropSales: number };

export type CostContext =
  | { signedIn: false }
  /** Not (or no longer) a member: budgets saved earlier still open, read-only. */
  | { signedIn: true; member: false; budgets: SavedBudget[] }
  | { signedIn: true; member: true; budgets: SavedBudget[]; diary: DiarySeason[]; runs: RunRate[]; books: BooksYear | null };

const MAX_BUDGETS = 200;

async function viewer() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, member: false };
  const admin = createServiceRoleClient();
  const [{ data: contractor }, { data: sub }] = await Promise.all([
    admin.from('contractors').select('status, premium_comped_until, open_comped_until').eq('id', user.id).maybeSingle(),
    admin.from('subscriptions').select('status, tier').eq('contractor_id', user.id).maybeSingle(),
  ]);
  const member = Boolean(contractor && contractor.status === 'approved' && membershipOf(sub, contractor));
  return { supabase, user, member };
}

const londonDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

export async function costContextAction(): Promise<CostContext> {
  const { supabase, user, member } = await viewer();
  if (!user) return { signedIn: false };
  if (!member) return { signedIn: true, member: false, budgets: tidy((await listBudgets(supabase, user.id)).data ?? []) };

  const since = new Date();
  since.setFullYear(since.getFullYear() - 2);
  const [budgets, diary, runs, books] = await Promise.all([
    listBudgets(supabase, user.id),
    supabase
      .from('spray_records')
      .select('site, sprayed_on, product, dose, dose_unit')
      .eq('user_id', user.id)
      .gte('sprayed_on', londonDate(since))
      .order('sprayed_on', { ascending: false })
      .limit(1000),
    supabase
      .from('coverage_runs')
      .select('task, active_seconds, applied_ha')
      .eq('user_id', user.id)
      .gte('started_at', new Date(Date.now() - 365 * 864e5).toISOString())
      .limit(1000),
    booksYear(user.id),
  ]);

  const byTask = new Map<RunRate['task'], RunRate>();
  for (const r of runs.data ?? []) {
    if (!(r.active_seconds > 0 && Number(r.applied_ha) > 0)) continue;
    const t = r.task as RunRate['task'];
    const g = byTask.get(t) ?? { task: t, runs: 0, ha: 0, hours: 0 };
    g.runs += 1;
    g.ha += Number(r.applied_ha);
    g.hours += r.active_seconds / 3600;
    byTask.set(t, g);
  }

  return {
    signedIn: true,
    member: true,
    budgets: tidy(budgets.data ?? []),
    diary: diarySeasons((diary.data ?? []).map((r) => ({ ...r, dose: Number(r.dose) }))).slice(0, 40),
    runs: [...byTask.values()],
    books,
  };
}

function listBudgets(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  return supabase
    .from('cost_budgets')
    .select('id, name, crop_id, season, area_acres, total_per_ha, cost_per_unit, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(MAX_BUDGETS);
}

const tidy = (rows: (Omit<SavedBudget, 'area_acres' | 'total_per_ha' | 'cost_per_unit'> & Record<'area_acres' | 'total_per_ha' | 'cost_per_unit', number | string | null>)[]): SavedBudget[] =>
  rows.map((b) => ({
    ...b,
    area_acres: b.area_acres === null ? null : Number(b.area_acres),
    total_per_ha: b.total_per_ha === null ? null : Number(b.total_per_ha),
    cost_per_unit: b.cost_per_unit === null ? null : Number(b.cost_per_unit),
  }));

/** The member's own Books, last twelve months, by the farming accounts. Null without a ledger. */
async function booksYear(userId: string): Promise<BooksYear | null> {
  try {
    const { data: ledger } = await createServiceRoleClient().from('books_ledgers').select('id').eq('contractor_id', userId).maybeSingle();
    if (!ledger) return null;
    const to = new Date();
    const from = new Date(to);
    from.setFullYear(from.getFullYear() - 1);
    from.setDate(from.getDate() + 1);
    const tb = await trialBalance(ledger.id, londonDate(from), londonDate(to));
    const net = (code: string, sign: 1 | -1) => {
      const r = tb.find((x) => x.code === code);
      return r ? (sign * (Number(r.debit_pence) - Number(r.credit_pence))) / 100 : 0;
    };
    const y = { from: londonDate(from), to: londonDate(to), fuel: net('5160', 1), seed: net('5110', 1), fertSprays: net('5120', 1), contractors: net('5150', 1), cropSales: net('4110', -1) };
    return y.fuel || y.seed || y.fertSprays || y.contractors || y.cropSales ? y : null;
  } catch (e) {
    console.error('[cost-of-production] books read failed:', e);
    return null;
  }
}

export type SaveInput = {
  id?: string | null;
  name: string;
  cropId: string;
  season: number | null;
  areaAcres: number | null;
  state: unknown;
  totalPerHa: number | null;
  costPerUnit: number | null;
};

const finite = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) / 100 : null);

export async function saveBudgetAction(input: SaveInput): Promise<{ ok: true; id: string } | { error: string }> {
  const { supabase, user, member } = await viewer();
  if (!user) return { error: 'Sign in to save a budget.' };
  if (!member) return { error: 'Saving budgets is part of Pro and Premium membership.' };
  const name = String(input.name ?? '').trim().slice(0, 120);
  if (!name) return { error: 'Give the budget a name.' };
  if (!cropById(input.cropId)) return { error: 'That crop isn’t one we know.' };
  if (!input.state || typeof input.state !== 'object' || Array.isArray(input.state)) return { error: 'That budget couldn’t be read.' };
  if (JSON.stringify(input.state).length > 60_000) return { error: 'That budget is too big to save.' };
  const season = input.season && input.season >= 2000 && input.season <= 2100 ? Math.round(input.season) : null;
  const rounded = finite(input.areaAcres);
  const area = rounded !== null && rounded > 0 && rounded < 100000 ? rounded : null;
  const row = {
    name,
    crop_id: input.cropId,
    season,
    area_acres: area,
    state: input.state as never,
    total_per_ha: finite(input.totalPerHa),
    cost_per_unit: finite(input.costPerUnit),
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase.from('cost_budgets').update(row).eq('id', input.id).eq('user_id', user.id).select('id').maybeSingle();
    if (error || !data) {
      if (error) console.error('[cost-of-production] update failed:', error);
      return { error: 'That didn’t save. Please try again.' };
    }
    return { ok: true, id: data.id };
  }
  const { count } = await supabase.from('cost_budgets').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
  if ((count ?? 0) >= MAX_BUDGETS) return { error: `You have ${MAX_BUDGETS} saved budgets; delete one to save another.` };
  const { data, error } = await supabase
    .from('cost_budgets')
    .insert({ ...row, user_id: user.id })
    .select('id')
    .single();
  if (error || !data) {
    console.error('[cost-of-production] save failed:', error);
    return { error: 'That didn’t save. Please try again.' };
  }
  return { ok: true, id: data.id };
}

export async function loadBudgetAction(id: string): Promise<{ ok: true; cropId: string; name: string; season: number | null; areaAcres: number | null; state: unknown } | { error: string }> {
  const { supabase, user } = await viewer();
  if (!user) return { error: 'Sign in to open your budgets.' };
  // Opening your own saved budgets stays open after membership lapses: they are your records.
  const { data } = await supabase.from('cost_budgets').select('crop_id, name, season, area_acres, state').eq('id', id).eq('user_id', user.id).maybeSingle();
  if (!data) return { error: 'That budget wasn’t found.' };
  return { ok: true, cropId: data.crop_id, name: data.name, season: data.season, areaAcres: data.area_acres === null ? null : Number(data.area_acres), state: data.state };
}

export async function deleteBudgetAction(id: string): Promise<{ ok: true } | { error: string }> {
  const { supabase, user } = await viewer();
  if (!user) return { error: 'Sign in first.' };
  const { error } = await supabase.from('cost_budgets').delete().eq('id', id).eq('user_id', user.id);
  if (error) {
    console.error('[cost-of-production] delete failed:', error);
    return { error: 'That didn’t delete. Please try again.' };
  }
  return { ok: true };
}
