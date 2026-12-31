import { describe, expect, it, beforeEach, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  createAdminSessionToken,
  isAdminEnvConfigured,
  isAdminOwner,
  verifyAdminCredentials,
  verifyAdminSessionToken,
} from "@/lib/admin/auth";
import {
  PersonalityVersionConflictError,
  getPersonalityState,
  resetPersonalityStoreForTests,
  rollbackPersonalityVersion,
  savePersonalityVersion,
} from "@/lib/admin/personality-store";
import { getMaskedProviderStatuses } from "@/lib/admin/providers-status";
import { listPromptInspectionSnapshots, recordPromptInspectionSnapshot } from "@/lib/admin/inspector-store";
import {
  listAdminAuditEntries,
  listDurableAdminAuditEntries,
  listRuntimeHealthEvents,
  persistAdminAudit,
  redactAuditMetadata,
  recordRuntimeHealthEvent,
  sanitizeAuditSummary,
} from "@/lib/admin/audit-log";
import { buildPromptInspectionSnapshot } from "@/lib/chat/prompt-inspector";
import { getChatAgentSystem, STUDIO_PERSONALITY_SYSTEM } from "@/lib/chat/system-prompts";

describe("Studio Personal Control Centre", () => {
  beforeEach(() => {
    resetPersonalityStoreForTests();
  });

  it("enforces env-var admin email and password auth with signed expiring tokens", () => {
    const env = {
      STUDIO_ADMIN_EMAIL: "owner@studio.test",
      STUDIO_ADMIN_PASSWORD: "correct-horse-battery-staple",
    };

    expect(isAdminEnvConfigured({})).toBe(false);
    expect(isAdminEnvConfigured({ STUDIO_ADMIN_EMAIL: "owner@studio.test" })).toBe(false);
    expect(isAdminEnvConfigured(env)).toBe(true);

    // Fails closed when env vars are missing
    expect(verifyAdminCredentials("owner@studio.test", "correct-horse-battery-staple", {})).toBe(false);
    // Exact match (case-insensitive email, exact password)
    expect(verifyAdminCredentials("OWNER@studio.test", "correct-horse-battery-staple", env)).toBe(true);
    expect(verifyAdminCredentials("owner@studio.test", "wrong-password", env)).toBe(false);
    expect(verifyAdminCredentials("other@studio.test", "correct-horse-battery-staple", env)).toBe(false);

    const now = 1_700_000_000_000;
    const token = createAdminSessionToken("owner@studio.test", env, now);
    expect(token).toBeTruthy();
    expect(verifyAdminSessionToken(token, env, now + 1000)).toEqual({ email: "owner@studio.test" });
    // Tampered token rejected
    expect(verifyAdminSessionToken(`${token}x`, env, now + 1000)).toBeNull();
    // Expired token rejected
    expect(verifyAdminSessionToken(token, env, now + 13 * 60 * 60 * 1000)).toBeNull();
    // Legacy owner helper
    expect(isAdminOwner(null, env)).toBe(false);
    expect(isAdminOwner({ id: "u1", email: "owner@studio.test" }, env)).toBe(true);
    expect(isAdminOwner({ id: "u2", email: "other@studio.test" }, env)).toBe(false);
  });

  it("updates live getChatAgentSystem() on save and restores baseline on rollback", () => {
    const initial = getPersonalityState();
    expect(initial.activePrompt).toBe(STUDIO_PERSONALITY_SYSTEM);
    expect(getChatAgentSystem()).toContain(STUDIO_PERSONALITY_SYSTEM);

    const custom = "Custom Studio voice: sharp, witty, dramatic, technically honest, and grounded across every provider.";
    const updated = savePersonalityVersion({
      content: custom,
      note: "Test personality update",
      author: "owner@example.test",
    });

    expect(updated.versions.length).toBeGreaterThanOrEqual(2);
    expect(updated.activePrompt).toBe(custom);
    expect(getChatAgentSystem()).toContain(custom);

    const rolledBack = rollbackPersonalityVersion({
      versionId: initial.versions[initial.versions.length - 1].id,
      author: "owner@example.test",
    });

    expect(rolledBack.activePrompt).toBe(STUDIO_PERSONALITY_SYSTEM);
    expect(getChatAgentSystem()).toContain(STUDIO_PERSONALITY_SYSTEM);

    const audits = listAdminAuditEntries(10);
    expect(audits.some((a) => a.action === "personality.update")).toBe(true);
    expect(audits.some((a) => a.action === "personality.rollback")).toBe(true);
  });

  it("masks provider API keys and never exposes full secrets", () => {
    const secret = "sk-or-v1-super-secret-value-9876543210";
    const statuses = getMaskedProviderStatuses({
      OPENROUTER_API_KEY: secret,
      GROQ_API_KEY: "gsk_test_1234567890",
      NVIDIA_API_KEY: "",
    });

    const openrouter = statuses.find((p) => p.id === "openrouter");
    expect(openrouter?.configured).toBe(true);
    expect(openrouter?.maskedHint).toBe("••••3210");
    expect(JSON.stringify(statuses)).not.toContain(secret);
    expect(JSON.stringify(statuses)).not.toContain("gsk_test_1234567890");
  });

  it("records secret-free prompt inspections and runtime health events", () => {
    const snap = buildPromptInspectionSnapshot({
      provider: "openrouter",
      modelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
      systemPrompt: "sys",
      retrievedMemories: [],
      conversationHistory: [],
      currentUserMessage: "Hello",
      finalMessages: [{ role: "user", content: "Hello" }],
    });
    recordPromptInspectionSnapshot(snap, "live_provider_payload");
    const list = listPromptInspectionSnapshots(5);
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0].source).toBe("live_provider_payload");

    recordRuntimeHealthEvent({
      category: "provider_failure",
      severity: "error",
      source: "openrouter",
      message: "Upstream 429 rate limit",
    });
    expect(listRuntimeHealthEvents(5)[0]?.category).toBe("provider_failure");
  });

  it("rejects stale concurrent personality updates with PersonalityVersionConflictError", () => {
    const initial = getPersonalityState();
    savePersonalityVersion({
      content: "Studio v2 prompt text with enough length to pass validation cleanly and honestly.",
      note: "v2",
      author: "owner@studio.test",
      expectedVersion: initial.activeVersionNumber,
    });

    expect(() =>
      savePersonalityVersion({
        content: "Stale writer attempting to overwrite v2 with outdated expectedVersion.",
        note: "stale write",
        author: "owner@studio.test",
        expectedVersion: initial.activeVersionNumber,
      }),
    ).toThrow(PersonalityVersionConflictError);
  });

  it("redacts sensitive keys and secret values from audit metadata and summaries", async () => {
    const redacted = redactAuditMetadata({
      apiKey: "should-be-hidden",
      password: "secret-password",
      note: "used key sk-or-v1-abc123def456 and gsk_xyz987",
      version: 3,
      ok: true,
    });
    expect(redacted.apiKey).toBe("[REDACTED]");
    expect(redacted.password).toBe("[REDACTED]");
    expect(String(redacted.note)).not.toContain("sk-or-v1-");
    expect(String(redacted.note)).not.toContain("gsk_");
    expect(redacted.version).toBe(3);
    expect(redacted.ok).toBe(true);

    expect(sanitizeAuditSummary("leak nvapi-secretvalue123")).not.toContain("nvapi-");

    const inserted: Array<Record<string, unknown>> = [];
    const mockSupabase = {
      from: (table: string) => ({
        insert: async (row: Record<string, unknown>) => {
          expect(table).toBe("admin_audit_events");
          inserted.push(row);
          return { error: null };
        },
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({ data: inserted, error: null }),
            }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof persistAdminAudit>[0];

    const ownerUuid = "11111111-1111-4111-8111-111111111111";
    const entry = await persistAdminAudit(mockSupabase, ownerUuid, {
      actor: "owner@studio.test",
      action: "personality.update",
      target: "v2",
      summary: "Updated prompt without sk-or-v1-secretkey999",
      metadata: { apiKey: "never-store-me", version: 2 },
    });

    expect(entry.persisted).toBe(true);
    expect(inserted.length).toBe(1);
    expect(JSON.stringify(inserted)).not.toContain("never-store-me");
    expect(JSON.stringify(inserted)).not.toContain("sk-or-v1-secretkey999");

    const durable = await listDurableAdminAuditEntries(mockSupabase, ownerUuid, 10);
    expect(durable.source).toBe("supabase");
    expect(durable.entries.some((e) => e.id === entry.id)).toBe(true);
  });
});
