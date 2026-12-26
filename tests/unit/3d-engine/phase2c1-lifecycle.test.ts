import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCurrentUser = vi.fn();
const mockSupabaseServer = vi.fn();
const mockGetConversation = vi.fn();
const mockCreateConversation = vi.fn();
const mockUpdateConversation = vi.fn();
const mockDeleteConversation = vi.fn();
const mockAppendChatMessage = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  currentUser: () => mockCurrentUser(),
  supabaseServer: () => mockSupabaseServer(),
}));

vi.mock("@/features/chat/store", () => ({
  getConversation: (...args: unknown[]) => mockGetConversation(...args),
  createConversation: (...args: unknown[]) => mockCreateConversation(...args),
  updateConversation: (...args: unknown[]) => mockUpdateConversation(...args),
  deleteConversation: (...args: unknown[]) => mockDeleteConversation(...args),
  appendChatMessage: (...args: unknown[]) => mockAppendChatMessage(...args),
}));

import { GET as getConvoById } from "@/app/api/librechat-fe/convos/[conversationId]/route";
import { POST as updateConvo } from "@/app/api/librechat-fe/convos/update/route";
import { POST as clearConvo } from "@/app/api/librechat-fe/convos/clear/route";
import { POST as askEndpoint } from "@/app/api/librechat-fe/ask/[endpoint]/route";
import { POST as abortEndpoint } from "@/app/api/librechat-fe/ask/[endpoint]/abort/route";

const VALID_ID = "11111111-1111-4111-8111-111111111111";

describe("Phase 2C.1 — LibreChat Conversation Lifecycle & Ask Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseServer.mockResolvedValue({});
  });

  it("enforces auth (401), UUID validation (400), and ownership/404 on convos/[id], update, clear, and ask", async () => {
    mockCurrentUser.mockResolvedValue(null);
    expect(
      (await getConvoById(new Request("http://localhost"), { params: Promise.resolve({ conversationId: VALID_ID }) })).status,
    ).toBe(401);
    expect((await updateConvo(new Request("http://localhost", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await clearConvo(new Request("http://localhost", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await askEndpoint(new Request("http://localhost", { method: "POST", body: "{}" }))).status).toBe(401);

    mockCurrentUser.mockResolvedValue({ id: "user-1", email: "a@studio.local" });
    expect(
      (await getConvoById(new Request("http://localhost"), { params: Promise.resolve({ conversationId: "bad" }) })).status,
    ).toBe(400);

    mockGetConversation.mockResolvedValue(null);
    expect(
      (await getConvoById(new Request("http://localhost"), { params: Promise.resolve({ conversationId: VALID_ID }) })).status,
    ).toBe(404);
  });

  it("supports getConvoById, updateConvo, clearConvo, and ask/Studio SSE creation", async () => {
    mockCurrentUser.mockResolvedValue({ id: "user-1", email: "a@studio.local" });
    mockGetConversation.mockResolvedValue({
      id: VALID_ID,
      title: "Villa",
      model_id: "Opus 5.6",
      created_at: "2026-12-25T00:00:00Z",
      updated_at: "2026-12-25T00:01:00Z",
      archived: false,
      project_id: null,
    });
    mockUpdateConversation.mockResolvedValue({
      id: VALID_ID,
      title: "Renamed Villa",
      archived: false,
      model_id: "Sonnet 5.6",
    });
    mockDeleteConversation.mockResolvedValue(true);
    mockCreateConversation.mockResolvedValue({ id: VALID_ID });
    mockAppendChatMessage.mockResolvedValue({ id: "m-1" });

    const gRes = await getConvoById(new Request("http://localhost"), { params: Promise.resolve({ conversationId: VALID_ID }) });
    expect(gRes.status).toBe(200);

    const uRes = await updateConvo(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ arg: { conversationId: VALID_ID, title: "Renamed Villa", model: "Sonnet 5.6" } }),
      }),
    );
    expect(uRes.status).toBe(200);

    const cRes = await clearConvo(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ arg: { conversationId: VALID_ID } }),
      }),
    );
    expect(cRes.status).toBe(200);

    const aRes = await askEndpoint(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ conversationId: "new", model: "Sonnet 5.6", text: "Create a modern pavilion" }),
      }),
    );
    expect(aRes.status).toBe(200);
    expect(aRes.headers.get("content-type")).toContain("text/event-stream");
    expect(await aRes.text()).toContain("data: [DONE]");
    expect(mockCreateConversation).toHaveBeenCalledTimes(1);
    expect(mockAppendChatMessage).toHaveBeenCalledTimes(2);
    expect(mockAppendChatMessage).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({ role: "user", content: "Create a modern pavilion" }),
    );
    expect(mockAppendChatMessage).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({ role: "assistant" }),
    );

    const abRes = await abortEndpoint(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ conversationId: VALID_ID }),
      }),
    );
    expect(abRes.status).toBe(200);
    expect(((await abRes.json()) as { aborted: boolean }).aborted).toBe(true);
  });
});
