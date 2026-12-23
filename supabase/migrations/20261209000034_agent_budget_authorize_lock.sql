-- Phase 4.1 hardening: serialise live-session authorisation per user.
-- The original function locked only per record, so simultaneous authorisations of different
-- records could all observe fewer than three live sessions and exceed the three-session
-- ($9.00) limit. A per-user transaction advisory lock closes that race. Per-record locking
-- is retained to serialise against reserve/settle for the same record.

create or replace function public.authorize_agent_budget_session(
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
  -- Serialise authorisation per user so the three-live-session limit cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended('studio-k:agent-budget-user:' || uid::text, 0));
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

revoke execute on function public.authorize_agent_budget_session(text, numeric) from public, anon;
grant execute on function public.authorize_agent_budget_session(text, numeric) to authenticated;
