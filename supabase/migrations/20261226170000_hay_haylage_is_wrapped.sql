-- Haylage is wrapped by default, so "Wrapped haylage" beside it split one
-- product in two and hid suppliers from customers who picked the other name
-- (user, 2026-12-26). Undoes 20261223120000_hay_wrapped_haylage.
-- Apply AFTER the app: the app before it still offers the old value.
update hay_listings set forage = 'haylage' where forage = 'wrapped_haylage';
update hay_orders set forage = 'haylage' where forage = 'wrapped_haylage';
alter table hay_listings drop constraint hay_listings_forage_check;
alter table hay_listings add constraint hay_listings_forage_check
  check (forage = any (array['hay', 'straw', 'haylage']));
