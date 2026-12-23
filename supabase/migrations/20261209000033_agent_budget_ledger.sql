-- Authoritative, concurrency-safe studio-agent budget ledger.
-- The database is the enforcement layer: paid provider calls must reserve worst-case USD
-- before dispatch, and settlement may never spend more than the reserved amount. That
-- invariant makes the $3.00 per-session cap impossible to overrun through parallel tabs.
-- At most three explicitly authorised live sessions are allowed per user ($9.00 envelope).

create table public.agent_budget_sessions (
  record_id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  max_budget_usd numeric(12,6) not null default 3.0 check (max_budget_usd > 0 and max_budget_usd <= 3.0),
  live_authorized boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (record_id, user_id),
  foreign key (record_id, user_id) references public.design_records (record_id, user_id) on delete cascade
);

create table public.agent_budget_ledger (
  reservation_id text primary key check (char_length(reservation_id) between 8 and 120),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  record_id text not null,
  stage text not null check (stage in ('understand', 'design', 'construct', 'inspect', 'critique', 'improve', 'complete', 'paused')),
  provider text not null check (provider in ('gemini', 'openai', 'mock')),
  model text not null check (char_length(model) between 1 and 100),
  idempotency_key text check (idempotency_key is null or char_length(idempotency_key) between 1 and 200),
  status text not null check (status in ('reserved', 'settled', 'failed', 'released')),
  billable boolean not null default true,
  reserved_usd numeric(12,6) not null check (reserved_usd >= 0 and reserved_usd <= 3.0),
  spent_usd numeric(12,6) not null default 0 check (spent_usd >= 0),
  estimated_input_tokens integer not null default 0 check (estimated_input_tokens >= 0),
  estimated_output_tokens integer not null default 0 check (estimated_output_tokens >= 0),
  estimated_image_tokens integer not null default 0 check (estimated_image_tokens >= 0),
  image_count integer not null default 0 check (image_count >= 0),
  max_retries integer not null default 0 check (max_retries between 0 and 5),
  tokens_in integer check (tokens_in is null or tokens_in >= 0),
  tokens_out integer check (tokens_out is null or tokens_out >= 0),
  reasoning_tokens integer check (reasoning_tokens is null or reasoning_tokens >= 0),
  retries integer not null default 0 check (retries >= 0),
  elapsed_ms integer not null default 0 check (elapsed_ms >= 0),
  tool_calls integer not null default 0 check (tool_calls >= 0),
  accepted_operations integer not null default 0 check (accepted_operations >= 0),
  rejected_operations integer not null default 0 check (rejected_operations >= 0),
  error_code text check (error_code is null or char_length(error_code) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  check (spent_usd <= reserved_usd),
  check (status <> 'released' or spent_usd = 0),
  check (provider <> 'mock' or billable = false),
  foreign key (record_id, user_id) references public.agent_budget_sessions (record_id, user_id) on delete cascade
);
create index agent_budget_ledger_record_idx on public.agent_budget_ledger (user_id, record_id, created_at);
create index agent_budget_ledger_sessions_idx on public.agent_budget_sessions (user_id) where live_authorized;

alter table public.agent_budget_sessions enable row level security;
alter table public.agent_budget_ledger enable row level security;
create policy agent_budget_sessions_select on public.agent_budget_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy agent_budget_ledger_select on public.agent_budget_ledger for select to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete, truncate on public.agent_budget_sessions from authenticated, anon;
revoke insert, update, delete, truncate on public.agent_budget_ledger from authenticated, anon;
grant select on public.agent_budget_sessions to authenticated;
grant select on public.agent_budget_ledger to authenticated;

-- Explicitly authorise one live budget session (max $3.00, max three live sessions per user).
create function public.authorize_agent_budget_session(
  p_record_id text,
  p_max_budget_usd numeric default 3.0
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  authorized_count integer;
  existing public.agent_budget_sessions%rowtype;
  v_exists boolean;
  v_max numeric(12,6);
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'reason', 'Sign in to authorise a budget session.');
  end if;
  if p_record_id is null or p_record_id !~ '^[A-Za-z0-9_.:-]{1,120}$'
    or p_max_budget_usd is null or p_max_budget_usd <= 0 or p_max_budget_usd > 3.0
  then
    return jsonb_build_object('ok', false, 'code', 'invalid_budget', 'reason', 'Session budget must be between $0.01 and $3.00.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('studio-k:agent-budget:' || uid::text || ':' || p_record_id, 0));
  perform 1 from public.design_records d where d.record_id = p_record_id and d.user_id = uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'reason', 'Design record not found.');
  end if;

  select * into existing from public.agent_budget_sessions where record_id = p_record_id for update;
  v_exists := found;
  if v_exists and existing.live_authorized then
    select count(*) into authorized_count from public.agent_budget_sessions where user_id = uid and live_authorized;
    return jsonb_build_object('ok', true, 'duplicate', true, 'recordId', p_record_id,
      'maxBudgetUsd', existing.max_budget_usd, 'liveAuthorizedSessions', authorized_count);
  end if;

  select count(*) into authorized_count from public.agent_budget_sessions where user_id = uid and live_authorized;
  if authorized_count >= 3 then
    return jsonb_build_object('ok', false, 'code', 'session_limit',
      'reason', 'The initial evaluation allows at most three independently authorised live sessions.');
  end if;
  v_max := least(p_max_budget_usd, 3.0);
  if v_exists then
    update public.agent_budget_sessions set live_authorized = true, max_budget_usd = v_max, updated_at = now()
      where record_id = p_record_id and user_id = uid;
  else
    insert into public.agent_budget_sessions (record_id, user_id, max_budget_usd, live_authorized)
      values (p_record_id, uid, v_max, true);
  end if;
  return jsonb_build_object('ok', true, 'duplicate', false, 'recordId', p_record_id,
    'maxBudgetUsd', v_max, 'liveAuthorizedSessions', authorized_count + 1);
end;
$$;

-- Atomically reserve worst-case USD for one provider call before dispatch.
create function public.reserve_agent_budget(
  p_record_id text,
  p_reservation_id text,
  p_idempotency_key text,
  p_stage text,
  p_provider text,
  p_model text,
  p_reserved_usd numeric,
  p_estimated_input_tokens integer default 0,
  p_estimated_output_tokens integer default 0,
  p_estimated_image_tokens integer default 0,
  p_image_count integer default 0,
  p_max_retries integer default 0,
  p_billable boolean default true
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  session public.agent_budget_sessions%rowtype;
  existing public.agent_budget_ledger%rowtype;
  spent_total numeric(12,6);
  held_total numeric(12,6);
  v_reserved numeric(12,6);
  remaining numeric(12,6);
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'reason', 'Sign in to reserve agent budget.');
  end if;
  if p_record_id is null or p_record_id !~ '^[A-Za-z0-9_.:-]{1,120}$'
    or p_reservation_id is null or char_length(p_reservation_id) not between 8 and 120
    or p_stage is null or p_stage not in ('understand', 'design', 'construct', 'inspect', 'critique', 'improve', 'complete', 'paused')
    or p_provider is null or p_provider not in ('gemini', 'openai', 'mock')
    or p_model is null or char_length(p_model) not between 1 and 100
    or p_billable is null
    or p_reserved_usd is null or p_reserved_usd < 0 or p_reserved_usd > 3.0
    or coalesce(p_estimated_input_tokens, -1) < 0 or coalesce(p_estimated_output_tokens, -1) < 0
    or coalesce(p_estimated_image_tokens, -1) < 0 or coalesce(p_image_count, -1) < 0
    or coalesce(p_max_retries, -1) < 0 or coalesce(p_max_retries, 0) > 5
    or (p_idempotency_key is not null and char_length(p_idempotency_key) not between 1 and 200)
  then
    return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Invalid budget reservation request.');
  end if;
  if p_provider = 'mock' and (p_billable or p_reserved_usd <> 0) then
    return jsonb_build_object('ok', false, 'code', 'invalid_budget', 'reason', 'Mock calls must not reserve or spend paid budget.');
  end if;
  if p_provider <> 'mock' and (p_billable is not true or p_reserved_usd <= 0) then
    return jsonb_build_object('ok', false, 'code', 'invalid_budget', 'reason', 'A paid provider call requires a positive worst-case reservation.');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('studio-k:agent-budget:' || uid::text || ':' || p_record_id, 0));
  perform 1 from public.design_records d where d.record_id = p_record_id and d.user_id = uid for share;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'reason', 'Design record not found.');
  end if;

  insert into public.agent_budget_sessions (record_id, user_id)
    values (p_record_id, uid) on conflict (record_id) do nothing;
  select * into session from public.agent_budget_sessions
    where record_id = p_record_id and user_id = uid for update;

  if p_billable is true and session.live_authorized is not true then
    return jsonb_build_object('ok', false, 'code', 'live_not_authorized',
      'reason', 'Paid API execution requires explicit user authorisation for this session.');
  end if;
  if session.max_budget_usd is null or session.max_budget_usd <= 0 or session.max_budget_usd > 3.0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_budget', 'reason', 'Session budget must be at most $3.00.');
  end if;

  -- Idempotent identifiers: replaying the same reservation or idempotency key never reserves twice.
  select * into existing from public.agent_budget_ledger
    where user_id = uid and (reservation_id = p_reservation_id
      or (p_idempotency_key is not null and idempotency_key = p_idempotency_key))
    order by created_at limit 1;
  if found then
    if existing.record_id = p_record_id and existing.stage = p_stage and existing.provider = p_provider
      and existing.model = p_model and existing.reserved_usd = round(p_reserved_usd, 6)
      and existing.billable = p_billable
    then
      select coalesce(sum(l.spent_usd), 0) into spent_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = p_record_id;
      select coalesce(sum(l.reserved_usd), 0) into held_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = p_record_id and l.status = 'reserved';
      return jsonb_build_object('ok', true, 'duplicate', true, 'reservationId', existing.reservation_id,
        'status', existing.status, 'reservedUsd', existing.reserved_usd, 'spentUsd', spent_total,
        'heldUsd', held_total, 'remainingUsd', round(session.max_budget_usd - spent_total - held_total, 6),
        'maxBudgetUsd', session.max_budget_usd);
    end if;
    return jsonb_build_object('ok', false, 'code', 'idempotency_conflict',
      'reason', 'This reservation identifier was already used with different parameters.');
  end if;

  select coalesce(sum(l.spent_usd), 0) into spent_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = p_record_id;
  select coalesce(sum(l.reserved_usd), 0) into held_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = p_record_id and l.status = 'reserved';
  v_reserved := round(p_reserved_usd, 6);
  remaining := round(session.max_budget_usd - spent_total - held_total, 6);

  if v_reserved > remaining + 0.0000001 then
    return jsonb_build_object('ok', false, 'code', 'budget_exhausted',
      'reason', format('Remaining budget ($%s) cannot cover the planned %s call ($%s).', to_char(remaining, 'FM999990.000000'), p_stage, to_char(v_reserved, 'FM999990.000000')),
      'remainingUsd', remaining, 'requiredUsd', v_reserved, 'spentUsd', spent_total, 'heldUsd', held_total, 'maxBudgetUsd', session.max_budget_usd);
  end if;

  insert into public.agent_budget_ledger (reservation_id, user_id, record_id, stage, provider, model,
    idempotency_key, status, billable, reserved_usd, spent_usd, estimated_input_tokens, estimated_output_tokens,
    estimated_image_tokens, image_count, max_retries)
  values (p_reservation_id, uid, p_record_id, p_stage, p_provider, p_model, p_idempotency_key,
    'reserved', p_billable, v_reserved, 0, p_estimated_input_tokens, p_estimated_output_tokens,
    p_estimated_image_tokens, p_image_count, p_max_retries);

  return jsonb_build_object('ok', true, 'duplicate', false, 'reservationId', p_reservation_id,
    'status', 'reserved', 'reservedUsd', v_reserved, 'spentUsd', spent_total,
    'heldUsd', round(held_total + v_reserved, 6), 'remainingUsd', round(remaining - v_reserved, 6),
    'maxBudgetUsd', session.max_budget_usd);
