-- Preserve earlier saved versions of project notes. History is owner-readable and
-- follows the note on deletion, including a project or account purge.
alter table public.project_notes add constraint project_notes_id_user_key unique (id, user_id);

create table public.project_note_revisions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null,
  user_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null check (char_length(body) <= 20000),
  saved_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (note_id, user_id) references public.project_notes (id, user_id) on delete cascade
);
create index project_note_revisions_owner_note_idx
  on public.project_note_revisions (user_id, note_id, created_at desc, id desc);
alter table public.project_note_revisions enable row level security;
create policy project_note_revisions_select on public.project_note_revisions
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.project_note_revisions from public, anon, authenticated;
grant select on public.project_note_revisions to authenticated;

create function public.record_project_note_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.project_note_revisions (note_id, user_id, title, body, saved_at)
    values (old.id, old.user_id, old.title, old.body, old.updated_at);
  return new;
end;
$$;
revoke all on function public.record_project_note_revision() from public, anon, authenticated;

create trigger project_notes_record_revision after update of title, body on public.project_notes
  for each row when (old.title is distinct from new.title or old.body is distinct from new.body)
  execute function public.record_project_note_revision();
