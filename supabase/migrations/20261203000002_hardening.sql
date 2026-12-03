-- Column-level REVOKE has no effect while Supabase's table-level UPDATE grant exists,
-- so enforce server-maintained columns with triggers instead.

-- profiles.storage_bytes is only changed by refresh_storage_usage() (SECURITY DEFINER, runs as owner).
create or replace function public.guard_profile_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.storage_bytes is distinct from old.storage_bytes and current_user in ('authenticated', 'anon') then
    new.storage_bytes := old.storage_bytes;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_columns();

-- The AI ledger is append-only in its identity fields: status/tokens/response may be completed,
-- but what was asked and when cannot be rewritten (budgets count these rows).
create or replace function public.guard_ai_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := old.created_at;
  new.kind := old.kind;
  new.request_hash := old.request_hash;
  new.user_id := old.user_id;
  return new;
end $$;
create trigger ai_requests_guard before update on public.ai_requests
  for each row execute function public.guard_ai_request();
