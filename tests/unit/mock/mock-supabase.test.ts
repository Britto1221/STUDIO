// Checks the local Supabase stand-in with the real client library, so browser audits
// against it exercise the same RLS policies as production.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startMockSupabase, TEST_USERS } from "../../mock-supabase/server.mjs";

let mock: { url: string; close(): Promise<void> };
let a: SupabaseClient, b: SupabaseClient;
const client = () => createClient(mock.url, "mock-key", { auth: { persistSession: false, autoRefreshToken: false } });

beforeAll(async () => {
  mock = await startMockSupabase({ port: 0, log: false });
  a = client(); b = client();
  expect((await a.auth.signInWithPassword({ email: TEST_USERS[0].email, password: TEST_USERS[0].password })).error).toBeNull();
  expect((await b.auth.signInWithPassword({ email: TEST_USERS[1].email, password: TEST_USERS[1].password })).error).toBeNull();
}, 60_000);
afterAll(() => mock.close());

it("rejects wrong passwords and sign-ups", async () => {
  expect((await client().auth.signInWithPassword({ email: TEST_USERS[0].email, password: "wrong-password" })).error).not.toBeNull();
  expect((await client().auth.signUp({ email: "new@example.test", password: "a-long-password" })).error).not.toBeNull();
});

it("isolates rows by owner through real RLS", async () => {
  const { data: p, error } = await a.from("projects").insert({ name: "Library" }).select("id,name").single();
  expect(error).toBeNull();
  expect((await b.from("projects").select("id")).data).toEqual([]);
  expect((await b.from("projects").update({ name: "x" }).eq("id", p!.id).select()).data).toEqual([]);
  const { count } = await a.from("projects").select("id", { count: "exact", head: true });
  expect(count).toBe(1);
  expect((await a.from("projects").select("id").eq("id", p!.id).maybeSingle()).data?.id).toBe(p!.id);
  expect((await a.from("projects").select("id").eq("name", "none").maybeSingle()).data).toBeNull();
  const fav = await a.from("calculator_favourites").upsert({ calculator: "ramp" }, { onConflict: "user_id,calculator" }).select();
  expect(fav.error).toBeNull();
  const filtered = await a.from("projects").select("id").or("name.eq.Library,name.eq.Other").in("status", ["active", "planning"]).order("created_at", { ascending: false });
  expect(filtered.data).toHaveLength(1);
});

it("stores private files per user and signs URLs", async () => {
  const uid = (await a.auth.getUser()).data.user!.id;
  const path = `${uid}/projects/x/plan.png`;
  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])], { type: "image/png" });
  expect((await a.storage.from("studio").upload(path, png, { contentType: "image/png" })).error).toBeNull();
  expect((await b.storage.from("studio").upload(path.replace(uid, "evil"), png)).error).not.toBeNull();
  expect((await b.storage.from("studio").createSignedUrl(path, 60)).data).toBeNull();
  const signed = await a.storage.from("studio").createSignedUrl(path, 60);
  const res = await fetch(signed.data!.signedUrl);
  expect(res.status).toBe(200);
  expect((await res.arrayBuffer()).byteLength).toBe(10);
  expect((await a.storage.from("studio").info(path)).data?.size).toBe(10);
  expect((await a.storage.from("studio").list(`${uid}/projects`)).data?.map((x) => x.name)).toEqual(["x"]);
  expect(Number((await a.rpc("refresh_storage_usage")).data)).toBe(10);
  expect((await a.storage.from("studio").remove([path])).error).toBeNull();
});
