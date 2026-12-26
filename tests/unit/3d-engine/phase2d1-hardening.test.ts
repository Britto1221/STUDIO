import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  abortActiveGeneration,
  hasActiveGeneration,
  registerActiveGeneration,
} from "@/features/librechat-integration/active-generations";

const mockCurrentUser = vi.fn();
const mockGetConversation = vi.fn();
const mockGetConversationWithMessages = vi.fn();
const mockCreateConversation = vi.fn();
const mockUpdateConversation = vi.fn();
const mockAppendChatMessage = vi.fn();
const mockHandleCompletions = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  currentUser: () => mockCurrentUser(),
  supabaseServer: async () => ({}),
}));

vi.mock("@/features/chat/store", () => ({
  getConversation: (...args: unknown[]) => mockGetConversation(...args),
  getConversationWithMessages: (...args: unknown[]) => mockGetConversationWithMessages(...args),
  createConversation: (...args: unknown[]) => mockCreateConversation(...args),
  updateConversation: (...args: unknown[]) => mockUpdateConversation(...args),
  appendChatMessage: (...args: unknown[]) => mockAppendChatMessage(...args),
  listArtifacts: async () => [],
  saveArtifact: async () => null,
}));

const mockResolvePref = vi.fn();
const mockSetPref = vi.fn();

vi.mock("@/features/librechat-integration/model-preferences", () => ({
  resolveEffectiveModelPreference: (...args: unknown[]) => mockResolvePref(...args),
  setConversationModelPreference: (...args: unknown[]) => mockSetPref(...args),
  getConversationModelPreference: async () => "Sonnet 5.6",
}));

vi.mock("@/features/librechat-integration/completions-handler", () => ({
  handleLibreChatCompletions: (...args: unknown[]) => mockHandleCompletions(...args),
}));

