-- One business, two accounts (2026-12-20): a forestry contractor applied on the
-- website as info@…, then six minutes later in the app with Sign in with
-- Apple under a different address, and both were approved. Eight more pairs
-- share a phone number. The app's "Is this you?" screen only matched numbers
-- verified by text and stored as +44…, and website numbers are stored as
-- typed ("07700 900123") and never verified, so it could never fire for them.
--
-- phone_key() reduces a UK number to one national form so the two compare;
-- phone_owners() finds the other accounts holding it. Server-only: it
-- returns email addresses, so no anon/authenticated grant (see
-- 20260922130000_revoke_anon_execute_on_definer_functions).

-- "+44 (0)7700 900123" / "0044 7700900123" / "+44 07700 900123" (a common
-- slip) / "07700900123" → "07700900123";
-- null for anything that isn't a 10- or 11-digit UK number.
create or replace function public.phone_key(p text)
returns text
language sql
immutable
parallel safe
as $$
  select case when d ~ '^0\d{9,10}$' then d end
  from (
    select regexp_replace(
             regexp_replace(
               regexp_replace(
                 regexp_replace(coalesce(p, ''), '\(0\)', '', 'g'),
               '[^0-9+]', '', 'g'),
             '^00', '+'),
           '^\+?440?', '0') as d
  ) x
$$;

-- Every other contractor or customer whose phone is this number. Verified
-- numbers first, then contractors before customers, then the oldest.
create or replace function public.phone_owners(p_phone text, p_exclude uuid default null)
returns table (id uuid, email text, kind text, business_name text, verified boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select o.o_id, o.o_email, o.o_kind, o.o_business, o.o_verified, o.o_created from (
    select c.id as o_id, c.email as o_email, 'contractor'::text as o_kind, c.business_name as o_business,
           c.phone_verified_at is not null as o_verified, c.created_at as o_created
    from contractors c
    where public.phone_key(c.phone) = public.phone_key(p_phone)
      and c.id is distinct from p_exclude
    union all
    select k.id, k.email, 'customer'::text, null::text, k.phone_verified_at is not null, k.created_at
    from customers k
    where public.phone_key(k.phone) = public.phone_key(p_phone)
      and k.id is distinct from p_exclude
  ) o
  where public.phone_key(p_phone) is not null
  order by o.o_verified desc, (o.o_kind = 'contractor') desc, o.o_created
$$;

revoke execute on function public.phone_owners(text, uuid) from public, anon, authenticated;
grant execute on function public.phone_owners(text, uuid) to service_role;
