-- Info › Cost of production: what owners say their tractor burns on a job
-- (the user's decision, 2026-11-30, after the ASABE sum put a John Deere
-- 4066M mowing at 11 L/h against the owner's 2.7 to 3). One figure per
-- account per tractor per job; a second submission replaces the first.
--
-- tractor_id is a model from src/lib/info/tractors.ts; a tractor we don't
-- list is kept as typed in tractor_name, which is also the admin's list of
-- models to add. Rows are read and written only by the server actions
-- (service role): the page shows counts and ranges, never who said what.
create table if not exists public.tractor_fuel_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tractor_id text check (tractor_id is null or char_length(tractor_id) between 1 and 60),
  tractor_name text check (tractor_name is null or char_length(btrim(tractor_name)) between 2 and 80),
  operation_id text not null check (char_length(operation_id) between 1 and 40),
  litres_per_hour numeric(5, 2) not null check (litres_per_hour >= 0.3 and litres_per_hour <= 80),
  -- Hidden by an admin (Admin › Insight › Fuel reports): kept, not counted.
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tractor_fuel_reports_one_tractor check ((tractor_id is null) <> (tractor_name is null))
);

comment on table public.tractor_fuel_reports is
  'Info > Cost of production: owner-reported litres an hour by tractor and job. Service role only; the page shows aggregates.';

create unique index if not exists tractor_fuel_reports_one_per_user
  on public.tractor_fuel_reports (user_id, coalesce(tractor_id, lower(btrim(tractor_name))), operation_id);

create index if not exists tractor_fuel_reports_tractor_idx
  on public.tractor_fuel_reports (tractor_id) where tractor_id is not null and hidden_at is null;

alter table public.tractor_fuel_reports enable row level security;

-- No policies: anon and authenticated get nothing (default privileges grant
-- them directly here, so revoke explicitly; `from public` is a no-op).
revoke all on public.tractor_fuel_reports from anon, authenticated;
