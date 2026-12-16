create index mcp_used_refresh_device on public.mcp_used_refresh(device_id);

-- Keep replay detection for the entire life of a connection. Deleting its MCP
-- device cascades to both the grant and all of its rotated refresh hashes.
create function public.prune_mcp_connections()
returns void language sql security invoker set search_path = '' as $$
  delete from public.mcp_grants where device_id is null and code_until <= now();

  -- Leave an in-flight token exchange or another worker's cleanup alone.
  with stale as (
    select k.id from public.mcp_grants g
      join public.api_keys k on k.id = g.device_id and k.user_id = g.user_id
      where k.key_hash = 'mcp:' || g.code_hash
        and (g.refresh_until <= now() or k.revoked_at is not null)
      for update of g, k skip locked
  )
  delete from public.api_keys k using stale where k.id = stale.id;
$$;
revoke execute on function public.prune_mcp_connections() from public, anon, authenticated;
grant execute on function public.prune_mcp_connections() to service_role;
