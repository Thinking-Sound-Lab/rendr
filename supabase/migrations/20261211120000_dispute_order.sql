-- Disputes whose events arrive out of order. Dodo can deliver a dispute's "won" (or "cancelled") before its "opened",
-- for example when the first delivery of "opened" failed and is retried later. Before, the restore found nothing taken
-- and changed nothing, and the late "opened" then took the money back for good. Now a restore that finds nothing taken
-- records the take as settled at $0 under the take's own ref (balance_entries.ref is unique), so the late take is a
-- duplicate and takes nothing. It still answers 'missing'.

create or replace function public.restore_take_back(p_top_up_id uuid, p_take_ref text, p_ref text, p_at timestamptz)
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
  if not found then
    -- Nothing was taken (yet): settle the take at $0, so one that arrives later changes nothing.
    insert into public.balance_entries (user_id, amount_micros, kind, ref, top_up_id, created_at)
      values (t.user_id, 0, 'dispute', p_take_ref, t.id, p_at)
      on conflict (ref) do nothing;
    return 'missing';
  end if;
  if exists (select 1 from public.balance_entries where ref = p_ref) then return 'duplicate'; end if;
  update public.top_ups set taken_back_micros = taken_back_micros - taken where id = t.id;
  insert into public.balance_entries (user_id, amount_micros, kind, ref, top_up_id, created_at)
    values (t.user_id, taken, 'dispute-restore', p_ref, t.id, p_at);
  update public.accounts set balance_micros = balance_micros + taken where user_id = t.user_id;
  if not found then raise exception 'rendr: no account % for top-up %', t.user_id, p_top_up_id; end if;
  return 'added';
end;
$$;

revoke all on function public.restore_take_back(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.restore_take_back(uuid, text, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
