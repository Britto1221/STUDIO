-- Studio K schema. Every user-owned row carries user_id; child rows reference their
-- parent through a composite (id, user_id) foreign key, so a row can never point at
-- another user's project or session even if RLS were misconfigured.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profiles (one row per auth user; preferences live here too)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  units text not null default 'metric' check (units in ('metric', 'imperial')),
  ai_enabled boolean not null default false,
  ai_consent_at timestamptz,
  dashboard jsonb not null default '{}'::jsonb,
  storage_bytes bigint not null default 0 check (storage_bytes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------------------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  description text check (char_length(description) <= 4000),
  typology text check (char_length(typology) <= 120),
  location text check (char_length(location) <= 200),
  semester text check (char_length(semester) <= 40),
  subject text check (char_length(subject) <= 120),
  concept text check (char_length(concept) <= 4000),
  site_area_m2 numeric check (site_area_m2 is null or site_area_m2 >= 0),
  start_date date,
  submission_date date,
  status text not null default 'active' check (status in ('planning', 'active', 'review', 'submitted', 'archived')),
  cover_path text,
  custom_properties jsonb not null default '{}'::jsonb,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index projects_user_updated_idx on public.projects (user_id, updated_at desc);
create index projects_user_submission_idx on public.projects (user_id, submission_date) where submission_date is not null;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  parent_id uuid references public.project_tasks (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  notes text check (char_length(notes) <= 8000),
  stage text check (char_length(stage) <= 80),
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  due_date date,
  position integer not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_tasks_project_idx on public.project_tasks (project_id, status, position);
create index project_tasks_user_due_idx on public.project_tasks (user_id, due_date) where status <> 'done';
create index project_tasks_parent_idx on public.project_tasks (parent_id) where parent_id is not null;
create trigger project_tasks_touch before update on public.project_tasks
  for each row execute function public.touch_updated_at();

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  due_date date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_milestones_project_idx on public.project_milestones (project_id, due_date);
create index project_milestones_user_due_idx on public.project_milestones (user_id, due_date) where not done;

create table public.project_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  kind text not null default 'other' check (kind in ('image', 'drawing', 'sketch', 'render', 'reference', 'document', 'other')),
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_files_project_idx on public.project_files (project_id, created_at desc);

create table public.project_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_notes_project_idx on public.project_notes (project_id, updated_at desc);
create trigger project_notes_touch before update on public.project_notes
  for each row execute function public.touch_updated_at();

create table public.project_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  feedback_date date not null default current_date,
  given_by text check (char_length(given_by) <= 120),
  related_to text check (char_length(related_to) <= 200),
  feedback text not null check (char_length(feedback) between 1 and 4000),
  required_correction text check (char_length(required_correction) <= 4000),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_feedback_project_idx on public.project_feedback (project_id, status, feedback_date desc);
create trigger project_feedback_touch before update on public.project_feedback
  for each row execute function public.touch_updated_at();

-- Design memory: one row per specification key. Only provenance = 'confirmed' is authoritative.
create table public.project_specs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null,
  key text not null check (key ~ '^[a-z0-9_.-]{1,80}$'),
  label text not null check (char_length(label) between 1 and 120),
  category text not null default 'general' check (char_length(category) <= 40),
  value jsonb not null,
  unit text check (char_length(unit) <= 20),
  provenance text not null default 'confirmed'
    check (provenance in ('confirmed', 'extracted', 'inferred', 'suggested', 'unknown')),
  source text check (char_length(source) <= 300),
  protected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, key),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_specs_project_idx on public.project_specs (project_id, category);
create trigger project_specs_touch before update on public.project_specs
  for each row execute function public.touch_updated_at();

-- AI never silently overwrites confirmed facts: a non-confirmed write over a confirmed row is rejected.
create or replace function public.guard_confirmed_spec() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.provenance = 'confirmed' and new.provenance <> 'confirmed' then
    raise exception 'confirmed specification % cannot be downgraded', old.key using errcode = '23514';
  end if;
  return new;
end $$;
create trigger project_specs_guard before update on public.project_specs
  for each row execute function public.guard_confirmed_spec();

-- ---------------------------------------------------------------------------
-- calculators
-- ---------------------------------------------------------------------------
create table public.calculator_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  calculator text not null check (calculator ~ '^[a-z0-9-]{1,60}$'),
  label text check (char_length(label) <= 200),
  inputs jsonb not null,
  result jsonb not null,
  summary text not null check (char_length(summary) <= 1000),
  project_id uuid,
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete set null (project_id)
);
create index calculator_entries_user_idx on public.calculator_entries (user_id, created_at desc);
create index calculator_entries_project_idx on public.calculator_entries (project_id) where project_id is not null;

create table public.calculator_favourites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  calculator text not null check (calculator ~ '^[a-z0-9-]{1,60}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, calculator)
);

