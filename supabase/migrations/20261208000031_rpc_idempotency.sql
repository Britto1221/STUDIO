-- Request reservation, completion, and atomic artifact reply idempotency for transient RPC retries.
alter table public.ai_requests add column if not exists attempt_id uuid;
alter table public.ai_requests add column if not exists completed_token_hash text;

create or replace function public.guard_ai_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := old.created_at;
  new.kind := old.kind;
  new.request_hash := old.request_hash;
  new.user_id := old.user_id;
  new.attempt_id := old.attempt_id;
  return new;
end $$;

drop function if exists public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer, numeric);
create function public.finish_vision_request(
  p_id uuid, p_token text, p_response jsonb, p_error text, p_tokens_in integer, p_tokens_out integer,
  p_thinking_tokens integer default null, p_cost_usd numeric default null,
  p_idempotent boolean default false
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_token_hash text;
  v_target_status text;
begin
  if auth.uid() is null or p_token is null or length(p_token) <> 36
    or (p_response is null) = (p_error is null)
    or length(p_response::text) > 350000
    or p_tokens_in < 0 or p_tokens_out < 0 or p_thinking_tokens < 0 or p_cost_usd < 0
  then return false; end if;

  v_token_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  v_target_status := case when p_error is null then 'ok' else 'error' end;

  update public.ai_requests set
    status = v_target_status,
    response = p_response, error_code = p_error,
    tokens_in = p_tokens_in, tokens_out = p_tokens_out, thinking_tokens = p_thinking_tokens,
    cost_usd = p_cost_usd,
    completed_token_hash = v_token_hash,
    completion_hash = null
  where id = p_id and user_id = auth.uid() and status = 'pending'
    and completion_hash = v_token_hash;
  if found then return true; end if;
  if coalesce(p_idempotent, false) is not true then return false; end if;

  -- Idempotent recovery when the first completion update committed but its HTTP response was lost.
  perform 1 from public.ai_requests
    where id = p_id and user_id = auth.uid()
      and status = v_target_status
      and completed_token_hash = v_token_hash;
  return found;
end;
$$;

revoke execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer, numeric, boolean) from public, anon;
grant execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer, numeric, boolean) to authenticated;

drop function if exists public.reserve_vision_request(uuid, text, text, text, integer, text);
create function public.reserve_vision_request(
  p_session_id uuid, p_kind text, p_hash text, p_model text,
  p_pending_seconds integer, p_completion_hash text,
  p_attempt_id uuid default null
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
  previous public.ai_requests%rowtype;
  reserved_id uuid;
  limits jsonb;
begin
  if uid is null then return jsonb_build_object('action', 'unauthenticated'); end if;
  if p_pending_seconds is null or p_pending_seconds not between 60 and 600
    or p_kind is null or p_kind not in ('analyze', 'resolve', 'refine', 'verify', 'edit')
    or p_model is null or length(p_model) not between 1 and 80
    or p_hash is null or p_hash !~ '^[a-f0-9]{64}$'
    or p_completion_hash is null or p_completion_hash !~ '^[a-f0-9]{64}$'
  then
    return jsonb_build_object('action', 'bad_request');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('studio-k:vision:' || uid::text, 0));
  select p.ai_enabled, p.ai_consent_at into enabled, consent_at
    from public.profiles p where p.id = uid for share;
  if enabled is not true then return jsonb_build_object('action', 'ai_disabled'); end if;
  if consent_at is null then return jsonb_build_object('action', 'consent_required'); end if;
  perform 1 from public.vision_sessions where id = p_session_id and user_id = uid for share;
  if not found then return jsonb_build_object('action', 'bad_request'); end if;

  current_at := clock_timestamp();
  day_start := date_trunc('day', current_at, 'UTC');
  select count(*) into today_count from public.ai_requests where user_id = uid and created_at >= day_start;
  select count(*) into session_count from public.ai_requests where user_id = uid and session_id = p_session_id;
  limits := jsonb_build_object('today', today_count, 'session', session_count);

  select * into previous from public.ai_requests
    where user_id = uid and request_hash = p_hash and status = 'ok' and response is not null
    order by created_at desc limit 1;
  if found then
    return limits || jsonb_build_object('action', 'cached', 'response', previous.response);
  end if;

  if p_attempt_id is not null then
    select * into previous from public.ai_requests
      where user_id = uid and attempt_id = p_attempt_id
        and request_hash = p_hash and completion_hash = p_completion_hash and status = 'pending'
      order by created_at desc limit 1;
    if found then
      return limits || jsonb_build_object('action', 'call', 'requestId', previous.id);
    end if;
  end if;

  select * into previous from public.ai_requests
    where user_id = uid and request_hash = p_hash and status = 'pending'
      and created_at > current_at - make_interval(secs => p_pending_seconds)
    order by created_at desc limit 1;
  if found then
    return limits || jsonb_build_object('action', 'rate_limited', 'retryAfter',
      ceil(extract(epoch from (previous.created_at + make_interval(secs => p_pending_seconds) - current_at))));
  end if;

  insert into public.ai_requests (user_id, session_id, kind, request_hash, status, model, created_at, completion_hash, attempt_id)
    values (uid, p_session_id, p_kind, p_hash, 'pending', p_model, current_at, p_completion_hash, p_attempt_id)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id,
    'today', today_count + 1, 'session', session_count + 1);
