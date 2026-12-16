-- Monthly credits use millionths of a credit, separate from prepaid US dollars.
-- The account row serializes checkouts, grants, worker starts and both kinds of usage.
create table public.subscription_checkouts (
  session_id text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  plan text not null check (plan in ('creator','pro','studio')),
  url text not null,
  created_at timestamptz not null default now(),
  subscription_id text unique
);
create index subscription_sessions on public.subscription_checkouts(user_id, created_at desc);

create table public.subscriptions (
  user_id uuid primary key references public.accounts(user_id) on delete cascade,
  subscription_id text unique not null,
  customer_id text not null,
  plan text not null check (plan in ('creator','pro','studio')),
  status text not null,
  cancelling boolean not null default false,
  upgrade_pending_until timestamptz,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  -- Keep the full reversal even when some of the grant was already spent. Returning
  -- a failed audio debit then undoes only that usage. Only remaining is spendable.
  net_credits bigint not null,
  remaining bigint generated always as (greatest(0::bigint,net_credits)) stored
);

create table public.subscription_payments (
  payment_id text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  subscription_id text not null,
  starts_at timestamptz not null,
  amount_cents bigint not null check (amount_cents > 0),
  grant_micros bigint not null check (grant_micros > 0),
  refunded_cents bigint not null default 0,
  dispute_id text
);

-- A renewal can arrive before the meter learns when a machine stopped. Keep
-- the old allowance solely for late GPU charges, never for new reservations.
create table public.subscription_periods (
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  remaining bigint not null check (remaining >= 0),
  primary key (user_id,starts_at)
);
alter table public.subscription_periods enable row level security;
revoke all on public.subscription_periods from public, anon, authenticated;
grant select,insert,update on public.subscription_periods to service_role;

