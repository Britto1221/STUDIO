-- Non-destructive performance indexes for Studio hot queries.
-- Review and apply manually in Supabase when ready (not auto-applied to production).

create index if not exists chat_messages_active_branch_created_idx
  on public.chat_messages (conversation_id, created_at asc)
  where is_active_branch = true;

create index if not exists chat_messages_latest_model_idx
  on public.chat_messages (conversation_id, created_at desc)
  where model_name is not null;

create index if not exists conversations_user_active_project_idx
  on public.conversations (user_id, project_id, updated_at desc)
  where archived = false;

create index if not exists agent_generation_jobs_user_active_idx
  on public.agent_generation_jobs (user_id, expires_at desc)
  where status = 'active';
