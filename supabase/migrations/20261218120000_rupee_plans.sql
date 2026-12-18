-- Customers in India pay for plans in rupees (amounts in paise), everyone else in US dollars (cents). A checkout fixes
-- the currency; its subscription's renewals and upgrades are paid in it. plan_price must match PRICES in
-- packages/core/src/account/subscriptions.ts. Rupee plans give fewer credits a month (docs/india-pricing.md); the GPUs
-- and machines at once are the plan's own, whatever it's paid in.
alter table public.subscription_checkouts add column currency text not null default 'USD' check (currency in ('USD','INR'));
alter table public.subscriptions add column currency text not null default 'USD' check (currency in ('USD','INR'));

-- A plan's monthly price before tax and its credits in millionths, or nulls for an unknown plan or currency.
create function public.plan_price(p_plan text, p_currency text, out price integer, out credits bigint)
language sql immutable set search_path = '' as $$
  select
    case p_currency
      when 'USD' then case p_plan when 'creator' then 1900 when 'pro' then 4900 when 'studio' then 11900 end
      when 'INR' then case p_plan when 'creator' then 84900 when 'pro' then 209900 when 'studio' then 499900 end
    end,
    case p_currency
      when 'USD' then case p_plan when 'creator' then 400000000 when 'pro' then 1200000000 when 'studio' then 3000000000 end
      when 'INR' then case p_plan when 'creator' then 300000000 when 'pro' then 800000000 when 'studio' then 2000000000 end
    end
$$;

-- The website before this release calls it without a currency: dollars.
drop function public.save_subscription_checkout(uuid, text, text, text);
create function public.save_subscription_checkout(p_user uuid, p_session text, p_plan text, p_url text, p_currency text default 'USD')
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
    if pending.plan = p_plan and pending.currency = p_currency then return pending.url; end if;
    return null;
  end if;
  insert into public.subscription_checkouts(session_id,user_id,plan,url,currency) values(p_session,p_user,p_plan,p_url,p_currency);
  return p_url;
end;
$$;

create or replace function public.apply_subscription_payment(p jsonb)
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
  cur text := coalesce(p->>'currency','USD');
  price integer;
  amount bigint;
  old_price integer;
  old_allowance bigint;
  carry bigint := 0;
  upgrading boolean := (p->>'isUpgrade')::boolean;
begin
  select pp.price,pp.credits into price,amount from public.plan_price(plan_id,cur) pp;
  if exists(select from public.subscription_payments where payment_id=pid) then return 'duplicate'; end if;
  select user_id into uid from public.subscription_checkouts where subscription_id=sid;
  if uid is null then
    select user_id into uid from public.subscription_checkouts where session_id=p->>'session' and plan=plan_id and subscription_id is null;
  end if;
  if uid is null then return 'unknown'; end if;
  perform 1 from public.accounts where user_id=uid for update;
  if exists(select from public.subscription_payments where payment_id=pid) then return 'duplicate'; end if;
  -- A subscription is paid in the currency of its checkout, renewals and upgrades included.
  if not exists(select from public.subscription_checkouts where user_id=uid and currency=cur
      and (subscription_id=sid or (session_id=p->>'session' and subscription_id is null))) then return 'mismatch'; end if;
  if price is null or cents is null or end_at <= start_at or end_at > start_at + interval '32 days' or start_at > now()+interval '5 minutes' then return 'mismatch'; end if;
  if end_at <= now() then return 'stale'; end if;
  select * into sub from public.subscriptions where user_id=uid;
  if found then
    if sub.ends_at > end_at or sub.starts_at > start_at then return 'stale'; end if;
    if sub.subscription_id <> sid and exists(select from public.subscription_checkouts where subscription_id=sid) then return 'stale'; end if;
    if sub.subscription_id <> sid and (sub.ends_at > now() or sub.status not in ('expired','cancelled','failed')) then return 'conflict'; end if;
    if sub.subscription_id = sid and sub.customer_id <> p->>'customerId' then return 'mismatch'; end if;
    -- Migrations precede the website rollout. Older servers identify an upgrade
    -- by its unchanged end date and different tier. Never infer it for explicit false.
    if coalesce(upgrading, sub.ends_at=end_at and sub.plan<>plan_id) then
      -- Dodo can restart the billing month at the time of a difference_immediately
      -- change. Keep the original ledger start for refunds and usage, but adopt
      -- the verified service end for access, reservations and the next renewal.
      if sub.subscription_id <> sid or start_at >= sub.ends_at then return 'mismatch'; end if;
      if sub.currency <> cur then return 'mismatch'; end if;
      select pp.price,pp.credits into old_price,old_allowance from public.plan_price(sub.plan,sub.currency) pp;
      if price <= old_price or cents <> price-old_price then return 'mismatch'; end if;
      amount := amount-old_allowance;
      carry := sub.net_credits;
      start_at := sub.starts_at;
    elsif sub.ends_at = end_at then
      if sub.plan<>plan_id or cents<>price then return 'mismatch'; end if;
      return 'duplicate';
    elsif start_at < sub.ends_at - interval '5 minutes' then return 'mismatch';
    elsif cents <> price then return 'mismatch';
    else
      -- Cap the old interval at the new start even for a small timestamp overlap.
      insert into public.subscription_periods(user_id,starts_at,ends_at,remaining)
        values(uid,sub.starts_at,least(sub.ends_at,start_at),sub.remaining);
    end if;
  elsif upgrading or cents <> price then return 'mismatch'; end if;
  update public.subscription_checkouts set subscription_id=sid
    where session_id=p->>'session' and user_id=uid and subscription_id is null and plan=plan_id
    and not exists(select from public.subscription_checkouts where subscription_id=sid);
  if not exists(select from public.subscription_checkouts where subscription_id=sid and user_id=uid) then return 'mismatch'; end if;
  insert into public.subscription_payments(payment_id,user_id,subscription_id,starts_at,amount_cents,grant_micros)
    values(pid,uid,sid,start_at,(p->>'totalCents')::bigint,amount);
  insert into public.subscriptions(user_id,subscription_id,customer_id,plan,currency,status,cancelling,starts_at,ends_at,net_credits)
    values(uid,sid,p->>'customerId',plan_id,cur,'active',(p->>'cancelling')::boolean,start_at,end_at,carry+amount)
    on conflict(user_id) do update set subscription_id=sid,customer_id=excluded.customer_id,plan=plan_id,currency=cur,status='active',
      upgrade_pending_until=null,cancelling=excluded.cancelling,starts_at=start_at,ends_at=end_at,net_credits=excluded.net_credits;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at) values('paid:'||pid,uid,'grant',amount,start_at);
  return 'credited';
end;
$$;

revoke execute on function public.plan_price, public.save_subscription_checkout from public, anon, authenticated;
grant execute on function public.plan_price, public.save_subscription_checkout to service_role;
