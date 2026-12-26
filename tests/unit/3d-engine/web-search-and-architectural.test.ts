import { describe, expect, it, vi } from "vitest";
import { CHAT_AGENT_SYSTEM } from "@/lib/chat/system-prompts";
import { shouldEnableWebSearch } from "@/lib/openrouter/adapter";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { forwardLibreChatWithTrustedIdentity } from "@/features/librechat-integration/proxy";

describe("Phase 5 & 6 — Architectural Intelligence & Web Search Integration", () => {
  it("enables OpenRouter web search only on explicit web search requests and falls back gracefully on 5xx", async () => {
    expect(shouldEnableWebSearch("Design a 2-storey courtyard residence")).toBe(false);
    expect(shouldEnableWebSearch("Search the web for 2026 passive house shading standards")).toBe(true);
    expect(shouldEnableWebSearch("Normal message", true)).toBe(true);
    expect(shouldEnableWebSearch("Search the web", false)).toBe(false);

    const secret = "test-bridge-secret";
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = secret;

    const seenPayloads: Array<Record<string, unknown>> = [];
    const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      seenPayloads.push(parsed);
      if (Array.isArray(parsed.plugins)) {
        return new Response(JSON.stringify({ error: "search unavailable" }), { status: 503 });
      }
      return new Response(
        JSON.stringify({
          id: "chatcmpl-1",
          choices: [{ message: { role: "assistant", content: "Fallback answer" } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const res = await forwardLibreChatWithTrustedIdentity({
      userId: "user-search-1",
      bridgeSecret: secret,
      body: {
        model: "Nemotron 3.5 Super VL",
        stream: false,
        messages: [{ role: "user", content: "Search the web for current timber facade fire codes" }],
      },
      handler: (req) =>
        handleLibreChatCompletions(req, {
          openRouterApiKey: "sk-or-test",
          fetcher: fetcher as unknown as typeof fetch,
        }),
    });

    expect(res.status).toBe(200);
    expect(seenPayloads).toHaveLength(2);
    expect(seenPayloads[0].plugins).toEqual([{ id: "web", max_results: 5 }]);
    expect(seenPayloads[1].plugins).toBeUndefined();
  });

  it("enforces architectural reasoning rules in CHAT_AGENT_SYSTEM without claiming certification", () => {
    expect(CHAT_AGENT_SYSTEM).toContain("Never claim code compliance or structural certification");
    expect(CHAT_AGENT_SYSTEM).toContain("Distinguish confirmed, observed, inferred and proposed facts");
    expect(CHAT_AGENT_SYSTEM).toContain("climate-specific opening and shading logic");
    expect(CHAT_AGENT_SYSTEM).toContain("daylight");
    expect(CHAT_AGENT_SYSTEM).toContain("solar orientation");
    expect(CHAT_AGENT_SYSTEM).toContain("retrieve_architectural_knowledge");
    expect(CHAT_AGENT_SYSTEM).toContain("apply_targeted_correction");
  });
});
