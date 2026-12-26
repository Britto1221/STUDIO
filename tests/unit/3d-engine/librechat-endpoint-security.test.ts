import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/librechat/v1/chat/completions/route";
import { signStudioUserAssertion } from "@/features/librechat-integration/identity";

describe("Phase 1.2 — LibreChat Signed Identity & Endpoint Contract", () => {
  const prevToken = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
  const secret = "test-bridge-secret-123";

  beforeEach(() => {
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = secret;
  });

  afterEach(() => {
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevToken;
  });

  function makeAssertion(sub = "user-a", expOffsetSec = 120) {
    return signStudioUserAssertion(
      {
        sub,
        iss: "librechat-bridge",
        aud: "studio-backend",
        exp: Math.floor(Date.now() / 1000) + expOffsetSec,
      },
      secret,
    );
  }

  it("rejects missing or invalid bridge token with 401", async () => {
    const res1 = await POST(new Request("http://localhost/api/librechat/v1/chat/completions", { method: "POST" }));
    expect(res1.status).toBe(401);

    const res2 = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: "Bearer wrong-token", "x-studio-user-assertion": makeAssertion() },
      }),
    );
    expect(res2.status).toBe(401);
  });

  it("rejects forged, expired, or mismatched user identity assertions", async () => {
    const resForged = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": "forged.sig" },
        body: JSON.stringify({ messages: [{ role: "user", content: "Create a house" }] }),
      }),
    );
    expect(resForged.status).toBe(401);

    const resExpired = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", -60) },
        body: JSON.stringify({ messages: [{ role: "user", content: "Create a house" }] }),
      }),
    );
    expect(resExpired.status).toBe(401);

    const resMismatch = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", 120) },
        body: JSON.stringify({ user: "user-b", messages: [{ role: "user", content: "Create a house" }] }),
      }),
    );
    expect(resMismatch.status).toBe(403);
  });

  it("returns valid non-streaming and streaming OpenAI-compatible responses", async () => {
    const resJson = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", 120) },
        body: JSON.stringify({
          stream: false,
          conversationId: "conv-12345678",
          messages: [{ role: "user", content: "Create a contemporary pavilion" }],
        }),
      }),
    );
    expect(resJson.status).toBe(200);
    const json = (await resJson.json()) as { object: string; choices: Array<{ message: { content: string } }> };
    expect(json.object).toBe("chat.completion");
    expect(json.choices[0].message.content).toContain("/app/artifacts/");

    const resStream = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", 120) },
        body: JSON.stringify({
          stream: true,
          conversationId: "conv-12345678",
          messages: [{ role: "user", content: "Create a contemporary pavilion" }],
        }),
      }),
    );
    expect(resStream.status).toBe(200);
    expect(resStream.headers.get("content-type")).toContain("text/event-stream");
    const text = await resStream.text();
    expect(text).toContain("data: [DONE]");
  });

  it("validates OpenRouter model and reasoning_effort against the centralized registry", async () => {
    const badModel = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", 120) },
        body: JSON.stringify({ model: "fake-model", messages: [{ role: "user", content: "Create a house" }] }),
      }),
    );
    expect(badModel.status).toBe(400);

    const badEffort = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", 120) },
        body: JSON.stringify({ model: "Haiku 5.6", reasoning_effort: "high", messages: [{ role: "user", content: "Create a house" }] }),
      }),
    );
    expect(badEffort.status).toBe(400);

    const okModel = await POST(
      new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "x-studio-user-assertion": makeAssertion("user-a", 120) },
        body: JSON.stringify({ model: "Sonnet 5.6", reasoning_effort: "medium", messages: [{ role: "user", content: "Create a house" }] }),
      }),
    );
    expect(okModel.status).toBe(200);
  });
});
