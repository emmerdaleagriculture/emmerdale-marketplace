-- A contractor who prices a hay, straw or haylage job but has nothing listed
-- in the hay shop is invited to list their bales (kind hay_stock_invite).
--
-- Once per contractor, not per job: the pricing page carries the same
-- invitation every time, so the email needn't repeat. Sold-out and off-sale
-- listings, and removed ones that had orders, count as listed. A removed one
-- that never had an order is deleted, so that supplier is invited again.
--
-- A trigger on the price, not a line in submit_contractor_quote: a price
-- sent by email goes live through confirm_email_quote instead.
--
-- Deploy send-emails FIRST: a kind it doesn't know fails without a retry.

create table public.hay_stock_invites (
  contractor_id uuid primary key references public.contractors(id) on delete cascade,
  submission_id uuid references public.job_submissions(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.hay_stock_invites enable row level security;
revoke all on public.hay_stock_invites from anon, authenticated;

create function public.hay_invite_to_list_stock()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_ct contractors%rowtype;
begin
  if not exists (select 1 from job_submissions where id = new.submission_id and service_id = 16) then
    return null;
  end if;
  -- notify_new_jobs off means no emails that aren't about their own work.
  select * into v_ct from contractors
   where id = new.contractor_id and status = 'approved'
     and notify_new_jobs is not false and email is not null;
  if not found then return null; end if;
  if exists (select 1 from hay_listings where contractor_id = v_ct.id) then
    return null;
  end if;

  insert into hay_stock_invites (contractor_id, submission_id)
  values (v_ct.id, new.submission_id)
  on conflict do nothing;
  if found then
    insert into pending_emails (kind, to_email, payload)
    values ('hay_stock_invite', v_ct.email, jsonb_build_object(
      'submission_id', new.submission_id,
      'contact_name', v_ct.contact_name,
      'has_yard', exists (select 1 from hay_suppliers where contractor_id = v_ct.id)));
  end if;
  return null;
exception when others then
  -- An invitation must never cost them the price they were sending.
  raise warning 'hay_invite_to_list_stock: %', sqlerrm;
  return null;
end;
$function$;
revoke execute on function public.hay_invite_to_list_stock() from public, anon, authenticated;

create trigger contractor_quotes_hay_stock_invite
  after insert or update of confirmed_by_contractor on public.contractor_quotes
  for each row when (new.confirmed_by_contractor)
  execute function public.hay_invite_to_list_stock();
