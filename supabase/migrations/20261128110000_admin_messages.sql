-- Admin messages: one conversation between each person (contractor or
-- customer) and us, pinned at the top of their Messages page. We write into
-- it by hand from the admin pages, the database writes notices into it
-- (a withdrawn price, first), and they can reply. Replies reach the admins
-- at Admin › Admin messages and by email.
--
-- RLS on, no policies, like job_messages: everything goes through the app's
-- service role, which checks who is asking.

create table public.admin_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- 'admin' = from us (a person or the database); 'user' = their reply.
  sender text not null check (sender in ('admin', 'user')),
  body text not null check (length(trim(body)) between 1 and 4000),
  -- What raised it, for the notices the database writes: 'price_withdrawn'.
  -- Null for a message written by hand.
  kind text,
  submission_id uuid references public.job_submissions(id) on delete set null,
  -- An on-site path the message points to, shown as a button: '/quote/…'.
  link text check (link is null or link like '/%'),
  -- The admin who wrote it; null for a database notice or a reply.
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  -- Read by the other side: the user for ours, an admin for theirs.
  read_at timestamptz
);

create index admin_messages_user_idx on public.admin_messages (user_id, created_at desc);
create index admin_messages_unread_user_idx on public.admin_messages (user_id)
  where read_at is null and sender = 'admin';
create index admin_messages_unread_admin_idx on public.admin_messages (created_at desc)
  where read_at is null and sender = 'user';

alter table public.admin_messages enable row level security;
revoke all on table public.admin_messages from anon, authenticated;
