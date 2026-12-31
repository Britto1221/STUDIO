-- Durable single-user storage for Studio's /admin Personal Control Centre.
-- Never applied automatically against hosted Supabase. Local/staging migrations only.
-- Prompt Inspector snapshots intentionally remain ephemeral (not persisted here).

create table if not exists public.admin_personality_versions (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  version integer not null check (version >= 1),
  content text not null check (char_length(content) between 40 and 16000),
  note text not null default '',
  author text not null,
  is_active boolean not null default false,
  is_default boolean not null default false,
  rolled_back_from_version integer,
  created_at timestamptz not null default now()
);

create unique index if not exists admin_personality_owner_version_uidx
  on public.admin_personality_versions (owner_id, version);

create unique index if not exists admin_personality_single_active_uidx
  on public.admin_personality_versions (owner_id)
  where is_active;

create index if not exists admin_personality_owner_created_idx
  on public.admin_personality_versions (owner_id, created_at desc);

alter table public.admin_personality_versions enable row level security;

drop policy if exists "admin_personality_select_own" on public.admin_personality_versions;
create policy "admin_personality_select_own"
  on public.admin_personality_versions for select
  using (owner_id = auth.uid());

drop policy if exists "admin_personality_insert_own" on public.admin_personality_versions;
create policy "admin_personality_insert_own"
  on public.admin_personality_versions for insert
  with check (owner_id = auth.uid());

drop policy if exists "admin_personality_update_own" on public.admin_personality_versions;
create policy "admin_personality_update_own"
  on public.admin_personality_versions for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "admin_personality_delete_own" on public.admin_personality_versions;
create policy "admin_personality_delete_own"
  on public.admin_personality_versions for delete
  using (owner_id = auth.uid());

-- Atomic transactional save: guarantees previous-version deactivation and new-version
-- activation happen inside one transaction with advisory locking and optimistic version check.
create or replace function public.save_admin_personality_version(
  p_id text,
  p_content text,
  p_note text,
  p_author text,
  p_expected_version integer default null
)
returns public.admin_personality_versions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_latest integer := 0;
  v_row public.admin_personality_versions;
begin
  if v_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':admin_personality', 0));

  select coalesce(max(version), 0)
    into v_latest
    from public.admin_personality_versions
    where owner_id = v_owner;

  if p_expected_version is not null and p_expected_version <> v_latest then
    raise exception 'personality_version_conflict: expected %, latest %', p_expected_version, v_latest
      using errcode = '40001';
  end if;

  update public.admin_personality_versions
     set is_active = false
   where owner_id = v_owner
     and is_active = true;

  insert into public.admin_personality_versions (
    id, owner_id, version, content, note, author, is_active, is_default
  ) values (
    p_id, v_owner, v_latest + 1, p_content, coalesce(p_note, ''), p_author, true, false
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- Atomic transactional rollback: creates a new active revision referencing the target version.
create or replace function public.rollback_admin_personality_version(
  p_new_id text,
  p_target_version_id text,
  p_author text
)
returns public.admin_personality_versions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_latest integer := 0;
  v_target public.admin_personality_versions;
  v_row public.admin_personality_versions;
begin
  if v_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':admin_personality', 0));

  select *
    into v_target
    from public.admin_personality_versions
    where id = p_target_version_id
      and owner_id = v_owner;

  if not found then
    raise exception 'Target personality version not found' using errcode = 'P0002';
  end if;

  select coalesce(max(version), 0)
    into v_latest
    from public.admin_personality_versions
    where owner_id = v_owner;

  update public.admin_personality_versions
     set is_active = false
   where owner_id = v_owner
     and is_active = true;

  insert into public.admin_personality_versions (
    id, owner_id, version, content, note, author, is_active, is_default, rolled_back_from_version
  ) values (
    p_new_id,
    v_owner,
    v_latest + 1,
    v_target.content,
    'Rolled back to v' || v_target.version::text,
    p_author,
    true,
    v_target.is_default,
    v_target.version
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.save_admin_personality_version(text, text, text, text, integer) from public;
grant execute on function public.save_admin_personality_version(text, text, text, text, integer) to authenticated;

revoke all on function public.rollback_admin_personality_version(text, text, text) from public;
grant execute on function public.rollback_admin_personality_version(text, text, text) to authenticated;

-- Append-only secret-free administrative audit log.
create table if not exists public.admin_audit_events (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  actor text not null,
  action text not null,
  target text not null,
  summary text not null,
  status text not null default 'ok' check (status in ('ok', 'error')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_owner_created_idx
  on public.admin_audit_events (owner_id, created_at desc);

alter table public.admin_audit_events enable row level security;

drop policy if exists "admin_audit_select_own" on public.admin_audit_events;
create policy "admin_audit_select_own"
  on public.admin_audit_events for select
  using (owner_id = auth.uid());

drop policy if exists "admin_audit_insert_own" on public.admin_audit_events;
create policy "admin_audit_insert_own"
  on public.admin_audit_events for insert
  with check (owner_id = auth.uid());
