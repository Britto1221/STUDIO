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

vi.mock("@/features/librechat-integration/model-preferences", () => ({
  resolveEffectiveModelPreference: async () => ({
    modelName: "Sonnet 5.6",
    reasoningEffort: "medium",
    source: "default",
  }),
  setConversationModelPreference: async () => ({
    ok: true,
    preference: { modelName: "Sonnet 5.6", reasoningEffort: "medium", source: "conversation" },
  }),
  getConversationModelPreference: async () => "Sonnet 5.6",
}));

vi.mock("@/features/librechat-integration/completions-handler", () => ({
  handleLibreChatCompletions: (...args: unknown[]) => mockHandleCompletions(...args),
}));

describe("Phase 2D — Upstream LibreChat Lifecycle & Real Cancellation", () => {
  const convoId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser.mockResolvedValue({ id: "user-a", email: "a@studio.test" });
    mockGetConversation.mockResolvedValue({
      id: convoId,
      title: "Villa",
      model_id: "Sonnet 5.6",
      created_at: "2026-12-25T00:00:00.000Z",
      updated_at: "2026-12-25T00:00:00.000Z",
      archived: false,
      project_id: null,
    });
    mockGetConversationWithMessages.mockResolvedValue({
      conversation: {
        id: convoId,
        title: "Villa",
        model_id: "Sonnet 5.6",
        created_at: "2026-12-25T00:00:00.000Z",
        updated_at: "2026-12-25T00:00:00.000Z",
        archived: false,
        project_id: null,
      },
      messages: [],
    });
    mockUpdateConversation.mockResolvedValue(null);
    mockAppendChatMessage.mockImplementation(async (_sb, input: { role: string }) => ({
      id: input.role === "user" ? "22222222-2222-4222-8222-222222222222" : "33333333-3333-4333-8333-333333333333",
      created_at: "2026-12-25T00:00:01.000Z",
    }));
  });

  it("isolates active generation cancellation per user and preserves newer retry registrations", () => {
    const genA = registerActiveGeneration("user-a", convoId);
    const genB = registerActiveGeneration("user-b", convoId);

    expect(hasActiveGeneration("user-a", convoId)).toBe(true);
    expect(hasActiveGeneration("user-b", convoId)).toBe(true);

    // Aborting user-a must not affect user-b
    expect(abortActiveGeneration("user-a", convoId)).toBe(true);
    expect(genA.signal.aborted).toBe(true);
    expect(genB.signal.aborted).toBe(false);
    expect(hasActiveGeneration("user-b", convoId)).toBe(true);

    // Releasing an older retry must not remove a newer registration
    const genB2 = registerActiveGeneration("user-b", convoId);
    genB.release();
    expect(hasActiveGeneration("user-b", convoId)).toBe(true);
    expect(genB2.signal.aborted).toBe(false);

    genB2.release();
    expect(hasActiveGeneration("user-b", convoId)).toBe(false);
    genA.release();
  });

  it("emits upstream LibreChat created/message/final SSE events and persists assistant once", async () => {
    mockHandleCompletions.mockImplementation(async () => {
      const encoder = new TextEncoder();
      const sse =
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Hello " } }] })}\n\n` +
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Studio" } }] })}\n\n` +
        "data: [DONE]\n\n";
      return new Response(encoder.encode(sse), {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      });
    });

    const { POST } = await import("@/app/api/ask/[endpoint]/route");
    const req = new Request("http://localhost:3000/api/ask/openAI", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Design a courtyard house",
        conversationId: convoId,
        model: "Sonnet 5.6",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const bodyText = await res.text();
    const events = bodyText
      .split("\n\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => JSON.parse(l.slice(6)));

    expect(events[0]).toMatchObject({ created: true, message: { text: "Design a courtyard house" } });
    expect(events[1]).toMatchObject({ message: true, text: "Hello " });
    expect(events[2]).toMatchObject({ message: true, text: "Hello Studio" });
    expect(events[3]).toMatchObject({
      final: true,
      responseMessage: { text: "Hello Studio", isCreatedByUser: false },
    });

    expect(mockAppendChatMessage).toHaveBeenCalledTimes(2);
    expect(mockAppendChatMessage).toHaveBeenNthCalledWith(1, {}, expect.objectContaining({ role: "user", content: "Design a courtyard house" }));
    expect(mockAppendChatMessage).toHaveBeenNthCalledWith(2, {}, expect.objectContaining({ role: "assistant", content: "Hello Studio" }));
  }, 15_000);

  it("aborts slow active stream via /api/ask/[endpoint]/abort and skips false assistant persistence", async () => {
    mockHandleCompletions.mockImplementation(async (req: Request) => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "Partial..." } }] })}\n\n`),
          );
          req.signal.addEventListener("abort", () => {
            controller.close();
          });
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      });
    });

    const { POST: askPost } = await import("@/app/api/ask/[endpoint]/route");
    const { POST: abortPost } = await import("@/app/api/ask/[endpoint]/abort/route");

    const resPromise = askPost(
      new Request("http://localhost:3000/api/ask/openAI", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Slow request",
          conversationId: convoId,
        }),
      }),
    );

    const res = await resPromise;
    const reader = res.body!.getReader();
    // Read created + first partial chunk
    await reader.read();

    const abortRes = await abortPost(
      new Request("http://localhost:3000/api/ask/openAI/abort", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ abortKey: `${convoId}:msg-1` }),
      }),
    );
    expect(abortRes.status).toBe(200);
    expect(await abortRes.json()).toMatchObject({ aborted: true, activeStreamAborted: true });

    // Drain remaining stream
    while (!(await reader.read()).done) {
      // drain
    }

    // Only user message persisted; no false assistant completion
    expect(mockAppendChatMessage).toHaveBeenCalledTimes(1);
    expect(mockAppendChatMessage).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ role: "user", content: "Slow request" }),
    );
  });
});
