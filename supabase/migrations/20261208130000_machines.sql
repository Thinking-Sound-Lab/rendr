-- Machines and storage: what rendr's GPU server (packages/server) needs to start customers' GPU machines only when
-- they can pay, charge every machine's whole life by the second, and keep each customer's storage within bounds.
--
-- A machine's row is reserved before the machine is asked for (reserve_machine), so the balance check, the vCPU cap
-- and the reservation are one step: two starts at once can't both squeeze under the cap. The client picks the launch
-- id, and sends the same one when it retries, so a retry finds its row rather than starting a second machine. The
-- metering loop charges each machine up to now with charge_machine, which moves metered_until forward only, so two
-- server tasks metering at once never charge the same time twice. Only rendr's servers reach these tables.

create table public.machines (
  launch_id uuid primary key,
  instance_id text unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('job', 'gpu')),
  job_id text,
  machine_type text not null,
  vcpus integer not null check (vcpus > 0),
  -- What the customer pays per hour for it, in millionths of a US dollar: the catalog's price when it started.
  micros_per_hour bigint not null check (micros_per_hour >= 0),
  reserved_at timestamptz not null default now(),
  launched_at timestamptz,
  -- Charged up to here. Set at launch; only ever moves forward.
  metered_until timestamptz,
  -- When the server last saw the machine in EC2 (alive or terminated), so an outage never bills time unseen.
  last_seen_at timestamptz,
  ended_at timestamptz,
  ended_reason text check (ended_reason in ('gone', 'balance', 'max-hours', 'cancelled', 'launch-failed'))
);

create index machines_open on public.machines (user_id) where ended_at is null;

alter table public.accounts
  add column stored_bytes bigint not null default 0,
  add column downloaded_on date,
  add column downloaded_bytes bigint not null default 0;

