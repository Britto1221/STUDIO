-- Reserve quota before a provider call. An owner-scoped transaction lock serializes
-- cache lookup, duplicate suppression and counting across parallel app instances.
drop policy ai_requests_insert on public.ai_requests;
drop policy ai_requests_update on public.ai_requests;
revoke insert, update, delete on public.ai_requests from authenticated, anon;

alter table public.ai_requests add column completion_hash text;
create index ai_requests_session_idx on public.ai_requests (user_id, session_id);
create index ai_requests_pending_idx on public.ai_requests (user_id, request_hash, created_at desc)
  where status = 'pending';

create function public.reserve_vision_request(
  p_session_id uuid, p_kind text, p_hash text, p_model text,
  p_daily_limit integer, p_session_limit integer, p_pending_seconds integer, p_completion_hash text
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
  if p_daily_limit is null or p_daily_limit < 1 or p_session_limit is null or p_session_limit < 1
    or p_pending_seconds is null or p_pending_seconds not between 60 and 600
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

  if today_count >= p_daily_limit then
    return limits || jsonb_build_object('action', 'budget_daily', 'retryAfter',
      ceil(extract(epoch from (day_start + interval '24 hours' - current_at))));
  end if;
  if session_count >= p_session_limit then
    return limits || jsonb_build_object('action', 'budget_session');
  end if;

  insert into public.ai_requests (user_id, session_id, kind, request_hash, status, model, created_at, completion_hash)
    values (uid, p_session_id, p_kind, p_hash, 'pending', p_model, current_at, p_completion_hash)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id,
    'today', today_count + 1, 'session', session_count + 1);
end;
$$;

create function public.finish_vision_request(
  p_id uuid, p_token text, p_response jsonb, p_error text, p_tokens_in integer, p_tokens_out integer
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or length(p_token) <> 36
    or (p_response is null) = (p_error is null)
    or length(p_response::text) > 350000
  then return false; end if;

  update public.ai_requests set
    status = case when p_error is null then 'ok' else 'error' end,
    response = p_response,
    error_code = p_error,
    tokens_in = p_tokens_in,
    tokens_out = p_tokens_out,
    completion_hash = null
  where id = p_id and user_id = auth.uid() and status = 'pending'
    and completion_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  return found;
end;
$$;

revoke execute on function public.reserve_vision_request(uuid, text, text, text, integer, integer, integer, text) from public, anon;
revoke execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer) from public, anon;
grant execute on function public.reserve_vision_request(uuid, text, text, text, integer, integer, integer, text) to authenticated;
grant execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer) to authenticated;