end;
$$;

drop function if exists public.reserve_chat_request(uuid, text, text, text, integer);
create function public.reserve_chat_request(
  p_conversation_id uuid, p_hash text, p_model text, p_completion_hash text,
  p_pending_seconds integer default 45,
  p_attempt_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  enabled boolean;
  consent_at timestamptz;
  current_at timestamptz;
  previous public.ai_requests%rowtype;
  reserved_id uuid;
begin
  if uid is null then return jsonb_build_object('action', 'unauthenticated'); end if;
  if p_pending_seconds is null or p_pending_seconds not between 10 and 600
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

  if p_attempt_id is not null then
    select * into previous from public.ai_requests
      where user_id = uid and attempt_id = p_attempt_id
        and request_hash = p_hash and completion_hash = p_completion_hash and status = 'pending'
      order by created_at desc limit 1;
    if found then
      return jsonb_build_object('action', 'call', 'requestId', previous.id);
    end if;
  end if;

  -- Suppress identical in-flight concurrent chat turn requests (duplicate-submit protection).
  select * into previous from public.ai_requests
    where user_id = uid and request_hash = p_hash and status = 'pending'
      and created_at > current_at - make_interval(secs => p_pending_seconds)
    order by created_at desc limit 1;
  if found then
    return jsonb_build_object('action', 'rate_limited', 'retryAfter',
      greatest(1, ceil(extract(epoch from (previous.created_at + make_interval(secs => p_pending_seconds) - current_at)))));
  end if;

  insert into public.ai_requests (user_id, conversation_id, kind, request_hash, status, model, created_at, completion_hash, attempt_id)
    values (uid, p_conversation_id, 'chat', p_hash, 'pending', p_model, current_at, p_completion_hash, p_attempt_id)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id);
end;
$$;

revoke execute on function public.reserve_vision_request(uuid, text, text, text, integer, text, uuid) from public, anon;
grant execute on function public.reserve_vision_request(uuid, text, text, text, integer, text, uuid) to authenticated;
revoke execute on function public.reserve_chat_request(uuid, text, text, text, integer, uuid) from public, anon;
grant execute on function public.reserve_chat_request(uuid, text, text, text, integer, uuid) to authenticated;

drop function if exists public.save_chat_artifact_reply(uuid, jsonb, jsonb);
create function public.save_chat_artifact_reply(
  p_conversation_id uuid,
  p_reply jsonb,
  p_artifact jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  conversation public.conversations%rowtype;
  reply public.chat_messages%rowtype;
  artifact_id uuid := (p_artifact ->> 'id')::uuid;
  artifact_kind text := p_artifact ->> 'kind';
  parent_artifact_id uuid := (p_artifact ->> 'parent_id')::uuid;
  artifact_version integer := 1;
begin
  select * into conversation from public.conversations
    where id = p_conversation_id and user_id = (select auth.uid())
    for update;
  if not found then return null; end if;

  -- Idempotent recovery if this exact artifact reply already committed before response delivery.
  select m.* into reply
    from public.artifacts a
    join public.chat_messages m on m.id = a.message_id
    where a.id = artifact_id and a.conversation_id = conversation.id;
  if found then
    return to_jsonb(reply);
  end if;

  if parent_artifact_id is not null then
    select a.version + 1 into artifact_version from public.artifacts a
      where a.id = parent_artifact_id and a.conversation_id = conversation.id
        and a.kind = '3d_model' and artifact_kind in ('3d_model', 'sheet');
    if not found then return null; end if;
    if artifact_kind <> '3d_model' then artifact_version := 1; end if;
  end if;

  insert into public.chat_messages (conversation_id, role, content, blocks, tool_calls, error_code)
    values (conversation.id, 'assistant', p_reply ->> 'content',
      p_reply -> 'blocks', p_reply -> 'tool_calls', p_reply ->> 'error_code')
    returning * into reply;

  insert into public.artifacts (id, conversation_id, message_id, project_id, kind, title,
    summary, version, parent_id, payload, thumbnail_url)
    values (artifact_id, conversation.id, reply.id, conversation.project_id, artifact_kind,
      p_artifact ->> 'title', p_artifact ->> 'summary', artifact_version, parent_artifact_id,
      p_artifact -> 'payload', p_artifact ->> 'thumbnail_url');

  if artifact_kind = '3d_model' then
    update public.conversations set model_id = artifact_id where id = conversation.id;
  end if;
  return to_jsonb(reply);
end;
$$;

revoke execute on function public.save_chat_artifact_reply(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_chat_artifact_reply(uuid, jsonb, jsonb) to authenticated;
