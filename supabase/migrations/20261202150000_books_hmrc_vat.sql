-- Books: VAT returns filed straight to HMRC (Making Tax Digital VAT API v1.0),
-- 2026-12-02. The business owner connects their own Government Gateway login
-- (OAuth, scopes read:vat write:vat) and makes the declaration themselves:
-- Books is the software, not an agent filing on their behalf.
--
-- Released account by account (app_config hmrc_vat_allowlist, like
-- tinytax_allowlist), HPM first. Service-role only, like the rest of books_*.

-- One HMRC connection per set of books. The access and refresh tokens are one
-- AES-256-GCM blob sealed by the app with BOOKS_SECRETS_KEY (ledger id as
-- associated data, src/lib/books/secrets.ts): the database never sees them
-- in the clear. HMRC refresh tokens are single use, so every refresh writes a
-- new blob; updated_at guards against two refreshes racing.
create table if not exists public.books_hmrc_connections (
  ledger_id uuid primary key references public.books_ledgers (id) on delete cascade,
  -- Which HMRC: 'sandbox' (test-api) or 'live'. Tokens from one don't work on the other.
  environment text not null check (environment in ('sandbox', 'live')),
  -- The VAT number the books were set to when connected (9 digits).
  vrn text not null check (vrn ~ '^[0-9]{9}$'),
  tokens text not null,
  scope text,
  access_expires_at timestamptz not null,
  -- HMRC refresh tokens last 18 months; after that the owner connects again.
  refresh_expires_at timestamptz not null,
  -- Set when HMRC refused the refresh token: the owner must connect again.
  needs_reconnect boolean not null default false,
  connected_by uuid references auth.users (id) on delete set null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.books_hmrc_connections.tokens is
  'Encrypted (app-side AES-256-GCM, BOOKS_SECRETS_KEY, ledger id as AAD) JSON {access, refresh} of HMRC OAuth tokens.';

-- Every VAT return sent to HMRC, with HMRC's receipt.
create table if not exists public.books_vat_submissions (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null references public.books_ledgers (id) on delete restrict,
  environment text not null check (environment in ('sandbox', 'live')),
  vrn text not null,
  period_key text not null,
  period_start date not null,
  period_end date not null,
  due date,
  -- sending: posted, no answer yet. accepted: HMRC gave a receipt.
  -- rejected: HMRC said no (error says why). unknown: no clear answer (timeout or 5xx),
  -- so it may or may not have arrived: check the obligation before sending again.
  status text not null default 'sending' check (status in ('sending', 'accepted', 'rejected', 'unknown')),
  -- The JSON body sent (the nine boxes, periodKey, finalised).
  body jsonb not null,
  -- processingDate, formBundleNumber, paymentIndicator, chargeRefNumber,
  -- and the Receipt-ID / Receipt-Timestamp / X-CorrelationId headers.
  receipt jsonb,
  error text,
  error_code text,
  -- When the owner ticked the declaration.
  declared_at timestamptz not null,
  submitted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists books_vat_submissions_ledger_idx
  on public.books_vat_submissions (ledger_id, period_end desc, created_at desc);
-- One return in flight or accepted per period; a rejected or unknown one can be sent again
-- (HMRC answers DUPLICATE_SUBMISSION if an unknown one did arrive).
create unique index if not exists books_vat_submissions_live_uidx
  on public.books_vat_submissions (ledger_id, environment, vrn, period_key)
  where status in ('sending', 'accepted');

alter table public.books_hmrc_connections enable row level security;
alter table public.books_vat_submissions enable row level security;
revoke all on public.books_hmrc_connections from public, anon, authenticated;
revoke all on public.books_vat_submissions from public, anon, authenticated;
grant all on public.books_hmrc_connections to service_role;
grant all on public.books_vat_submissions to service_role;

-- Released to HPM first. Missing or unreadable = nobody.
insert into public.app_config (key, value)
values ('hmrc_vat_allowlist', '["tom@hampshirepaddockmanagement.com"]'::jsonb)
on conflict (key) do nothing;
