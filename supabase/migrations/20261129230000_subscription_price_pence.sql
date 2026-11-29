-- Monthly membership goes £20 → £29 (Pro) and £49 → £69 (Premium) on
-- 29 November 2026. Members already paying keep their price until they
-- leave: they stay on the old Stripe prices (new lookup keys in stripe.ts).
-- price_pence records what each one is actually billed, so their dashboard
-- shows it rather than the new list price, and the admin MRR adds it up.
alter table public.subscriptions add column if not exists price_pence integer;

-- Everyone billed today is on the old prices (the new ones don't exist yet).
-- syncSubscription overwrites this from Stripe on the next webhook / nightly sync.
update public.subscriptions
   set price_pence = case
         when tier = 'open' and plan = 'annual' then 39900
         when tier = 'open' and plan = 'monthly' then 4900
         when plan = 'annual' then 19900
         when plan = 'monthly' then 2000
       end
 where price_pence is null and plan is not null;

-- Admin MRR from each member's own price (was the list price, from 20261019120000).
create or replace function admin_premium_summary() returns jsonb
language sql stable security definer set search_path = public as $$
  with paid as (
    select s.*, c.business_name
      from subscriptions s join contractors c on c.id = s.contractor_id
     where s.status in ('active', 'past_due')
  ),
  comped as (
    select c.id as contractor_id, c.business_name,
           greatest(c.premium_comped_until, c.open_comped_until) as comped_until,
           case when c.open_comped_until > now() then 'open' else 'premium' end as tier
      from contractors c
     where (c.premium_comped_until > now() or c.open_comped_until > now())
       and not exists (select 1 from paid p where p.contractor_id = c.id)
  ),
  members as (
    select contractor_id, business_name, plan as kind, tier, status, started_at,
           current_period_end as until, cancel_at_period_end as cancelling
      from paid
    union all
    select contractor_id, business_name, 'comped', tier, 'active', null, comped_until, false
      from comped
  ),
  windows as (
    select js.id, js.accepted_client_quote_id, js.awarded_at,
           exists (select 1 from client_quotes q where q.submission_id = js.id and q.premium) as premium_priced
      from job_submissions js
     where js.premium_window and js.created_at > now() - interval '30 days'
  ),
  prices as (
    select q.id, q.client_price_pence, cq.contractor_price_pence,
           (js.accepted_client_quote_id = q.id and js.awarded_at is not null) as booked
      from client_quotes q
      join contractor_quotes cq on cq.id = q.contractor_quote_id
      join job_submissions js on js.id = q.submission_id
     where q.premium and q.created_at > now() - interval '30 days'
  )
  select jsonb_build_object(
    'paid',       (select count(*) from paid),
    'monthly',    (select count(*) from paid where plan = 'monthly'),
    'annual',     (select count(*) from paid where plan = 'annual'),
    'open',       (select count(*) from paid where tier = 'open'),
    'open_comped', (select count(*) from comped where tier = 'open'),
    'past_due',   (select count(*) from paid where status = 'past_due'),
    'cancelling', (select count(*) from paid where cancel_at_period_end),
    'comped',     (select count(*) from comped),
    'new_30d',    (select count(*) from subscriptions where started_at > now() - interval '30 days'),
    -- Joined in the onboarding step, before approval. Rejected applicants are
    -- refunded and deleted, so they leave no row to count here.
    'at_signup_30d', (select count(*) from subscriptions s join contractors c on c.id = s.contractor_id
                       where s.started_at > now() - interval '30 days'
                         and (c.vetted_at is null or s.started_at < c.vetted_at)),
    'awaiting_approval', (select count(*) from paid p join contractors c on c.id = p.contractor_id
                           where c.vetted_at is null),
    'ended_30d',  (select count(*) from subscriptions where ended_at > now() - interval '30 days'),
    -- Annual plans spread over twelve months.
    -- What each member is billed (price_pence), so pre-rise members count at their own price.
    'mrr_pence',  (select coalesce(sum(case
                      when plan = 'annual' then coalesce(price_pence, case when tier = 'open' then 39900 else 19900 end) / 12.0
                      else coalesce(price_pence, case when tier = 'open' then 6900 else 2900 end) end), 0)::int
                     from paid),
    -- Open members shown a customer's details, 30 days.
    'reveals_30d', (select jsonb_build_object(
                      'reveals', count(*),
                      'jobs', count(distinct submission_id),
                      'members', count(distinct contractor_id))
                    from job_invitations
                    where contact_revealed_at > now() - interval '30 days'),
    'windows_30d', (select jsonb_build_object(
                      'jobs', count(*),
                      'premium_priced', count(*) filter (where premium_priced),
                      'premium_booked', count(*) filter (where exists (
                        select 1 from client_quotes q
                         where q.id = windows.accepted_client_quote_id and q.premium
                           and windows.awarded_at is not null)))
                    from windows),
    'prices_30d', (select jsonb_build_object(
                     'prices', count(*),
                     'booked', count(*) filter (where booked),
                     'margin_pence', coalesce(sum(client_price_pence - contractor_price_pence)
                                                filter (where booked), 0))
                   from prices),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', m.contractor_id, 'name', m.business_name, 'kind', m.kind, 'tier', m.tier,
                  'status', m.status, 'since', m.started_at, 'until', m.until,
                  'cancelling', m.cancelling,
                  'offered_30d', (select count(*) from job_invitations ji
                                   where ji.contractor_id = m.contractor_id and ji.premium_offer
                                     and ji.sent_at > now() - interval '30 days'),
                  'revealed_30d', (select count(*) from job_invitations ji
                                    where ji.contractor_id = m.contractor_id
                                      and ji.contact_revealed_at > now() - interval '30 days'),
                  'priced_30d', (select count(*) from client_quotes q
                                  where q.contractor_id = m.contractor_id and q.premium
                                    and q.created_at > now() - interval '30 days'),
                  'won_30d', (select count(*) from job_submissions js
                               where js.awarded_contractor_id = m.contractor_id
                                 and js.awarded_at > now() - interval '30 days'))
                  order by m.started_at nulls last, m.business_name)
                from members m), '[]'::jsonb)
  )
$$;


revoke execute on function admin_premium_summary() from public, anon, authenticated;
grant execute on function admin_premium_summary() to service_role;
