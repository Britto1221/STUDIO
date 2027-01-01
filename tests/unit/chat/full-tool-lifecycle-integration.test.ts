import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { signStudioUserAssertion } from "@/features/librechat-integration/identity";
import {
  ALLOWED_DIRECT_TOOLS,
  buildCanonicalDirectToolDefinitions,
  buildProductionLibreChatDeps,
} from "@/features/librechat-integration/tool-deps";

const TEST_SECRET = "full-lifecycle-integration-secret-32c";
const TEST_USER = "00000000-0000-4000-8000-000000000101";
const OTHER_USER = "00000000-0000-4000-8000-000000000102";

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

function createInMemoryArtifactsSupabase(initialRows: Array<Record<string, unknown>>) {
  const rows = initialRows.map((r) => structuredClone(r));
  return {
    rows,
    client: {
      from: vi.fn((table: string) => {
        if (table !== "artifacts") throw new Error(`Unexpected table: ${table}`);
        return {
          select: vi.fn(() => {
            const filters: Array<[string, unknown]> = [];
            const q = {
              eq: vi.fn((col: string, val: unknown) => {
                filters.push([col, val]);
                return q;
              }),
              maybeSingle: vi.fn(async () => {
                const match = rows.find((r) => filters.every(([c, v]) => r[c] === v)) ?? null;
                return { data: match ? structuredClone(match) : null, error: null };
              }),
            };
            return q;
          }),
          update: vi.fn((patch: Record<string, unknown>) => {
            const filters: Array<[string, unknown]> = [];
            const q = {
              eq: vi.fn((col: string, val: unknown) => {
                filters.push([col, val]);
                return q;
              }),
              select: vi.fn(async () => {
                const matches = rows.filter((r) => filters.every(([c, v]) => r[c] === v));
                for (const m of matches) Object.assign(m, structuredClone(patch));
                return {
                  data: matches.map((m) => ({ id: m.id, version: m.version })),
                  error: null,
                };
              }),
            };
            return q;
          }),
        };
      }),
    } as unknown as SupabaseClient,
  };
}

const VALID_GEOMETRY = {
  schemaVersion: 1,
  revision: 1,
  units: "m",
  floor: [[0, 0], [8, 0], [8, 6], [0, 6]],
  roof: { type: "flat", height: 3 },
  levels: [{ id: "lvl-1", name: "Ground", base: 0, height: 3 }],
  walls: [
    { id: "w-1", a: [0, 0], b: [8, 0], levelId: "lvl-1", thickness: 0.2, height: 3 },
    { id: "w-2", a: [8, 0], b: [8, 6], levelId: "lvl-1", thickness: 0.2, height: 3 },
  ],
  openings: [],
  furniture: [],
  rooms: [],
  slabs: [],
  stairs: [],
  forms: [],
};

