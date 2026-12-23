import type { Part } from "@google/genai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/chat/route";
import type { ChatTurnResponse } from "@/lib/chat/schema";
import { Geometry } from "@/lib/vision/schemas";
import { evaluateSpatialFulfillment, SpatialProgram } from "@/lib/vision/spatial-program";
import { exteriorFinalGate } from "../../fixtures/architecture/exterior-final-gate";
import { startMockSupabase, TEST_USERS } from "../../mock-supabase/server.mjs";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database }));

it.each(exteriorFinalGate)("replays the controlled Chat workflow for $name", async ({ id, name, plan: fixture, operations, programme }) => {
  const server = await startMockSupabase({ port: 0, host: "127.0.0.1", log: false });
  const fetchLocal = globalThis.fetch;
  try {
    const db = createClient(server.url, "mock-key", { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await db.auth.signInWithPassword({ email: TEST_USERS[0].email, password: TEST_USERS[0].password });
    expect(login.error).toBeNull();
    auth.database = db;
    auth.id = login.data.user!.id;
    expect((await db.from("profiles").update({ ai_enabled: true, ai_consent_at: new Date().toISOString() }).eq("id", auth.id)).error).toBeNull();
    const project = await db.from("projects").insert({ name }).select("id").single();
    expect(project.error).toBeNull();
    for (const [key, value] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: server.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mock-key",
      GEMINI_API_KEY: "offline-acceptance-only", GEMINI_MODEL: "gemini-4-hydrogen", STUDIO_SYNTHETIC_E2E: "0", })) vi.stubEnv(key, value);

    let conversationId: string | undefined;
    const pending: Part[][] = [];
    const call = (name: string, args: Record<string, unknown> = {}) => [{ functionCall: { name, args } }];
    const stop = [{ text: "Controlled offline response." }];
    let sawExteriorImage = false;
    let omittedTool: string | undefined;
    let databaseFailure: string | undefined;
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
      if (url.origin === server.url) {
        try {
          const response = await fetchLocal(request, init);
          if (!response.ok) databaseFailure = `${url.pathname} ${response.status} ${await response.clone().text()}`;
          return response;
        } catch (err) {
          databaseFailure = `${url.pathname} FETCH_ERROR ${err instanceof Error ? err.message : String(err)}`;
          throw err;
        }
      }
      if (url.origin !== "https://generativelanguage.googleapis.com") throw new Error(`Unexpected offline host: ${url.origin}`);
      const body = JSON.parse(String(init?.body));
      const images = (body.contents as { parts?: Part[] }[]).flatMap(({ parts }) =>
        (parts ?? []).flatMap(({ inlineData }) => inlineData?.mimeType === "image/png" ? [inlineData.data] : []));
      if (images.length) sawExteriorImage = true;
      expect(new Set(images).size).toBe(images.length);
      const parts = pending.shift();
      if (!parts) throw new Error("Unexpected provider call during a local history or selection action.");
      for (const part of parts) if (part.functionCall?.name) {
        const exposed = body.tools[0].functionDeclarations.map(({ name }: { name: string }) => name);
        if (!exposed.includes(part.functionCall.name)) {
          omittedTool = part.functionCall.name;
          throw new Error(`Controlled provider did not receive ${omittedTool}.`);
        }
      }
      return Response.json({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] });
    });
    async function run(message: string, steps: Part[][] = []) {
      pending.push(...steps);
      const response = await POST(new Request("http://127.0.0.1/api/chat", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ projectId: project.data!.id, conversationId, message }) }));
      const reply = await response.json() as ChatTurnResponse;
      expect(response.status, JSON.stringify({ reply, databaseFailure })).toBe(200);
      expect(omittedTool).toBeUndefined();
      expect(pending, JSON.stringify({ error: reply.assistantMessage.errorCode, tools: reply.assistantMessage.toolCalls, text: reply.assistantMessage.content, databaseFailure })).toHaveLength(0);
      expect(reply.assistantMessage.toolCalls.filter(({ status }) => status === "error")).toEqual([]);
      conversationId = reply.conversationId;
      return reply;
    }
    const load = async (id: string | null | undefined) => {
      if (!id) throw new Error("Expected a saved artifact.");
      const row = await db.from("artifacts").select("kind,payload,parent_id").eq("id", id).single();
      expect(row.error).toBeNull();
      return row.data!;
    };
    const front = fixture.levels[0];
    const presentation = { lightingPreset: "golden-hour", preferredView: "human-eye", cameraComposition: { azimuthDeg: 18, eyeHeightMetres: 1.65 } };
    const plan = { ...fixture, sceneSettings: presentation, surfaceMaterials: { floor: "polished-concrete" },
      levels: [{ ...front, rooms: front.rooms ?? [{ label: front.name, spaceId: "hall", outline: front.perimeter.map(({ at }) => at) }] }] };
    const space = { id: "hall", name: front.name, category: "program", zone: "public", level: 0, targetAreaM2: 90, daylight: "filtered", acoustics: "buffered" };
    const program = { typology: fixture.title, intent: fixture.design.intent, siteContext: "Concept site without survey",
      spaces: programme?.map((room) => ({ ...room, level: 0, acoustics: "buffered" })) ?? [space],
      circulation: { primarySpine: "Public forecourt to primary hall", verticalCores: [], entrances: ["Main entrance"] },
      hierarchy: { level1Site: "Forecourt", level2Massing: "Primary hall and subsidiary volumes", level3Structure: "Perimeter and shelter supports", level4Envelope: "Wall, roof and thresholds", level5Detailing: "Openings and material layers" } };
    const alternative = { label: "Detached consultation pavilion", outline: [[-30, 2], [-24, 1], [-23, 8], [-29, 9]], from: 0, to: 0, detached: true };
    const previews = await run(`Develop concept options for ${name}.`, [call("retrieve_architectural_knowledge", { query: fixture.design.intent }),
      call("create_spatial_program", { program }), call("create_architectural_program", { plan }),
      call("explore_architectural_concepts", { options: [
        { name: "Principal public hall", rationale: "Keep the primary hall legible before developing the other volumes.", changes: {} },
        { name: "Separate consultation pavilion", rationale: "Place a separate visitor consultation pavilion away from the main forecourt.", changes: { masses: [alternative] } },
      ] })]);
    expect(previews.assistantMessage.blocks.filter((block) => block.type === "artifact_3d" && block.previewOnly && block.sketchUrl)).toHaveLength(2);
    const selected = await run("Select concept 1");
    const initial = await load(selected.savedArtifactId);
    expect(initial.payload.geometry.rooms).toContainEqual(expect.objectContaining({ programSpaceId: "hall" }));
    expect(initial.payload.geometry.sceneSettings).toEqual(presentation);
    expect(initial.payload.geometry.surfaceMaterials).toMatchObject({ floor: "polished-concrete" });

    for (let i = 0; i < operations.length; i += 2) {
      await run("Develop the selected exterior with the next construction refinements.", [...operations.slice(i, i + 2).flatMap((operation) => [
        call("discover_architectural_capabilities", { editKind: operation.kind }), call("apply_architectural_operation", { operation }),
      ]), call("validate_geometry"), stop]);
    }
    const custom = { kind: "add_form", form: { id: `study-${id}`, label: "Custom approach marker", role: "landscape", kind: "extrude", provenance: "proposed", base: 0,
      height: 0.65, outline: [[-2.9, -5.5], [-2.35, -5.5], [-2.25, -5.08], [-2.8, -5.02]] } };
    const developed = await run("Add an editable marker and a reusable masonry screen.", [
      call("discover_architectural_capabilities", { editKind: "add_form" }), call("apply_architectural_operation", { operation: custom }),
      call("list_available_components", { category: "facade" }), call("discover_architectural_capabilities", { editKind: "add_concept" }),
      call("apply_architectural_operation", { operation: { kind: "add_concept", id: "gate-screen", concept: "jaali", center: [4.15, -5.35], width: 1.75, size: 1.8 } }),
      call("validate_geometry"), stop]);
    const model = await load(developed.savedArtifactId);
    expect(model.payload.geometry.forms).toContainEqual(expect.objectContaining({ id: custom.form.id }));
    expect(model.payload.source.subsequentOperations).toContainEqual(expect.objectContaining({ kind: "edit_mass" }));
    for (const operation of operations) {
      if (operation.kind !== "add_roof_junction") continue;
      expect(model.payload.geometry.forms).toContainEqual(expect.objectContaining({ id: operation.id,
        roofJunction: { roofId: operation.roofId, adjoiningId: operation.adjoiningId } }));
    }
    if (programme) {
      const fulfillment = evaluateSpatialFulfillment(SpatialProgram.parse(program), Geometry.parse(model.payload.geometry));
      expect(fulfillment.spaces.map(({ id, missing }) => ({ id, missing }))).toEqual(programme.map(({ id }) => ({ id, missing: [] })));
      expect(fulfillment.ok).toBe(true);
    }
    const drawn = await run("Capture the exterior and export a vector perspective and technical drawing set.", [
      call("capture_model_viewpoints", { views: ["perspective", "aerial"] }), call("capture_model_viewpoints", { views: ["aerial"] }),
      call("discover_architectural_capabilities", { family: "drawing" }),
      call("generate_architectural_sketch", { view: "human-eye" }), call("export_architectural_presentation", { title: name }), stop]);
    expect(sawExteriorImage).toBe(true);
    expect(drawn.assistantMessage.blocks).toContainEqual(expect.objectContaining({ type: "artifact_3d", sketchUrl: expect.stringMatching(/^data:image\/svg\+xml;base64,/) }));
    const sheet = await load(drawn.savedArtifactId);
    expect(sheet.kind).toBe("sheet");
    expect(Buffer.from(sheet.payload.pdfBase64, "base64").toString("latin1")).not.toContain("/Subtype /Image");
    const history = await run("Show design history");
    expect(history.assistantMessage.content).toContain("Restore revision 2");
    const restored = await run("Restore revision 2");
    expect((await load(restored.savedArtifactId)).parent_id).toBe(developed.savedArtifactId);
    expect((await load(developed.savedArtifactId)).payload.geometry.forms).toContainEqual(expect.objectContaining({ id: custom.form.id }));
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await server.close();
  }
}, 120_000);
