-- Info › Cost of production (/info/cost-of-production): crop budgets saved
-- by Pro and Premium members (the user's decision, 2026-11-29). The page's
-- state is kept as it stands (jsonb) so a saved budget opens exactly as it
-- was left; the crop, field, season and headline figures sit beside it for
-- the list. Rows are the owner's alone; membership is checked by the server
-- action that writes them.
create table if not exists public.cost_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  crop_id text not null check (char_length(crop_id) between 1 and 40),
  season smallint check (season is null or (season between 2000 and 2100)),
  area_acres numeric(9, 2) check (area_acres is null or (area_acres > 0 and area_acres < 100000)),
  state jsonb not null check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 65536),
  -- Headline figures when saved, £ a hectare and £ per unit of crop.
  total_per_ha numeric(12, 2),
  cost_per_unit numeric(12, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.cost_budgets is
  'Info > Cost of production: saved crop budgets (page state as jsonb). Owner-only via RLS; members-only enforced in the server action.';

create index if not exists cost_budgets_user_updated_idx
  on public.cost_budgets (user_id, updated_at desc);

alter table public.cost_budgets enable row level security;

create policy cost_budgets_select_own on public.cost_budgets
  for select to authenticated using (user_id = auth.uid());
create policy cost_budgets_insert_own on public.cost_budgets
  for insert to authenticated with check (user_id = auth.uid());
create policy cost_budgets_update_own on public.cost_budgets
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy cost_budgets_delete_own on public.cost_budgets
  for delete to authenticated using (user_id = auth.uid());

-- PostgREST: anon gets nothing; authenticated works through the policies.
revoke all on public.cost_budgets from anon;
grant select, insert, update, delete on public.cost_budgets to authenticated;