create table public.credit_entries (
  ref text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  kind text not null,
  amount bigint not null,
  starts_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index credit_history on public.credit_entries(user_id, created_at desc);
alter table public.subscription_checkouts enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.credit_entries enable row level security;
revoke all on public.subscription_checkouts, public.subscriptions, public.subscription_payments, public.credit_entries from public, anon, authenticated;
grant select, insert, update on public.subscription_checkouts, public.subscriptions, public.subscription_payments to service_role;
grant select, insert on public.credit_entries to service_role;

-- Only return a checkout URL once it is durably bound to the signed-in account.
-- If two requests race, hand out just one provider session.
create function public.save_subscription_checkout(p_user uuid, p_session text, p_plan text, p_url text)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  pending public.subscription_checkouts%rowtype;
begin
  perform 1 from public.accounts where user_id=p_user for update;
  if not found or exists(select from public.subscriptions where user_id=p_user and
      (ends_at > now() or status not in ('expired','cancelled','failed'))) then return null; end if;
  select * into pending from public.subscription_checkouts where user_id=p_user
    and subscription_id is null and created_at > now()-interval '15 minutes' order by created_at desc limit 1;
  if found then
    if pending.plan = p_plan then return pending.url; end if;
    return null;
  end if;
  insert into public.subscription_checkouts(session_id,user_id,plan,url) values(p_session,p_user,p_plan,p_url);
  return p_url;
end;
$$;

-- Serialize charge attempts across tabs and site instances. A confirmed
-- payment clears the lease. A failed or interrupted attempt expires by itself.
create function public.reserve_subscription_upgrade(p_subscription text, p_plan text, p_ends timestamptz)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.subscriptions set upgrade_pending_until=now()+interval '15 minutes'
    where subscription_id=p_subscription and plan=p_plan and status='active' and not cancelling
      and date_trunc('milliseconds',ends_at)=p_ends and ends_at>now()
      and (upgrade_pending_until is null or upgrade_pending_until<=now());
  return found;
end;
$$;

-- Grant exactly once, only for a paid period. An immediate, full-price difference
-- upgrade adds the difference in credits and preserves consumption and the reset date.
create function public.apply_subscription_payment(p jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid;
  sub public.subscriptions%rowtype;
  sid text := p->>'subscriptionId';
  pid text := p->>'paymentId';
  plan_id text := p->>'plan';
  start_at timestamptz := (p->>'starts')::timestamptz;
  end_at timestamptz := (p->>'ends')::timestamptz;
  cents integer := (p->>'netCents')::integer;
  price integer := case plan_id when 'creator' then 1900 when 'pro' then 4900 when 'studio' then 11900 end;
  amount bigint := case plan_id when 'creator' then 400000000 when 'pro' then 1200000000 when 'studio' then 3000000000 end;
  old_price integer;
  old_allowance bigint;
  carry bigint := 0;
begin
  if exists(select from public.subscription_payments where payment_id=pid) then return 'duplicate'; end if;
  select user_id into uid from public.subscription_checkouts where subscription_id=sid;
  if uid is null then
    select user_id into uid from public.subscription_checkouts where session_id=p->>'session' and plan=plan_id and subscription_id is null;
  end if;
  if uid is null then return 'unknown'; end if;
  perform 1 from public.accounts where user_id=uid for update;
  if exists(select from public.subscription_payments where payment_id=pid) then return 'duplicate'; end if;
  if price is null or cents is null or end_at <= start_at or end_at > start_at + interval '32 days' or start_at > now()+interval '5 minutes' then return 'mismatch'; end if;
  if end_at <= now() then return 'stale'; end if;
  select * into sub from public.subscriptions where user_id=uid;
  if found then
    if sub.ends_at > end_at or sub.starts_at > start_at then return 'stale'; end if;
    if sub.subscription_id <> sid and exists(select from public.subscription_checkouts where subscription_id=sid) then return 'stale'; end if;
    if sub.subscription_id <> sid and (sub.ends_at > now() or sub.status not in ('expired','cancelled','failed')) then return 'conflict'; end if;
    if sub.subscription_id = sid and sub.customer_id <> p->>'customerId' then return 'mismatch'; end if;
    if sub.ends_at = end_at then
      if sub.plan=plan_id then
        if cents<>price then return 'mismatch'; end if;
        return 'duplicate';
      end if;
      old_price := case sub.plan when 'creator' then 1900 when 'pro' then 4900 else 11900 end;
      old_allowance := case sub.plan when 'creator' then 400000000 when 'pro' then 1200000000 else 3000000000 end;
      if price <= old_price or cents <> price-old_price then return 'mismatch'; end if;
      amount := amount-old_allowance;
      carry := sub.net_credits;
      start_at := sub.starts_at;
    elsif start_at < sub.ends_at - interval '5 minutes' then return 'mismatch';
    elsif cents <> price then return 'mismatch';
    else
      -- Cap the old interval at the new start even for a small timestamp overlap.
      insert into public.subscription_periods(user_id,starts_at,ends_at,remaining)
        values(uid,sub.starts_at,least(sub.ends_at,start_at),sub.remaining);
    end if;
  elsif cents <> price then return 'mismatch'; end if;
  update public.subscription_checkouts set subscription_id=sid
    where session_id=p->>'session' and user_id=uid and subscription_id is null and plan=plan_id
    and not exists(select from public.subscription_checkouts where subscription_id=sid);
  if not exists(select from public.subscription_checkouts where subscription_id=sid and user_id=uid) then return 'mismatch'; end if;
  insert into public.subscription_payments(payment_id,user_id,subscription_id,starts_at,amount_cents,grant_micros)
    values(pid,uid,sid,start_at,(p->>'totalCents')::bigint,amount);
  insert into public.subscriptions(user_id,subscription_id,customer_id,plan,status,cancelling,starts_at,ends_at,net_credits)
    values(uid,sid,p->>'customerId',plan_id,'active',(p->>'cancelling')::boolean,start_at,end_at,carry+amount)
    on conflict(user_id) do update set subscription_id=sid,customer_id=excluded.customer_id,plan=plan_id,status='active',
      upgrade_pending_until=null,cancelling=excluded.cancelling,starts_at=start_at,ends_at=end_at,net_credits=excluded.net_credits;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at) values('paid:'||pid,uid,'grant',amount,start_at);
  return 'credited';
end;
$$;

-- Reverse the payment's own grant. While disputed it is already withheld in full.
-- A win restores only the portion that has not since been refunded.
create function public.reverse_subscription_payment(p_payment text,p_kind text,p_event text,p_cents bigint)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  pay public.subscription_payments%rowtype;
  sub public.subscriptions%rowtype;
  event_ref text := p_kind||':'||p_event;
  delta bigint := 0;
  before_refund bigint;
begin
  select * into pay from public.subscription_payments where payment_id=p_payment for update;
  if not found then return 'unknown'; end if;
  perform 1 from public.accounts where user_id=pay.user_id for update;
  if exists(select from public.credit_entries where ref=event_ref) then return 'duplicate'; end if;
  select * into sub from public.subscriptions where user_id=pay.user_id and subscription_id=pay.subscription_id
    and starts_at=pay.starts_at and ends_at>now();
  if found then
    before_refund := round(pay.grant_micros::numeric*pay.refunded_cents/pay.amount_cents);
    if p_kind='refunded' then
      if p_cents is not null and p_cents <= 0 then return 'mismatch'; end if;
      pay.refunded_cents := least(pay.amount_cents,pay.refunded_cents+coalesce(p_cents,pay.amount_cents));
      delta := before_refund - round(pay.grant_micros::numeric*pay.refunded_cents/pay.amount_cents);
      if pay.dispute_id is not null then delta := 0; end if;
    elsif p_kind='dispute-taken' then
      if pay.dispute_id is null and not exists(select from public.credit_entries where ref='dispute-restored:'||p_event) then
        delta := before_refund-pay.grant_micros;
        pay.dispute_id := p_event;
      end if;
    elsif p_kind='dispute-restored' then
      if pay.dispute_id=p_event then
        delta := pay.grant_micros-before_refund;
        pay.dispute_id := null;
      end if;
    else return 'mismatch'; end if;
    update public.subscriptions set net_credits=net_credits+delta where user_id=pay.user_id;
    update public.subscription_payments set refunded_cents=pay.refunded_cents,dispute_id=pay.dispute_id where payment_id=p_payment;
  end if;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at) values(event_ref,pay.user_id,p_kind,delta,pay.starts_at);
  return 'applied';
