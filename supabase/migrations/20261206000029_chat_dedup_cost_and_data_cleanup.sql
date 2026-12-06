-- Add USD spend tracking, duplicate pending-request suppression for chat turns,
-- and complete erasure of conversational data in delete_my_data().

alter table public.ai_requests add column cost_usd numeric(12, 6) check (cost_usd >= 0);

create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  delete from public.ai_requests where user_id = uid;
  delete from public.calculator_entries where user_id = uid;
  delete from public.calculator_favourites where user_id = uid;
  -- Clear user-owned 3D/sheet/chat artifacts and conversations (cascades chat_messages).
  delete from public.artifacts where user_id = uid;
  delete from public.conversations where user_id = uid;
  -- cascades to vision_assets, vision_prompt_versions, vision_verifications
  delete from public.vision_sessions where user_id = uid;
  -- cascades to tasks, milestones, files, notes, feedback, specs
  delete from public.projects where user_id = uid;

  update public.profiles
     set ai_enabled = false, ai_consent_at = null, dashboard = '{}'::jsonb, storage_bytes = 0
   where id = uid;
end $$;

revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

drop function if exists public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer);
create function public.finish_vision_request(
  p_id uuid, p_token text, p_response jsonb, p_error text, p_tokens_in integer, p_tokens_out integer,
  p_thinking_tokens integer default null, p_cost_usd numeric default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or length(p_token) <> 36
    or (p_response is null) = (p_error is null)
    or length(p_response::text) > 350000
    or p_tokens_in < 0 or p_tokens_out < 0 or p_thinking_tokens < 0 or p_cost_usd < 0
  then return false; end if;

  update public.ai_requests set
    status = case when p_error is null then 'ok' else 'error' end,
    response = p_response, error_code = p_error,
    tokens_in = p_tokens_in, tokens_out = p_tokens_out, thinking_tokens = p_thinking_tokens,
    cost_usd = p_cost_usd,
    completion_hash = null
  where id = p_id and user_id = auth.uid() and status = 'pending'
    and completion_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  return found;
end;
$$;

revoke execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer, numeric) from public, anon;
grant execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer, numeric) to authenticated;

drop function if exists public.reserve_chat_request(uuid, text, text, integer, integer, text);
create function public.reserve_chat_request(
  p_conversation_id uuid, p_hash text, p_model text, p_daily_limit integer,
  p_session_limit integer, p_completion_hash text,
  p_pending_seconds integer default 45,
  p_daily_cost_limit_usd numeric default null,
  p_session_cost_limit_usd numeric default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  enabled boolean;
  consent_at timestamptz;
  current_at timestamptz;
  day_start timestamptz;
  today_count integer;
  session_count integer;
  today_cost numeric;
  session_cost numeric;
  previous public.ai_requests%rowtype;
  reserved_id uuid;
begin
  if uid is null then return jsonb_build_object('action', 'unauthenticated'); end if;
  if p_daily_limit is null or p_daily_limit < 1 or p_session_limit is null or p_session_limit < 1
    or p_pending_seconds is null or p_pending_seconds not between 10 and 600
    or (p_daily_cost_limit_usd is not null and p_daily_cost_limit_usd <= 0)
    or (p_session_cost_limit_usd is not null and p_session_cost_limit_usd <= 0)
    or p_hash is null or p_hash !~ '^[a-f0-9]{64}$'
    or p_completion_hash is null or p_completion_hash !~ '^[a-f0-9]{64}$'
    or p_model is null or length(p_model) not between 1 and 80
  then return jsonb_build_object('action', 'bad_request'); end if;

  perform pg_advisory_xact_lock(hashtextextended('studio-k:vision:' || uid::text, 0));
  select p.ai_enabled, p.ai_consent_at into enabled, consent_at from public.profiles p where p.id = uid for share;
  if enabled is not true then return jsonb_build_object('action', 'ai_disabled'); end if;
  if consent_at is null then return jsonb_build_object('action', 'consent_required'); end if;
  perform 1 from public.conversations where id = p_conversation_id and user_id = uid for share;
  if not found then return jsonb_build_object('action', 'bad_request'); end if;

  current_at := clock_timestamp();
  day_start := date_trunc('day', current_at, 'UTC');

  -- Suppress identical in-flight concurrent chat turn requests (duplicate-submit protection).
  select * into previous from public.ai_requests
    where user_id = uid and request_hash = p_hash and status = 'pending'
      and created_at > current_at - make_interval(secs => p_pending_seconds)
    order by created_at desc limit 1;
  if found then
    return jsonb_build_object('action', 'rate_limited', 'retryAfter',
      greatest(1, ceil(extract(epoch from (previous.created_at + make_interval(secs => p_pending_seconds) - current_at)))));
  end if;

  select count(*), coalesce(sum(cost_usd), 0) into today_count, today_cost
    from public.ai_requests where user_id = uid and created_at >= day_start;
  select count(*), coalesce(sum(cost_usd), 0) into session_count, session_cost
    from public.ai_requests where user_id = uid and conversation_id = p_conversation_id;

  if today_count >= p_daily_limit or (p_daily_cost_limit_usd is not null and today_cost >= p_daily_cost_limit_usd) then
    return jsonb_build_object('action', 'budget_daily', 'retryAfter', ceil(extract(epoch from (day_start + interval '24 hours' - current_at))));
  end if;
  if session_count >= p_session_limit or (p_session_cost_limit_usd is not null and session_cost >= p_session_cost_limit_usd) then
    return jsonb_build_object('action', 'budget_session');
  end if;

  insert into public.ai_requests (user_id, conversation_id, kind, request_hash, status, model, created_at, completion_hash)
    values (uid, p_conversation_id, 'chat', p_hash, 'pending', p_model, current_at, p_completion_hash)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id, 'today', today_count + 1, 'session', session_count + 1);
end;
$$;

revoke execute on function public.reserve_chat_request(uuid, text, text, integer, integer, text, integer, numeric, numeric) from public, anon;
grant execute on function public.reserve_chat_request(uuid, text, text, integer, integer, text, integer, numeric, numeric) to authenticated;
