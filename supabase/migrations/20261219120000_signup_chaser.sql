-- ============================================================================
-- One reminder to people who made an account and never finished signing up.
--
-- Tom (2026-12-19). On 18 Dec Meta reported 10 contractor sign-ups; 2
-- contractor profiles were created. Six people made an account and stopped:
-- two on the website's business-details page, the rest in the app. Over 60
-- days only 7 of 38 Apple sign-ins became contractors. Nothing ever wrote to
-- any of them. PR #484 took the insurance certificate and bank details out of
-- the app's application; this asks the ones who stopped to come back.
--
-- Who: an auth account made between 1 hour and 7 days ago with no contractors
-- row and no customers row. One email per account, ever (signup_chases).
--
-- Intent: a website contractor sign-up carries user_metadata.signup_source,
-- so it is known to be a contractor. An app sign-in with no profile may have
-- picked "contractor" or never picked a role, so its email offers both ways
-- (finish applying / post a job) rather than assuming.
--
-- Skipped:
-- - anyone whose address has posted a job or ordered hay (a customer, whatever
--   the rows say),
--   an accountant on books_viewers, a banned or deleted account, and an
--   address on undeliverable_emails;
-- - Apple "Hide My Email" relay addresses while signup_chaser_relay_ok = 0.
--   Every email ever sent to @privaterelay.appleid.com has bounced (60 of 60
--   at 2026-12-19): network@emmerdaleagriculture.com is not registered with
--   Apple's private relay. Flip the flag to 1 once it is, and the relay
--   accounts still inside the 7-day window are picked up on the next tick.
--
-- Off switch: signup_chaser_enabled = 0.
-- The email itself is the 'signup_chaser' kind in send-emails: deploy that
-- function before applying this migration, or the first tick queues a kind
-- the worker cannot render.
-- ============================================================================

insert into app_config (key, value) values
  ('signup_chaser_enabled', '1'::jsonb),
  ('signup_chaser_relay_ok', '0'::jsonb)
on conflict (key) do nothing;

create table if not exists signup_chases (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  intent text not null check (intent in ('contractor', 'unknown')),
  provider text,
  chased_at timestamptz not null default now(),
  -- Set on a row added by hand to keep an account out (our own and test
  -- accounts): nothing was sent.
  skipped_reason text
);
alter table signup_chases enable row level security;
-- No policies: service role only.

/**
 * Queue the reminder for every account that qualifies (see the header), up to
 * p_limit, and record each in signup_chases in the same statement so a second
 * tick cannot pick it up again. p_newer/p_older bound the account's age; the
 * defaults are the standing rule, and a wider p_newer is the back-fill;
 * p_provider ('apple', 'google', 'email') narrows a back-fill to one kind of
 * sign-in. Returns how many were queued.
 */
create or replace function queue_signup_chasers(
  p_limit int default 25,
  p_older interval default interval '1 hour',
  p_newer interval default interval '7 days',
  p_provider text default null
) returns int
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_count int;
begin
  if app_config_num('signup_chaser_enabled', 0) <> 1 then
    return 0;
  end if;

  with picked as (
    select
      u.id,
      lower(u.email) as email,
      case when u.raw_user_meta_data ? 'signup_source' then 'contractor' else 'unknown' end as intent,
      u.raw_app_meta_data ->> 'provider' as provider,
      nullif(trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), '') as full_name
    from auth.users u
    where u.created_at <= now() - p_older
      and u.created_at >= now() - p_newer
      and u.email is not null and u.email <> ''
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until < now())
      and coalesce(u.is_anonymous, false) = false
      and (p_provider is null or u.raw_app_meta_data ->> 'provider' = p_provider)
      and (app_config_num('signup_chaser_relay_ok', 0) = 1 or u.email not ilike '%@privaterelay.appleid.com')
      and not exists (select 1 from contractors c where c.id = u.id)
      and not exists (select 1 from customers c where c.id = u.id)
      and not exists (select 1 from signup_chases s where s.user_id = u.id)
      and not exists (select 1 from books_viewers b where b.user_id = u.id)
      and not exists (select 1 from undeliverable_emails x where lower(x.email) = lower(u.email))
      and not exists (select 1 from job_submissions j where lower(j.contact_email) = lower(u.email))
      and not exists (select 1 from hay_orders h where lower(h.customer_email) = lower(u.email))
    order by u.created_at
    limit p_limit
  ),
  claimed as (
    insert into signup_chases (user_id, email, intent, provider)
    select id, email, intent, provider from picked
    on conflict (user_id) do nothing
    returning user_id
  ),
  queued as (
    insert into pending_emails (kind, to_email, payload)
    select
      'signup_chaser',
      p.email,
      jsonb_build_object('intent', p.intent, 'provider', p.provider, 'full_name', p.full_name)
    from picked p
    join claimed c on c.user_id = p.id
    returning 1
  )
  select count(*) into v_count from queued;

  return v_count;
end;
$$;

-- Default privileges grant EXECUTE to anon and authenticated directly, so
-- revoking from public alone does nothing (see 20260922 fix).
revoke execute on function queue_signup_chasers(int, interval, interval, text) from public, anon, authenticated;
grant execute on function queue_signup_chasers(int, interval, interval, text) to service_role;

-- Every 30 minutes, like the job-draft chaser.
select cron.unschedule('signup-chaser') where exists (select 1 from cron.job where jobname = 'signup-chaser');
select cron.schedule('signup-chaser', '*/30 * * * *', $$select queue_signup_chasers()$$);
