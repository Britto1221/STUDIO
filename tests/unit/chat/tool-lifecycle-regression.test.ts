import { describe, expect, it, vi } from "vitest";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { signStudioUserAssertion } from "@/features/librechat-integration/identity";

const TEST_SECRET = "tool-lifecycle-regression-secret-32chars";
const TEST_USER = "00000000-0000-4000-8000-000000000099";

function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c));
      controller.close();
    },
  });
}

function makeAuthHeaders() {
  const now = Math.floor(Date.now() / 1000);
  const assertion = signStudioUserAssertion(
    { sub: TEST_USER, iss: "librechat-bridge", aud: "studio-backend", exp: now + 60 },
    TEST_SECRET,
  );
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${TEST_SECRET}`,
    "x-studio-user-assertion": assertion,
  };
}

describe("Studio Tool Execution Lifecycle Regression Suite", () => {
  it("completes streaming inspect_geometry -> rebuild -> final artifact response without leaking raw tool JSON", async () => {
    const prevBridge = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = TEST_SECRET;

    try {
      const capturedBodies: Array<{
        messages: Array<{ role: string; tool_call_id?: string; content?: string; tool_calls?: unknown[] }>;
      }> = [];
      let round = 0;
      const mockFetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          messages: Array<{ role: string; tool_call_id?: string; content?: string; tool_calls?: unknown[] }>;
        };
        capturedBodies.push(parsed);
        round++;

        if (round === 1) {
          return new Response(
            sseStream([
              'data: {"choices":[{"delta":{"content":"Inspecting the existing artifact... "}}]}\n\n',
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-insp',
              '-1","function":{"name":"inspect_","arguments":"{\\"artifactId\\":\\"art-123\\""}}]}}]}\n\n',
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"geometry","arguments":",\\"includeHidden\\":true}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
            ]),
            { status: 200, headers: { "Content-Type": "text/event-stream" } },
          );
        }

        if (round === 2) {
          return new Response(
            JSON.stringify({
              id: "round-2-rebuild",
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call-rebuild-2",
                        type: "function",
                        function: {
                          name: "rebuild_artifact",
                          arguments: '{"artifactId":"art-123","style":"realistic"}',
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            id: "round-3-final",
            choices: [
              {
                finish_reason: "stop",
                message: {
                  role: "assistant",
                  content: "Rebuilt artifact complete: [Open Revised Building](/app/artifacts/art-124).",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const executeTool = vi.fn(async (call) => {
        if (call.name === "inspect_geometry") {
          return {
            ok: true,
            data: { artifactId: call.arguments.artifactId, levels: 2, wallCount: 14 },
          };
        }
        if (call.name === "rebuild_artifact") {
          return {
            ok: true,
            nonIdempotent: true,
            data: { newArtifactId: "art-124", validation: "passed" },
          };
        }
        return { ok: false, error: `Unknown tool: ${call.name}` };
      });

      const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: makeAuthHeaders(),
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          stream: true,
          tools: [
            { type: "function", function: { name: "inspect_geometry", parameters: { type: "object" } } },
            { type: "function", function: { name: "rebuild_artifact", parameters: { type: "object" } } },
          ],
          messages: [{ role: "user", content: "Inspect art-123 and rebuild it realistically" }],
        }),
      });

      const res = await handleLibreChatCompletions(req, {
        fetcher: mockFetcher,
        openRouterApiKey: "test-or-key",
        executeTool,
      });

      expect(res.status).toBe(200);
      const sse = await res.text();
      expect(sse).toContain("Inspecting the existing artifact... ");
      expect(sse).toContain("/app/artifacts/art-124");
      expect(sse).toContain("data: [DONE]");
      expect(sse).not.toContain('"includeHidden"');

      expect(executeTool).toHaveBeenCalledTimes(2);
      expect(executeTool.mock.calls[0][0]).toEqual({
        id: "call-insp-1",
        name: "inspect_geometry",
        arguments: { artifactId: "art-123", includeHidden: true },
      });
      expect(executeTool.mock.calls[1][0]).toEqual({
        id: "call-rebuild-2",
        name: "rebuild_artifact",
        arguments: { artifactId: "art-123", style: "realistic" },
      });

      // Verify round 2 received tool result with matching tool_call_id
      const round2Tool = capturedBodies[1].messages.find((m) => m.role === "tool");
      expect(round2Tool?.tool_call_id).toBe("call-insp-1");
      expect(round2Tool?.content).toContain("wallCount");

      // Verify round 3 received both tool results with matching tool_call_ids
      const round3Tools = capturedBodies[2].messages.filter((m) => m.role === "tool");
      expect(round3Tools.map((t) => t.tool_call_id)).toEqual(["call-insp-1", "call-rebuild-2"]);
    } finally {
      if (prevBridge === undefined) delete process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
      else process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevBridge;
    }
  });

  it("rejects malformed JSON arguments in non-streaming tool calls instead of executing with {}", async () => {
    const prevBridge = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = TEST_SECRET;

    try {
      const mockFetcher = vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "round-1-bad",
            choices: [
              {
                finish_reason: "tool_calls",
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call-bad-1",
                      type: "function",
                      function: { name: "inspect_geometry", arguments: "{broken json" },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      const executeTool = vi.fn();

      const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: makeAuthHeaders(),
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          stream: false,
          tools: [{ type: "function", function: { name: "inspect_geometry", parameters: { type: "object" } } }],
          messages: [{ role: "user", content: "Inspect art-123" }],
        }),
      });

      const res = await handleLibreChatCompletions(req, {
        fetcher: mockFetcher,
        openRouterApiKey: "test-or-key",
        executeTool,
      });

      expect(res.status).toBe(400);
      expect(executeTool).not.toHaveBeenCalled();
      const json = (await res.json()) as { error: { message: string } };
      expect(json.error.message).toContain("malformed JSON");
    } finally {
      if (prevBridge === undefined) delete process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
      else process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevBridge;
    }
  });

  it("reports explicit continuation failure instead of silently terminating the stream", async () => {
    const prevBridge = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = TEST_SECRET;

    try {
      let round = 0;
      const mockFetcher = vi.fn(async () => {
        round++;
        if (round === 1) {
          return new Response(
            sseStream([
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-insp-err","function":{"name":"inspect_geometry","arguments":"{\\"artifactId\\":\\"art-1\\"}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
            ]),
            { status: 200, headers: { "Content-Type": "text/event-stream" } },
          );
        }
        return new Response("upstream failure", { status: 500 });
      });

      const executeTool = vi.fn(async () => ({ ok: true, data: { ok: true } }));

      const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: makeAuthHeaders(),
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          stream: true,
          tools: [{ type: "function", function: { name: "inspect_geometry", parameters: { type: "object" } } }],
          messages: [{ role: "user", content: "Inspect art-1" }],
        }),
      });

      const res = await handleLibreChatCompletions(req, {
        fetcher: mockFetcher,
        openRouterApiKey: "test-or-key",
        executeTool,
      });

      expect(res.status).toBe(200);
      const sse = await res.text();
      expect(sse).toContain("continuing the assistant response failed");
      expect(sse).toContain("data: [DONE]");
      expect(executeTool).toHaveBeenCalledTimes(1);
    } finally {
      if (prevBridge === undefined) delete process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
      else process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevBridge;
    }
  });
});