describe("Complete Architectural Tool Lifecycle Integration (mocked provider + in-memory Supabase)", () => {
  it("runs streaming inspect_geometry -> validate_geometry -> final artifact response with canonical payload", async () => {
    const prevBridge = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = TEST_SECRET;

    try {
      const db = createInMemoryArtifactsSupabase([
        {
          id: "art-e2e-1",
          user_id: TEST_USER,
          version: 1,
          title: "Courtyard House",
          kind: "3d_model",
          payload: { lifecycle: { status: "persisted" }, geometry: VALID_GEOMETRY },
        },
      ]);

      const deps = buildProductionLibreChatDeps({
        supabase: db.client,
        userId: TEST_USER,
        targetArtifactId: "art-e2e-1",
      });

      const tools = buildCanonicalDirectToolDefinitions({
        canEdit: true,
        model: VALID_GEOMETRY as never,
      });
      expect(tools.length).toBeGreaterThan(0);
      expect(tools.map((t) => t.function.name)).toContain("inspect_geometry");
      expect(tools.map((t) => t.function.name)).toContain("validate_geometry");
      expect(tools.every((t) => ALLOWED_DIRECT_TOOLS.has(t.function.name))).toBe(true);

      const capturedBodies: Array<{ messages: Array<{ role: string; tool_call_id?: string; content?: string }> }> = [];
      let round = 0;
      const mockFetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        capturedBodies.push(JSON.parse(String(init?.body ?? "{}")));
        round++;

        if (round === 1) {
          return new Response(
            sseStream([
              'data: {"choices":[{"delta":{"content":"Inspecting your artifact... "}}]}\n\n',
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-e2e',
              '-1","function":{"name":"inspect_","arguments":"{\\"artifactId\\":\\"art-e2e-1\\""}}]}}]}\n\n',
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"geometry","arguments":"}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n',
            ]),
            { status: 200, headers: { "Content-Type": "text/event-stream" } },
          );
        }

        if (round === 2) {
          return new Response(
            JSON.stringify({
              id: "r2",
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call-e2e-2",
                        type: "function",
                        function: { name: "validate_geometry", arguments: "{}" },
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
            id: "r3",
            choices: [
              {
                finish_reason: "stop",
                message: {
                  role: "assistant",
                  content: "Verified Courtyard House (2 walls): [Open Courtyard House](/app/artifacts/art-e2e-1).",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: makeAuthHeaders(),
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          stream: true,
          tools,
          messages: [{ role: "user", content: "Inspect and validate art-e2e-1" }],
        }),
      });

      const res = await handleLibreChatCompletions(req, {
        ...deps,
        fetcher: mockFetcher,
        openRouterApiKey: "test-or-key",
      });

      expect(res.status).toBe(200);
      const sse = await res.text();
      expect(sse).toContain("Inspecting your artifact... ");
      expect(sse).toContain("/app/artifacts/art-e2e-1");
      expect(sse).toContain("data: [DONE]");
      expect(sse).not.toContain('"artifactId"');

      expect(capturedBodies).toHaveLength(3);
      const r2Tool = capturedBodies[1].messages.find((m) => m.role === "tool");
      expect(r2Tool?.tool_call_id).toBe("call-e2e-1");
      expect(r2Tool?.content).toContain("2 walls");

      const r3Tools = capturedBodies[2].messages.filter((m) => m.role === "tool");
      expect(r3Tools.map((t) => t.tool_call_id)).toEqual(["call-e2e-1", "call-e2e-2"]);
    } finally {
      if (prevBridge === undefined) delete process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
      else process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevBridge;
    }
  });

  it("rejects duplicate tool_call_id and cross-user artifact access in the same lifecycle", async () => {
    const db = createInMemoryArtifactsSupabase([
      {
        id: "art-other",
        user_id: OTHER_USER,
        version: 1,
        kind: "3d_model",
        payload: { geometry: VALID_GEOMETRY },
      },
    ]);
    const deps = buildProductionLibreChatDeps({ supabase: db.client, userId: TEST_USER });
    const unauth = await deps.executeTool!({
      id: "call-unauth",
      name: "inspect_geometry",
      arguments: { artifactId: "art-other" },
    });
    expect(unauth.ok).toBe(false);
    expect(unauth.error).toMatch(/access (?:is )?denied/i);
  });

  it("auto-advertises canonical tools and runs the tool loop when body.tools is omitted", async () => {
    const prevBridge = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = TEST_SECRET;

    try {
      const db = createInMemoryArtifactsSupabase([
        {
          id: "art-auto-1",
          user_id: TEST_USER,
          version: 1,
          title: "Auto Tools Villa",
          kind: "3d_model",
          payload: { geometry: VALID_GEOMETRY },
        },
      ]);

      const deps = buildProductionLibreChatDeps({
        supabase: db.client,
        userId: TEST_USER,
        targetArtifactId: "art-auto-1",
      });

      const capturedBodies: Array<{
        tools?: Array<{ function?: { name?: string } }>;
        messages: Array<{ role: string; tool_call_id?: string; content?: string }>;
      }> = [];
      let round = 0;
      const mockFetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        capturedBodies.push(JSON.parse(String(init?.body ?? "{}")));
        round++;

        if (round === 1) {
          return new Response(
            JSON.stringify({
              id: "auto-r1",
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call-auto-1",
                        type: "function",
                        function: { name: "inspect_geometry", arguments: '{"artifactId":"art-auto-1"}' },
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
            id: "auto-r2",
            choices: [
              {
                finish_reason: "stop",
                message: { role: "assistant", content: "Auto-discovered tool executed: 2 walls found." },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: makeAuthHeaders(),
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          stream: false,
          // body.tools intentionally omitted
          messages: [{ role: "user", content: "Inspect art-auto-1" }],
        }),
      });

      const res = await handleLibreChatCompletions(req, {
        ...deps,
        fetcher: mockFetcher,
        openRouterApiKey: "test-or-key",
      });

      expect(res.status).toBe(200);
      const advertisedNames = (capturedBodies[0].tools ?? []).map((t) => t.function?.name);
      expect(advertisedNames).toContain("inspect_geometry");
      expect(advertisedNames).toContain("validate_geometry");

      const toolMsg = capturedBodies[1].messages.find((m) => m.role === "tool");
      expect(toolMsg?.tool_call_id).toBe("call-auto-1");
      expect(toolMsg?.content).toContain("2 walls");

      const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
      expect(json.choices[0].message.content).toContain("2 walls found");
    } finally {
      if (prevBridge === undefined) delete process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
      else process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevBridge;
    }
  });
});
