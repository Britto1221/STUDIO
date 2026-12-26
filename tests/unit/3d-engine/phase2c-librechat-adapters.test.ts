import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCurrentUser = vi.fn();
const mockSupabaseServer = vi.fn();
const mockListConversations = vi.fn();
const mockGetConversationWithMessages = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  currentUser: () => mockCurrentUser(),
  supabaseServer: () => mockSupabaseServer(),
}));

vi.mock("@/features/chat/store", () => ({
  listConversations: (...args: unknown[]) => mockListConversations(...args),
  getConversationWithMessages: (...args: unknown[]) => mockGetConversationWithMessages(...args),
}));

import { GET as getConfig } from "@/app/api/librechat-fe/config/route";
import { GET as getUser } from "@/app/api/librechat-fe/user/route";
import { GET as getEndpoints } from "@/app/api/librechat-fe/endpoints/route";
import { GET as getConvos } from "@/app/api/librechat-fe/convos/route";
import { GET as getMessages } from "@/app/api/librechat-fe/messages/[conversationId]/route";

describe("Phase 2C — LibreChat-Studio API Adapter Contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseServer.mockResolvedValue({});
  });

  it("returns Studio startup config from /api/librechat-fe/config", async () => {
    const res = await getConfig();
    expect(res.status).toBe(200);
    const json = (await res.json()) as { appTitle: string; registrationEnabled: boolean };
    expect(json.appTitle).toBe("Studio");
    expect(json.registrationEnabled).toBe(false);
  });

  it("rejects unauthenticated requests with 401 on user, endpoints, convos, and messages", async () => {
    mockCurrentUser.mockResolvedValue(null);
    expect((await getUser()).status).toBe(401);
    expect((await getEndpoints()).status).toBe(401);
    expect((await getConvos(new Request("http://localhost/api/librechat-fe/convos"))).status).toBe(401);
    const mRes = await getMessages(new Request("http://localhost"), {
      params: Promise.resolve({ conversationId: "11111111-1111-4111-8111-111111111111" }),
    });
    expect(mRes.status).toBe(401);
  });

  it("returns authenticated user, 5-model endpoints, convos, and messages", async () => {
    mockCurrentUser.mockResolvedValue({
      id: "user-1",
      email: "architect@studio.local",
      user_metadata: { display_name: "Architect" },
    });
    mockListConversations.mockResolvedValue([
      {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Modern Villa",
        model_id: "Opus 5.6",
        created_at: "2026-12-25T00:00:00Z",
        updated_at: "2026-12-25T00:01:00Z",
        archived: false,
        project_id: null,
      },
    ]);
    mockGetConversationWithMessages.mockResolvedValue({
      conversation: { id: "11111111-1111-4111-8111-111111111111" },
      messages: [
        {
          id: "m-1",
          conversation_id: "11111111-1111-4111-8111-111111111111",
          role: "user",
          content: "Build a villa",
          created_at: "2026-12-25T00:00:00Z",
          attachments: [],
        },
      ],
    });

    const uRes = await getUser();
    expect(uRes.status).toBe(200);
    expect(((await uRes.json()) as { id: string }).id).toBe("user-1");

    const eRes = await getEndpoints();
    expect(eRes.status).toBe(200);
    expect(((await eRes.json()) as { Studio: { models: string[] } }).Studio.models).toEqual([
      "Luna 6",
      "Sol 6.2",
      "Sonnet 5.6",
      "Opus 5.6",
      "Haiku 5.6",
      "Nemotron 3 Ultra",
      "GLM 5.3",
      "INTELLECT-4",
      "Nemotron 3.5 Super VL",
      "Particle-1",
    ]);

    const cRes = await getConvos(new Request("http://localhost/api/librechat-fe/convos"));
    expect(cRes.status).toBe(200);
    expect(((await cRes.json()) as { conversations: Array<{ title: string }> }).conversations[0].title).toBe("Modern Villa");

    const badId = await getMessages(new Request("http://localhost"), { params: Promise.resolve({ conversationId: "bad" }) });
    expect(badId.status).toBe(400);

    const mRes = await getMessages(new Request("http://localhost"), {
      params: Promise.resolve({ conversationId: "11111111-1111-4111-8111-111111111111" }),
    });
    expect(mRes.status).toBe(200);
    expect(((await mRes.json()) as Array<{ text: string }>)[0].text).toBe("Build a villa");
  });
});
