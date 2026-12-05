-- Conversational Studio persistence: owner-scoped conversations, chat messages, and saved artifacts
-- (3D models, palettes, material boards, calculations, design sheets, comparisons, documents, renders).

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid,
  title text not null default 'New conversation' check (char_length(title) between 1 and 160),
  summary text check (char_length(summary) <= 2000),
  model_id uuid,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete set null (project_id)
);

create index conversations_user_updated_idx on public.conversations (user_id, updated_at desc);
create index conversations_project_idx on public.conversations (project_id) where project_id is not null;
create trigger conversations_touch before update on public.conversations
  for each row execute function public.touch_updated_at();

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  conversation_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null default '' check (char_length(content) <= 40000),
  attachments jsonb not null default '[]'::jsonb,
  blocks jsonb not null default '[]'::jsonb,
  tool_calls jsonb not null default '[]'::jsonb,
  error_code text check (char_length(error_code) <= 80),
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete cascade
);

create index chat_messages_conversation_idx on public.chat_messages (conversation_id, created_at asc);
create index chat_messages_user_idx on public.chat_messages (user_id, created_at desc);

create table public.artifacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conversation_id uuid,
  message_id uuid,
  project_id uuid,
  kind text not null check (kind in (
    '3d_model', 'palette', 'material_board', 'calculation', 'sheet', 'comparison', 'document', 'render', 'checklist'
  )),
  title text not null check (char_length(title) between 1 and 200),
  summary text not null default '' check (char_length(summary) <= 2000),
  version integer not null default 1 check (version >= 1),
  parent_id uuid,
  payload jsonb not null default '{}'::jsonb,
  thumbnail_url text check (char_length(thumbnail_url) <= 400000),
  camera_state jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete set null (conversation_id),
  foreign key (message_id, user_id) references public.chat_messages (id, user_id) on delete set null (message_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete set null (project_id),
  foreign key (parent_id, user_id) references public.artifacts (id, user_id) on delete set null (parent_id)
);

create index artifacts_user_updated_idx on public.artifacts (user_id, updated_at desc);
create index artifacts_conversation_idx on public.artifacts (conversation_id) where conversation_id is not null;
create index artifacts_project_idx on public.artifacts (project_id) where project_id is not null;
create index artifacts_kind_idx on public.artifacts (user_id, kind, updated_at desc);
create trigger artifacts_touch before update on public.artifacts
  for each row execute function public.touch_updated_at();

alter table public.ai_requests drop constraint if exists ai_requests_kind_check;
alter table public.ai_requests add constraint ai_requests_kind_check
  check (kind in ('analyze', 'resolve', 'refine', 'verify', 'edit', 'chat'));

do $$
declare t text;
begin
  foreach t in array array['conversations', 'chat_messages', 'artifacts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Chat and Vision share the daily ledger and the same per-user reservation lock.
-- Retain ledger rows if a conversation is deleted, while dropping the association.
alter table public.ai_requests add column conversation_id uuid references public.conversations(id) on delete set null;
create index ai_requests_conversation_idx on public.ai_requests (user_id, conversation_id) where conversation_id is not null;

create function public.reserve_chat_request(
  p_conversation_id uuid, p_hash text, p_model text, p_daily_limit integer,
  p_session_limit integer, p_completion_hash text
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
  reserved_id uuid;
begin
  if uid is null then return jsonb_build_object('action', 'unauthenticated'); end if;
  if p_daily_limit is null or p_daily_limit < 1 or p_session_limit is null or p_session_limit < 1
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
  select count(*) into today_count from public.ai_requests where user_id = uid and created_at >= day_start;
  select count(*) into session_count from public.ai_requests where user_id = uid and conversation_id = p_conversation_id;
  if today_count >= p_daily_limit then
    return jsonb_build_object('action', 'budget_daily', 'retryAfter', ceil(extract(epoch from (day_start + interval '24 hours' - current_at))));
  end if;
  if session_count >= p_session_limit then return jsonb_build_object('action', 'budget_session'); end if;
  insert into public.ai_requests (user_id, conversation_id, kind, request_hash, status, model, created_at, completion_hash)
    values (uid, p_conversation_id, 'chat', p_hash, 'pending', p_model, current_at, p_completion_hash)
    returning id into reserved_id;
  return jsonb_build_object('action', 'call', 'requestId', reserved_id, 'today', today_count + 1, 'session', session_count + 1);
end;
$$;
revoke execute on function public.reserve_chat_request(uuid, text, text, integer, integer, text) from public, anon;
grant execute on function public.reserve_chat_request(uuid, text, text, integer, integer, text) to authenticated;
