-- ============================================================================
-- Hay shop: one order filled by several suppliers.
--
-- When no single supplier in reach has the bales a customer wants, the shop
-- offers to make the number up from two to four of them, paid for once
-- (user, 2026-12-24). Each supplier's share is an ordinary hay_orders row, so
-- their email, delivery, the customer's confirmation, a reported problem, the
-- payout and a refund all work share by share, exactly as for a whole order.
-- hay_order_groups ties the shares to the one Stripe payment and gives the
-- customer one page.
--
--   hay_split_candidates  who in reach could supply a share. The app picks
--                         the mix (src/lib/hay/split.ts); hay_price still
--                         works out every price.
--   hay_split_price       every share by hay_price, one card charge.
--   hay_place_split       reserves every share, or none.
--   hay_mark_group_paid   the webhook's half, reached through hay_mark_paid.
--   hay_void_group        the payment link lapsed: every share goes back.
--
-- Deploy order: send-emails (the new kind hay_split_customer), this, the app.
-- ============================================================================

create table public.hay_order_groups (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  bales integer not null check (bales >= 2),
  total_pence integer not null check (total_pence > 0),
  stripe_session_id text unique,
  created_at timestamptz not null default now()
);
comment on table public.hay_order_groups is
  'One customer payment for bales from several suppliers; the shares are hay_orders.group_id.';
alter table public.hay_order_groups enable row level security;
revoke all on public.hay_order_groups from anon, authenticated;
grant all on public.hay_order_groups to service_role;

alter table public.hay_orders add column group_id uuid references public.hay_order_groups(id);
create index hay_orders_group on public.hay_orders (group_id) where group_id is not null;

create function public.hay_split_candidates(
  p_lat numeric, p_lng numeric, p_forage text, p_bale_size text, p_fulfilment text)
returns table(listing_id uuid, contractor_id uuid, stock_bales integer, price_pence integer, discounts jsonb,
              min_bales integer, delivery_pence integer, yard_place text)
language sql
stable
security definer
set search_path to 'public'
as $$
  with near as (
    select l.id, l.contractor_id, l.stock_bales, l.price_pence, l.discounts, s.yard_place,
           s.delivery_min_bales, s.delivery_radius_miles, s.delivery_fee_pence, s.delivery_per_mile_pence,
           hay_road_miles(s.yard_lat, s.yard_lng, p_lat, p_lng) as miles
      from hay_listings l
      join hay_suppliers s on s.contractor_id = l.contractor_id
      join contractors c on c.id = l.contractor_id
     where coalesce(app_config_num('hay_shop_enabled', 1), 1) <> 0
       and l.active and not s.paused and c.status = 'approved' and l.stock_bales > 0
       and l.forage = p_forage and l.bale_size = p_bale_size
       and ((p_fulfilment = 'delivery' and s.delivers) or (p_fulfilment = 'collect' and s.collect))
  ), reach as (
    select * from near
     where miles <= case when p_fulfilment = 'delivery' then delivery_radius_miles
                         else app_config_num('hay_collect_max_miles', 60) end
  )
  -- Every listing: a supplier can have two of the same bale at different
  -- prices, and the planner takes at most one from each.
  select id, contractor_id, stock_bales, price_pence, discounts,
         case when p_fulfilment = 'delivery' then greatest(coalesce(delivery_min_bales, 1), 1) else 1 end,
         case when p_fulfilment = 'delivery'
              then delivery_fee_pence + delivery_per_mile_pence * ceil(miles)::int else 0 end,
         yard_place
    from reach
   order by stock_bales desc, price_pence, id;
$$;

