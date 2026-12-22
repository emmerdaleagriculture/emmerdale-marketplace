-- The two queries that took 73% of all database time between 4 September and
-- 22 December 2026. Same columns, same rows, same grants; only the work changes.

-- ── County directory: ~170ms → ~8ms ──────────────────────────────────────
-- contractor_tier() ran for every approved contractor (600+) to find the
-- handful of Open members. An Open member always has either a comp date or a
-- subscriptions row, so only those few are asked. contractor_tier() is still
-- the one definition of who is Open: the check in front of it only rules out
-- contractors it could never call Open. If a new way of being Open is added
-- there, add it here too.
--
-- CASE rather than AND: the planner is free to reorder ANDed conditions, and
-- it does put contractor_tier() first.
create or replace view public.county_directory as
  select c.name as county,
         ct.id as contractor_id,
         ct.business_name,
         ct.email,
         ct.website,
         ct.directory_blurb,
         ct.services,
         coalesce(ct.services_only, false) as services_only,
         ct.rating_avg,
         ct.rating_count,
         ct.avatar_path
    from counties c
    join contractor_counties cc on cc.county_id = c.id
    join contractors ct on ct.id = cc.contractor_id
   where ct.status = 'approved'
     and ct.vetted_at is not null
     and ct.directory_listed
     and case
           when ct.open_comped_until > now()
                or exists (select 1 from subscriptions s where s.contractor_id = ct.id)
           then contractor_tier(ct.id) = 'open' and not email_undeliverable(ct.email)
           else false
         end;

revoke all on public.county_directory from anon, authenticated;

-- ── Scheduled jobs health: ~1,870ms → ~100ms ─────────────────────────────
-- cron.job_run_details has no index on jobid and belongs to supabase_admin,
-- so we cannot add one. The old version scanned the whole table up to twice
-- per job; this reads it once and looks up each job's latest run by its key.
create or replace function public.cron_jobs_health()
returns table (
  jobname text,
  schedule text,
  command text,
  active boolean,
  last_status text,
  last_start timestamptz,
  last_end timestamptz,
  last_message text,
  runs_24h bigint,
  failures_24h bigint
)
language sql
stable
security definer
set search_path to 'public'
as $$
  with s as (
    select r.jobid,
           -- The most recent attempt, which is what "is it working" actually asks.
           max(r.runid) filter (where r.start_time is not null) as last_runid,
           -- A day of context, so a job that fails one run in twenty is not read
           -- the same as one that has failed every time since a deploy.
           count(*) filter (where r.start_time >= now() - interval '24 hours') as runs,
           count(*) filter (where r.start_time >= now() - interval '24 hours'
                              and r.status <> 'succeeded') as failures
      from cron.job_run_details r
     group by r.jobid
  )
  select j.jobname::text,
         j.schedule::text,
         left(j.command, 300)::text,
         j.active,
         d.status::text,
         d.start_time,
         d.end_time,
         left(coalesce(d.return_message, ''), 300)::text,
         coalesce(s.runs, 0),
         coalesce(s.failures, 0)
    from cron.job j
    left join s on s.jobid = j.jobid
    left join cron.job_run_details d on d.runid = s.last_runid
   order by j.jobname;
$$;

revoke all on function public.cron_jobs_health() from public, anon, authenticated;
grant execute on function public.cron_jobs_health() to service_role;

-- ── Keep pg_cron's history from growing forever ──────────────────────────
-- 240,000 rows since September, about 2,300 more a day. Each job's latest run
-- is kept however old it is: a monthly job would otherwise read "has never
-- run" on /admin/crons and fail its heartbeat check.
select cron.schedule(
  'prune-cron-history',
  '31 3 * * *',
  $$delete from cron.job_run_details d where d.start_time < now() - interval '14 days' and d.runid not in (select max(runid) from cron.job_run_details where start_time is not null group by jobid)$$
);
