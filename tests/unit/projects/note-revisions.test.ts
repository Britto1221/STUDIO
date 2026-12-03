import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const note = "00000000-0000-4000-8000-000000000003";

it("records previous note content once per change and exposes it only to the owner", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      create table public.project_notes (
        id uuid primary key, user_id uuid not null, title text not null, body text not null,
        updated_at timestamptz not null default now()
      );
      alter table public.project_notes enable row level security;
      create policy notes_owner on public.project_notes for all to authenticated using (user_id = auth.uid());
      grant select, update, delete on public.project_notes to authenticated;
      insert into public.project_notes (id, user_id, title, body)
        values ('${note}', '${owner}', 'Site', 'Main entry on east boundary');
    `);
    await db.exec(readFileSync("supabase/migrations/20261203000024_note_revision_history.sql", "utf8"));
    const as = (user: string) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user}', false); set role authenticated;`);
    await as(owner);
    await db.query("update public.project_notes set body = 'Main entry on west boundary' where id = $1", [note]);
    await db.query("update public.project_notes set body = 'Main entry on west boundary' where id = $1", [note]);
    const history = await db.query("select title, body, saved_at from public.project_note_revisions where note_id = $1", [note]);
    expect(history.rows).toHaveLength(1);
    expect(history.rows[0]).toMatchObject({ title: "Site", body: "Main entry on east boundary" });
    await expect(db.query("update public.project_note_revisions set body = 'Forged version'")).rejects.toThrow(/permission denied/);
    await as(other);
    expect((await db.query("select id from public.project_note_revisions")).rows).toHaveLength(0);
    await as(owner);
    await db.query("delete from public.project_notes where id = $1", [note]);
    expect((await db.query("select id from public.project_note_revisions")).rows).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 20_000);
