-- The emails to admins when a suspended contractor's membership starts or ends
-- said "premium" for either tier. They now use the names contractors see:
-- tier 'premium' is Pro, tier 'open' is Premium. Wording only.
CREATE OR REPLACE FUNCTION public.subscriptions_premium_reinstatement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c record;
  v_started boolean;
  -- The names contractors see (MEMBERSHIP_NAMES in src/lib/membership.ts).
  v_name text := case when new.tier = 'open' then 'Premium' else 'Pro' end;
begin
  select id, business_name, status, vetted_at, premium_reinstated_at
    into c from contractors where id = new.contractor_id;
  if not found then
    return new;
  end if;

  v_started := new.status in ('active', 'past_due')
    and (tg_op = 'INSERT' or old.status is null or old.status not in ('active', 'past_due'));

  if v_started and c.status = 'suspended' and c.vetted_at is not null then
    perform set_config('sq.premium_status_change', '1', true);
    update contractors
       set status = 'approved', premium_reinstated_at = now()
     where id = c.id;
    perform set_config('sq.premium_status_change', '', true);
    insert into pending_emails (kind, to_email, payload) values ('admin_direct', '__admin__',
      jsonb_build_object(
        'subject', 'Suspended contractor back on ' || v_name || ': ' || c.business_name,
        'text', c.business_name || ' was suspended and has taken out ' || v_name || ' membership, so their account is active again on member terms. If the membership ends they are suspended again.' || E'\n\n' ||
                coalesce(current_setting('app.site_url', true), 'https://www.emmerdaleagriculture.com') || '/admin/contractors/' || c.id));

  elsif c.premium_reinstated_at is not null and c.status = 'approved'
        and not contractor_is_premium(c.id) then
    perform set_config('sq.premium_status_change', '1', true);
    update contractors
       set status = 'suspended', premium_reinstated_at = null
     where id = c.id;
    perform set_config('sq.premium_status_change', '', true);
    -- As the admin Suspend button does: their live prices come off too.
    update client_quotes set status = 'closed'
     where contractor_id = c.id and status = 'active';
    insert into pending_emails (kind, to_email, payload) values ('admin_direct', '__admin__',
      jsonb_build_object(
        'subject', v_name || ' membership ended: ' || c.business_name || ' suspended again',
        'text', c.business_name || ' was back on the platform only because of their ' || v_name || ' membership. It has ended, so they are suspended again and their live prices are closed.' || E'\n\n' ||
                coalesce(current_setting('app.site_url', true), 'https://www.emmerdaleagriculture.com') || '/admin/contractors/' || c.id));
  end if;

  return new;
end;
$function$;
