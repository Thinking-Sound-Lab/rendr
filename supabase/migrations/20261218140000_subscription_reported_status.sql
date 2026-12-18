-- What rendr last reported to analytics as a subscription's status, kept apart from status itself: payments also set
-- status (apply_subscription_payment makes it active), and a recovery the renewal payment applied first must still be
-- reported when Dodo's status webhook follows. A new subscription starts as reported active, since "subscription paid"
-- already records it.
alter table public.subscriptions
  add column reported_status text not null default 'active',
  add column reported_cancelling boolean not null default false;
update public.subscriptions set reported_status = status, reported_cancelling = cancelling;

-- Stores Dodo's status, and answers the account only when it differs from what was last reported (then marks it
-- reported), in one step: of several webhooks for one change, or a redelivery, one reports it.
create function public.sync_subscription(p_id text, p_status text, p_cancelling boolean)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid;
begin
  update public.subscriptions set status = p_status, cancelling = p_cancelling where subscription_id = p_id;
  update public.subscriptions set reported_status = p_status, reported_cancelling = p_cancelling
    where subscription_id = p_id and (reported_status <> p_status or reported_cancelling <> p_cancelling)
    returning user_id into uid;
  return uid;
end;
$$;
revoke execute on function public.sync_subscription(text, text, boolean) from public, anon, authenticated;
grant execute on function public.sync_subscription(text, text, boolean) to service_role;
