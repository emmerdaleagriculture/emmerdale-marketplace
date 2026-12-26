-- What hay, straw and haylage is in reach of each county, for the public
-- /hay-bales/<county> pages. The hourly hay-orders job works it out
-- (src/lib/hay/countyStock.server.ts) and is the only writer; the pages and
-- the sitemap read it.
--
-- `open` says the page may be indexed on the strength of its stock: bales in
-- reach now, or within the last 60 days, so a supplier selling out for a week
-- doesn't take the page in and out of Google. last_in_reach_at is what the 60
-- days are counted from.
--
-- Totals only, no supplier or yard: those stay private until an order.
--
-- Additive, and safe either side of the app deploy: the app treats a missing
-- table as "nothing known yet".
create table public.hay_county_stock (
  county text primary key,
  lines jsonb not null default '[]'::jsonb,
  open boolean not null default false,
  last_in_reach_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.hay_county_stock enable row level security;
revoke all on public.hay_county_stock from anon, authenticated;
grant select, insert, update, delete on public.hay_county_stock to service_role;
