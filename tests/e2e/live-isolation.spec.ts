import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

loadEnvConfig(process.cwd());
const account = { email: process.env.E2E_TEST_EMAIL, password: process.env.E2E_TEST_PASSWORD };
const otherAccount = { email: process.env.E2E_TEST_SECOND_EMAIL, password: process.env.E2E_TEST_SECOND_PASSWORD };
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const enabled = process.env.E2E_LIVE_ISOLATION === "1"
  && url && key && account.email && account.password && otherAccount.email && otherAccount.password;

test("live authenticated users are isolated in PostgREST and private Storage", async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop" || !enabled, "Use two disposable accounts and E2E_LIVE_ISOLATION=1 on a test project.");
  const client = () => createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const owner = client();
  const other = client();
  const anon = client();
  const [first, second] = await Promise.all([
    owner.auth.signInWithPassword({ email: account.email!, password: account.password! }),
    other.auth.signInWithPassword({ email: otherAccount.email!, password: otherAccount.password! }),
  ]);
  const ownerId = first.data.user?.id;
  expect(Boolean(ownerId), "first disposable account signed in").toBe(true);
  expect(Boolean(second.data.user?.id), "second disposable account signed in").toBe(true);
  expect(second.data.user?.id).not.toBe(ownerId);

  const id = randomUUID();
  const path = `${ownerId}/projects/${id}/isolation.txt`;
  const bucket = "studio";
  try {
    const created = await owner.from("projects").insert({ id, name: "Disposable release isolation check" }).select("id").single();
    expect(created.data?.id).toBe(id);
    const ownRow = await owner.from("projects").select("id").eq("id", id).maybeSingle();
    expect(ownRow.data?.id).toBe(id);
    const otherRow = await other.from("projects").select("id").eq("id", id);
    expect(otherRow.error).toBeNull();
    expect(otherRow.data).toEqual([]);

    const uploaded = await owner.storage.from(bucket).upload(path, new Blob(["Studio K release check"]), { contentType: "text/plain" });
    expect(uploaded.error).toBeNull();
    const ownFile = await owner.storage.from(bucket).download(path);
    expect(await ownFile.data?.text()).toBe("Studio K release check");
    const otherFiles = await other.storage.from(bucket).list(`${ownerId}/projects/${id}`);
    expect(otherFiles.error || otherFiles.data?.length === 0).toBeTruthy();
    expect((await other.storage.from(bucket).download(path)).error).toBeTruthy();
    expect((await other.storage.from(bucket).createSignedUrl(path, 30)).error).toBeTruthy();
    expect((await anon.storage.from(bucket).download(path)).error).toBeTruthy();
  } finally {
    await owner.storage.from(bucket).remove([path]);
    await owner.from("projects").delete().eq("id", id);
  }
});
