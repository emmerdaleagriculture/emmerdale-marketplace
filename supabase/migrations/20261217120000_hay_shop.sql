-- Hay shop: suppliers list bales, customers buy them outright.
--
-- Hay enquiries went through the sealed-quote funnel like any job: 53 of them
-- to 17 Dec 2026, 20 priced, ONE accepted. Bales are a stock product with a
-- price per unit, so this lets a supplier list what they have and a customer
-- buy it there and then. Where nobody nearby has what was asked for, the
-- customer falls through to the existing enquiry (job_submissions).
--
-- Decisions (Tom, 2026-12-17):
--   * our fee is ON TOP of the supplier's price: 50p a small (conventional)
--     bale, £2 a round or large square bale (Tom: £2 on a £4.50 small bale
--     was ~37% on top). The customer pays card costs grossed up (one charge:
--     1.5% + 20p), so the supplier receives exactly goods + delivery and we
--     clear the fee;
--   * payouts are by hand, as for jobs (owed once the order is confirmed and
--     Stripe's funds have reached the bank);
--   * the order is confirmed when the customer says it arrived, or 3 days
--     after the supplier marks it delivered/collected; a reported problem
--     holds it; nothing fulfilled within 7 days of payment = full refund;
--   * repeat orders are a pay link each time: a schedule (hay_schedules)
--     emails (and, if they asked, texts) a link to pay for the next lot a
--     few days before it's due, priced then; the order is placed only once
--     it's paid. Off-session charges have failed since 25 Sep 2026.
--
-- Distances: straight line between postcode centroids × 1.2, shown as
-- "about N miles". Suppliers charging per mile think in road miles; the
-- factor is the usual UK road/crow ratio. app_config.hay_road_factor.
--
-- Deploy order: this migration → send-emails (its SMS drain reads
-- pending_sms.hay_schedule_id, added here; it renders the hay_* kinds) → app.
-- The migration alone is inert: nothing queues a hay_* kind until the app does.

insert into app_config (key, value) values
  ('hay_fee_per_bale_pence', '200'::jsonb),
  ('hay_fee_small_bale_pence', '50'::jsonb),
  ('hay_road_factor', '1.2'::jsonb),
  ('hay_collect_max_miles', '60'::jsonb),
  ('hay_confirm_days', '3'::jsonb),
  ('hay_refund_days', '7'::jsonb),
  ('hay_shop_enabled', '1'::jsonb)
on conflict (key) do nothing;

-- ── suppliers ───────────────────────────────────────────────────────────
-- Where the bales are, and how they get to the customer. One row per
-- contractor; the listings below hang off it, so a supplier with hay, straw
-- and haylage sets delivery once.
create table public.hay_suppliers (
  contractor_id uuid primary key references public.contractors(id) on delete cascade,
  yard_postcode text not null,
  yard_place text,
  yard_lat numeric not null,
  yard_lng numeric not null,
  collect boolean not null default false,
  collect_notes text check (collect_notes is null or length(collect_notes) <= 300),
  delivers boolean not null default false,
  delivery_min_bales integer check (delivery_min_bales is null or delivery_min_bales >= 1),
  delivery_radius_miles integer check (delivery_radius_miles is null or delivery_radius_miles between 1 and 1000),
  delivery_fee_pence integer not null default 0 check (delivery_fee_pence between 0 and 100000),
  delivery_per_mile_pence integer not null default 0 check (delivery_per_mile_pence between 0 and 2000),
  repeat_offered boolean not null default false,
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hay_suppliers_some_route check (collect or delivers),
  constraint hay_suppliers_delivery_set check (not delivers or (delivery_min_bales is not null and delivery_radius_miles is not null))
);

-- [{min_bales, price_pence}, …]: from min_bales upward the bale costs
-- price_pence. Ascending min, descending price, at most 5 tiers.
create function public.hay_valid_discounts(d jsonb)
 returns boolean
 language sql
 immutable
as $$
  select jsonb_typeof(d) = 'array'
     and jsonb_array_length(d) <= 5
     and not exists (
       select 1 from jsonb_array_elements(d) t
        where jsonb_typeof(t->'min_bales') <> 'number'
           or jsonb_typeof(t->'price_pence') <> 'number'
           or (t->>'min_bales')::numeric < 2
           or (t->>'price_pence')::numeric < 1
           or (t->>'min_bales')::numeric <> trunc((t->>'min_bales')::numeric)
           or (t->>'price_pence')::numeric <> trunc((t->>'price_pence')::numeric));
$$;

create table public.hay_listings (
  id uuid primary key default gen_random_uuid(),
  contractor_id uuid not null references public.hay_suppliers(contractor_id) on delete cascade,
  forage text not null check (forage in ('hay', 'straw', 'haylage')),
  bale_size text not null check (bale_size in ('small', 'round', 'large_square')),
  description text check (description is null or length(description) <= 500),
  stock_bales integer not null check (stock_bales >= 0),
  price_pence integer not null check (price_pence between 1 and 100000),
  discounts jsonb not null default '[]'::jsonb check (public.hay_valid_discounts(discounts)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hay_listings_kind on public.hay_listings (forage, bale_size) where active;
create index hay_listings_contractor on public.hay_listings (contractor_id);

-- ── orders ──────────────────────────────────────────────────────────────
create table public.hay_orders (
  id uuid primary key default gen_random_uuid(),
  -- The customer's link to their order (/hay-bales/orders/<token>).
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  listing_id uuid not null references public.hay_listings(id) on delete restrict,
  contractor_id uuid not null references public.contractors(id),
  forage text not null,
  bale_size text not null,
  bales integer not null check (bales >= 1),
  fulfilment text not null check (fulfilment in ('delivery', 'collect')),
  miles numeric(6, 1),
  unit_price_pence integer not null,
  goods_pence integer not null,
  delivery_pence integer not null default 0,
  fee_pence integer not null,
  total_pence integer not null,
  -- What the supplier is owed: their bales and their delivery.
  supplier_pence integer generated always as (goods_pence + delivery_pence) stored,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  postcode text not null,
  address text,
  lat numeric,
  lng numeric,
  notes text check (notes is null or length(notes) <= 800),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'fulfilled', 'confirmed', 'problem', 'refunded', 'void')),
  stripe_session_id text unique,
  stripe_payment_intent_id text,
  expires_at timestamptz not null default now() + interval '35 minutes',
  paid_at timestamptz,
  reminded_at timestamptz,
  fulfilled_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by text check (confirmed_by in ('customer', 'auto', 'admin')),
  problem_at timestamptz,
  problem_text text check (problem_text is null or length(problem_text) <= 1500),
  refunded_at timestamptz,
  refund_reason text,
  payout_sent_at timestamptz,
  payout_pence integer,
  -- Asked for at checkout: make this a regular order every N weeks. The
  -- schedule is created when the first order is paid.
  repeat_weeks integer check (repeat_weeks in (1, 2, 4, 8)),
  -- Text me the pay link for each repeat (only meaningful with repeat_weeks).
  sms_ok boolean not null default false,
  -- The schedule this order is one delivery of.
  schedule_id uuid,
  created_at timestamptz not null default now()
);
create index hay_orders_contractor on public.hay_orders (contractor_id, created_at desc);
create index hay_orders_open on public.hay_orders (status) where status in ('pending', 'paid', 'fulfilled', 'problem');

-- A regular order: the same bales from the same listing every N weeks.
create table public.hay_schedules (
  id uuid primary key default gen_random_uuid(),
  -- The customer's link to manage it (/hay-bales/regular/<token>).
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  listing_id uuid not null references public.hay_listings(id) on delete restrict,
  contractor_id uuid not null references public.contractors(id),
  bales integer not null check (bales >= 1),
  fulfilment text not null check (fulfilment in ('delivery', 'collect')),
  every_weeks integer not null check (every_weeks in (1, 2, 4, 8)),
  next_due date not null,
  -- The next_due a pay link has gone out for, so each cycle sends one.
  reminded_for date,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  postcode text not null,
  address text,
  lat numeric,
  lng numeric,
  notes text,
  sms_ok boolean not null default false,
  status text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  first_order_id uuid references public.hay_orders(id),
  last_paid_order_id uuid references public.hay_orders(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hay_schedules_due on public.hay_schedules (next_due) where status = 'active';
alter table public.hay_orders
  add constraint hay_orders_schedule_fk foreign key (schedule_id) references public.hay_schedules(id);

alter table public.hay_schedules enable row level security;
revoke all on public.hay_schedules from anon, authenticated;

alter table public.hay_suppliers enable row level security;
alter table public.hay_listings enable row level security;
alter table public.hay_orders enable row level security;
-- No policies: every read and write goes through the server with the service
-- role, after the app has checked who is asking. Default privileges grant
-- anon/authenticated directly here, so revoke explicitly.
revoke all on public.hay_suppliers, public.hay_listings, public.hay_orders from anon, authenticated;

-- ── pricing ─────────────────────────────────────────────────────────────
-- The bale price at this count: the base price, or the lowest tier whose
-- min_bales the order reaches.
create function public.hay_unit_price(p_price integer, p_discounts jsonb, p_bales integer)
 returns integer
 language sql
 immutable
as $$
  select least(
    p_price,
    coalesce((select min((t->>'price_pence')::int)
                from jsonb_array_elements(p_discounts) t
               where (t->>'min_bales')::int <= p_bales), p_price));
$$;

-- "About N miles" between two points, by road estimate.
create function public.hay_road_miles(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric)
 returns numeric
 language sql
 stable
 set search_path to 'public'
as $$
  select round((haversine_miles(a_lat, a_lng, b_lat, b_lng) * app_config_num('hay_road_factor', 1.2))::numeric, 1);
$$;

-- The one place an order's money is worked out: the search page, the order
-- page and hay_place_order all call this, so what the customer was shown is
-- what they are charged. Refuses with a reason rather than raising.
create function public.hay_price(
  p_listing_id uuid, p_bales integer, p_fulfilment text, p_lat numeric, p_lng numeric)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $$
declare
  l hay_listings%rowtype;
  s hay_suppliers%rowtype;
  v_status text;
  v_miles numeric;
  v_unit integer;
  v_goods integer;
  v_delivery integer := 0;
  v_fee integer;
  v_total integer;
begin
  if p_bales is null or p_bales < 1 or p_bales > 100000 then
    return jsonb_build_object('ok', false, 'reason', 'bales');
  end if;
  select * into l from hay_listings where id = p_listing_id;
  if not found or not l.active then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  select * into s from hay_suppliers where contractor_id = l.contractor_id;
  select status into v_status from contractors where id = l.contractor_id;
  if s.paused or v_status is distinct from 'approved' then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  if l.stock_bales < p_bales then
    return jsonb_build_object('ok', false, 'reason', 'stock', 'stock', l.stock_bales);
  end if;
  v_miles := case when p_lat is null or p_lng is null then null
                  else hay_road_miles(s.yard_lat, s.yard_lng, p_lat, p_lng) end;

  if p_fulfilment = 'delivery' then
    if not s.delivers then
      return jsonb_build_object('ok', false, 'reason', 'no_delivery');
    end if;
    if v_miles is null or v_miles > s.delivery_radius_miles then
      return jsonb_build_object('ok', false, 'reason', 'too_far');
    end if;
    if p_bales < s.delivery_min_bales then
      return jsonb_build_object('ok', false, 'reason', 'below_min', 'min', s.delivery_min_bales);
    end if;
    v_delivery := s.delivery_fee_pence + s.delivery_per_mile_pence * ceil(v_miles)::int;
  elsif p_fulfilment = 'collect' then
    if not s.collect then
      return jsonb_build_object('ok', false, 'reason', 'no_collect');
    end if;
  else
    return jsonb_build_object('ok', false, 'reason', 'fulfilment');
  end if;

  v_unit := hay_unit_price(l.price_pence, l.discounts, p_bales);
  v_goods := v_unit * p_bales;
  -- Our fee per bale cleared (50p small, £2 otherwise): the card's 1.5% +
  -- 20p is grossed up on top, so the fee line covers it. hayFeePerBale() in
  -- src/lib/hay/catalog.ts mirrors the rates for the supplier's preview.
  v_total := ceil((v_goods + v_delivery
                   + case when l.bale_size = 'small' then app_config_num('hay_fee_small_bale_pence', 50)
                          else app_config_num('hay_fee_per_bale_pence', 200) end * p_bales
                   + 20) / 0.985)::int;
  v_fee := v_total - v_goods - v_delivery;
  return jsonb_build_object(
    'ok', true,
    'listing_id', l.id,
    'contractor_id', l.contractor_id,
    'forage', l.forage,
    'bale_size', l.bale_size,
    'bales', p_bales,
    'fulfilment', p_fulfilment,
    'miles', v_miles,
    'unit_price_pence', v_unit,
    'base_price_pence', l.price_pence,
    'goods_pence', v_goods,
    'delivery_pence', v_delivery,
    'fee_pence', v_fee,
    'total_pence', v_total);
end;
$$;

-- Everything a customer at (lat, lng) could buy: one row per listing and
-- way of getting it (delivered / collected), cheapest first. Suppliers are
-- not named here — the page shows where they are, not who; the name and
-- number come with the order, as a contractor's do with an award.
create function public.hay_offers(
  p_lat numeric, p_lng numeric, p_forage text, p_bale_size text, p_bales integer)
 returns table (
  listing_id uuid, fulfilment text, miles numeric, yard_place text,
  description text, stock_bales integer, unit_price_pence integer,
  base_price_pence integer, discounts jsonb, goods_pence integer,
  delivery_pence integer, fee_pence integer, total_pence integer,
  collect_notes text, repeat_offered boolean, delivery_min_bales integer)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $$
#variable_conflict use_column
begin
  if coalesce(app_config_num('hay_shop_enabled', 1), 1) = 0 then
    return;
  end if;
  return query
  with cand as (
    select l.id, l.description, l.stock_bales, l.price_pence, l.discounts,
           s.yard_place, s.collect_notes, s.repeat_offered, s.delivery_min_bales,
           f.way
      from hay_listings l
      join hay_suppliers s on s.contractor_id = l.contractor_id
      join contractors c on c.id = l.contractor_id
      cross join (values ('delivery'), ('collect')) f(way)
     where l.active and not s.paused and c.status = 'approved'
       and l.forage = p_forage and l.bale_size = p_bale_size
       and ((f.way = 'delivery' and s.delivers) or (f.way = 'collect' and s.collect))
  ), priced as (
    select cand.*, hay_price(cand.id, p_bales, cand.way, p_lat, p_lng) as p from cand
  )
  select priced.id, priced.way, (p->>'miles')::numeric, priced.yard_place,
         priced.description, priced.stock_bales, (p->>'unit_price_pence')::int,
         priced.price_pence, priced.discounts, (p->>'goods_pence')::int,
         (p->>'delivery_pence')::int, (p->>'fee_pence')::int, (p->>'total_pence')::int,
         priced.collect_notes, priced.repeat_offered, priced.delivery_min_bales
    from priced
   where (p->>'ok')::boolean
     and (priced.way = 'delivery'
          or (p->>'miles') is null
          or (p->>'miles')::numeric <= app_config_num('hay_collect_max_miles', 60))
   order by (p->>'total_pence')::int, (p->>'miles')::numeric nulls last;
end;
$$;

-- Near misses, so a customer with nothing to buy isn't simply told "no":
-- the same kind within reach but short of stock, or under a delivery
-- minimum. Counts only; the fallback enquiry still goes out.
create function public.hay_near_misses(
  p_lat numeric, p_lng numeric, p_forage text, p_bale_size text, p_bales integer)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public'
as $$
  with near as (
    select l.stock_bales, s.delivers, s.delivery_min_bales, s.delivery_radius_miles, s.collect,
           hay_road_miles(s.yard_lat, s.yard_lng, p_lat, p_lng) as miles
      from hay_listings l
      join hay_suppliers s on s.contractor_id = l.contractor_id
      join contractors c on c.id = l.contractor_id
     where l.active and not s.paused and c.status = 'approved'
       and l.forage = p_forage and l.bale_size = p_bale_size
       and p_lat is not null and p_lng is not null
  ), reach as (
    select * from near
     where (delivers and miles <= delivery_radius_miles)
        or (collect and miles <= app_config_num('hay_collect_max_miles', 60))
  )
  select jsonb_build_object(
    'short_of_stock', (select count(*) from reach where stock_bales < p_bales),
    'max_stock', (select max(stock_bales) from reach),
    'below_min', (select count(*) from reach where stock_bales >= p_bales and delivers
                    and miles <= delivery_radius_miles and p_bales < delivery_min_bales and not collect),
    'smallest_min', (select min(delivery_min_bales) from reach where delivers and miles <= delivery_radius_miles));
$$;

-- ── the order lifecycle ─────────────────────────────────────────────────
-- Reserve the bales and write the order, at the price the customer was
-- shown. A total that has moved since the page loaded (stock bought, price
-- edited) refuses with 'changed' rather than charging a different figure.
create function public.hay_place_order(
  p_listing_id uuid, p_bales integer, p_fulfilment text,
  p_lat numeric, p_lng numeric, p_postcode text, p_expected_total integer,
  p_name text, p_email text, p_phone text, p_address text, p_notes text,
  p_repeat_weeks integer default null, p_sms_ok boolean default false, p_schedule_id uuid default null)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  v_price jsonb;
  v_id uuid;
  v_token text;
begin
  if p_repeat_weeks is not null and not coalesce(
       (select s.repeat_offered from hay_listings l join hay_suppliers s on s.contractor_id = l.contractor_id
         where l.id = p_listing_id), false) then
    return jsonb_build_object('ok', false, 'reason', 'no_repeat');
  end if;
  perform 1 from hay_listings where id = p_listing_id for update;
  v_price := hay_price(p_listing_id, p_bales, p_fulfilment, p_lat, p_lng);
  if not (v_price->>'ok')::boolean then
    return v_price;
  end if;
  if (v_price->>'total_pence')::int <> p_expected_total then
    return jsonb_build_object('ok', false, 'reason', 'changed', 'total_pence', (v_price->>'total_pence')::int);
  end if;
  if p_fulfilment = 'delivery' and coalesce(trim(p_address), '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'address');
  end if;

  update hay_listings set stock_bales = stock_bales - p_bales, updated_at = now()
   where id = p_listing_id;

  insert into hay_orders (
    listing_id, contractor_id, forage, bale_size, bales, fulfilment, miles,
    unit_price_pence, goods_pence, delivery_pence, fee_pence, total_pence,
    customer_name, customer_email, customer_phone, postcode, address, lat, lng, notes,
    repeat_weeks, sms_ok, schedule_id)
  values (
    p_listing_id, (v_price->>'contractor_id')::uuid, v_price->>'forage', v_price->>'bale_size',
    p_bales, p_fulfilment, (v_price->>'miles')::numeric,
    (v_price->>'unit_price_pence')::int, (v_price->>'goods_pence')::int,
    (v_price->>'delivery_pence')::int, (v_price->>'fee_pence')::int, (v_price->>'total_pence')::int,
    trim(p_name), lower(trim(p_email)), trim(p_phone), upper(trim(p_postcode)),
    nullif(trim(coalesce(p_address, '')), ''), p_lat, p_lng, nullif(trim(coalesce(p_notes, '')), ''),
    case when p_schedule_id is null then p_repeat_weeks end, coalesce(p_sms_ok, false), p_schedule_id)
  returning id, token into v_id, v_token;

  return v_price || jsonb_build_object('order_id', v_id, 'token', v_token);
end;
$$;

-- Give the bales back: an unpaid order lapsing (Checkout expired, or the
-- session never made). Only a pending order — once paid, the bales are sold.
create function public.hay_void_order(p_order_id uuid)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  o hay_orders%rowtype;
begin
  update hay_orders set status = 'void'
   where id = p_order_id and status = 'pending'
  returning * into o;
  if not found then
    return false;
  end if;
  update hay_listings set stock_bales = stock_bales + o.bales, updated_at = now()
   where id = o.listing_id;
  return true;
end;
$$;

-- The email payload every hay_* kind shares.
create function public.hay_order_payload(o hay_orders)
 returns jsonb
 language sql
 stable
 security definer
 set search_path to 'public'
as $$
  select jsonb_build_object(
    'order_id', o.id,
    'token', o.token,
    'ref', 'HAY-' || upper(left(replace(o.id::text, '-', ''), 8)),
    'forage', o.forage,
    'bale_size', o.bale_size,
    'bales', o.bales,
    'fulfilment', o.fulfilment,
    'miles', o.miles,
    'unit_price_pence', o.unit_price_pence,
    'goods_pence', o.goods_pence,
    'delivery_pence', o.delivery_pence,
    'fee_pence', o.fee_pence,
    'total_pence', o.total_pence,
    'supplier_pence', o.supplier_pence,
    'customer_name', o.customer_name,
    'customer_email', o.customer_email,
    'customer_phone', o.customer_phone,
    'postcode', o.postcode,
    'postcode_district', split_part(o.postcode, ' ', 1),
    'address', o.address,
    'notes', o.notes,
    'problem_text', o.problem_text,
    'refund_reason', o.refund_reason,
    'payout_pence', o.payout_pence,
    'supplier_name', c.business_name,
    'supplier_contact', c.contact_name,
    'supplier_phone', c.phone,
    'supplier_email', c.email,
    'yard_postcode', s.yard_postcode,
    'yard_place', s.yard_place,
    'collect_notes', s.collect_notes,
    'confirm_days', app_config_num('hay_confirm_days', 3),
    'refund_days', app_config_num('hay_refund_days', 7),
    'schedule_token', hs.token,
    'every_weeks', hs.every_weeks,
    'next_due', hs.next_due)
  from contractors c
  left join hay_suppliers s on s.contractor_id = c.id
  left join hay_schedules hs on hs.id = o.schedule_id
  where c.id = o.contractor_id;
$$;

-- Checkout completed. Idempotent: a replayed webhook finds the order paid
-- and does nothing. A payment landing on a VOID order (the link lapsed and
-- the bales went back, then the customer paid on a stale tab) re-reserves
-- if the stock is still there, else asks a human to refund.
create function public.hay_mark_paid(p_session_id text, p_intent_id text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  o hay_orders%rowtype;
  v_payload jsonb;
  v_schedule uuid;
begin
  select * into o from hay_orders where stripe_session_id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_session');
  end if;
  if o.status <> 'pending' and o.status <> 'void' then
    return jsonb_build_object('ok', true, 'reason', 'already', 'order_id', o.id);
  end if;
  if o.status = 'void' then
    update hay_listings set stock_bales = stock_bales - o.bales, updated_at = now()
     where id = o.listing_id and stock_bales >= o.bales;
    if not found then
      update hay_orders set stripe_payment_intent_id = p_intent_id where id = o.id;
      return jsonb_build_object('ok', false, 'reason', 'paid_after_void_no_stock', 'order_id', o.id);
    end if;
  end if;

  update hay_orders
     set status = 'paid', paid_at = now(), stripe_payment_intent_id = p_intent_id
   where id = o.id
  returning * into o;

  if o.schedule_id is not null then
    -- One delivery of a regular order: the next one is due a cycle on.
    update hay_schedules
       set next_due = greatest(next_due, current_date) + every_weeks * 7,
           last_paid_order_id = o.id, updated_at = now()
     where id = o.schedule_id;
  elsif o.repeat_weeks is not null then
    -- The first of a regular order: the schedule starts now.
    insert into hay_schedules (
      listing_id, contractor_id, bales, fulfilment, every_weeks, next_due,
      customer_name, customer_email, customer_phone, postcode, address, lat, lng, notes, sms_ok,
      first_order_id, last_paid_order_id)
    values (
      o.listing_id, o.contractor_id, o.bales, o.fulfilment, o.repeat_weeks, current_date + o.repeat_weeks * 7,
      o.customer_name, o.customer_email, o.customer_phone, o.postcode, o.address, o.lat, o.lng, o.notes, o.sms_ok,
      o.id, o.id)
    returning id into v_schedule;
    update hay_orders set schedule_id = v_schedule where id = o.id returning * into o;
  end if;

  v_payload := hay_order_payload(o);
  insert into pending_emails (kind, to_email, payload)
  values ('hay_order_customer', o.customer_email, v_payload);
  insert into pending_emails (kind, to_email, payload)
  select 'hay_order_new', c.email, v_payload
    from contractors c where c.id = o.contractor_id and coalesce(trim(c.email), '') <> '';
  return jsonb_build_object('ok', true, 'order_id', o.id);
end;
$$;

-- The supplier says it's been delivered or collected. The customer is told
-- and has hay_confirm_days to say otherwise.
create function public.hay_mark_fulfilled(p_order_id uuid, p_contractor_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  o hay_orders%rowtype;
begin
  update hay_orders set status = 'fulfilled', fulfilled_at = now()
   where id = p_order_id and contractor_id = p_contractor_id and status = 'paid'
  returning * into o;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;
  insert into pending_emails (kind, to_email, payload)
  values ('hay_fulfilled_customer', o.customer_email, hay_order_payload(o));
  return jsonb_build_object('ok', true);
end;
$$;

-- Confirmed: by the customer (from paid or fulfilled — they can say it
-- came before the supplier ticks it), by the clock, or by us resolving a
-- problem. The payout is owed from here.
create function public.hay_confirm(p_order_id uuid, p_by text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  o hay_orders%rowtype;
begin
  update hay_orders set status = 'confirmed', confirmed_at = now(), confirmed_by = p_by
   where id = p_order_id
     and (status in ('paid', 'fulfilled') or (status = 'problem' and p_by = 'admin'))
  returning * into o;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;
  insert into pending_emails (kind, to_email, payload)
  select 'hay_order_confirmed', c.email, hay_order_payload(o) || jsonb_build_object('confirmed_by', p_by)
    from contractors c where c.id = o.contractor_id and coalesce(trim(c.email), '') <> '';
  return jsonb_build_object('ok', true);
end;
$$;

-- The customer reports a problem: the order stops short of confirmed, so
-- neither the clock nor anything else releases the payout until we decide.
create function public.hay_report_problem(p_order_id uuid, p_text text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
begin
  update hay_orders set status = 'problem', problem_at = now(), problem_text = left(trim(p_text), 1500)
   where id = p_order_id and status in ('paid', 'fulfilled');
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- After Stripe has refunded (the app does that, then calls this).
create function public.hay_mark_refunded(p_order_id uuid, p_reason text, p_restock boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  o hay_orders%rowtype;
  v_payload jsonb;
begin
  update hay_orders set status = 'refunded', refunded_at = now(), refund_reason = p_reason
   where id = p_order_id and status in ('paid', 'fulfilled', 'problem', 'confirmed')
     and payout_sent_at is null
  returning * into o;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;
  if p_restock then
    update hay_listings set stock_bales = stock_bales + o.bales, updated_at = now() where id = o.listing_id;
  end if;
  v_payload := hay_order_payload(o);
  insert into pending_emails (kind, to_email, payload)
  values ('hay_refunded_customer', o.customer_email, v_payload);
  insert into pending_emails (kind, to_email, payload)
  select 'hay_refunded_supplier', c.email, v_payload
    from contractors c where c.id = o.contractor_id and coalesce(trim(c.email), '') <> '';
  return jsonb_build_object('ok', true);
end;
$$;

-- An operator has sent the supplier their money.
create function public.hay_record_payout(p_order_id uuid, p_pence integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  o hay_orders%rowtype;
begin
  update hay_orders set payout_sent_at = now(), payout_pence = p_pence
   where id = p_order_id and status = 'confirmed' and payout_sent_at is null
  returning * into o;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;
  insert into pending_emails (kind, to_email, payload)
  select 'hay_payout_sent', c.email, hay_order_payload(o)
    from contractors c where c.id = o.contractor_id and coalesce(trim(c.email), '') <> '';
  return jsonb_build_object('ok', true);
end;
$$;

-- The clock, run hourly by /api/cron/hay-orders:
--   * unpaid orders past their expiry give their bales back;
--   * a paid order unfulfilled for 2 days nudges the supplier, once;
--   * a fulfilled order unanswered for hay_confirm_days confirms itself.
-- Refunds of orders unfulfilled for hay_refund_days need Stripe, so the
-- route reads hay_refunds_due() and does those itself.
create function public.hay_orders_tick()
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $$
declare
  r record;
  o hay_orders%rowtype;
  hs hay_schedules%rowtype;
  v_price jsonb;
  v_repeats int := 0;
  v_void int := 0;
  v_reminded int := 0;
  v_confirmed int := 0;
begin
  for r in select id from hay_orders where status = 'pending' and expires_at < now() loop
    if hay_void_order(r.id) then v_void := v_void + 1; end if;
  end loop;

  for o in
    update hay_orders set reminded_at = now()
     where status = 'paid' and reminded_at is null and paid_at < now() - interval '2 days'
    returning *
  loop
    insert into pending_emails (kind, to_email, payload)
    select 'hay_fulfil_reminder', c.email, hay_order_payload(o)
      from contractors c where c.id = o.contractor_id and coalesce(trim(c.email), '') <> '';
    v_reminded := v_reminded + 1;
  end loop;

  for r in
    select id from hay_orders
     where status = 'fulfilled'
       and fulfilled_at < now() - make_interval(days => app_config_num('hay_confirm_days', 3)::int)
  loop
    perform hay_confirm(r.id, 'auto');
    v_confirmed := v_confirmed + 1;
  end loop;

  -- Regular orders: a pay link a few days before each is due, priced now.
  -- A cycle left unpaid a week past its date is skipped, so a customer who
  -- forgot one isn't chased for it forever.
  update hay_schedules
     set next_due = next_due + every_weeks * 7, updated_at = now()
   where status = 'active' and next_due < current_date - 7;

  for hs in
    select * from hay_schedules
     where status = 'active'
       and next_due <= current_date + 3
       and reminded_for is distinct from next_due
     for update skip locked
  loop
    v_price := hay_price(hs.listing_id, hs.bales, hs.fulfilment, hs.lat, hs.lng);
    insert into pending_emails (kind, to_email, payload)
    values ('hay_repeat_due', hs.customer_email, jsonb_build_object(
      'schedule_id', hs.id,
      'schedule_token', hs.token,
      'customer_name', hs.customer_name,
      'customer_phone', hs.customer_phone,
      'sms_ok', hs.sms_ok,
      'bales', hs.bales,
      'forage', v_price->>'forage',
      'bale_size', v_price->>'bale_size',
      'fulfilment', hs.fulfilment,
      'next_due', hs.next_due,
      'every_weeks', hs.every_weeks,
      'available', (v_price->>'ok')::boolean,
      'reason', v_price->>'reason',
      'total_pence', (v_price->>'total_pence')::int)
      || coalesce((select jsonb_build_object('forage', l.forage, 'bale_size', l.bale_size)
                     from hay_listings l where l.id = hs.listing_id), '{}'::jsonb));
    update hay_schedules set reminded_for = hs.next_due where id = hs.id;
    v_repeats := v_repeats + 1;
  end loop;

  return jsonb_build_object('voided', v_void, 'reminded', v_reminded, 'confirmed', v_confirmed, 'repeat_links', v_repeats);
end;
$$;

create function public.hay_refunds_due()
 returns setof public.hay_orders
 language sql
 stable
 security definer
 set search_path to 'public'
as $$
  select * from hay_orders
   where status = 'paid'
     and paid_at < now() - make_interval(days => app_config_num('hay_refund_days', 7)::int)
   order by paid_at
   limit 20;
$$;

revoke all on function
  public.hay_valid_discounts(jsonb),
  public.hay_unit_price(integer, jsonb, integer),
  public.hay_road_miles(numeric, numeric, numeric, numeric),
  public.hay_price(uuid, integer, text, numeric, numeric),
  public.hay_offers(numeric, numeric, text, text, integer),
  public.hay_near_misses(numeric, numeric, text, text, integer),
  public.hay_place_order(uuid, integer, text, numeric, numeric, text, integer, text, text, text, text, text, integer, boolean, uuid),
  public.hay_void_order(uuid),
  public.hay_order_payload(public.hay_orders),
  public.hay_mark_paid(text, text),
  public.hay_mark_fulfilled(uuid, uuid),
  public.hay_confirm(uuid, text),
  public.hay_report_problem(uuid, text),
  public.hay_mark_refunded(uuid, text, boolean),
  public.hay_record_payout(uuid, integer),
  public.hay_orders_tick(),
  public.hay_refunds_due()
from public, anon, authenticated;
-- The check constraint calls this one as whichever role writes the row.
grant execute on function public.hay_valid_discounts(jsonb) to service_role;

-- ── texts and app notifications for the supplier ───────────────────────
-- Same triggers as the job kinds: the contractor is found by the email the
-- row is addressed to. A new order is the one that can't wait for email.
drop trigger if exists pending_emails_queue_push on public.pending_emails;
create trigger pending_emails_queue_push
  after insert on public.pending_emails
  for each row
  when (new.kind = any (array[
    'sq_invitation', 'sq_award_won', 'sq_message_to_contractor', 'sq_payout_sent',
    'application_approved',
    'sq_completion_confirmed', 'sq_invoice_request', 'sq_invoice_chase',
    'sq_first_quote', 'sq_new_quotes', 'sq_message_to_client', 'sq_completion_confirm',
    'sq_quotes_nudge_1', 'sq_quotes_nudge_2',
    'hay_order_new', 'hay_fulfil_reminder', 'hay_payout_sent']))
  execute function public.queue_push();

-- A text to a hay customer belongs to their regular order: a third kind of
-- recipient beside a contractor and a job, so the drain can re-check that
-- they still want texts (hay_schedules.sms_ok) when it sends.
alter table public.pending_sms
  add column hay_schedule_id uuid references public.hay_schedules(id) on delete cascade;
alter table public.pending_sms drop constraint pending_sms_one_recipient;
alter table public.pending_sms add constraint pending_sms_one_recipient
  check (num_nonnulls(contractor_id, submission_id, hay_schedule_id) = 1);

-- The definition as live on 2026-12-17 (read from pg_get_functiondef),
-- with one branch added for the hay customer's repeat pay link.
CREATE OR REPLACE FUNCTION public.queue_contractor_sms()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_contractor record;
  v_job record;
  v_await boolean;
begin
  if new.retry_of is not null then
    return new;
  end if;
  if coalesce((select value::text from app_config where key = 'sq_sms_enabled'), '0') <> '1' then
    return new;
  end if;

  -- A push for this same email: the text waits for it (see the header).
  v_await := app_config_num('sq_push_first_minutes', 10) > 0
             and exists (select 1 from pending_push where email_id = new.id and status = 'pending');

  if new.kind = 'hay_repeat_due' then
    -- A hay customer's pay link for their regular order, texted only if
    -- they asked at checkout (hay_schedules.sms_ok, re-checked at send).
    if coalesce((new.payload->>'sms_ok')::boolean, false)
       and coalesce(trim(new.payload->>'customer_phone'), '') <> '' then
      insert into pending_sms (email_id, hay_schedule_id, kind, to_phone, payload)
      values (new.id, (new.payload->>'schedule_id')::uuid, new.kind, new.payload->>'customer_phone', new.payload)
      on conflict (email_id) do nothing;
    end if;
    return new;
  end if;

  if new.kind in ('sq_first_quote', 'sq_new_quotes', 'sq_message_to_client') then
    -- A customer email: the job is found by the portal token it links to.
    select js.id, js.sms_phone into v_job
      from job_submissions js
     where js.client_token = new.payload->>'client_token'
       and js.client_token_revoked_at is null
       and js.notify_sms
       and coalesce(trim(js.sms_phone), '') <> ''
     limit 1;
    if not found then
      return new;
    end if;
    insert into pending_sms (email_id, submission_id, kind, to_phone, payload, awaiting_push)
    values (new.id, v_job.id, new.kind, v_job.sms_phone, new.payload, v_await)
    on conflict (email_id) do nothing;
    return new;
  end if;

  select c.id, c.phone into v_contractor
    from contractors c
   where lower(c.email) = lower(new.to_email)
     and c.notify_sms
     and coalesce(trim(c.phone), '') <> ''
   order by c.created_at
   limit 1;
  if not found then
    return new;
  end if;

  insert into pending_sms (email_id, contractor_id, kind, to_phone, payload, awaiting_push)
  values (new.id, v_contractor.id, new.kind, v_contractor.phone, new.payload, v_await)
  on conflict (email_id) do nothing;
  return new;
exception when others then
  raise warning 'queue_contractor_sms failed for email %: %', new.id, sqlerrm;
  return new;
end;
$function$;

drop trigger if exists pending_emails_queue_sms on public.pending_emails;
create trigger pending_emails_queue_sms
  after insert on public.pending_emails
  for each row
  when (new.kind = any (array[
    'sq_invitation', 'sq_award_won', 'sq_message_to_contractor',
    'sq_completion_confirmed', 'sq_invoice_request', 'sq_invoice_chase',
    'sq_first_quote', 'sq_new_quotes', 'sq_message_to_client',
    'hay_order_new', 'hay_fulfil_reminder', 'hay_repeat_due']))
  execute function public.queue_contractor_sms();
