-- Earlier saved versions of a project's reviewed architectural model. A bad edit can be undone from
-- here, and a model developed across sessions keeps the geometry it had before each change.
-- Owner-readable only, and it follows the project on deletion or an account purge.
create table public.project_model_revisions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  label text not null check (char_length(label) between 1 and 120),
  geometry jsonb not null check (jsonb_typeof(geometry) = 'object' and pg_column_size(geometry) <= 2000000),
  saved_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);
create index project_model_revisions_owner_idx
  on public.project_model_revisions (user_id, project_id, created_at desc, id desc);
alter table public.project_model_revisions enable row level security;
create policy project_model_revisions_select on public.project_model_revisions
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.project_model_revisions from public, anon, authenticated;
grant select on public.project_model_revisions to authenticated;

create function public.record_project_model_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.project_model_revisions (project_id, user_id, label, geometry, saved_at)
    values (old.project_id, old.user_id, 'Previous reviewed model', old.value, old.updated_at);
  return new;
end;
$$;
revoke all on function public.record_project_model_revision() from public, anon, authenticated;

create trigger project_specs_record_model_revision after update of value on public.project_specs
  for each row when (old.key = 'building.geometry.reference' and old.value is distinct from new.value)
  execute function public.record_project_model_revision();
