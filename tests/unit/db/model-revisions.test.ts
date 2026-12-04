/**
 * Project model revisions: the trigger records the previous reviewed model when it changes,
 * owners can read only their own history, and nothing else is writable from the client.
 * Same harness as rls.test.ts (the real migrations on PGlite, stand-in Supabase auth/roles).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const KEY = "building.geometry.reference";

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, metadata jsonb, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
`;

// Mirrors rls.test.ts. The migration's own revokes are re-applied after this, because the
// broad grant below would otherwise hide a missing privilege restriction.
const GRANTS = `
grant usage on schema public, auth, storage to authenticated, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on all functions in schema auth to authenticated;
revoke all on public.project_model_revisions from authenticated;
grant select on public.project_model_revisions to authenticated;
`;

let db: PGlite;

async function as<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  await db.exec("set role authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
const q = (sql: string, params: unknown[] = []) => db.query<Record<string, unknown>>(sql, params);

const OLD_MODEL = { units: "m", floor: [[0, 0], [6, 0], [6, 4], [0, 4]], walls: [] };
const NEW_MODEL = { units: "m", floor: [[0, 0], [7, 0], [7, 4], [0, 4]], walls: [] };

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(dir, f), "utf8"));
  }
  await db.exec(GRANTS);
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.test'), ('${B}', 'b@example.test');`);
}, 60_000);

describe("project model revisions", () => {
  let pid = "";
  it("sets up a project with a reviewed model", async () => {
    const r = await as(A, () => q("insert into public.projects (name) values ('Revisions') returning id"));
    pid = String(r.rows[0].id);
    await as(A, () =>
      q(
        `insert into public.project_specs (project_id, key, label, value, provenance) values ($1, '${KEY}', 'Reviewed model', $2::jsonb, 'confirmed')`,
        [pid, JSON.stringify(OLD_MODEL)],
      ),
    );
    expect((await q("select count(*)::int as n from public.project_model_revisions")).rows[0].n).toBe(0);
  });

  it("records the previous model when the reviewed model changes", async () => {
    await as(A, () => q(`update public.project_specs set value = $1::jsonb where project_id = $2 and key = '${KEY}'`, [JSON.stringify(NEW_MODEL), pid]));
    const rows = await as(A, () => q("select label, geometry from public.project_model_revisions where project_id = $1", [pid]));
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].label).toBe("Previous reviewed model");
    expect(rows.rows[0].geometry).toEqual(OLD_MODEL);
  });

  it("does not record a revision when the value is unchanged", async () => {
    await as(A, () => q(`update public.project_specs set value = $1::jsonb where project_id = $2 and key = '${KEY}'`, [JSON.stringify(NEW_MODEL), pid]));
    const n = await as(A, () => q("select count(*)::int as n from public.project_model_revisions where project_id = $1", [pid]));
    expect(n.rows[0].n).toBe(1);
  });

  it("does not record revisions for other specs", async () => {
    await as(A, () =>
      q(`insert into public.project_specs (project_id, key, label, value, provenance) values ($1, 'floor.height', 'Floor height', '"3.2"', 'confirmed')`, [pid]),
    );
    await as(A, () => q(`update public.project_specs set value = '"3.3"' where project_id = $1 and key = 'floor.height'`, [pid]));
    const n = await as(A, () => q("select count(*)::int as n from public.project_model_revisions where project_id = $1", [pid]));
    expect(n.rows[0].n).toBe(1);
  });

  it("shows the history only to its owner", async () => {
    const seenByB = await as(B, () => q("select id from public.project_model_revisions"));
    expect(seenByB.rows).toHaveLength(0);
    const seenByA = await as(A, () => q("select id from public.project_model_revisions"));
    expect(seenByA.rows).toHaveLength(1);
  });

  it("does not let a client write, change or remove history", async () => {
    await expect(
      as(A, () => q("insert into public.project_model_revisions (project_id, user_id, label, geometry, saved_at) values ($1, $2, 'forged', '{}'::jsonb, now())", [pid, A])),
    ).rejects.toThrow();
    // Denied by privilege (no UPDATE/DELETE grant), so the statement errors rather than matching zero rows.
    await expect(
      as(A, () => q("update public.project_model_revisions set label = 'edited' where project_id = $1 returning id", [pid])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(A, () => q("delete from public.project_model_revisions where project_id = $1 returning id", [pid])),
    ).rejects.toThrow(/permission denied/);
  });

  it("removes history with its project", async () => {
    await as(A, () => q("delete from public.projects where id = $1", [pid]));
    const n = await q("select count(*)::int as n from public.project_model_revisions where project_id = $1", [pid]);
    expect(n.rows[0].n).toBe(0);
  });
});
