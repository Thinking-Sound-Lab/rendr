-- Audio costs every customer: monthly credits on a plan, and prepaid dollars without one. Until now an account with
-- prepaid dollars and no plan generated audio for free.
--
-- A prepaid debit works as a plan's does: the charge and its unfinished attempt (pending_audio) commit together, then
-- exactly one of complete_audio and refund_audio settles it. It's recorded in balance_entries, since it's dollars.
alter table public.balance_entries drop constraint balance_entries_kind_check;
alter table public.balance_entries add constraint balance_entries_kind_check
  check (kind in ('top-up', 'refund', 'dispute', 'dispute-restore', 'usage', 'adjustment', 'audio', 'audio-refund'));

-- p_micros is the clip's price in prepaid dollars, set by the server like a machine's hourly price. The server running
-- while this migration is applied doesn't send it, and still gets 'prepaid' (no charge) until it's replaced.
drop function public.charge_audio(uuid,integer,text,text);
create function public.charge_audio(p_user uuid,p_credits integer,p_ref text,p_digest text,p_micros bigint default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  a public.accounts%rowtype;
  s public.subscriptions%rowtype;
  amount bigint := p_credits::bigint*1000000;
begin
  select * into a from public.accounts where user_id=p_user for update;
  if not found or amount<=0 or p_micros<=0 then return 'balance'; end if;
  select * into s from public.subscriptions where user_id=p_user;
  if not found or (s.ends_at<=now() and s.status in ('cancelled','expired','failed')) then
    if p_micros is null then
      if a.balance_micros>0 then return 'prepaid'; end if;
      return 'balance';
    end if;
    if exists(select from public.balance_entries where ref='audio:'||p_ref) then return 'duplicate'; end if;
    if a.balance_micros<p_micros then return 'balance'; end if;
    update public.accounts set balance_micros=balance_micros-p_micros where user_id=p_user;
    insert into public.balance_entries(user_id,amount_micros,kind,ref) values(p_user,-p_micros,'audio','audio:'||p_ref);
    insert into public.pending_audio(ref,user_id,digest) values(p_ref,p_user,p_digest);
    return 'charged';
  end if;
  if exists(select from public.credit_entries where ref='audio:'||p_ref) then return 'duplicate'; end if;
  if s.ends_at<=now() or s.remaining<amount then return 'balance'; end if;
  update public.subscriptions set net_credits=net_credits-amount where user_id=p_user;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at) values('audio:'||p_ref,p_user,'audio',-amount,s.starts_at);
  insert into public.pending_audio(ref,user_id,digest) values(p_ref,p_user,p_digest);
  return 'charged';
end;
$$;

create or replace function public.complete_audio(p_user uuid,p_ref text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.accounts where user_id=p_user for update;
  delete from public.pending_audio where ref=p_ref and user_id=p_user;
  if found then return true; end if;
  return (exists(select from public.credit_entries where user_id=p_user and ref='audio:'||p_ref)
      and not exists(select from public.credit_entries where user_id=p_user and ref='audio-refund:'||p_ref))
    or (exists(select from public.balance_entries where user_id=p_user and ref='audio:'||p_ref)
      and not exists(select from public.balance_entries where user_id=p_user and ref='audio-refund:'||p_ref));
end;
$$;

-- As 20261216110000_upgrade_billing_period.sql left it, plus prepaid dollars.
create or replace function public.refund_audio(p_user uuid,p_ref text)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  debit public.credit_entries%rowtype;
  taken bigint;
begin
  perform 1 from public.accounts where user_id=p_user for update;
  -- At most one replica can claim the attempt. A completed clip cannot be refunded.
  delete from public.pending_audio where ref=p_ref and user_id=p_user;
  if not found then return; end if;
  -- Dollars go back to the prepaid balance, even when the customer chose a plan in the meantime.
  select -amount_micros into taken from public.balance_entries where ref='audio:'||p_ref and user_id=p_user;
  if found then
    insert into public.balance_entries(user_id,amount_micros,kind,ref) values(p_user,taken,'audio-refund','audio-refund:'||p_ref);
    update public.accounts set balance_micros=balance_micros+taken where user_id=p_user;
    return;
  end if;
  select * into strict debit from public.credit_entries where ref='audio:'||p_ref and user_id=p_user;
  insert into public.credit_entries(ref,user_id,kind,amount,starts_at)
    values('audio-refund:'||p_ref,p_user,'audio-refund',-debit.amount,debit.starts_at) on conflict do nothing;
  if found then
    update public.subscriptions set net_credits=net_credits-debit.amount where user_id=p_user and starts_at=debit.starts_at;
  end if;
end;
$$;

-- Dropping charge_audio dropped its grants too. Only rendr's servers (the secret key) may call it.
revoke all on function public.charge_audio(uuid,integer,text,text,bigint) from public, anon, authenticated;
grant execute on function public.charge_audio(uuid,integer,text,text,bigint) to service_role;

notify pgrst, 'reload schema';