end;
$$;

-- Settles or fails one reservation. Settlement can never spend more than the reservation,
-- and failed billable calls without usage settle at the conservative reserved amount.
create function public.settle_agent_budget(
  p_reservation_id text,
  p_outcome text,
  p_spent_usd numeric,
  p_tokens_in integer default null,
  p_tokens_out integer default null,
  p_reasoning_tokens integer default null,
  p_image_count integer default 0,
  p_retries integer default 0,
  p_elapsed_ms integer default 0,
  p_tool_calls integer default 0,
  p_accepted_operations integer default 0,
  p_rejected_operations integer default 0,
  p_error_code text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  target_status text;
  v_record_id text;
  row public.agent_budget_ledger%rowtype;
  session public.agent_budget_sessions%rowtype;
  v_spent numeric(12,6);
  spent_total numeric(12,6);
  held_total numeric(12,6);
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'reason', 'Sign in to settle agent budget.');
  end if;
  target_status := case p_outcome when 'completed' then 'settled' when 'failed' then 'failed' when 'released' then 'released' else null end;
  if target_status is null
    or p_reservation_id is null or char_length(p_reservation_id) not between 8 and 120
    or p_spent_usd is null or p_spent_usd < 0
    or coalesce(p_tokens_in, 0) < 0 or coalesce(p_tokens_out, 0) < 0 or coalesce(p_reasoning_tokens, 0) < 0
    or coalesce(p_image_count, -1) < 0 or coalesce(p_retries, -1) < 0 or coalesce(p_elapsed_ms, -1) < 0
    or coalesce(p_tool_calls, -1) < 0 or coalesce(p_accepted_operations, -1) < 0 or coalesce(p_rejected_operations, -1) < 0
    or (p_error_code is not null and char_length(p_error_code) > 80)
  then
    return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Invalid budget settlement request.');
  end if;

  select record_id into v_record_id from public.agent_budget_ledger where reservation_id = p_reservation_id and user_id = uid;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'reason', 'Budget reservation not found.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('studio-k:agent-budget:' || uid::text || ':' || v_record_id, 0));
  select * into row from public.agent_budget_ledger where reservation_id = p_reservation_id and user_id = uid for update;
  select * into session from public.agent_budget_sessions where record_id = row.record_id and user_id = uid;
  v_spent := round(p_spent_usd, 6);
  if v_spent > row.reserved_usd + 0.0000001 or (target_status = 'released' and v_spent <> 0) then
    return jsonb_build_object('ok', false, 'code', 'invalid_budget',
      'reason', 'Settlement cannot exceed the reserved amount or release spent budget.');
  end if;
  if row.status <> 'reserved' then
    if row.status = target_status and row.spent_usd = v_spent then
      select coalesce(sum(l.spent_usd), 0) into spent_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = row.record_id;
      select coalesce(sum(l.reserved_usd), 0) into held_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = row.record_id and l.status = 'reserved';
      return jsonb_build_object('ok', true, 'duplicate', true, 'reservationId', p_reservation_id,
        'status', row.status, 'spentUsd', spent_total, 'heldUsd', held_total,
        'remainingUsd', round(session.max_budget_usd - spent_total - held_total, 6), 'maxBudgetUsd', session.max_budget_usd);
    end if;
    return jsonb_build_object('ok', false, 'code', 'already_settled', 'reason', 'Budget reservation is already settled.');
  end if;

  update public.agent_budget_ledger set
    status = target_status,
    spent_usd = v_spent,
    tokens_in = p_tokens_in,
    tokens_out = p_tokens_out,
    reasoning_tokens = p_reasoning_tokens,
    image_count = greatest(p_image_count, image_count),
    retries = p_retries,
    elapsed_ms = p_elapsed_ms,
    tool_calls = p_tool_calls,
    accepted_operations = p_accepted_operations,
    rejected_operations = p_rejected_operations,
    error_code = p_error_code,
    updated_at = now()
  where reservation_id = p_reservation_id and user_id = uid;

  select coalesce(sum(l.spent_usd), 0) into spent_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = row.record_id;
  select coalesce(sum(l.reserved_usd), 0) into held_total from public.agent_budget_ledger l where l.user_id = uid and l.record_id = row.record_id and l.status = 'reserved';
  return jsonb_build_object('ok', true, 'duplicate', false, 'reservationId', p_reservation_id,
    'status', target_status, 'spentUsd', spent_total, 'heldUsd', held_total,
    'remainingUsd', round(session.max_budget_usd - spent_total - held_total, 6), 'maxBudgetUsd', session.max_budget_usd);
end;
$$;

revoke execute on function public.authorize_agent_budget_session(text, numeric) from public, anon;
grant execute on function public.authorize_agent_budget_session(text, numeric) to authenticated;
revoke execute on function public.reserve_agent_budget(text, text, text, text, text, text, numeric, integer, integer, integer, integer, integer, boolean) from public, anon;
grant execute on function public.reserve_agent_budget(text, text, text, text, text, text, numeric, integer, integer, integer, integer, integer, boolean) to authenticated;
revoke execute on function public.settle_agent_budget(text, text, numeric, integer, integer, integer, integer, integer, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.settle_agent_budget(text, text, numeric, integer, integer, integer, integer, integer, integer, integer, integer, integer, text) to authenticated;
