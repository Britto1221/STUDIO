-- Durable user/workspace/conversation AI model preferences (separate from conversations.model_id artifact UUID).

create table public.model_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scope text not null check (scope in ('global', 'workspace', 'conversation')),
  project_id uuid references public.projects (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete cascade,
  model_name text not null,
  reasoning_effort text check (reasoning_effort in ('low', 'medium', 'high')),
  updated_at timestamptz not null default now(),
  constraint model_preferences_scope_target_check check (
    (scope = 'global' and project_id is null and conversation_id is null) or
    (scope = 'workspace' and project_id is not null and conversation_id is null) or
    (scope = 'conversation' and conversation_id is not null)
  )
);

create unique index model_preferences_global_uidx
  on public.model_preferences (user_id)
  where scope = 'global';

create unique index model_preferences_workspace_uidx
  on public.model_preferences (user_id, project_id)
  where scope = 'workspace' and project_id is not null;

create unique index model_preferences_conversation_uidx
  on public.model_preferences (user_id, conversation_id)
  where scope = 'conversation' and conversation_id is not null;

alter table public.model_preferences enable row level security;

create policy model_preferences_select on public.model_preferences
  for select to authenticated using (user_id = (select auth.uid()));

create policy model_preferences_insert on public.model_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy model_preferences_update on public.model_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy model_preferences_delete on public.model_preferences
  for delete to authenticated using (user_id = (select auth.uid()));
