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
      GEMINI_API_KEY: "isolated-test-key", GEMINI_MODEL: "gemini-4-hydrogen", STUDIO_SYNTHETIC_E2E: "0", })) {
      vi.stubEnv(name, value);
    }

    const ring = [[0, 0], [10, 0], [10, 6], [0, 6]];
    const program = { typology: "Observation kiosk", intent: "Shelter a visitor at a weather display", siteContext: "Park edge",
      spaces: [{ id: "hall", name: "Observation hall", category: "arrival", zone: "public", level: 0, targetAreaM2: 45,
        daylight: "filtered", acoustics: "open", interiorElements: ["Observation bench"] }],
      circulation: { primarySpine: "Entrance", verticalCores: [], entrances: ["Park path"] },
      hierarchy: { level1Site: "Park edge", level2Massing: "Low form", level3Structure: "Walls", level4Envelope: "Roof", level5Detailing: "Observation screen" } };
    const plan = { title: "Observation kiosk", references: [],
      strategy: { typology: "Observation kiosk", composition: "asymmetric", primary: "Public hall",
        assemblies: [{ name: "Public hall", role: "primary-mass", method: "perimeter-walls" }] },
      masses: [{ label: "Threshold annex", outline: [[-4, -1], [0, -1], [0, 0], [-4, 0]], from: 0, to: 0, detached: true }],
      levels: [{ name: "Ground", height: 3.5, slabThickness: 0.2,
      perimeter: ring.map((at, i) => ({ at, thickness: 0.2, ...(i === 0 ? { openings: [{ kind: "door", offset: 2, width: 1.3, height: 2.2, sill: 0 }] } : {}) })),
      rooms: [{ spaceId: "hall", label: "Observation hall", outline: ring }] }], roof: { kind: "flat", pitchDeg: 0 },
      materials: { roof: "#b0b0b0", walls: "#e6e2d9", floor: "#bba177", ceiling: "#f3f2ec" } };
    const definition = { key: "readout", label: "Readout surround", forms: [{ key: "leaf", form: { kind: "extrude", role: "screen", label: "Display leaf",
      height: 1.4, outline: [[0, 0], [0.8, 0], [0.8, 0.12], [0, 0.12]] } }] };
    const call = (name: string, args: Record<string, unknown> = {}) => ({ functionCall: { name, args } });
    const reply = (...parts: Part[]) => Response.json({ candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }] });
    const quota = () => Response.json({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Fixture quota interruption" } }, { status: 429 });
    const send = (name: string, response: Response) => ({ name, response });
    const options = [
      { name: "Western display pavilion", rationale: "Separate the display pavilion from the weather hall.", changes: {} },
      { name: "Eastern demonstration yard", rationale: "Open the west side and move the display pavilion beside the eastern approach.",
        changes: { masses: [{ ...plan.masses[0], label: "East annex", outline: [[11, 1], [15, 1], [15, 2], [11, 2]] }] } },
    ];
    const pergolas = [{ name: "Park approach shelter", level: 0, path: [[1, -2], [4, -2]], width: 1, height: 2.6 }];
    const addedForm = { kind: "add_form", form: { kind: "extrude", id: "east-step", label: "Eastern raised display base",
      role: "plinth", base: 0, height: 0.2, provenance: "proposed", outline: [[11, -0.5], [14, -0.5], [14, 0], [11, 0]] } };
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
      send("create_spatial_program", reply(call("create_spatial_program", { program }))),
      send("create_architectural_program", reply(call("create_architectural_program", { plan }))),
      send("discover_architectural_capabilities", reply(call("discover_architectural_capabilities", { family: "envelope" }))),
      send("stage_construction_envelope", reply(call("stage_construction_envelope", { pergolas }))),
      send("discover_architectural_capabilities", reply(call("discover_architectural_capabilities", { family: "concepts" }))),
      send("explore_architectural_concepts", reply(call("explore_architectural_concepts", { options }))),
      send("discover_architectural_capabilities", reply(call("discover_architectural_capabilities", { editKind: "add_form" }))),
      send("apply_architectural_operation", reply(call("apply_architectural_operation", { operation: addedForm }))),
      send("inspect_geometry", reply({ text: "Selected the eastern approach." })),
      send("discover_architectural_capabilities", reply(call("discover_architectural_capabilities", { family: "drawing" }))),
      send("generate_architectural_sketch", reply(call("generate_architectural_sketch", { view: "human-eye" }))),
      send("inspect_geometry", reply({ text: "The vector perspective is ready." })),
      send("discover_architectural_capabilities", reply(call("discover_architectural_capabilities", { family: "drawing" }))),
      send("export_architectural_presentation", reply(call("export_architectural_presentation", { title: "Observation kiosk presentation" }))),
      send("inspect_geometry", reply({ text: "Presentation requested." })),
    ];
    vi.stubGlobal("fetch", async (request: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
      if (url.origin === server.url) return fetch(request, init);
      if (url.origin !== "https://generativelanguage.googleapis.com") throw new Error("Unexpected evaluation host.");
      const step = script.shift();
      if (!step) throw new Error("Unexpected provider attempt.");
      const body = JSON.parse(String(init?.body));
      expect(body.tools[0].functionDeclarations.map(({ name }: { name: string }) => name)).toContain(step.name);
      if (step.name === "create_architectural_program") {
        const declaration = body.tools[0].functionDeclarations.find(({ name }: { name: string }) => name === step.name);
        expect(declaration.parametersJsonSchema.properties.plan.properties).toHaveProperty("masses.items.properties.plateStep");
        expect(declaration.parametersJsonSchema.properties.plan.properties).toHaveProperty("strategy");
      }
      if (step.name === "explore_architectural_concepts") {
        expect(body.tools[0].functionDeclarations.map(({ name }: { name: string }) => name)).not.toContain("stage_construction_envelope");
      }
      if (step.name === "apply_architectural_operation") {
        const declaration = body.tools[0].functionDeclarations.find(({ name }: { name: string }) => name === step.name);
        const schema = declaration.parametersJsonSchema.properties.operation;
        const addForm = (schema.anyOf ?? [schema]).find((branch: typeof schema) => branch.properties.kind.enum.includes("add_form"));
        expect(addForm.properties.form.anyOf).toEqual(expect.arrayContaining([expect.objectContaining({
          properties: expect.objectContaining({ kind: expect.objectContaining({ enum: ["component"] }) }),
        })]));
      }
      if (step.name === "inspect_geometry" && JSON.stringify(body.contents).includes("Add a low display plinth")) {
        const images = body.contents.flatMap(({ parts }: { parts: Part[] }) => parts).filter(({ inlineData }: Part) => inlineData?.mimeType === "image/png");
        expect(images).toHaveLength(2);
        expect(Buffer.from(images[0].inlineData.data, "base64").subarray(1, 4).toString()).toBe("PNG");
      }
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
    expect(initial.payload.source.constructionPlan.masses).toEqual(plan.masses);
    expect(initial.payload.geometry.footprints).toContainEqual(expect.objectContaining({ id: "mass-1-threshold-annex-1" }));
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
    const exploration = await run("Compare two massing concepts for an observation and demonstration kiosk.");
    const alternatives = await load(exploration.savedArtifactId);
    expect(alternatives).toMatchObject({ kind: "document", payload: { architecturalDraft: { conceptOptions: options, plan: { pergolas } } } });
    const previews = exploration.assistantMessage.blocks?.filter((block) => block.type === "artifact_3d" && block.previewOnly);
    expect(previews).toHaveLength(2);
    expect(previews?.every((block) => block.type === "artifact_3d" && block.sketchUrl?.startsWith("data:image/svg+xml;base64,"))).toBe(true);
    expect(exploration.assistantMessage.toolCalls).not.toContainEqual(expect.objectContaining({ name: "execute_construction_program" }));

    const chosen = await run("Select concept 2", exploration.conversationId);
    const evolution = chosen.assistantMessage.blocks?.find((block) => block.type === "artifact_3d");
    expect(evolution).toMatchObject({ sketchLabel: "Download form evolution diagram" });
    if (evolution?.type !== "artifact_3d" || !evolution.sketchUrl) throw new Error("Missing form evolution diagram.");
    const diagram = Buffer.from(evolution.sketchUrl.split(",")[1], "base64").toString("utf8");
    expect(diagram).toContain("Baseline construction plan");
    expect(diagram).toContain("Eastern demonstration yard");
    const selection = await load(chosen.savedArtifactId);
    expect(selection).toMatchObject({ kind: "3d_model", payload: { source: {
      constructionPlan: { masses: options[1].changes.masses, pergolas }, conceptSelection: { index: 1, name: options[1].name, baseline: { masses: plan.masses } },
    } } });
    expect(selection.payload.architecturalDraft.workflow.completed).toContain("Concept selected");
    const developed = await run("Add a low display plinth on the eastern approach.", chosen.conversationId);
    const developedArtifact = await load(developed.savedArtifactId);
    expect(developedArtifact.parent_id).toBe(chosen.savedArtifactId);
    expect(developedArtifact.payload.source.subsequentOperations).toContainEqual(addedForm);
    expect(developedArtifact.payload.geometry.forms).toContainEqual(expect.objectContaining({ id: "east-step", kind: "extrude" }));
    const drawn = await run("Generate a vector perspective of the selected concept.", chosen.conversationId);
    expect((await load(drawn.savedArtifactId)).payload.architecturalDraft.workflow.completed).toContain("Rendering and vector drawings");
    expect(drawn.assistantMessage.blocks).toContainEqual(expect.objectContaining({ type: "artifact_3d", previewOnly: true,
      title: "Exterior perspective", sketchUrl: expect.stringMatching(/^data:image\/svg\+xml;base64,/) }));
    const presentation = await run("Export the architecture presentation as a vector PDF.", chosen.conversationId);
    expect(presentation.assistantMessage.content).toBe("The vector PDF presentation is ready to download.");
    const sheet = await load(presentation.savedArtifactId);
    expect(sheet.kind).toBe("sheet");
    const pdf = Buffer.from(sheet.payload.pdfBase64, "base64").toString("latin1");
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf).not.toContain("/Subtype /Image");
    const history = await run("Show design history", chosen.conversationId);
    expect(history.assistantMessage.blocks).toContainEqual(expect.objectContaining({ type: "artifact_3d", previewOnly: true, sketchLabel: "Download revision diagram" }));
    const restored = await run("Restore revision 2", chosen.conversationId);
    const restoredModel = await load(restored.savedArtifactId);
    expect(restoredModel.parent_id).toBe(developed.savedArtifactId);
    expect(restoredModel.payload.restoredFrom).toBe(chosen.savedArtifactId);
    expect(restoredModel.payload.geometry.forms?.some(({ id }: { id: string }) => id === "east-step") ?? false).toBe(false);
    expect((await load(developed.savedArtifactId)).payload.geometry.forms).toContainEqual(expect.objectContaining({ id: "east-step" }));
    for (let i = 0; i < 5; i++) script.push(send("discover_architectural_capabilities",
      reply(call("discover_architectural_capabilities", { editKind: "add_entry_canopy" }))));
    const stalled = await run("Review the current exterior and its entrance.", chosen.conversationId);
    expect(stalled.assistantMessage.errorCode).toBe("invalid_output");
    expect(stalled.assistantMessage.toolCalls.filter(({ summary }) => summary === "reused")).toHaveLength(4);
    expect((await load(restored.savedArtifactId)).payload.geometry).toEqual(restoredModel.payload.geometry);
    expect(script).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await server.close();
  }
}, 45_000);
