-- Money: top-ups paid through Dodo, and the ledger of every change to a balance.
--
-- A balance (accounts.balance_micros) changes only through the functions below, each one transaction that adds a
-- ledger entry and changes the balance together. Every entry names the event that made it (`ref`, unique), so an
-- event delivered twice (a webhook retried, a meter run twice) changes nothing the second time. As with the other
-- tables, only rendr's servers reach these, with Supabase's secret key: anon and authenticated get no grants, and row
-- level security is on with no policies.
--
-- To give someone credit by hand (comping a customer, or funding your own account for testing), in the SQL editor:
--   select public.add_balance_entry('<user id>', 10000000, 'adjustment', 'adjustment:<why>:<date>', now());

create table public.top_ups (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- What it adds to the balance: the amount chosen, before tax, in millionths of a US dollar.
  amount_micros bigint not null check (amount_micros > 0),
  -- 'mismatch': a payment came for it that didn't match it (currency, amount or checkout), so nothing was added.
  status text not null default 'pending' check (status in ('pending', 'paid', 'mismatch')),
  checkout_session_id text unique,
  payment_id text unique,
  -- What the person paid, tax included, in cents.
  paid_total_cents integer,
  -- What refunds and disputes have taken back so far; never more than amount_micros.
  taken_back_micros bigint not null default 0 check (taken_back_micros >= 0 and taken_back_micros <= amount_micros),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index top_ups_user_id on public.top_ups (user_id, created_at desc);

create table public.balance_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Added (positive) or taken (negative), in millionths of a US dollar.
  amount_micros bigint not null,
  kind text not null check (kind in ('top-up', 'refund', 'dispute', 'dispute-restore', 'usage', 'adjustment')),
  -- What made it, like 'payment:pay_123', 'refund:ref_1', 'dispute:dsp_1' or 'usage:<launch id>:<until, ms>'.
  ref text not null unique,
  top_up_id uuid references public.top_ups (id),
  created_at timestamptz not null default now()
);

create index balance_entries_user_id on public.balance_entries (user_id, created_at desc);

-- Marks a pending top-up paid and adds it to the balance. 'already' when it isn't pending any more.
create function public.credit_top_up(p_top_up_id uuid, p_payment_id text, p_paid_total_cents integer, p_at timestamptz)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.top_ups%rowtype;
begin
  select * into t from public.top_ups where id = p_top_up_id for update;
  if not found then return 'missing'; end if;
  if t.status <> 'pending' then return 'already'; end if;
  update public.top_ups set status = 'paid', payment_id = p_payment_id, paid_total_cents = p_paid_total_cents, paid_at = p_at
    where id = p_top_up_id;
  insert into public.balance_entries (user_id, amount_micros, kind, ref, top_up_id, created_at)
    values (t.user_id, t.amount_micros, 'top-up', 'payment:' || p_payment_id, t.id, p_at);
  update public.accounts set balance_micros = balance_micros + t.amount_micros where user_id = t.user_id;
  -- Fails the whole step, so the webhook answers 500 and the payment is delivered again.
  if not found then raise exception 'rendr: no account % for top-up %', t.user_id, p_top_up_id; end if;
  return 'credited';
end;
$$;

-- Takes up to p_amount_micros of a paid top-up back off the balance (a refund or a dispute), never more than is left
-- of it. 'duplicate' when p_ref was applied before; 'unpaid' when the top-up never added anything (still pending, or a
-- payment that didn't match it), so there's nothing to take back.
create function public.take_back(p_top_up_id uuid, p_amount_micros bigint, p_kind text, p_ref text, p_at timestamptz)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.top_ups%rowtype;
  amount bigint;
begin
  if p_kind not in ('refund', 'dispute') then raise exception 'rendr: take_back is for refunds and disputes, not %', p_kind; end if;
  select * into t from public.top_ups where id = p_top_up_id for update;
  if not found then return 'missing'; end if;
  if t.status <> 'paid' then return 'unpaid'; end if;
  if exists (select 1 from public.balance_entries where ref = p_ref) then return 'duplicate'; end if;
  amount := greatest(0, least(p_amount_micros, t.amount_micros - t.taken_back_micros));
  update public.top_ups set taken_back_micros = taken_back_micros + amount where id = t.id;
  insert into public.balance_entries (user_id, amount_micros, kind, ref, top_up_id, created_at)
    values (t.user_id, -amount, p_kind, p_ref, t.id, p_at);
  update public.accounts set balance_micros = balance_micros - amount where user_id = t.user_id;
  if not found then raise exception 'rendr: no account % for top-up %', t.user_id, p_top_up_id; end if;
  return 'added';
end;
$$;

-- Gives back what the entry p_take_ref took (a dispute won or withdrawn). 'missing' when nothing was taken.
create function public.restore_take_back(p_top_up_id uuid, p_take_ref text, p_ref text, p_at timestamptz)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.top_ups%rowtype;
  taken bigint;
begin
  select * into t from public.top_ups where id = p_top_up_id for update;
  if not found then return 'missing'; end if;
  select -amount_micros into taken from public.balance_entries where ref = p_take_ref and top_up_id = p_top_up_id;
  if not found then return 'missing'; end if;
  if exists (select 1 from public.balance_entries where ref = p_ref) then return 'duplicate'; end if;
  update public.top_ups set taken_back_micros = taken_back_micros - taken where id = t.id;
  insert into public.balance_entries (user_id, amount_micros, kind, ref, top_up_id, created_at)
    values (t.user_id, taken, 'dispute-restore', p_ref, t.id, p_at);
  update public.accounts set balance_micros = balance_micros + taken where user_id = t.user_id;
  if not found then raise exception 'rendr: no account % for top-up %', t.user_id, p_top_up_id; end if;
  return 'added';
end;
$$;

-- Adds an entry not tied to a top-up, like credit given by hand. 'duplicate' when p_ref was applied before.
create function public.add_balance_entry(p_user_id uuid, p_amount_micros bigint, p_kind text, p_ref text, p_at timestamptz)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_kind <> 'adjustment' then raise exception 'rendr: add_balance_entry is for adjustments, not %', p_kind; end if;
  begin
    insert into public.balance_entries (user_id, amount_micros, kind, ref, created_at)
      values (p_user_id, p_amount_micros, p_kind, p_ref, p_at);
  exception when unique_violation then
    return 'duplicate';
  end;
  update public.accounts set balance_micros = balance_micros + p_amount_micros where user_id = p_user_id;
  if not found then raise exception 'rendr: no account %', p_user_id; end if;
  return 'added';
end;
$$;

alter table public.top_ups enable row level security;
alter table public.balance_entries enable row level security;

revoke all on table public.top_ups, public.balance_entries from anon, authenticated;
grant select, insert, update, delete on table public.top_ups, public.balance_entries to service_role;

-- Functions in public are callable by everyone unless revoked: only rendr's servers (the secret key) may call these.
revoke all on function public.credit_top_up(uuid, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.take_back(uuid, bigint, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.restore_take_back(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.add_balance_entry(uuid, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.credit_top_up(uuid, text, integer, timestamptz) to service_role;
grant execute on function public.take_back(uuid, bigint, text, text, timestamptz) to service_role;
grant execute on function public.restore_take_back(uuid, text, text, timestamptz) to service_role;
grant execute on function public.add_balance_entry(uuid, bigint, text, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
