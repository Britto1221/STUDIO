-- Persistent, restart-safe, and concurrency-safe vision cost accounting
-- extending public.agent_generation_jobs.
--
-- NEVER applied automatically against hosted Supabase.
-- Paid vision remains disabled by default until explicitly authorized.
--
-- Rollback strategy:
--   drop function if exists public.transition_vision_request(text, text, numeric, jsonb);
--   drop function if exists public.reserve_vision_budget(text, text, integer, text, numeric);
--   drop table if exists public.agent_vision_cost_requests;
--   alter table public.agent_generation_jobs drop column if exists max_vision_budget_usd;

alter table public.agent_generation_jobs
  add column if not exists max_vision_budget_usd numeric(12, 6)
    check (max_vision_budget_usd is null or max_vision_budget_usd >= 0);

create table if not exists public.agent_vision_cost_requests (
  request_id text primary key,
  job_id text not null references public.agent_generation_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  iteration integer not null check (iteration >= 1 and iteration <= 5),
  model_id text not null,
  status text not null default 'reserved'
    check (status in ('reserved', 'executing', 'confirmed', 'failed_before_execution', 'uncertain', 'cancelled')),
  estimated_cost_usd numeric(12, 6) not null check (estimated_cost_usd >= 0),
  reserved_cost_usd numeric(12, 6) not null check (reserved_cost_usd >= 0),
  confirmed_cost_usd numeric(12, 6) check (confirmed_cost_usd is null or confirmed_cost_usd >= 0),
  usage_json jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_vision_cost_requests_job_idx
  on public.agent_vision_cost_requests (job_id, status);

create index if not exists agent_vision_cost_requests_user_idx
  on public.agent_vision_cost_requests (user_id, created_at desc);

alter table public.agent_vision_cost_requests enable row level security;

drop policy if exists "agent_vision_cost_select_own" on public.agent_vision_cost_requests;
create policy "agent_vision_cost_select_own"
  on public.agent_vision_cost_requests for select
  using (user_id = auth.uid());

-- Mutations occur via trusted server-side RPCs using row-level locking.
create or replace function public.reserve_vision_budget(
  p_job_id text,
  p_request_id text,
  p_iteration integer,
  p_model_id text,
  p_estimated_cost_usd numeric
)
returns table (
  granted boolean,
  reason text,
  request_id text,
  reserved_total_usd numeric,
  confirmed_total_usd numeric,
  remaining_budget_usd numeric
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_job_owner uuid;
  v_max_budget numeric(12, 6);
  v_existing_status text;
  v_confirmed numeric(12, 6) := 0;
  v_committed numeric(12, 6) := 0;
  v_remaining numeric(12, 6) := 0;
begin
  if v_owner is null then
    return query select false, 'unauthenticated', p_request_id, 0::numeric, 0::numeric, 0::numeric;
    return;
  end if;

  if p_estimated_cost_usd < 0 then
    return query select false, 'invalid_estimate', p_request_id, 0::numeric, 0::numeric, 0::numeric;
    return;
  end if;

  -- Lock the parent job row to serialize concurrent reservations across instances.
  select j.user_id, j.max_vision_budget_usd
    into v_job_owner, v_max_budget
    from public.agent_generation_jobs j
   where j.id = p_job_id
   for update;

  if not found or v_job_owner <> v_owner then
    return query select false, 'job_not_found_or_unauthorized', p_request_id, 0::numeric, 0::numeric, 0::numeric;
    return;
  end if;

  -- Idempotency: return existing state if request_id was already reserved.
  select r.status into v_existing_status
    from public.agent_vision_cost_requests r
   where r.request_id = p_request_id;

  if found then
    select
      coalesce(sum(r.confirmed_cost_usd) filter (where r.status = 'confirmed'), 0),
      coalesce(sum(r.reserved_cost_usd) filter (where r.status in ('reserved', 'executing', 'uncertain')), 0)
      into v_confirmed, v_committed
      from public.agent_vision_cost_requests r
     where r.job_id = p_job_id;
    v_remaining := greatest(0, coalesce(v_max_budget, 0) - v_confirmed - v_committed);
    return query select true, 'already_reserved', p_request_id, v_committed, v_confirmed, v_remaining;
    return;
  end if;

  if v_max_budget is null then
    return query select false, 'job_budget_not_configured', p_request_id, 0::numeric, 0::numeric, 0::numeric;
    return;
  end if;

  select
    coalesce(sum(r.confirmed_cost_usd) filter (where r.status = 'confirmed'), 0),
    coalesce(sum(r.reserved_cost_usd) filter (where r.status in ('reserved', 'executing', 'uncertain')), 0)
    into v_confirmed, v_committed
    from public.agent_vision_cost_requests r
   where r.job_id = p_job_id;

  v_remaining := v_max_budget - v_confirmed - v_committed;
  if p_estimated_cost_usd > v_remaining then
    return query select false, 'budget_exhausted', p_request_id, v_committed, v_confirmed, greatest(0, v_remaining);
    return;
  end if;

  insert into public.agent_vision_cost_requests (
    request_id, job_id, user_id, iteration, model_id, status, estimated_cost_usd, reserved_cost_usd
  ) values (
    p_request_id, p_job_id, v_owner, p_iteration, p_model_id, 'reserved', p_estimated_cost_usd, p_estimated_cost_usd
  );

  return query select true, 'reserved', p_request_id,
    v_committed + p_estimated_cost_usd,
    v_confirmed,
    v_remaining - p_estimated_cost_usd;
end;
$$;

revoke all on function public.reserve_vision_budget(text, text, integer, text, numeric) from public;
grant execute on function public.reserve_vision_budget(text, text, integer, text, numeric) to authenticated;

-- Serialized, validated state-transition RPC for vision cost requests.
-- Prevents terminal state reopening, double-confirmed spend, or cross-user mutation.
create or replace function public.transition_vision_request(
  p_request_id text,
  p_next_status text,
  p_confirmed_cost_usd numeric default null,
  p_usage_json jsonb default null
)
returns table (
  updated boolean,
  reason text,
  current_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_job_id text;
  v_req_owner uuid;
  v_cur_status text;
  v_valid boolean := false;
begin
  if v_owner is null then
    return query select false, 'unauthenticated', null::text;
    return;
  end if;

  if p_next_status not in ('executing', 'confirmed', 'failed_before_execution', 'uncertain', 'cancelled') then
    return query select false, 'invalid_target_status', null::text;
    return;
  end if;

  select r.job_id, r.user_id, r.status
    into v_job_id, v_req_owner, v_cur_status
    from public.agent_vision_cost_requests r
   where r.request_id = p_request_id;

  if not found or v_req_owner <> v_owner then
    return query select false, 'request_not_found_or_unauthorized', null::text;
    return;
  end if;

  -- Serialize against parent job row to prevent races with reserve_vision_budget().
  perform 1 from public.agent_generation_jobs j where j.id = v_job_id for update;

  -- Re-read status and confirmed fields after acquiring lock.
  select r.status into v_cur_status
    from public.agent_vision_cost_requests r
   where r.request_id = p_request_id;

  -- Idempotency: duplicate confirmations must match original cost; conflicts are rejected.
  if v_cur_status = 'confirmed' and p_next_status = 'confirmed' then
    if exists (
      select 1
        from public.agent_vision_cost_requests r
       where r.request_id = p_request_id
         and r.confirmed_cost_usd is not distinct from p_confirmed_cost_usd
         and (p_usage_json is null or r.usage_json is not distinct from p_usage_json)
    ) then
      return query select true, 'already_confirmed', v_cur_status;
      return;
    end if;
    return query select false, 'confirmation_conflict', v_cur_status;
    return;
  end if;

  -- Idempotent no-op for other identical target states.
  if v_cur_status = p_next_status then
    return query select true, 'already_in_status', v_cur_status;
    return;
  end if;

  v_valid := (
    (v_cur_status = 'reserved'  and p_next_status in ('executing', 'failed_before_execution', 'cancelled')) or
    (v_cur_status = 'executing' and p_next_status in ('confirmed', 'uncertain')) or
    (v_cur_status = 'uncertain' and p_next_status in ('confirmed', 'failed_before_execution'))
  );

  if not v_valid then
    return query select false, 'invalid_transition', v_cur_status;
    return;
  end if;

  if p_next_status = 'confirmed' and (p_confirmed_cost_usd is null or p_confirmed_cost_usd < 0) then
    return query select false, 'confirmed_cost_required', v_cur_status;
    return;
  end if;

  update public.agent_vision_cost_requests r
     set status = p_next_status,
         confirmed_cost_usd = case
           when p_next_status = 'confirmed' then p_confirmed_cost_usd
           else r.confirmed_cost_usd
         end,
         usage_json = case
           when p_next_status = 'confirmed' and p_usage_json is not null then p_usage_json
           else r.usage_json
         end,
         updated_at = now()
   where r.request_id = p_request_id;

  return query select true, 'transitioned', p_next_status;
end;
$$;

revoke all on function public.transition_vision_request(text, text, numeric, jsonb) from public;
grant execute on function public.transition_vision_request(text, text, numeric, jsonb) to authenticated;
