-- Versioned, tamper-evident DesignRecord persistence for the AI architectural coordinator.
-- Rows are owner-scoped. Clients can only SELECT their own rows; every write goes through
-- save_design_record(), which checks the authenticated owner, project ownership, optimistic
-- version, and monotonic scene revisions, and appends an immutable version history row.

create table public.design_records (
  record_id text primary key check (record_id ~ '^[A-Za-z0-9_.:-]{1,120}$'),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid,
  conversation_id text not null check (char_length(conversation_id) between 1 and 120),
  schema_version integer not null default 1 check (schema_version = 1),
  stage text not null check (stage in ('understand', 'design', 'construct', 'inspect', 'critique', 'improve', 'complete', 'paused')),
  status text not null check (status in ('active', 'paused', 'complete', 'failed')),
  version integer not null default 1 check (version >= 1),
  record jsonb not null check (pg_column_size(record) <= 2097152),
  integrity_digest text not null check (integrity_digest ~ '^[a-f0-9]{64}$'),
  integrity_hmac text not null check (integrity_hmac ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (record_id, user_id),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete set null (project_id)
);
create index design_records_user_updated_idx on public.design_records (user_id, updated_at desc);
create index design_records_project_idx on public.design_records (project_id) where project_id is not null;

create table public.design_record_versions (
  id uuid primary key default gen_random_uuid(),
  record_id text not null,
  user_id uuid not null default auth.uid(),
  version integer not null check (version >= 1),
  stage text not null,
  status text not null,
  record jsonb not null check (pg_column_size(record) <= 2097152),
  integrity_digest text not null check (integrity_digest ~ '^[a-f0-9]{64}$'),
  integrity_hmac text not null check (integrity_hmac ~ '^[a-f0-9]{64}$'),
  saved_at timestamptz not null default now(),
  unique (record_id, version),
  unique (record_id, user_id, version),
  foreign key (record_id, user_id) references public.design_records (record_id, user_id) on delete cascade
);
create index design_record_versions_owner_idx on public.design_record_versions (user_id, record_id, version desc);

alter table public.design_records enable row level security;
alter table public.design_record_versions enable row level security;
create policy design_records_select on public.design_records for select to authenticated
  using (user_id = (select auth.uid()));
create policy design_record_versions_select on public.design_record_versions for select to authenticated
  using (user_id = (select auth.uid()));

-- No INSERT/UPDATE/DELETE policies or privileges: writes happen only through the function below.
revoke insert, update, delete, truncate on public.design_records from authenticated, anon;
revoke insert, update, delete, truncate on public.design_record_versions from authenticated, anon;
grant select on public.design_records to authenticated;
grant select on public.design_record_versions to authenticated;

create function public.save_design_record(
  p_record jsonb,
  p_hmac text,
  p_expected_version integer default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_record_id text;
  v_project_text text;
  v_project uuid;
  v_conversation text;
  v_stage text;
  v_status text;
  v_digest text;
  v_scene_revision integer;
  existing public.design_records%rowtype;
  v_version integer;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'code', 'unauthenticated', 'reason', 'Sign in to save a design record.');
  end if;
  if p_record is null or jsonb_typeof(p_record) <> 'object'
    or p_hmac is null or p_hmac !~ '^[a-f0-9]{64}$'
    or pg_column_size(p_record) > 2097152
  then
    return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Invalid design record payload.');
  end if;

  v_record_id := p_record ->> 'recordId';
  v_stage := p_record ->> 'stage';
  v_status := coalesce(p_record ->> 'status', 'active');
  v_digest := p_record ->> 'integrityDigest';
  v_conversation := p_record ->> 'conversationId';
  v_project_text := nullif(p_record ->> 'projectId', '');

  if v_record_id is null or v_record_id !~ '^[A-Za-z0-9_.:-]{1,120}$'
    or (p_record ->> 'schemaVersion') is distinct from '1'
    or (p_record ->> 'userId') is distinct from uid::text
    or v_stage is null or v_stage not in ('understand', 'design', 'construct', 'inspect', 'critique', 'improve', 'complete', 'paused')
    or v_status not in ('active', 'paused', 'complete', 'failed')
    or v_digest is null or v_digest !~ '^[a-f0-9]{64}$'
    or v_conversation is null or char_length(v_conversation) not between 1 and 120
    or (p_expected_version is not null and p_expected_version < 1)
  then
    return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Design record failed server-side validation.');
  end if;

  begin
    v_scene_revision := coalesce((p_record ->> 'sceneRevision')::integer, 0);
  exception when others then
    return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Design record scene revision is invalid.');
  end;
  if v_scene_revision < 0 then
    return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Design record scene revision is invalid.');
  end if;

  if v_project_text is not null then
    if v_project_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'code', 'bad_request', 'reason', 'Design record project is invalid.');
    end if;
    v_project := v_project_text::uuid;
    perform 1 from public.projects p where p.id = v_project and p.user_id = uid;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'forbidden', 'reason', 'Project is not owned by this user.');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('studio-k:design-record:' || v_record_id, 0));

  select * into existing from public.design_records where record_id = v_record_id;
  if found then
    if existing.user_id <> uid then
      return jsonb_build_object('ok', false, 'code', 'forbidden', 'reason', 'Design record belongs to another user.');
    end if;
    if p_expected_version is not null and existing.version <> p_expected_version then
      return jsonb_build_object('ok', false, 'code', 'version_conflict', 'version', existing.version,
        'reason', 'The design record changed in another tab. Reload before saving.');
    end if;
    if existing.project_id is distinct from v_project then
      return jsonb_build_object('ok', false, 'code', 'project_mismatch', 'reason', 'Design record project cannot change.');
    end if;
    if existing.conversation_id is distinct from v_conversation then
      return jsonb_build_object('ok', false, 'code', 'conversation_mismatch', 'reason', 'Design record session cannot change.');
    end if;
    if v_scene_revision < coalesce((existing.record ->> 'sceneRevision')::integer, 0) then
      return jsonb_build_object('ok', false, 'code', 'stale_revision', 'reason', 'Design record revision cannot move backwards. Restore creates a new revision.');
    end if;

    v_version := existing.version + 1;
    update public.design_records set
      stage = v_stage,
      status = v_status,
      version = v_version,
      record = p_record,
      integrity_digest = v_digest,
      integrity_hmac = p_hmac,
      updated_at = now()
    where record_id = v_record_id and user_id = uid;
  else
    v_version := 1;
    insert into public.design_records (record_id, user_id, project_id, conversation_id, schema_version,
      stage, status, version, record, integrity_digest, integrity_hmac)
    values (v_record_id, uid, v_project, v_conversation, 1, v_stage, v_status, 1, p_record, v_digest, p_hmac);
  end if;

  insert into public.design_record_versions (record_id, user_id, version, stage, status, record, integrity_digest, integrity_hmac)
  values (v_record_id, uid, v_version, v_stage, v_status, p_record, v_digest, p_hmac);

  return jsonb_build_object('ok', true, 'recordId', v_record_id, 'version', v_version,
    'stage', v_stage, 'status', v_status, 'updatedAt', now());
end;
$$;

revoke execute on function public.save_design_record(jsonb, text, integer) from public, anon;
grant execute on function public.save_design_record(jsonb, text, integer) to authenticated;
