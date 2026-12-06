-- rendr's accounts: each person's balance, the sign-ins the rendr command starts, and the keys it gets.
--
-- Only rendr's server reads and writes these tables, with Supabase's secret key (apps/site/lib/accounts.ts).
-- The browser never does: anon and authenticated get no grants at all, and row level security is on with no
-- policies, so even a grant added by mistake would let nothing through.

create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  -- Millionths of a US dollar, so charges by the second add up exactly. $10.00 is 10000000.
  balance_micros bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.device_logins (
  -- SHA-256 of the device code; only the waiting rendr command has the code itself.
  code_hash text primary key,
  -- What the person sees and approves, like BCDF-GHJK.
  user_code text not null unique,
  -- What asked to sign in, like "rendr on studio-mac", as the command said.
  client text not null,
  -- The internet address it was started from, as Vercel saw it: one click approves only from there, and an
  -- address may start only so many sign-ins at a time.
  requested_from text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'used')),
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_polled_at timestamptz
);

create index device_logins_expires_at on public.device_logins (expires_at);
create index device_logins_requested_from on public.device_logins (requested_from, created_at);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- SHA-256 of the key; the key itself is shown once, to the command that signed in.
  key_hash text not null unique,
  name text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index api_keys_user_id on public.api_keys (user_id) where revoked_at is null;

alter table public.accounts enable row level security;
alter table public.device_logins enable row level security;
alter table public.api_keys enable row level security;

revoke all on table public.accounts, public.device_logins, public.api_keys from anon, authenticated;
grant select, insert, update, delete on table public.accounts, public.device_logins, public.api_keys to service_role;
