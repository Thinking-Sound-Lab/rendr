-- Sign-ins carry the key the rendr command made for itself, and start through add_device_login, which counts
-- and adds in one step.
--
-- The command sends only its key's SHA-256 (key_hash). Once the sign-in is approved, its poll adds that key to
-- the person's api_keys, so no answer ever carries a key, and an answer lost on the way is asked for again.

-- Sign-ins in progress can't be finished without their key's hash: their commands start new ones.
delete from public.device_logins;
alter table public.device_logins add column key_hash text not null;

-- requested_from is now a network: an IPv4 address, or an IPv6 address's /64 (DeviceLogins' networkOf).
comment on column public.device_logins.requested_from is
  'The network the sign-in was started from, as Vercel saw it: an IPv4 address, or an IPv6 /64 like 2001:db8:1:2::/64.';

-- Adds a sign-in, unless p_limit were started from its network since p_since. Requests from one network wait
-- for each other (an advisory lock for the transaction), so requests at once can't all count fewer than the
-- limit. Answers 'added', 'busy', or 'code-taken' when its user code or code hash is taken already.
create function public.add_device_login(
  p_code_hash text,
  p_user_code text,
  p_client text,
  p_requested_from text,
  p_key_hash text,
  p_created_at timestamptz,
  p_expires_at timestamptz,
  p_since timestamptz,
  p_limit integer
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_requested_from is not null then
    perform pg_advisory_xact_lock(hashtextextended('rendr.device_logins:' || p_requested_from, 0));
    if (
      select count(*) from public.device_logins
      where requested_from = p_requested_from and created_at >= p_since
    ) >= p_limit then
      return 'busy';
    end if;
  end if;

  begin
    insert into public.device_logins (code_hash, user_code, client, requested_from, key_hash, status, created_at, expires_at)
    values (p_code_hash, p_user_code, p_client, p_requested_from, p_key_hash, 'pending', p_created_at, p_expires_at);
  exception
    when unique_violation then
      return 'code-taken';
  end;
  return 'added';
end;
$$;

-- Functions in public are callable by everyone unless revoked: only rendr's server (the secret key) may call it.
revoke all on function public.add_device_login(text, text, text, text, text, timestamptz, timestamptz, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.add_device_login(text, text, text, text, text, timestamptz, timestamptz, timestamptz, integer)
  to service_role;

notify pgrst, 'reload schema';
