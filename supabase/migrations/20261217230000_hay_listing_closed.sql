-- A supplier can remove a listing. One nobody has ordered is deleted; one
-- with orders or a regular order behind it (hay_orders / hay_schedules
-- reference it, on delete restrict) is closed instead: off sale for good and
-- gone from the supplier's list, its history kept. A closed listing can
-- never be on sale, so hay_price (which needs active) never prices one.
alter table public.hay_listings
  add column closed_at timestamptz,
  add constraint hay_listings_closed_not_active check (closed_at is null or not active);