end;
$$;

-- A debit and its unfinished attempt commit together. The server removes this
-- row after publishing the clip, or atomically with a refund on failure.
create table public.pending_audio (
  ref text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  digest text not null check (digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create index pending_audio_age on public.pending_audio(created_at);
alter table public.pending_audio enable row level security;
revoke all on public.pending_audio from public, anon, authenticated;
grant select,insert,delete on public.pending_audio to service_role;

create function public.charge_audio(p_user uuid,p_credits integer,p_ref text,p_digest text)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  a public.accounts%rowtype;
  s public.subscriptions%rowtype;
  amount bigint := p_credits::bigint*1000000;
begin
  select * into a from public.accounts where user_id=p_user for update;
  if not found or amount<=0 then return 'balance'; end if;
  select * into s from public.subscriptions where user_id=p_user;
  if not found or (s.ends_at<=now() and s.status in ('cancelled','expired','failed')) then
    if a.balance_micros>0 then return 'prepaid'; end if;
    return 'balance';
  end if;
  if exists(select from public.credit_entries where ref='audio:'||p_ref) then return 'duplicate'; end if;
  if s.ends_at<=now() or s.remaining<amount then return 'balance'; end if;
  update public.subscriptions set net_credits=net_credits-amount where user_id=p_user;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at) values('audio:'||p_ref,p_user,'audio',-amount,s.starts_at);
  insert into public.pending_audio(ref,user_id,digest) values(p_ref,p_user,p_digest);
  return 'charged';
end;
$$;

-- Publishing and recovery serialize on the same account as refund_audio.
-- After either one claims the pending row the ledger records the final outcome:
-- a confirmed debit is replayable, a refunded (or unknown) one is never served.
create function public.complete_audio(p_user uuid,p_ref text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.accounts where user_id=p_user for update;
  delete from public.pending_audio where ref=p_ref and user_id=p_user;
  if found then return true; end if;
  return exists(select from public.credit_entries where user_id=p_user and ref='audio:'||p_ref)
    and not exists(select from public.credit_entries where user_id=p_user and ref='audio-refund:'||p_ref);
end;
$$;

create function public.refund_audio(p_user uuid,p_ref text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  debit public.credit_entries%rowtype;
begin
  perform 1 from public.accounts where user_id=p_user for update;
  -- At most one replica can claim the attempt. A completed clip cannot be refunded.
  delete from public.pending_audio where ref=p_ref and user_id=p_user;
  if not found then return; end if;
  select * into strict debit from public.credit_entries where ref='audio:'||p_ref and user_id=p_user;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at)
    values('audio-refund:'||p_ref,p_user,'audio-refund',-debit.amount,debit.starts_at) on conflict do nothing;
  if found then
    update public.subscriptions set net_credits=net_credits-debit.amount where user_id=p_user and starts_at=debit.starts_at and ends_at>now();
  end if;
end;
$$;

-- Preserve the original dollar rate for machines already running. The subscription
-- rate lives on each machine, so a change of plan cannot silently change its rate.
alter table public.machines add column credits_per_hour integer;
alter function public.reserve_machine rename to reserve_prepaid_machine;
alter function public.charge_machine rename to charge_prepaid_machine;

create function public.reserve_machine(
  p_launch_id uuid, p_user_id uuid, p_kind text, p_job_id text, p_machine_type text,
  p_vcpus integer, p_micros_per_hour bigint, p_reserved_at timestamptz, p_min_balance bigint, p_max_vcpus integer
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  s public.subscriptions%rowtype;
  live integer;
  cpus integer;
  rate integer := case p_machine_type when 'g6.xlarge' then 60 when 'g5.xlarge' then 75
    when 'g6e.xlarge' then 140 when 'g7e.2xlarge' then 255 end;
begin
  perform 1 from public.accounts where user_id=p_user_id for update;
  if exists(select from public.machines where launch_id=p_launch_id) then return 'already'; end if;
  select * into s from public.subscriptions where user_id=p_user_id;
  if not found or (s.ends_at<=now() and s.status in ('cancelled','expired','failed')) then
    return public.reserve_prepaid_machine(p_launch_id,p_user_id,p_kind,p_job_id,p_machine_type,
      p_vcpus,p_micros_per_hour,p_reserved_at,p_min_balance,least(p_max_vcpus,16));
  end if;
  if s.ends_at<=now() or s.remaining<1000000 then return 'balance'; end if;
  if rate is null or (s.plan='creator' and p_machine_type<>'g6.xlarge')
    or (s.plan='pro' and p_machine_type not in ('g6.xlarge','g6e.xlarge')) then return 'plan'; end if;
  select count(*),coalesce(sum(vcpus),0) into live,cpus from public.machines where user_id=p_user_id and ended_at is null;
  if live >= (case s.plan when 'studio' then 4 when 'pro' then 2 else 1 end) then return 'plan'; end if;
  if cpus+p_vcpus>p_max_vcpus then return 'cap'; end if;
  insert into public.machines(launch_id,user_id,kind,job_id,machine_type,vcpus,micros_per_hour,reserved_at,credits_per_hour)
    values(p_launch_id,p_user_id,p_kind,p_job_id,p_machine_type,p_vcpus,p_micros_per_hour,p_reserved_at,rate);
  return 'reserved';
exception when unique_violation then return 'already';
end;
$$;

-- Only an explicit reservation can authorize a monthly credit rate. Refuse
-- an unrecorded subscriber machine here, without affecting legitimate prepaid
-- reservations that predate a delayed activation webhook.
alter function public.adopt_machine rename to adopt_prepaid_machine;
create function public.adopt_machine(
  p_launch_id uuid, p_instance_id text, p_user_id uuid, p_kind text, p_job_id text,
  p_machine_type text, p_vcpus integer, p_micros_per_hour bigint,
  p_launched_at timestamptz, p_seen_at timestamptz
) returns text language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.accounts where user_id=p_user_id for update;
  if exists(select from public.subscriptions where user_id=p_user_id
      and (ends_at>now() or status not in ('cancelled','expired','failed')))
    and not exists(select from public.machines where launch_id=p_launch_id or instance_id=p_instance_id)
    then return 'unfunded'; end if;
  return public.adopt_prepaid_machine(p_launch_id,p_instance_id,p_user_id,p_kind,p_job_id,
    p_machine_type,p_vcpus,p_micros_per_hour,p_launched_at,p_seen_at);
end;
$$;

-- The rate saved at reservation is authoritative even if a payment arrives late.
create function public.charge_machine(p_launch_id uuid,p_until timestamptz)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  m public.machines%rowtype;
  s public.subscriptions%rowtype;
  prior public.subscription_periods%rowtype;
  boundary timestamptz;
  upto timestamptz := least(now(),p_until);
  amount bigint;
begin
  select * into m from public.machines where launch_id=p_launch_id for update;
  if not found or m.metered_until is null then return null; end if;
  if m.credits_per_hour is null then return public.charge_prepaid_machine(p_launch_id,p_until); end if;
  perform 1 from public.accounts where user_id=m.user_id for update;
  select * into s from public.subscriptions where user_id=m.user_id;
  if not found then return 0; end if;
  upto := least(upto,s.ends_at);
  -- Charge only time the meter actually observed, split at paid period boundaries.
  -- The account lock serializes this with renewals and with all other machines.
  if m.metered_until<s.starts_at and upto>m.metered_until then
    for prior in select * from public.subscription_periods where user_id=m.user_id
        and ends_at>m.metered_until and starts_at<upto order by starts_at loop
      boundary := least(prior.ends_at,upto);
      amount := least(prior.remaining,round(extract(epoch from
        (boundary-greatest(m.metered_until,prior.starts_at)))*m.credits_per_hour*1000000/3600));
      if amount>0 then
        insert into public.credit_entries(ref,user_id,kind,amount,starts_at)
          values('gpu:'||p_launch_id||':'||extract(epoch from boundary),m.user_id,'gpu',-amount,prior.starts_at);
        update public.subscription_periods set remaining=remaining-amount
          where user_id=m.user_id and starts_at=prior.starts_at;
      end if;
    end loop;
  end if;
  if upto>m.metered_until then
    amount := least(s.remaining, greatest(0,round(extract(epoch from (upto-greatest(m.metered_until,s.starts_at)))*m.credits_per_hour*1000000/3600)));
    update public.machines set metered_until=upto where launch_id=p_launch_id;
    if amount>0 then
      insert into public.credit_entries(ref,user_id,kind,amount,starts_at)
        values('gpu:'||p_launch_id||':'||extract(epoch from upto),m.user_id,'gpu',-amount,s.starts_at);
      update public.subscriptions set net_credits=net_credits-amount where user_id=m.user_id;
      s.remaining := s.remaining-amount;
    end if;
  end if;
  if s.ends_at<=now() then return 0; end if;
  if (s.plan='creator' and m.machine_type<>'g6.xlarge') or (s.plan='pro' and m.machine_type not in ('g6.xlarge','g6e.xlarge')) then return 0; end if;
  return s.remaining;
end;
$$;

revoke execute on function public.save_subscription_checkout, public.apply_subscription_payment, public.reverse_subscription_payment,
  public.reserve_subscription_upgrade, public.charge_audio, public.complete_audio, public.refund_audio, public.adopt_machine, public.reserve_machine, public.charge_machine from public, anon, authenticated;
grant execute on function public.save_subscription_checkout, public.apply_subscription_payment, public.reverse_subscription_payment,
  public.reserve_subscription_upgrade, public.charge_audio, public.complete_audio, public.refund_audio, public.adopt_machine, public.reserve_machine, public.charge_machine to service_role;
