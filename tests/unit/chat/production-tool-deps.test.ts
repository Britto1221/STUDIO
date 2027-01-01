import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ALLOWED_DIRECT_TOOLS,
  buildCanonicalDirectToolDefinitions,
  buildProductionLibreChatDeps,
  persistAuthorizedArtifactModel,
  type AuthorizedArtifactState,
} from "@/features/librechat-integration/tool-deps";
import { handleLibreChatCompletions } from "@/features/librechat-integration/completions-handler";
import { signStudioUserAssertion } from "@/features/librechat-integration/identity";

const TEST_SECRET = "prod-tool-deps-test-bridge-secret-32c";
const TEST_USER = "00000000-0000-4000-8000-000000000077";
const OTHER_USER = "00000000-0000-4000-8000-000000000088";

function mockSupabaseForArtifact(
  row: {
    id: string;
    user_id: string | null;
    version?: number;
    title?: string;
    kind?: string;
    payload: unknown;
  } | null,
) {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => {
        const q = {
          eq: vi.fn(() => q),
          maybeSingle: vi.fn(async () => ({ data: row, error: null })),
        };
        return q;
      }),
    })),
  } as unknown as SupabaseClient;
}

describe("Production LibreChat tool dependency adapter", () => {
  it("loads authorized artifact payload.geometry and dispatches inspect_geometry through the real registry", async () => {
    const supabase = mockSupabaseForArtifact({
      id: "art-owned-1",
      user_id: TEST_USER,
      version: 2,
      title: "Owned House",
      kind: "3d_model",
      payload: {
        lifecycle: { status: "persisted" },
        geometry: {
          schemaVersion: 1,
          revision: 1,
          units: "m",
          floor: [[0, 0], [5, 0], [5, 4], [0, 4]],
          roof: { type: "flat", height: 3 },
          levels: [{ id: "lvl-1", name: "Ground", base: 0, height: 3 }],
          walls: [
            {
              id: "w-1",
              a: [0, 0],
              b: [5, 0],
              levelId: "lvl-1",
              thickness: 0.2,
              height: 3,
            },
          ],
          openings: [],
          furniture: [],
          rooms: [],
          slabs: [],
          stairs: [],
          forms: [],
        },
      },
    });

    const deps = buildProductionLibreChatDeps({
      supabase,
      userId: TEST_USER,
      targetArtifactId: "art-owned-1",
    });

    const result = await deps.executeTool!({
      id: "call-1",
      name: "inspect_geometry",
      arguments: { artifactId: "art-owned-1", includeHidden: true },
    });

    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({
      summary: expect.stringContaining("1 walls"),
    });
  });

  it("rejects malformed artifact payloads missing geometry", async () => {
    const supabase = mockSupabaseForArtifact({
      id: "art-malformed-1",
      user_id: TEST_USER,
      version: 1,
      kind: "3d_model",
      payload: { title: "No geometry here" },
    });

    const deps = buildProductionLibreChatDeps({
      supabase,
      userId: TEST_USER,
    });

    const result = await deps.executeTool!({
      id: "call-bad-payload",
      name: "inspect_geometry",
      arguments: { artifactId: "art-malformed-1" },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("does not contain compiled 3D geometry");
  });

  it("rejects unauthorized artifact access for a different user", async () => {
    const supabase = mockSupabaseForArtifact({
      id: "art-other-1",
      user_id: OTHER_USER,
      version: 1,
      kind: "3d_model",
      payload: { geometry: { walls: [] } },
    });

    const deps = buildProductionLibreChatDeps({
      supabase,
      userId: TEST_USER,
    });

    const result = await deps.executeTool!({
      id: "call-unauth-1",
      name: "inspect_geometry",
      arguments: { artifactId: "art-other-1" },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("Access denied");
  });

  it("fails closed for unknown or disallowed tools", async () => {
    const supabase = mockSupabaseForArtifact(null);
    const deps = buildProductionLibreChatDeps({
      supabase,
      userId: TEST_USER,
    });

    const result = await deps.executeTool!({
      id: "call-bad-1",
      name: "shell_exec",
      arguments: { cmd: "rm -rf /" },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("not allowed");
  });

  it("delivers real inspect_geometry result into handleLibreChatCompletions continuation", async () => {
    const prevBridge = process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
    process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = TEST_SECRET;

    try {
      const supabase = mockSupabaseForArtifact({
        id: "art-owned-2",
        user_id: TEST_USER,
        version: 2,
        title: "Owned Villa",
        kind: "3d_model",
        payload: {
          geometry: {
            schemaVersion: 1,
            revision: 2,
            units: "m",
            floor: [[0, 0], [6, 0], [6, 4], [0, 4]],
            roof: { type: "flat", height: 3 },
            levels: [{ id: "lvl-1", name: "Ground", base: 0, height: 3 }],
            walls: [
              { id: "w-1", a: [0, 0], b: [6, 0], levelId: "lvl-1", thickness: 0.2, height: 3 },
            ],
            openings: [],
            furniture: [],
            rooms: [],
            slabs: [],
            stairs: [],
            forms: [],
          },
        },
      });
      const deps = buildProductionLibreChatDeps({
        supabase,
        userId: TEST_USER,
        targetArtifactId: "art-owned-2",
      });

      const capturedBodies: Array<{ messages: Array<{ role: string; tool_call_id?: string; content?: string }> }> = [];
      const mockFetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          messages: Array<{ role: string; tool_call_id?: string; content?: string }>;
        };
        capturedBodies.push(parsed);

        if (capturedBodies.length === 1) {
          return new Response(
            JSON.stringify({
              id: "r1",
              choices: [
                {
                  finish_reason: "tool_calls",
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "call-reg-1",
                        type: "function",
                        function: { name: "inspect_geometry", arguments: '{"artifactId":"art-owned-2"}' },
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
            id: "r2",
            choices: [
              {
                finish_reason: "stop",
                message: { role: "assistant", content: "Inspection complete: 1 wall detected." },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

      const now = Math.floor(Date.now() / 1000);
      const assertion = signStudioUserAssertion(
        { sub: TEST_USER, iss: "librechat-bridge", aud: "studio-backend", exp: now + 60 },
        TEST_SECRET,
      );
      const req = new Request("http://localhost/api/librechat/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SECRET}`,
          "x-studio-user-assertion": assertion,
        },
        body: JSON.stringify({
          model: "nvidia/nemotron-3.5-super-vl:free",
          stream: false,
          tools: [{ type: "function", function: { name: "inspect_geometry", parameters: { type: "object" } } }],
          messages: [{ role: "user", content: "Inspect art-owned-2" }],
        }),
      });

      const res = await handleLibreChatCompletions(req, {
        ...deps,
        fetcher: mockFetcher,
        openRouterApiKey: "test-or-key",
      });

      expect(res.status).toBe(200);
      const toolMsg = capturedBodies[1].messages.find((m) => m.role === "tool");
      expect(toolMsg?.tool_call_id).toBe("call-reg-1");
      expect(toolMsg?.content).toContain("1 walls");
      const json = (await res.json()) as { choices: Array<{ message: { content: string } }> };
      expect(json.choices[0].message.content).toBe("Inspection complete: 1 wall detected.");
    } finally {
      if (prevBridge === undefined) delete process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN;
      else process.env.STUDIO_LIBRECHAT_BRIDGE_TOKEN = prevBridge;
    }
  });

  it("advertises only canonical allow-listed tool schemas and omits mutating tools when canEdit is false", () => {
    const editableDefs = buildCanonicalDirectToolDefinitions({ canEdit: true });
    for (const def of editableDefs) {
      expect(def.type).toBe("function");
      expect(ALLOWED_DIRECT_TOOLS.has(def.function.name)).toBe(true);
      expect(def.function.parameters).toBeDefined();
    }

    const readOnlyDefs = buildCanonicalDirectToolDefinitions({ canEdit: false });
    const readOnlyNames = readOnlyDefs.map((d) => d.function.name);
    expect(readOnlyNames).not.toContain("execute_construction_program");
    expect(readOnlyNames).not.toContain("apply_targeted_correction");
    expect(readOnlyNames).not.toContain("apply_architectural_operation");
  });

  it("rejects mutating tool execution when canEdit is false without calling Supabase update", async () => {
    const updateSpy = vi.fn();
    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          })),
        })),
        update: updateSpy,
      })),
    } as unknown as SupabaseClient;

    const deps = buildProductionLibreChatDeps({
      supabase,
      userId: TEST_USER,
      canEdit: false,
    });

    const result = await deps.executeTool!({
      id: "call-mut-denied",
      name: "apply_architectural_operation",
      arguments: { op: "add_wall" },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("edit permission");
    expect(updateSpy).not.toHaveBeenCalled();
  });

  describe("persistAuthorizedArtifactModel row-count & integrity checks", () => {
    const baseState: AuthorizedArtifactState = {
      artifactId: "art-ver-1",
      version: 3,
      title: "Villa",
      kind: "3d_model",
      payload: { lifecycle: { status: "persisted" }, geometry: { schemaVersion: 1 } as never },
      model: { schemaVersion: 1 } as never,
    };

    const makeUpdateClient = (response: { data: unknown; error: { message: string } | null }) => {
      const updateSpy = vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(async () => response),
            })),
          })),
        })),
      }));
      return {
        client: { from: vi.fn(() => ({ update: updateSpy })) } as unknown as SupabaseClient,
        updateSpy,
      };
    };

    it("succeeds only when exactly 1 row is updated and preserves metadata", async () => {
      const { client, updateSpy } = makeUpdateClient({
        data: [{ id: "art-ver-1", version: 4 }],
        error: null,
      });
      const res = await persistAuthorizedArtifactModel(
        client,
        TEST_USER,
        baseState,
        { schemaVersion: 1, revision: 9 } as never,
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.nextVersion).toBe(4);
        expect(res.nextPayload.lifecycle).toEqual({ status: "persisted" });
        expect(res.nextPayload.geometry).toEqual({ schemaVersion: 1, revision: 9 });
      }
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    it("treats 0 updated rows as an optimistic concurrency conflict", async () => {
      const { client } = makeUpdateClient({ data: [], error: null });
      const res = await persistAuthorizedArtifactModel(client, TEST_USER, baseState, {} as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("concurrency conflict");
    });

    it("treats multiple updated rows as an integrity failure", async () => {
      const { client } = makeUpdateClient({
        data: [{ id: "art-ver-1" }, { id: "art-ver-1" }],
        error: null,
      });
      const res = await persistAuthorizedArtifactModel(client, TEST_USER, baseState, {} as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("Integrity failure");
    });

    it("treats ambiguous non-array response as failure", async () => {
      const { client } = makeUpdateClient({ data: null, error: null });
      const res = await persistAuthorizedArtifactModel(client, TEST_USER, baseState, {} as never);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("Ambiguous persistence response");
    });

    it("rejects missing or unexpected returned version on update", async () => {
      const missingVer = makeUpdateClient({ data: [{ id: "art-ver-1" }], error: null });
      const r1 = await persistAuthorizedArtifactModel(missingVer.client, TEST_USER, baseState, {} as never);
      expect(r1.ok).toBe(false);
      if (!r1.ok) expect(r1.error).toContain("expected updated version 4");

      const wrongVer = makeUpdateClient({ data: [{ id: "art-ver-1", version: 99 }], error: null });
      const r2 = await persistAuthorizedArtifactModel(wrongVer.client, TEST_USER, baseState, {} as never);
      expect(r2.ok).toBe(false);
      if (!r2.ok) expect(r2.error).toContain("expected updated version 4");
    });

    it("fails closed when artifact row has null or empty user_id", async () => {
      const nullOwner = mockSupabaseForArtifact({
        id: "art-null-owner",
        user_id: null,
        version: 1,
        kind: "3d_model",
        payload: { geometry: {} },
      });
      const d1 = buildProductionLibreChatDeps({ supabase: nullOwner, userId: TEST_USER });
      const r1 = await d1.executeTool!({
        id: "call-null-owner",
        name: "inspect_geometry",
        arguments: { artifactId: "art-null-owner" },
      });
      expect(r1.ok).toBe(false);
      expect(r1.error).toContain("Access denied");

      const emptyOwner = mockSupabaseForArtifact({
        id: "art-empty-owner",
        user_id: "   ",
        version: 1,
        kind: "3d_model",
        payload: { geometry: {} },
      });
      const d2 = buildProductionLibreChatDeps({ supabase: emptyOwner, userId: TEST_USER });
      const r2 = await d2.executeTool!({
        id: "call-empty-owner",
        name: "inspect_geometry",
        arguments: { artifactId: "art-empty-owner" },
      });
      expect(r2.ok).toBe(false);
      expect(r2.error).toContain("Access denied");
    });
  });
});
