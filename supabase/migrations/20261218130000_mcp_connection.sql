-- mcp_identity, plus the name the connection's client registered with, so every GPU server task can tell which agent
-- (Claude, Codex, ...) a remote MCP request comes from. mcp_identity stays for servers still running the release before.
create function public.mcp_connection(p_hash text,p_resource text)
returns table(user_id uuid,client_name text) language plpgsql security invoker set search_path = '' as $$
declare
  device uuid;
begin
  select g.user_id,g.client_name,k.id into user_id,client_name,device from public.mcp_grants g
    join public.api_keys k on k.id=g.device_id and k.user_id=g.user_id
    where g.access_hash=p_hash and g.resource=p_resource and g.access_until>now() and k.revoked_at is null;
  if not found then return; end if;
  update public.api_keys set last_used_at=now() where id=device and last_used_at<now()-interval '1 hour';
  return next;
end;
$$;
revoke execute on function public.mcp_connection from public,anon,authenticated;
grant execute on function public.mcp_connection to service_role;
