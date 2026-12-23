-- Wrapped haylage as a product of its own in the hay shop, beside hay, straw
-- and haylage (user, 2026-12-23). hay_listings is the only table that checks
-- the value; hay_orders and hay_schedules copy it from the listing, and the
-- pricing/search functions filter on it without a list of their own.
alter table hay_listings drop constraint hay_listings_forage_check;
alter table hay_listings add constraint hay_listings_forage_check
  check (forage = any (array['hay', 'straw', 'haylage', 'wrapped_haylage']));
