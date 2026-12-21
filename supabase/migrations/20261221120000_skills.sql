-- rendr's skills, bought once for $29 (US dollars only, before tax): every skill rendr makes, kept whatever plan the
-- account has later. A monthly plan includes them too, without buying (hasSkills in
-- packages/core/src/account/skills.ts). The price is SKILLS in that file: change both together.
--
-- A checkout is bound to its account before its page is handed out. Only Dodo's webhook records a purchase, and only
-- for a payment of that checkout at the price (apps/site/lib/skills.ts checks it with Dodo first). A refund of the whole
-- payment, or a dispute while it's open, takes the skills back.
create table public.skills_checkouts (
  session_id text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now(),
  payment_id text unique
);
create index skills_sessions on public.skills_checkouts(user_id, created_at desc);

create table public.skills_purchases (
  payment_id text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  session_id text not null unique references public.skills_checkouts(session_id),
  -- What the person paid, tax included, in cents.
  amount_cents bigint not null check (amount_cents > 0),
  paid_at timestamptz not null default now(),
  refunded_cents bigint not null default 0 check (refunded_cents >= 0),
  -- The dispute open against it, if any.
  dispute_id text
);
create index skills_owners on public.skills_purchases(user_id);

-- Each webhook event applied once: 'paid:<payment>', 'refunded:<refund>', 'dispute-taken:<dispute>' and so on.
create table public.skills_events (
  ref text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  payment_id text not null,
  created_at timestamptz not null default now()
);

alter table public.skills_checkouts enable row level security;
alter table public.skills_purchases enable row level security;
alter table public.skills_events enable row level security;
revoke all on public.skills_checkouts, public.skills_purchases, public.skills_events from public, anon, authenticated;
grant select, insert, update on public.skills_checkouts, public.skills_purchases to service_role;
grant select, insert on public.skills_events to service_role;

-- Hands out one checkout page per account at a time: one started in the last 15 minutes and not yet paid is handed
-- out again. Null for an account that owns the skills already, or none.
create function public.save_skills_checkout(p_user uuid, p_session text, p_url text)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  pending public.skills_checkouts%rowtype;
begin
  perform 1 from public.accounts where user_id = p_user for update;
  if not found or exists(select from public.skills_purchases where user_id = p_user
      and refunded_cents < amount_cents and dispute_id is null) then return null; end if;
  select * into pending from public.skills_checkouts where user_id = p_user
    and payment_id is null and created_at > now() - interval '15 minutes' order by created_at desc limit 1;
  if found then return pending.url; end if;
  insert into public.skills_checkouts(session_id, user_id, url) values(p_session, p_user, p_url);
  return p_url;
end;
$$;

-- Records a paid checkout once: 'credited', or 'twice' when the account owned the skills already (two checkouts
-- paid, which someone should refund). 'unknown': no checkout of rendr's. 'mismatch': not $29 in US dollars before
-- tax, or the checkout was paid by another payment; nothing is recorded.
create function public.apply_skills_payment(p jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  pid text := p->>'paymentId';
  checkout public.skills_checkouts%rowtype;
  owned boolean;
begin
  if pid is null then return 'mismatch'; end if;
  if exists(select from public.skills_purchases where payment_id = pid) then return 'duplicate'; end if;
  select * into checkout from public.skills_checkouts where session_id = p->>'session';
  if not found then return 'unknown'; end if;
  perform 1 from public.accounts where user_id = checkout.user_id for update;
  if exists(select from public.skills_purchases where payment_id = pid) then return 'duplicate'; end if;
  select * into checkout from public.skills_checkouts where session_id = checkout.session_id;
  if checkout.payment_id is not null then return 'mismatch'; end if;
  if p->>'currency' is distinct from 'USD' or (p->>'netCents')::bigint is distinct from 2900
      or (p->>'totalCents')::bigint < 2900 then return 'mismatch'; end if;
  owned := exists(select from public.skills_purchases where user_id = checkout.user_id
    and refunded_cents < amount_cents and dispute_id is null);
  update public.skills_checkouts set payment_id = pid where session_id = checkout.session_id;
  insert into public.skills_purchases(payment_id, user_id, session_id, amount_cents)
    values(pid, checkout.user_id, checkout.session_id, (p->>'totalCents')::bigint);
  insert into public.skills_events(ref, user_id, payment_id) values('paid:' || pid, checkout.user_id, pid);
  return case when owned then 'twice' else 'credited' end;
end;
$$;

-- A refund or dispute of a recorded purchase, once per event. Refunds add up to at most what was paid, and the skills
-- go back once they reach it. A dispute takes them back while it's open; one won or withdrawn gives them back, and one
-- settled before its opening arrives takes nothing. 'unknown' when the purchase isn't recorded.
create function public.reverse_skills_payment(p_payment text, p_kind text, p_event text, p_cents bigint)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  purchase public.skills_purchases%rowtype;
  event_ref text := p_kind || ':' || p_event;
begin
  select * into purchase from public.skills_purchases where payment_id = p_payment;
  if not found then return 'unknown'; end if;
  perform 1 from public.accounts where user_id = purchase.user_id for update;
  select * into purchase from public.skills_purchases where payment_id = p_payment;
  if exists(select from public.skills_events where ref = event_ref) then return 'duplicate'; end if;
  if p_kind = 'refunded' then
    if p_cents is not null and p_cents <= 0 then return 'mismatch'; end if;
    purchase.refunded_cents := least(purchase.amount_cents, purchase.refunded_cents + coalesce(p_cents, purchase.amount_cents));
  elsif p_kind = 'dispute-taken' then
    if purchase.dispute_id is null and not exists(select from public.skills_events where ref = 'dispute-restored:' || p_event) then
      purchase.dispute_id := p_event;
    end if;
  elsif p_kind = 'dispute-restored' then
    if purchase.dispute_id = p_event then purchase.dispute_id := null; end if;
  else return 'mismatch'; end if;
  update public.skills_purchases set refunded_cents = purchase.refunded_cents, dispute_id = purchase.dispute_id
    where payment_id = p_payment;
  insert into public.skills_events(ref, user_id, payment_id) values(event_ref, purchase.user_id, p_payment);
  return 'applied';
end;
$$;

revoke execute on function public.save_skills_checkout(uuid, text, text), public.apply_skills_payment(jsonb),
  public.reverse_skills_payment(text, text, text, bigint) from public, anon, authenticated;
grant execute on function public.save_skills_checkout(uuid, text, text), public.apply_skills_payment(jsonb),
  public.reverse_skills_payment(text, text, text, bigint) to service_role;