-- ---------------------------------------------------------------------------
-- vision
-- ---------------------------------------------------------------------------
create table public.vision_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid,
  title text not null default 'Untitled session' check (char_length(title) between 1 and 160),
  task_mode text not null default 'custom',
  depth text not null default 'guided' check (depth in ('quick', 'guided', 'precision')),
  instruction text not null default '' check (char_length(instruction) <= 4000),
  stage text not null default 'input'
    check (stage in ('input', 'analysis', 'clarify', 'constraints', 'prepare', 'geometry', 'prompt', 'verify')),
  -- Validated documents (see src/lib/vision/schemas.ts): analysis, answers, annotations,
  -- transforms, geometry, specs. Stored together because they are always read together.
  state jsonb not null default '{}'::jsonb,
  ai_calls integer not null default 0 check (ai_calls >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete set null (project_id)
);
create index vision_sessions_user_idx on public.vision_sessions (user_id, updated_at desc);
create index vision_sessions_project_idx on public.vision_sessions (project_id) where project_id is not null;
create trigger vision_sessions_touch before update on public.vision_sessions
  for each row execute function public.touch_updated_at();

create table public.vision_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  session_id uuid not null,
  role text not null check (role in (
    'source', 'cleaned', 'annotated', 'constraint_map', 'mask_editable', 'mask_protected',
    'geometry', 'render', 'reference'
  )),
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes bigint not null check (size_bytes >= 0),
  width integer check (width > 0),
  height integer check (height > 0),
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.vision_sessions (id, user_id) on delete cascade
);
create index vision_assets_session_idx on public.vision_assets (session_id, role);

create table public.vision_prompt_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  session_id uuid not null,
  target text not null check (target in ('general', 'chatgpt', 'gemini', 'midjourney', 'sd-flux')),
  label text check (char_length(label) <= 120),
  concise text not null check (char_length(concise) <= 8000),
  detailed text not null check (char_length(detailed) <= 20000),
  constraints_text text not null default '' check (char_length(constraints_text) <= 12000),
  negative text check (char_length(negative) <= 4000),
  edited boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.vision_sessions (id, user_id) on delete cascade
);
create index vision_prompt_versions_session_idx on public.vision_prompt_versions (session_id, created_at desc);

create table public.vision_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  session_id uuid not null,
  render_asset_id uuid references public.vision_assets (id) on delete set null,
  report jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.vision_sessions (id, user_id) on delete cascade
);
create index vision_verifications_session_idx on public.vision_verifications (session_id, created_at desc);

-- ---------------------------------------------------------------------------
-- AI usage ledger: budgets, duplicate suppression and a per-user response cache.
-- Holds no prompt text or image data; response is the validated structured output only.
-- ---------------------------------------------------------------------------
create table public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid references public.vision_sessions (id) on delete set null,
  kind text not null check (kind in ('analyze', 'resolve', 'refine', 'verify')),
  request_hash text not null check (char_length(request_hash) = 64),
  status text not null check (status in ('pending', 'ok', 'error')),
  error_code text check (char_length(error_code) <= 60),
  model text check (char_length(model) <= 80),
  tokens_in integer,
  tokens_out integer,
  response jsonb,
  created_at timestamptz not null default now()
);
create index ai_requests_user_day_idx on public.ai_requests (user_id, created_at desc);
create index ai_requests_hash_idx on public.ai_requests (user_id, request_hash) where status = 'ok';

-- ---------------------------------------------------------------------------
-- Row-level security: owner-only on every table.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'projects', 'project_tasks', 'project_milestones', 'project_files', 'project_notes',
    'project_feedback', 'project_specs', 'calculator_entries', 'calculator_favourites',
    'vision_sessions', 'vision_assets', 'vision_prompt_versions', 'vision_verifications', 'ai_requests'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- storage_bytes is maintained by the server; users may not edit it directly.
revoke update (storage_bytes) on public.profiles from authenticated;

-- AI ledger rows are written by the server with the user's own session; users cannot rewrite history.
drop policy ai_requests_delete on public.ai_requests;

-- ---------------------------------------------------------------------------
-- Storage: one private bucket, objects under "<user_id>/...".
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'studio', 'studio', false, 26214400,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown']
)
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy studio_select on storage.objects for select to authenticated
  using (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy studio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy studio_update on storage.objects for update to authenticated
  using (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy studio_delete on storage.objects for delete to authenticated
  using (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Storage accounting: recomputed from the user's own objects.
create or replace function public.refresh_storage_usage() returns bigint
language plpgsql security definer set search_path = '' as $$
declare total bigint;
begin
  select coalesce(sum((metadata ->> 'size')::bigint), 0) into total
  from storage.objects
  where bucket_id = 'studio' and (storage.foldername(name))[1] = auth.uid()::text;
  update public.profiles set storage_bytes = total where id = auth.uid();
  return total;
end $$;
revoke all on function public.refresh_storage_usage() from public, anon;
grant execute on function public.refresh_storage_usage() to authenticated;
