-- Keep reasoning usage distinct from candidate output; unknown usage remains NULL.
alter table public.ai_requests add column thinking_tokens integer check (thinking_tokens >= 0);

drop function public.finish_vision_request(uuid, text, jsonb, text, integer, integer);
create function public.finish_vision_request(
  p_id uuid, p_token text, p_response jsonb, p_error text, p_tokens_in integer, p_tokens_out integer,
  p_thinking_tokens integer default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or length(p_token) <> 36
    or (p_response is null) = (p_error is null)
    or length(p_response::text) > 350000
    or p_tokens_in < 0 or p_tokens_out < 0 or p_thinking_tokens < 0
  then return false; end if;

  update public.ai_requests set
    status = case when p_error is null then 'ok' else 'error' end,
    response = p_response, error_code = p_error,
    tokens_in = p_tokens_in, tokens_out = p_tokens_out, thinking_tokens = p_thinking_tokens,
    completion_hash = null
  where id = p_id and user_id = auth.uid() and status = 'pending'
    and completion_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  return found;
end;
$$;

revoke execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer) from public, anon;
grant execute on function public.finish_vision_request(uuid, text, jsonb, text, integer, integer, integer) to authenticated;
