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
  price integer := case plan_id when 'creator' then 1900 when 'pro' then 4900 when 'studio' then 11900 end;
  amount bigint := case plan_id when 'creator' then 400000000 when 'pro' then 1200000000 when 'studio' then 3000000000 end;
  old_price integer;
  old_allowance bigint;
  carry bigint := 0;
  upgrading boolean := (p->>'isUpgrade')::boolean;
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
    -- Migrations precede the website rollout. Older servers identify an upgrade
    -- by its unchanged end date and different tier. Never infer it for explicit false.
    if coalesce(upgrading, sub.ends_at=end_at and sub.plan<>plan_id) then
      -- Dodo can restart the billing month at the time of a difference_immediately
      -- change. Keep the original ledger start for refunds and usage, but adopt
      -- the verified service end for access, reservations and the next renewal.
      if sub.subscription_id <> sid or start_at >= sub.ends_at then return 'mismatch'; end if;
      old_price := case sub.plan when 'creator' then 1900 when 'pro' then 4900 else 11900 end;
      old_allowance := case sub.plan when 'creator' then 400000000 when 'pro' then 1200000000 else 3000000000 end;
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
  insert into public.subscriptions(user_id,subscription_id,customer_id,plan,status,cancelling,starts_at,ends_at,net_credits)
    values(uid,sid,p->>'customerId',plan_id,'active',(p->>'cancelling')::boolean,start_at,end_at,carry+amount)
    on conflict(user_id) do update set subscription_id=sid,customer_id=excluded.customer_id,plan=plan_id,status='active',
      upgrade_pending_until=null,cancelling=excluded.cancelling,starts_at=start_at,ends_at=end_at,net_credits=excluded.net_credits;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at) values('paid:'||pid,uid,'grant',amount,start_at);
  return 'credited';
end;
$$;

-- A delayed upgrade may extend the most recent period after its original end.
-- Record reversals against that same ledger even during the gap. This never
-- changes access dates or applies a reversal to a subsequent renewal.
create or replace function public.reverse_subscription_payment(p_payment text,p_kind text,p_event text,p_cents bigint)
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
    and starts_at=pay.starts_at;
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

create or replace function public.refund_audio(p_user uuid,p_ref text)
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
    update public.subscriptions set net_credits=net_credits-debit.amount where user_id=p_user and starts_at=debit.starts_at;
  end if;
end;
$$;
