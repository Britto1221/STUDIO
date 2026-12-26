import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  resolveEffectiveModelPreference,
  saveModelPreference,
} from "@/features/librechat-integration/model-preferences";

vi.mock("server-only", () => ({}));

describe("Phase 2D.2 — Durable Supabase Model Preferences, Multi-Instance & RLS", () => {
  let mockServer: { close: () => Promise<void> } | null = null;
  let supabaseUrl = "";
  const anonKey = "mock-publishable-key-for-local-tests";

  beforeAll(async () => {
    const { startMockSupabase } = await import("../../mock-supabase/server.mjs");
    const port = 49150 + Math.floor(Math.random() * 500);
    mockServer = await startMockSupabase({ port, host: "127.0.0.1", log: false });
    supabaseUrl = `http://127.0.0.1:${port}`;
  }, 30_000);

  afterAll(async () => {
    if (mockServer) {
      await mockServer.close();
    }
  });

  async function createSignedInInstanceClient(email: string, password: string) {
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    if (signIn.error) throw signIn.error;
    return client;
  }

  it("persists global > workspace > conversation priority across independent instances & enforces RLS", async () => {
    const userAEmail = process.env.E2E_EMAIL ?? "studio@example.test";
    const userAPass = process.env.E2E_PASSWORD ?? "studio-k-test-pass";
    const instanceA = await createSignedInInstanceClient(userAEmail, userAPass);
    const instanceB = await createSignedInInstanceClient(userAEmail, userAPass);
    const userBClient = await createSignedInInstanceClient("other@example.test", "other-user-test-pass");

    // Create project & conversation owned by User A on Instance A
    const { data: project, error: projErr } = await instanceA
      .from("projects")
      .insert({ name: "Villa Workspace" })
      .select("id")
      .single();
    expect(projErr).toBeNull();
    const projectId = (project as { id: string }).id;

    const { data: convo, error: convoErr } = await instanceA
      .from("conversations")
      .insert({ title: "Courtyard Session", project_id: projectId })
      .select("id")
      .single();
    expect(convoErr).toBeNull();
    const conversationId = (convo as { id: string }).id;

    // 1. Default fallback
    expect(await resolveEffectiveModelPreference(instanceB, { conversationId, projectId })).toMatchObject({
      modelName: "Sonnet 5.6",
      source: "default",
    });

    // 2. Global preference set on Instance A, read on Instance B
    const globalSave = await saveModelPreference(instanceA, {
      scope: "global",
      modelName: "Luna 6",
    });
    expect(globalSave.ok).toBe(true);
    expect(await resolveEffectiveModelPreference(instanceB, { conversationId, projectId })).toMatchObject({
      modelName: "Luna 6",
      source: "global",
    });

    // 3. Workspace preference overrides global
    const wsSave = await saveModelPreference(instanceA, {
      scope: "workspace",
      projectId,
      modelName: "Sol 6.2",
    });
    expect(wsSave.ok).toBe(true);
    expect(await resolveEffectiveModelPreference(instanceB, { conversationId, projectId })).toMatchObject({
      modelName: "Sol 6.2",
      source: "workspace",
    });

    // 4. Conversation override takes highest priority
    const convoSave = await saveModelPreference(instanceA, {
      scope: "conversation",
      conversationId,
      modelName: "Opus 5.6",
      reasoningEffort: "high",
    });
    expect(convoSave.ok).toBe(true);
    expect(await resolveEffectiveModelPreference(instanceB, { conversationId, projectId })).toMatchObject({
      modelName: "Opus 5.6",
      reasoningEffort: "high",
      source: "conversation",
    });

    // 5. Update to Sonnet 5.6 on Instance A, verify Instance B reads updated preference
    const updateSave = await saveModelPreference(instanceA, {
      scope: "conversation",
      conversationId,
      modelName: "Sonnet 5.6",
    });
    expect(updateSave.ok).toBe(true);
    expect(await resolveEffectiveModelPreference(instanceB, { conversationId, projectId })).toMatchObject({
      modelName: "Sonnet 5.6",
      source: "conversation",
    });

    // 6. Invalid model & invalid reasoning effort are rejected
    expect(
      (await saveModelPreference(instanceA, { scope: "global", modelName: "bad-model" })).ok,
    ).toBe(false);
    expect(
      (
        await saveModelPreference(instanceA, {
          scope: "global",
          modelName: "Haiku 5.6",
          reasoningEffort: "high",
        })
      ).ok,
    ).toBe(false);

    // 7. Cross-user RLS isolation: User B cannot see User A's preferences
    const userBResolved = await resolveEffectiveModelPreference(userBClient, {
      conversationId,
      projectId,
    });
    expect(userBResolved).toMatchObject({ modelName: "Sonnet 5.6", source: "default" });
    const { data: userBRows } = await userBClient.from("model_preferences").select("*");
    expect(userBRows).toEqual([]);

    // 8. Concurrent preference updates behave predictably
    const [c1, c2] = await Promise.all([
      saveModelPreference(instanceA, { scope: "global", modelName: "Opus 5.6" }),
      saveModelPreference(instanceB, { scope: "global", modelName: "Luna 6" }),
    ]);
    expect(c1.ok).toBe(true);
    expect(c2.ok).toBe(true);
  });
});