-- Every share priced by hay_price, for one card payment: hay_price puts the
-- card's fixed 20p on each order, and it is only charged once here, so it
-- comes off every share after the first.
create function public.hay_split_price(p_parts jsonb, p_fulfilment text, p_lat numeric, p_lng numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  part record;
  v_price jsonb;
  v_total int := 0;
  v_bales int := 0;
  v_suppliers uuid[] := '{}';
  v_shares jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 2 and 4 then
    return jsonb_build_object('ok', false, 'reason', 'parts');
  end if;
  for part in select (e->>'listing_id')::uuid as listing_id, (e->>'bales')::int as bales, n
                from jsonb_array_elements(p_parts) with ordinality t(e, n) order by n loop
    v_price := hay_price(part.listing_id, part.bales, p_fulfilment, p_lat, p_lng);
    if not (v_price->>'ok')::boolean then return v_price; end if;
    if (v_price->>'contractor_id')::uuid = any (v_suppliers) then
      return jsonb_build_object('ok', false, 'reason', 'parts');
    end if;
    v_suppliers := v_suppliers || (v_price->>'contractor_id')::uuid;
    if part.n > 1 then
      v_price := v_price || jsonb_build_object(
        'fee_pence', (v_price->>'fee_pence')::int - 20, 'total_pence', (v_price->>'total_pence')::int - 20);
    end if;
    v_total := v_total + (v_price->>'total_pence')::int;
    v_bales := v_bales + part.bales;
    v_shares := v_shares || jsonb_build_array(v_price);
  end loop;
  return jsonb_build_object('ok', true, 'total_pence', v_total, 'bales', v_bales, 'shares', v_shares);
end;
$$;

create function public.hay_place_split(
  p_parts jsonb, p_fulfilment text, p_lat numeric, p_lng numeric, p_postcode text,
  p_expected_total integer, p_name text, p_email text, p_phone text, p_address text, p_notes text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_split jsonb;
  v_share jsonb;
  v_placed jsonb;
  g hay_order_groups%rowtype;
begin
  if jsonb_typeof(p_parts) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'reason', 'parts');
  end if;
  if p_fulfilment = 'delivery' and coalesce(trim(p_address), '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'address');
  end if;

  -- Always in id order, so two overlapping orders can't deadlock.
  perform 1 from hay_listings
   where id in (select (e->>'listing_id')::uuid from jsonb_array_elements(p_parts) e)
   order by id for update;

  -- Price every share before anything is written: all of them, or none.
  v_split := hay_split_price(p_parts, p_fulfilment, p_lat, p_lng);
  if not (v_split->>'ok')::boolean then return v_split; end if;
  if (v_split->>'total_pence')::int <> p_expected_total then
    return jsonb_build_object('ok', false, 'reason', 'changed', 'total_pence', (v_split->>'total_pence')::int);
  end if;

  insert into hay_order_groups (bales, total_pence)
  values ((v_split->>'bales')::int, (v_split->>'total_pence')::int) returning * into g;
  for v_share in select * from jsonb_array_elements(v_split->'shares') loop
    v_placed := hay_place_order(
      (v_share->>'listing_id')::uuid, (v_share->>'bales')::int, p_fulfilment, p_lat, p_lng, p_postcode,
      (hay_price((v_share->>'listing_id')::uuid, (v_share->>'bales')::int, p_fulfilment, p_lat, p_lng)->>'total_pence')::int,
      p_name, p_email, p_phone, p_address, p_notes);
    if not coalesce((v_placed->>'ok')::boolean, false) then
      raise exception 'hay_place_split: share refused after pricing: %', v_placed;
    end if;
    update hay_orders
       set group_id = g.id, fee_pence = (v_share->>'fee_pence')::int, total_pence = (v_share->>'total_pence')::int
     where id = (v_placed->>'order_id')::uuid;
  end loop;
  return jsonb_build_object('ok', true, 'group_id', g.id, 'token', g.token,
                            'total_pence', g.total_pence, 'bales', g.bales);
end;
$$;

create function public.hay_void_group(p_group_id uuid)
returns integer
language sql
security definer
set search_path to 'public'
as $$
  select count(*) filter (where hay_void_order(o.id))::int
    from (select id from hay_orders where group_id = p_group_id and status = 'pending' order by listing_id) o;
$$;

create function public.hay_mark_group_paid(p_session_id text, p_intent_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  g hay_order_groups%rowtype;
  o hay_orders%rowtype;
  v_shares jsonb := '[]'::jsonb;
begin
  select * into g from hay_order_groups where stripe_session_id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_session');
  end if;
  -- Listing order, like every other place that takes several at once.
  perform 1 from hay_orders where group_id = g.id order by listing_id for update;
  if not exists (select 1 from hay_orders where group_id = g.id and status in ('pending', 'void')) then
    return jsonb_build_object('ok', true, 'reason', 'already', 'group_id', g.id);
  end if;

  -- Paid after the link lapsed: the bales went back on sale. Taken again only
  -- if every share is still there; part of an order nobody asked for is worse
  -- than a refund.
  perform 1 from hay_listings
   where id in (select listing_id from hay_orders where group_id = g.id) order by id for update;
  if exists (select 1 from hay_orders x join hay_listings l on l.id = x.listing_id
              where x.group_id = g.id and x.status = 'void' and l.stock_bales < x.bales) then
    perform hay_void_group(g.id);
    update hay_orders set stripe_payment_intent_id = p_intent_id where group_id = g.id;
    return jsonb_build_object('ok', false, 'reason', 'paid_after_void_no_stock', 'group_id', g.id);
  end if;
  update hay_listings l set stock_bales = l.stock_bales - x.bales, updated_at = now()
    from hay_orders x where x.group_id = g.id and x.status = 'void' and l.id = x.listing_id;

  for o in
    update hay_orders set status = 'paid', paid_at = now(), stripe_payment_intent_id = p_intent_id
     where group_id = g.id and status in ('pending', 'void')
    returning *
  loop
    v_shares := v_shares || hay_order_payload(o);
    insert into pending_emails (kind, to_email, payload)
    select 'hay_order_new', c.email, hay_order_payload(o)
      from contractors c where c.id = o.contractor_id and coalesce(trim(c.email), '') <> '';
  end loop;
  insert into pending_emails (kind, to_email, payload)
  values ('hay_split_customer', v_shares->0->>'customer_email', jsonb_build_object(
    'group_token', g.token, 'ref', 'HAY-' || upper(left(replace(g.id::text, '-', ''), 8)),
    'bales', g.bales, 'total_pence', g.total_pence,
    'forage', v_shares->0->>'forage', 'bale_size', v_shares->0->>'bale_size',
    'fulfilment', v_shares->0->>'fulfilment', 'customer_name', v_shares->0->>'customer_name', 'refund_days', app_config_num('hay_refund_days', 7),
    'shares', v_shares));
  return jsonb_build_object('ok', true, 'group_id', g.id);
end;
$$;

CREATE OR REPLACE FUNCTION public.hay_mark_paid(p_session_id text, p_intent_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  o hay_orders%rowtype;
  v_payload jsonb;
  v_schedule uuid;
begin
  select * into o from hay_orders where stripe_session_id = p_session_id for update;
  if not found then
    -- One payment for bales from several suppliers, or a session we don't know.
    return hay_mark_group_paid(p_session_id, p_intent_id);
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
$function$;

-- Expired orders give their bales back in listing order: an order from several
-- suppliers locks several listings, and the two must not meet head on.
CREATE OR REPLACE FUNCTION public.hay_orders_tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  for r in select id from hay_orders where status = 'pending' and expires_at < now() order by listing_id loop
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
$function$;

CREATE OR REPLACE FUNCTION public.hay_near_misses(p_lat numeric, p_lng numeric, p_forage text, p_bale_size text, p_bales integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- Has plenty, but only delivers bigger loads than this.
    'stocked_min', (select min(delivery_min_bales) from reach where delivers and miles <= delivery_radius_miles
                      and delivery_min_bales > p_bales and stock_bales >= delivery_min_bales),
    'max_stock', (select max(stock_bales) from reach),
    'below_min', (select count(*) from reach where stock_bales >= p_bales and delivers
                    and miles <= delivery_radius_miles and p_bales < delivery_min_bales and not collect),
    'smallest_min', (select min(delivery_min_bales) from reach where delivers and miles <= delivery_radius_miles));
$function$;

do $$
declare f text;
begin
  foreach f in array array[
    'hay_split_candidates(numeric, numeric, text, text, text)',
    'hay_split_price(jsonb, text, numeric, numeric)',
    'hay_place_split(jsonb, text, numeric, numeric, text, integer, text, text, text, text, text)',
    'hay_void_group(uuid)',
    'hay_mark_group_paid(text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
