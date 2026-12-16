-- One browser-approved MCP grant. Secrets are random, stored only as SHA-256.
-- The device row is a revocation handle, never a usable CLI credential.
create table public.mcp_grants (
  code_hash text primary key,
  user_id uuid not null references public.accounts(user_id) on delete cascade,
  client_id text not null,
  client_name text not null,
  resource text not null,
  redirect_uri text not null,
  challenge text not null,
  code_until timestamptz not null default now()+interval '5 minutes',
  device_id uuid unique references public.api_keys(id) on delete cascade,
  access_hash text unique,
  access_until timestamptz,
  refresh_hash text unique,
  refresh_until timestamptz
);
create table public.mcp_used_refresh (
  token_hash text primary key,
  device_id uuid not null references public.api_keys(id) on delete cascade
);
alter table public.mcp_grants enable row level security;
alter table public.mcp_used_refresh enable row level security;
revoke all on public.mcp_grants, public.mcp_used_refresh from public,anon,authenticated;
grant select,insert,update,delete on public.mcp_grants, public.mcp_used_refresh to service_role;

-- Lock before checking the credential. Two workers cannot redeem the same code.
create function public.mcp_exchange(p_client text,p_resource text,p_hash text,p_redirect text,
  p_challenge text,p_access text,p_refresh text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  g public.mcp_grants%rowtype;
  device uuid;
begin
  if p_redirect is not null then
    select * into g from public.mcp_grants where code_hash=p_hash and client_id=p_client
      and resource=p_resource and redirect_uri=p_redirect and challenge=p_challenge
      and device_id is null and code_until>now() for update;
    if not found then return false; end if;
    insert into public.api_keys(user_id,key_hash,name,last_used_at)
      values(g.user_id,'mcp:'||g.code_hash,'MCP · '||g.client_name,now()) returning id into device;
  else
    select * into g from public.mcp_grants where refresh_hash=p_hash and client_id=p_client
      and resource=p_resource and refresh_until>now() for update;
    if not found then
      -- Reuse of a rotated refresh token invalidates that connection.
      update public.api_keys k set revoked_at=now() from public.mcp_used_refresh r
        join public.mcp_grants a on a.device_id=r.device_id
        where r.token_hash=p_hash and a.client_id=p_client and a.resource=p_resource
          and k.id=r.device_id and k.revoked_at is null;
      return false;
    end if;
    device := g.device_id;
    perform 1 from public.api_keys where id=device and revoked_at is null for update;
    if not found then return false; end if;
    insert into public.mcp_used_refresh(token_hash,device_id) values(p_hash,device);
  end if;
  update public.mcp_grants set device_id=device,access_hash=p_access,access_until=now()+interval '1 hour',
    refresh_hash=p_refresh,refresh_until=now()+interval '30 days' where code_hash=g.code_hash;
  return true;
end;
$$;

create function public.mcp_identity(p_hash text,p_resource text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid;
  device uuid;
begin
  select g.user_id,k.id into uid,device from public.mcp_grants g
    join public.api_keys k on k.id=g.device_id and k.user_id=g.user_id
    where g.access_hash=p_hash and g.resource=p_resource and g.access_until>now() and k.revoked_at is null;
  if found then
    update public.api_keys set last_used_at=now() where id=device and last_used_at<now()-interval '1 hour';
  end if;
  return uid;
end;
$$;
revoke execute on function public.mcp_exchange,public.mcp_identity from public,anon,authenticated;
grant execute on function public.mcp_exchange,public.mcp_identity to service_role;
