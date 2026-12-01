-- Cheatcode › Backlinks: pages the admin has marked done (links built). A
-- done page leaves the target list so the next one moves up; Undo deletes
-- the row. Keyed on the path (/paddock-maintenance/kent), not the full URL.
-- Read and written only by the admin server actions (service role).
create table if not exists public.seo_backlinks_done (
  path text primary key check (char_length(path) between 1 and 300 and path like '/%'),
  note text check (note is null or char_length(note) <= 1000),
  done_at timestamptz not null default now(),
  done_by text
);

comment on table public.seo_backlinks_done is
  'Cheatcode > Backlinks: target pages marked done by an admin. Service role only.';

alter table public.seo_backlinks_done enable row level security;

-- No policies: anon and authenticated get nothing (default privileges grant
-- them directly here, so revoke explicitly; `from public` is a no-op).
revoke all on public.seo_backlinks_done from anon, authenticated;