-- Reserves a machine if the customer's balance is at least p_min_balance and their machines that haven't ended, with
-- this one, have at most p_max_vcpus. 'already' when the launch id was reserved before.
create function public.reserve_machine(
  p_launch_id uuid,
  p_user_id uuid,
  p_kind text,
  p_job_id text,
  p_machine_type text,
  p_vcpus integer,
  p_micros_per_hour bigint,
  p_reserved_at timestamptz,
  p_min_balance bigint,
  p_max_vcpus integer
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  balance bigint;
  live integer;
begin
  if exists (select 1 from public.machines where launch_id = p_launch_id) then return 'already'; end if;
  -- Locking the account makes every reservation for one customer wait its turn.
  select balance_micros into balance from public.accounts where user_id = p_user_id for update;
  if not found or balance < p_min_balance then return 'balance'; end if;
  select coalesce(sum(vcpus), 0) into live from public.machines where user_id = p_user_id and ended_at is null;
  if live + p_vcpus > p_max_vcpus then return 'cap'; end if;
  insert into public.machines (launch_id, user_id, kind, job_id, machine_type, vcpus, micros_per_hour, reserved_at)
    values (p_launch_id, p_user_id, p_kind, p_job_id, p_machine_type, p_vcpus, p_micros_per_hour, p_reserved_at);
  return 'reserved';
exception when unique_violation then
  return 'already';
end;
$$;

-- Records the instance a reservation got. Charging starts at p_at, the first time only.
create function public.machine_launched(p_launch_id uuid, p_instance_id text, p_at timestamptz)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.machines
    set instance_id = p_instance_id,
        launched_at = coalesce(launched_at, p_at),
        metered_until = coalesce(metered_until, p_at),
        last_seen_at = p_at
    where launch_id = p_launch_id;
$$;

-- Records a machine rendr has no row for (a launch whose row was lost), charged from its launch. When there's a row for
-- its launch id or instance already: 'open' while that row hasn't ended (another server task adopted it a moment ago,
-- so it must keep running), 'ended' once it has (it must not run). 'no-account' when nobody is left to charge.
create function public.adopt_machine(
  p_launch_id uuid,
  p_instance_id text,
  p_user_id uuid,
  p_kind text,
  p_job_id text,
  p_machine_type text,
  p_vcpus integer,
  p_micros_per_hour bigint,
  p_launched_at timestamptz,
  p_seen_at timestamptz
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  any_open boolean;
begin
  select bool_or(ended_at is null) into any_open from public.machines where launch_id = p_launch_id or instance_id = p_instance_id;
  if any_open then return 'open'; end if;
  if any_open is not null then return 'ended'; end if;
  if not exists (select 1 from public.accounts where user_id = p_user_id) then return 'no-account'; end if;
  insert into public.machines (launch_id, instance_id, user_id, kind, job_id, machine_type, vcpus, micros_per_hour, reserved_at, launched_at, metered_until, last_seen_at)
    values (p_launch_id, p_instance_id, p_user_id, p_kind, p_job_id, p_machine_type, p_vcpus, p_micros_per_hour, p_launched_at, p_launched_at, p_launched_at, p_seen_at);
  return 'added';
exception
  -- Another task inserted it between the check and the insert: it's open.
  when unique_violation then return 'open';
  when foreign_key_violation then return 'no-account';
end;
$$;

-- Charges a machine from metered_until up to p_until (never past now) and returns its customer's balance after.
-- Null when there's no such launched machine.
create function public.charge_machine(p_launch_id uuid, p_until timestamptz)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  m public.machines%rowtype;
  upto timestamptz;
  amount bigint;
  balance bigint;
begin
  select * into m from public.machines where launch_id = p_launch_id for update;
  if not found or m.metered_until is null then return null; end if;
  upto := least(now(), p_until);
  if upto > m.metered_until then
    amount := round(extract(epoch from (upto - m.metered_until)) * m.micros_per_hour / 3600);
    update public.machines set metered_until = upto where launch_id = p_launch_id;
    if amount > 0 then
      insert into public.balance_entries (user_id, amount_micros, kind, ref, created_at)
        values (m.user_id, -amount, 'usage', 'usage:' || p_launch_id || ':' || floor(extract(epoch from upto) * 1000)::bigint, upto);
      update public.accounts set balance_micros = balance_micros - amount where user_id = m.user_id;
    end if;
  end if;
  select balance_micros into balance from public.accounts where user_id = m.user_id;
  return balance;
end;
$$;

create function public.add_stored_bytes(p_user_id uuid, p_bytes bigint)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.accounts set stored_bytes = greatest(0, stored_bytes + p_bytes) where user_id = p_user_id;
$$;

-- Counts p_bytes more as stored if that keeps the customer within p_quota: checked and counted in one step, so writes
-- and uploads started at once can't each squeeze under the quota. False, counting nothing, if it wouldn't fit.
create function public.reserve_storage(p_user_id uuid, p_bytes bigint, p_quota bigint)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stored bigint;
begin
  select stored_bytes into stored from public.accounts where user_id = p_user_id for update;
  if not found or stored + p_bytes > p_quota then return false; end if;
  update public.accounts set stored_bytes = stored + p_bytes where user_id = p_user_id;
  return true;
end;
$$;

-- Uploads in parts that haven't finished. Each is counted as stored at its whole size the moment it starts
-- (reserve_storage), and the server signs its parts only for that size, so a client can't send more than it declared.
-- A row goes when its upload finishes; S3 deletes an unfinished upload within a week (packages/infra's lifecycle), so
-- older rows count for nothing.
create table public.uploads (
  upload_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The object's key in the bucket, the customer's folder included.
  key text not null,
  size bigint not null check (size >= 0),
  started_at timestamptz not null default now()
);

create index uploads_user_id on public.uploads (user_id, started_at);

-- Counts a download against the customer's daily limit. False, counting nothing, if it would go over.
create function public.count_download(p_user_id uuid, p_bytes bigint, p_limit bigint, p_day date)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  used bigint;
  on_day date;
begin
  select downloaded_bytes, downloaded_on into used, on_day from public.accounts where user_id = p_user_id for update;
  if not found then return false; end if;
  if on_day is distinct from p_day then used := 0; end if;
  if used + p_bytes > p_limit then return false; end if;
  update public.accounts set downloaded_on = p_day, downloaded_bytes = used + p_bytes where user_id = p_user_id;
  return true;
end;
$$;

alter table public.machines enable row level security;
alter table public.uploads enable row level security;

revoke all on table public.machines, public.uploads from anon, authenticated;
grant select, insert, update, delete on table public.machines, public.uploads to service_role;

revoke all on function public.reserve_machine(uuid, uuid, text, text, text, integer, bigint, timestamptz, bigint, integer) from public, anon, authenticated;
revoke all on function public.machine_launched(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.adopt_machine(uuid, text, uuid, text, text, text, integer, bigint, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.charge_machine(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.add_stored_bytes(uuid, bigint) from public, anon, authenticated;
revoke all on function public.reserve_storage(uuid, bigint, bigint) from public, anon, authenticated;
revoke all on function public.count_download(uuid, bigint, bigint, date) from public, anon, authenticated;
grant execute on function public.reserve_machine(uuid, uuid, text, text, text, integer, bigint, timestamptz, bigint, integer) to service_role;
grant execute on function public.machine_launched(uuid, text, timestamptz) to service_role;
grant execute on function public.adopt_machine(uuid, text, uuid, text, text, text, integer, bigint, timestamptz, timestamptz) to service_role;
grant execute on function public.charge_machine(uuid, timestamptz) to service_role;
grant execute on function public.add_stored_bytes(uuid, bigint) to service_role;
grant execute on function public.reserve_storage(uuid, bigint, bigint) to service_role;
grant execute on function public.count_download(uuid, bigint, bigint, date) to service_role;

notify pgrst, 'reload schema';
