import type { Part } from "@google/genai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/chat/route";
import type { ChatTurnResponse } from "@/lib/chat/schema";
import { startMockSupabase, TEST_USERS } from "../../mock-supabase/server.mjs";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({
  currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database,
}));

it("reopens a spatial draft after quota, keeps an interrupted model and reuses the saved assembly in a separate chat", async () => {
  const server = await startMockSupabase({ port: 0, host: "127.0.0.1", log: false });
  const fetch = globalThis.fetch;
  try {
    const database = createClient(server.url, "mock-key", { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await database.auth.signInWithPassword({ email: TEST_USERS[0].email, password: TEST_USERS[0].password });
    expect(login.error).toBeNull();
    auth.database = database;
    auth.id = login.data.user!.id;
    expect((await database.from("profiles").update({ ai_enabled: true, ai_consent_at: new Date().toISOString() }).eq("id", auth.id)).error).toBeNull();
    const project = await database.from("projects").insert({ name: "Observation kiosk integration fixture" }).select("id").single();
    expect(project.error).toBeNull();
    const projectId = project.data!.id;
    for (const [name, value] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: server.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mock-key",
      GEMINI_API_KEY: "isolated-test-key", GEMINI_MODEL: "gemini-4-hydrogen", STUDIO_SYNTHETIC_E2E: "0", AI_DAILY_REQUEST_LIMIT: "40", AI_SESSION_REQUEST_LIMIT: "30" })) {
      vi.stubEnv(name, value);
    }

    const ring = [[0, 0], [10, 0], [10, 6], [0, 6]];
    const program = { typology: "Observation kiosk", intent: "Shelter a visitor at a weather display", siteContext: "Park edge",
      spaces: [{ id: "hall", name: "Observation hall", category: "arrival", zone: "public", level: 0, targetAreaM2: 45,
        daylight: "filtered", acoustics: "open", interiorElements: ["Observation bench"] }],
      circulation: { primarySpine: "Entrance", verticalCores: [], entrances: ["Park path"] },
      hierarchy: { level1Site: "Park edge", level2Massing: "Low form", level3Structure: "Walls", level4Envelope: "Roof", level5Detailing: "Observation screen" } };
    const plan = { title: "Observation kiosk", references: [], levels: [{ name: "Ground", height: 3.5, slabThickness: 0.2,
      perimeter: ring.map((at, i) => ({ at, thickness: 0.2, ...(i === 0 ? { openings: [{ kind: "door", offset: 2, width: 1.3, height: 2.2, sill: 0 }] } : {}) })),
      rooms: [{ spaceId: "hall", label: "Observation hall", outline: ring }] }], roof: { kind: "flat", pitchDeg: 0 },
      materials: { roof: "#b0b0b0", walls: "#e6e2d9", floor: "#bba177", ceiling: "#f3f2ec" } };
    const definition = { key: "readout", label: "Readout surround", forms: [{ key: "leaf", form: { kind: "extrude", role: "screen", label: "Display leaf",
      height: 1.4, outline: [[0, 0], [0.8, 0], [0.8, 0.12], [0, 0.12]] } }] };
    const call = (name: string, args: Record<string, unknown> = {}) => ({ functionCall: { name, args } });
    const reply = (...parts: Part[]) => Response.json({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] });
    const quota = () => Response.json({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Fixture quota interruption" } }, { status: 429 });
    const send = (name: string, response: Response) => ({ name, response });
    const script = [
      send("create_spatial_program", reply(call("create_spatial_program", { program }))),
      send("list_available_components", reply(call("list_available_components", { needsCustomDefinition: true }))),
      send("create_reusable_assembly", reply(call("create_reusable_assembly", { definition }))),
      send("create_architectural_program", quota()),
      send("create_architectural_program", reply(call("create_architectural_program", { plan }))),
      send("execute_construction_program", reply(call("execute_construction_program"))),
      send("inspect_geometry", quota()),
      send("apply_targeted_correction", reply(call("apply_targeted_correction", { operations: [
        { kind: "add_form", id: "bench", name: "Observation bench", role: "fixture", formKind: "component", center: [5, 3], base: 0,
          component: { type: "furniture", shape: "bench", width: 1.5, depth: 0.5, height: 0.6 } },
      ] }))),
      send("inspect_spatial_program", reply({ text: "The bench is in the observation hall." })),
      send("inspect_reusable_assemblies", reply(call("inspect_reusable_assemblies"))),
      send("create_spatial_program", reply(call("create_spatial_program", { program }))),
      send("create_architectural_program", reply(call("create_architectural_program", { plan }))),
      send("execute_construction_program", reply(call("execute_construction_program"))),
      send("apply_targeted_correction", reply(call("apply_targeted_correction", { operations: [
        { kind: "add_program", programKey: "retarget", definitionKey: "readout", center: [3, 3], scale: 0.5 },
      ] }))),
      send("inspect_geometry", reply({ text: "Reused the readout surround." })),
    ];
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
      if (url.origin === server.url) return fetch(request, init);
      if (url.origin !== "https://generativelanguage.googleapis.com") throw new Error("Unexpected evaluation host.");
      const step = script.shift();
      if (!step) throw new Error("Unexpected provider attempt.");
      const body = JSON.parse(String(init?.body));
      expect(body.tools[0].functionDeclarations.map(({ name }: { name: string }) => name)).toContain(step.name);
      return step.response;
    });

    const run = async (message: string, conversationId?: string) => {
      const response = await POST(new Request("http://127.0.0.1/api/chat", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, projectId, conversationId }) }));
      expect(response.status).toBe(200);
      return await response.json() as ChatTurnResponse;
    };
    const load = async (id: string | null | undefined) => {
      if (!id) throw new Error("No saved artifact id returned.");
      const result = await database.from("artifacts").select("kind,parent_id,payload").eq("id", id).single();
      expect(result.error).toBeNull();
      return result.data!;
    };
    const requirements = await run("Plan an observation kiosk and a reusable weather display surround.");
    const draft = await load(requirements.savedArtifactId);
    expect(draft).toMatchObject({ kind: "document", payload: { architecturalDraft: { definitions: [definition], spatialProgram: program } } });
    expect(requirements.assistantMessage.errorCode).toBe("rate_limited");

    const interrupted = await run("Build the staged observation kiosk.", requirements.conversationId);
    const initial = await load(interrupted.savedArtifactId);
    expect(initial).toMatchObject({ kind: "3d_model", payload: { architecturalStatus: "incomplete_draft", source: { spatialProgram: program } } });
    expect(interrupted.assistantMessage.errorCode).toBe("rate_limited");
    expect(initial.payload.source.inspection.spatial.spaces[0].missing).toContain("interior element Observation bench");

    const edited = await run("Continue this kiosk and furnish its hall with an observation bench.", requirements.conversationId);
    const revision = await load(edited.savedArtifactId);
    expect(revision.parent_id).toBe(interrupted.savedArtifactId);
    expect(revision.payload.geometry.walls).toEqual(initial.payload.geometry.walls);
    expect(revision.payload.source.inspection.spatial.spaces[0].missing).toEqual([]);

    const reuse = await run("Build a separate kiosk reusing the project’s original readout surround at half scale.");
    const second = await load(reuse.savedArtifactId);
    expect(reuse.conversationId).not.toBe(requirements.conversationId);
    expect(second.payload.geometry.programs).toMatchObject({ definitions: [definition], instances: [{ key: "retarget", definition: "readout", scale: 0.5 }] });
    expect(second.payload.geometry.forms).toContainEqual(expect.objectContaining({ id: "prog.retarget.leaf", height: 0.7 }));
    expect(script).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await server.close();
  }
}, 45_000);
