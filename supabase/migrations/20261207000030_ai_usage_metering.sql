-- Keep owner-scoped metering and in-flight deduplication. Product usage does not impose period quotas.
drop function if exists public.reserve_vision_request(uuid, text, text, text, integer, integer, integer, text);
drop function if exists public.reserve_chat_request(uuid, text, text, integer, integer, text, integer, numeric, numeric);

create function public.reserve_vision_request(
  p_session_id uuid, p_kind text, p_hash text, p_model text,
  p_pending_seconds integer, p_completion_hash text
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

  select * into previous from public.ai_requests
    where user_id = uid and request_hash = p_hash and status = 'pending'
      and created_at > current_at - make_interval(secs => p_pending_seconds)
    order by created_at desc limit 1;
  if found then
    return limits || jsonb_build_object('action', 'rate_limited', 'retryAfter',
      ceil(extract(epoch from (previous.created_at + make_interval(secs => p_pending_seconds) - current_at))));
  end if;

  insert into public.ai_requests (user_id, session_id, kind, request_hash, status, model, created_at, completion_hash)
    values (uid, p_session_id, p_kind, p_hash, 'pending', p_model, current_at, p_completion_hash)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id,
    'today', today_count + 1, 'session', session_count + 1);
end;
$$;

create function public.reserve_chat_request(
  p_conversation_id uuid, p_hash text, p_model text, p_completion_hash text,
  p_pending_seconds integer default 45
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

  -- Suppress identical in-flight concurrent chat turn requests (duplicate-submit protection).
  select * into previous from public.ai_requests
    where user_id = uid and request_hash = p_hash and status = 'pending'
      and created_at > current_at - make_interval(secs => p_pending_seconds)
    order by created_at desc limit 1;
  if found then
    return jsonb_build_object('action', 'rate_limited', 'retryAfter',
      greatest(1, ceil(extract(epoch from (previous.created_at + make_interval(secs => p_pending_seconds) - current_at)))));
  end if;

  insert into public.ai_requests (user_id, conversation_id, kind, request_hash, status, model, created_at, completion_hash)
    values (uid, p_conversation_id, 'chat', p_hash, 'pending', p_model, current_at, p_completion_hash)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id);
end;
$$;

revoke execute on function public.reserve_vision_request(uuid, text, text, text, integer, text) from public, anon;
grant execute on function public.reserve_vision_request(uuid, text, text, text, integer, text) to authenticated;
revoke execute on function public.reserve_chat_request(uuid, text, text, text, integer) from public, anon;
grant execute on function public.reserve_chat_request(uuid, text, text, text, integer) to authenticated;
