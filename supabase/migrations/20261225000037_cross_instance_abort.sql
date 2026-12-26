-- Cross-instance generation abort coordination so /abort on Instance B
-- terminates an active OpenRouter stream running on Instance A.

create table if not exists public.ai_generation_aborts (
  abort_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id text not null,
  generation_id text,
  created_at timestamptz not null default now()
);

create index if not exists ai_generation_aborts_lookup_idx
  on public.ai_generation_aborts (user_id, conversation_id, created_at desc);

alter table public.ai_generation_aborts enable row level security;

drop policy if exists ai_generation_aborts_select on public.ai_generation_aborts;
create policy ai_generation_aborts_select on public.ai_generation_aborts
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete, truncate on public.ai_generation_aborts from authenticated, anon;
grant select on public.ai_generation_aborts to authenticated;

create or replace function public.request_generation_abort(
  p_conversation_id text,
  p_generation_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  inserted_row public.ai_generation_aborts;
begin
  if uid is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;

  insert into public.ai_generation_aborts (user_id, conversation_id, generation_id)
  values (uid, p_conversation_id, p_generation_id)
  returning * into inserted_row;

  return to_jsonb(inserted_row);
end;
$$;

grant execute on function public.request_generation_abort(text, text) to authenticated;
