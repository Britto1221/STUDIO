import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/librechat/v1/chat/completions/route";
import { signStudioUserAssertion } from "@/features/librechat-integration/identity";
import { prepareModelContext, type ConversationContinuityState } from "@/lib/openrouter/continuity";

describe("Offline Integration Verification — LibreChat <-> Studio Route", () => {
  const prevToken = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
  const secret = "offline-audit-secret";

  beforeEach(() => {
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = secret;
  });

  afterEach(() => {
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevToken;
  });

  function assertion(sub = "user-1") {
    return signStudioUserAssertion(
      { sub, iss: "librechat-bridge", aud: "studio-backend", exp: Math.floor(Date.now() / 1000) + 120 },
      secret,
    );
  }

  it("verifies non-streaming & streaming responses across Opus -> Sonnet -> Haiku -> Luna -> Sol -> Opus", async () => {
    const models = [
      ["Opus 5.6", "high"],
      ["Sonnet 5.6", "medium"],
      ["Haiku 5.6", "low"],
      ["Luna 6", "medium"],
      ["Sol 6.2", "medium"],
      ["Opus 5.6", "high"],
    ] as const;

    for (const [model, effort] of models) {
      const res = await POST(
        new Request("http://localhost/api/librechat/v1/chat/completions", {
          method: "POST",
          headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": assertion() },
          body: JSON.stringify({
            model,
            reasoning_effort: effort,
            stream: false,
            conversationId: "conv-offline-1",
            messages: [{ role: "user", content: "Create a modern residential pavilion" }],
          }),
        }),
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { object: string; choices: Array<{ message: { content: string } }> };
      expect(data.object).toBe("chat.completion");
      expect(data.choices[0].message.content).toContain("/app/artifacts/");
    }

    const streamRes = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": assertion() },
        body: JSON.stringify({
          model: "Sonnet 5.6",
          reasoning_effort: "medium",
          stream: true,
          conversationId: "conv-offline-1",
          messages: [{ role: "user", content: "Create a modern residential pavilion" }],
        }),
      }),
    );
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers.get("content-type")).toContain("text/event-stream");
    expect(await streamRes.text()).toContain("data: [DONE]");
  });

  it("verifies prepareModelContext preserves canonical history and summarizes only outgoing context", () => {
    const state: ConversationContinuityState = {
      conversationId: "conv-offline-1",
      activeArtifactId: "art-1",
      designDecisions: ["cantilevered roof"],
      messages: [
        { id: "1", role: "user", content: "Build pavilion", artifactRefs: ["art-1"] },
        { id: "2", role: "assistant", content: "Built art-1", model: "Opus 5.6", artifactRefs: ["art-1"] },
        { id: "3", role: "user", content: "Add glazing" },
      ],
    };
    const prepared = prepareModelContext(state, "Sonnet 5.6", "medium", { maxRecentMessages: 2 });
    expect(state.messages).toHaveLength(3);
    expect(prepared.contextMessages[0].role).toBe("system");
    expect(prepared.contextMessages[0].content).toContain("art-1");
  });
});
