-- Cheatcode › Backlinks: a weekly record of each page's Search Console
-- position next to the links built to it so far, written by
-- /api/cron/backlink-snapshot (Mondays). Nothing reads it to rank yet: the
-- tab's chance of reaching the top three (reachAt in
-- src/lib/seoAgent/backlinks.ts) is a judgement, and this is the history to
-- replace it with odds measured on this site once there are enough weeks.
--
-- One row per page per week: every page with 10+ non-brand impressions over
-- the 28 days before the snapshot, plus any page with link counts or marked
-- done (position null when Search Console no longer has it).
create table if not exists public.seo_backlink_snapshots (
  week date not null,
  path text not null check (char_length(path) between 1 and 300 and path like '/%'),
  impressions integer not null default 0,
  clicks integer not null default 0,
  position numeric(5, 2),
  -- Top non-brand searches: [{query, impressions, clicks, position}].
  queries jsonb not null default '[]'::jsonb,
  links_brand integer not null default 0,
  links_url integer not null default 0,
  links_partial integer not null default 0,
  links_exact integer not null default 0,
  done_at timestamptz,
  taken_at timestamptz not null default now(),
  primary key (week, path)
);

create index if not exists seo_backlink_snapshots_path_week on public.seo_backlink_snapshots (path, week);

comment on table public.seo_backlink_snapshots is
  'Cheatcode > Backlinks: weekly GSC position (28 days) per page with the links built so far. Service role only.';

alter table public.seo_backlink_snapshots enable row level security;

-- No policies; default privileges grant anon/authenticated directly, so revoke.
revoke all on public.seo_backlink_snapshots from anon, authenticated;
