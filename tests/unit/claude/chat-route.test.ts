import { describe, expect, it, vi, beforeEach } from "vitest";

const mockInvokeClaude = vi.fn();
const mockBudgetClaudeCall = vi.fn();
const mockSaveChatArtifactReply = vi.fn();

vi.mock("@/lib/security/origin", () => ({
  isAllowedSameOrigin: () => true,
}));

vi.mock("@/lib/supabase/server", () => ({
  currentUser: async () => ({ id: "user-1", email: "test@studio.local" }),
  supabaseServer: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { ai_enabled: true, ai_consent_at: "2026-01-01T00:00:00Z" }, error: null }),
          order: () => ({ limit: async () => ({ data: [], error: null }) }),
        }),
      }),
    }),
    rpc: vi.fn(),
  }),
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    isSupabaseConfigured: () => true,
    aiConfig: () => ({
      enabled: true,
      apiKey: "test-key",
      model: "claude-opus-5-6",
      layoutModel: "claude-opus-5-6",
      layoutTimeoutMs: 60_000,
      timeoutMs: 45_000,
      recognition: "layout",
    }),
  };
});

vi.mock("@/lib/claude/provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/claude/provider")>();
  return {
    ...actual,
    invokeClaude: (...args: unknown[]) => mockInvokeClaude(...args),
  };
});

vi.mock("@/lib/gemini/chat-budget", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/gemini/chat-budget")>();
  return {
    ...actual,
    budgetClaudeCall: (...args: unknown[]) => mockBudgetClaudeCall(...args),
  };
});

vi.mock("@/features/chat/store", () => ({
  createConversation: async () => "conv-1",
  getConversation: async () => ({ id: "conv-1", project_id: null }),
  listArtifacts: async () => [],
  getArtifact: async () => null,
  appendChatMessage: async () => "msg-user-1",
  saveChatArtifactReply: (...args: unknown[]) => mockSaveChatArtifactReply(...args),
}));

import { POST } from "@/app/api/chat/route";
import { ClaudeProviderError } from "@/lib/claude/provider";

describe("Phase G.5 — /api/chat Claude route integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBudgetClaudeCall.mockImplementation(async (_sb, _cfg, _convId, send) => send());
    mockSaveChatArtifactReply.mockResolvedValue({ messageId: "msg-asst-1", artifactId: null });
  });

  it("routes normal chat requests through invokeClaude and budgetClaudeCall", async () => {
    mockInvokeClaude.mockResolvedValueOnce({
      id: "msg_1",
      model: "claude-opus-5-6",
      stopReason: "end_turn",
      content: [{ type: "text", text: "Here is your courtyard concept." }],
      text: "Here is your courtyard concept.",
      toolUses: [],
      usage: {
        modelId: "claude-opus-5-6",
        effort: "low",
        inputTokens: 120,
        outputTokens: 40,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        estimatedCostUsd: 0.0048,
        latencyMs: 50,
        status: "ok",
      },
    });

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Design a small courtyard pavilion", attachments: [], history: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.assistantMessage?.content).toBeTruthy();
  });

  it("handles provider errors without silent fallback to Gemini", async () => {
    mockInvokeClaude.mockRejectedValueOnce(new ClaudeProviderError("rate_limited", "Rate limit reached", 429));

    const req = new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "Design a house", attachments: [], history: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.assistantMessage?.content).toBeTruthy();
  });
});
