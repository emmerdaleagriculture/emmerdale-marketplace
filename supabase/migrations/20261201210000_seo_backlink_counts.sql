-- Cheatcode › Backlinks: how many links each target page has had, by anchor
-- kind, typed in by the admin. Lets the tab show the real mix against the
-- target (most brand/URL, 1 in 4 descriptive, at most 1 in 10 exact) and say
-- which anchor the next link should use. Kept for done pages too.
-- Read and written only by the admin server actions (service role).
create table if not exists public.seo_backlink_counts (
  path text primary key check (char_length(path) between 1 and 300 and path like '/%'),
  brand integer not null default 0 check (brand between 0 and 10000),
  url integer not null default 0 check (url between 0 and 10000),
  partial integer not null default 0 check (partial between 0 and 10000),
  exact integer not null default 0 check (exact between 0 and 10000),
  updated_at timestamptz not null default now()
);

comment on table public.seo_backlink_counts is
  'Cheatcode > Backlinks: links built per target page by anchor kind. Service role only.';

alter table public.seo_backlink_counts enable row level security;

-- No policies; default privileges grant anon/authenticated directly, so revoke.
revoke all on public.seo_backlink_counts from anon, authenticated;
