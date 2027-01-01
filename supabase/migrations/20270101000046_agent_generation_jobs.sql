-- Short-lived distributed generation-job state for LibreChat v0.9.0 two-phase
-- resumable streaming on multi-instance Vercel + Supabase deployments.
-- Strictly RLS-protected per authenticated user (no service-role key required).
-- Never applied automatically against hosted Supabase.

create table if not exists public.agent_generation_jobs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id text not null,
  status text not null default 'active'
    check (status in ('active', 'completed', 'error', 'aborted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);

create index if not exists agent_gen_jobs_user_active_idx
  on public.agent_generation_jobs (user_id, status, expires_at desc);

create index if not exists agent_gen_jobs_expires_idx
  on public.agent_generation_jobs (expires_at);

alter table public.agent_generation_jobs enable row level security;

drop policy if exists "agent_gen_jobs_select_own" on public.agent_generation_jobs;
create policy "agent_gen_jobs_select_own"
  on public.agent_generation_jobs for select
  using (user_id = auth.uid());

drop policy if exists "agent_gen_jobs_insert_own" on public.agent_generation_jobs;
create policy "agent_gen_jobs_insert_own"
  on public.agent_generation_jobs for insert
  with check (user_id = auth.uid());

drop policy if exists "agent_gen_jobs_update_own" on public.agent_generation_jobs;
create policy "agent_gen_jobs_update_own"
  on public.agent_generation_jobs for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "agent_gen_jobs_delete_own" on public.agent_generation_jobs;
create policy "agent_gen_jobs_delete_own"
  on public.agent_generation_jobs for delete
  using (user_id = auth.uid());

-- Ordered SSE event records enabling cross-instance replay & reconnection on Vercel.
create table if not exists public.agent_generation_job_events (
  job_id text not null references public.agent_generation_jobs(id) on delete cascade,
  sequence_number integer not null check (sequence_number >= 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  payload text not null,
  created_at timestamptz not null default now(),
  primary key (job_id, sequence_number)
);

create index if not exists agent_gen_job_events_job_seq_idx
  on public.agent_generation_job_events (job_id, sequence_number asc);

alter table public.agent_generation_job_events enable row level security;

drop policy if exists "agent_gen_job_events_select_own" on public.agent_generation_job_events;
create policy "agent_gen_job_events_select_own"
  on public.agent_generation_job_events for select
  using (user_id = auth.uid());

drop policy if exists "agent_gen_job_events_insert_own" on public.agent_generation_job_events;
create policy "agent_gen_job_events_insert_own"
  on public.agent_generation_job_events for insert
  with check (user_id = auth.uid());

-- Owner-scoped cleanup helper for expired transient jobs (cascade deletes events).
create or replace function public.cleanup_expired_agent_generation_jobs()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_deleted integer := 0;
begin
  if v_owner is null then
    return 0;
  end if;
  delete from public.agent_generation_jobs
   where user_id = v_owner
     and status <> 'active'
     and expires_at < now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_expired_agent_generation_jobs() from public;
grant execute on function public.cleanup_expired_agent_generation_jobs() to authenticated;