describe("Phase 2D.1 — Hardening: Generation-Scoped Cancellation, Retry/Edit & Model Validation", () => {
  const convoA = "11111111-1111-4111-8111-111111111111";
  const convoB = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser.mockResolvedValue({ id: "user-a", email: "a@studio.test" });
    mockGetConversation.mockResolvedValue({
      id: convoA,
      title: "Studio Project",
      model_id: "Sonnet 5.6",
      created_at: "2026-12-25T00:00:00.000Z",
      updated_at: "2026-12-25T00:00:00.000Z",
      archived: false,
      project_id: null,
    });
    mockGetConversationWithMessages.mockResolvedValue({
      conversation: {
        id: convoA,
        title: "Studio Project",
        model_id: "Sonnet 5.6",
        created_at: "2026-12-25T00:00:00.000Z",
        updated_at: "2026-12-25T00:00:00.000Z",
        archived: false,
        project_id: null,
      },
      messages: [
        { role: "user", content: "Create a courtyard house" },
        { role: "assistant", content: "Initial response" },
      ],
    });
    mockUpdateConversation.mockResolvedValue(null);
    mockResolvePref.mockResolvedValue({
      modelName: "Sonnet 5.6",
      reasoningEffort: "medium",
      source: "default",
    });
    mockSetPref.mockResolvedValue({
      ok: true,
      preference: { modelName: "Opus 5.6", reasoningEffort: "high", source: "conversation" },
    });
    mockAppendChatMessage.mockImplementation(async (_sb, input: { role: string }) => ({
      id: input.role === "user" ? "33333333-3333-4333-8333-333333333333" : "44444444-4444-4444-8444-444444444444",
      created_at: "2026-12-25T00:00:01.000Z",
    }));
  });

  it("scopes cancellation to exact generationId, conversation, and user", () => {
    const u1c1 = registerActiveGeneration("user-1", convoA, undefined, { messageId: "m1" });
    const u1c2 = registerActiveGeneration("user-1", convoB, undefined, { messageId: "m2" });
    const u2c1 = registerActiveGeneration("user-2", convoA, undefined, { messageId: "m3" });

    // Stale generationId does not abort active generations
    expect(abortActiveGeneration("user-1", convoA, { generationId: "stale-gen-id" })).toBe(false);
    expect(u1c1.signal.aborted).toBe(false);

    // Exact generationId aborts only u1c1
    expect(abortActiveGeneration("user-1", convoA, { generationId: u1c1.generationId })).toBe(true);
    expect(u1c1.signal.aborted).toBe(true);
    expect(u1c2.signal.aborted).toBe(false);
    expect(u2c1.signal.aborted).toBe(false);

    // Calling abort when no active generation exists returns false
    expect(abortActiveGeneration("user-1", convoA)).toBe(false);

    // Two generations in same user+convo: abortKey targets matching messageId
    const g1 = registerActiveGeneration("user-1", convoA, undefined, { messageId: "msg-old" });
    const g2 = registerActiveGeneration("user-1", convoA, undefined, { messageId: "msg-new" });
    expect(abortActiveGeneration("user-1", convoA, { abortKey: `${convoA}:msg-old` })).toBe(true);
    expect(g1.signal.aborted).toBe(true);
    expect(g2.signal.aborted).toBe(false);
    expect(hasActiveGeneration("user-1", convoA, g2.generationId)).toBe(true);

    g2.release();
    u1c2.release();
    u2c1.release();
  });

  it("rejects unsupported model names with 400 instead of silently substituting", async () => {
    const { POST } = await import("@/app/api/ask/[endpoint]/route");
    const res = await POST(
      new Request("http://localhost:3000/api/ask/openAI", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Hello",
          conversationId: convoA,
          model: "nonexistent-model-999",
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Unsupported model: nonexistent-model-999" });
    expect(mockHandleCompletions).not.toHaveBeenCalled();
  });

  it("prevents duplicate user messages on regeneration and supports /api/edit/[endpoint]", async () => {
    mockGetConversationWithMessages.mockResolvedValueOnce({
      conversation: {
        id: convoA,
        title: "Studio Project",
        model_id: "Sonnet 5.6",
        created_at: "2026-12-25T00:00:00.000Z",
        updated_at: "2026-12-25T00:00:00.000Z",
        archived: false,
        project_id: null,
      },
      messages: [{ role: "user", content: "Create a courtyard house" }],
    });

    mockHandleCompletions.mockImplementation(async () => {
      const encoder = new TextEncoder();
      const sse =
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Regenerated reply" } }] })}\n\n` +
        "data: [DONE]\n\n";
      return new Response(encoder.encode(sse), {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      });
    });

    const { POST: askPost } = await import("@/app/api/ask/[endpoint]/route");
    const regenRes = await askPost(
      new Request("http://localhost:3000/api/ask/openAI", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Create a courtyard house",
          conversationId: convoA,
          isRegenerate: true,
          overrideParentMessageId: "00000000-0000-0000-0000-000000000000",
          model: "Opus 5.6",
        }),
      }),
    );
    expect(regenRes.status).toBe(200);
    await regenRes.text();
    // Only assistant message is appended (no duplicate user message)
    expect(mockAppendChatMessage).toHaveBeenCalledTimes(1);
    expect(mockAppendChatMessage).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ role: "assistant", content: "Regenerated reply" }),
    );
    // Model switch saves durable conversation preference without corrupting UUID conversations.model_id
    expect(mockUpdateConversation).not.toHaveBeenCalled();
    expect(mockSetPref).toHaveBeenCalledWith({}, convoA, "Opus 5.6", undefined);

    // Edit route works with the same canonical backend
    const { POST: editPost } = await import("@/app/api/edit/[endpoint]/route");
    const editRes = await editPost(
      new Request("http://localhost:3000/api/edit/openAI", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Create a minimalist courtyard house",
          conversationId: convoA,
          model: "Luna 6",
        }),
      }),
    );
    expect(editRes.status).toBe(200);
    await editRes.text();
  }, 15_000);
});
