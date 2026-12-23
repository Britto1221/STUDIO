import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { buildSketchModel } from "@/lib/vision/sketch-model";
import { buildingFromSketch } from "@/lib/geometry/building";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { validateGeometry } from "@/lib/geometry/validate";
import type { Analysis } from "@/lib/vision/schemas";

const ledger = vi.hoisted(() => ({ calls: [] as { name: string; args: Record<string, unknown> }[] }));
vi.mock("@/lib/env", () => ({ isSupabaseConfigured: () => true, aiConfig: () => ({ enabled: false }) }));
vi.mock("@/lib/supabase/server", () => {
  const chain = (row: unknown) => {
    const result = { select: () => result, eq: () => result, maybeSingle: async () => ({ data: row, error: null }) };
    return result;
  };
  return {
    currentUser: async () => ({ id: "11111111-1111-4111-8111-111111111111" }),
    supabaseServer: async () => ({
      from: (table: string) => chain(table === "profiles" ? { ai_enabled: true, ai_consent_at: "2026-01-01" } : { project_id: null, instruction: "Build the plan", depth: "guided" }),
      rpc: async (name: string, args: Record<string, unknown>) => {
        ledger.calls.push({ name, args });
        return name === "finish_vision_request" ? { data: true, error: null }
          : { data: { action: "call", requestId: "33333333-3333-4333-8333-333333333333", today: 1, session: 1 }, error: null };
      },
    }),
  };
});

// Synthetic provider output tests the real route and geometry path. It does not measure AI accuracy.
const analysis = {
  imageKind: "floor_plan", drawingType: "Plan", recommendedMode: "render_floor_plan", designIntent: "Reconstruct the plan.",
  requestedChanges: [],
  elements: [{
    id: "room", type: "room", label: "Room", level: "ground floor", imageIndex: 0,
    region: null, attributes: [], dimension: null, evidence: "Outline on plan", confidence: "high",
    suggestedIntent: "preserve", provenance: "observed",
    shape: { kind: "polygon", points: [[0.15, 0.15], [0.85, 0.15], [0.85, 0.85], [0.15, 0.85]], center: null, radiusX: null, radiusY: null },
  }],
  relationships: [], scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [],
  missingInformation: [], conflicts: [], questions: [], preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
};

let analyzeVision: (request: Request) => Promise<Response>;
beforeAll(async () => { ({ analyzeVision } = await import("@/lib/gemini/vision")); }, 60_000);
beforeEach(() => {
  ledger.calls.length = 0;
  vi.stubEnv("STUDIO_VISION_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_VISION_MODEL", "configured-test-model");
  vi.stubEnv("OPENAI_VISION_INPUT_USD_PER_MILLION", "2");
  vi.stubEnv("OPENAI_VISION_OUTPUT_USD_PER_MILLION", "10");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function request(consent: boolean, taskMode = "render_floor_plan", instruction = "Build the plan") {
  return new Request("http://localhost/api/vision/analyze", {
    method: "POST", headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify({
      sessionId: "22222222-2222-4222-8222-222222222222", taskMode, depth: "guided",
      instruction, images: [{ mime: "image/jpeg", data: readFileSync("tests/fixtures/sketches/school-plan-a.jpg").toString("base64") }],
      ...(consent ? { openAiConsent: true } : {}),
    }),
  });
}

describe("OpenAI floor-plan reconstruction", () => {
  it("requires explicit drawing consent before a provider call or reservation", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal("fetch", fetch);
    const response = await analyzeVision(request(false));
    expect(response.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    expect(ledger.calls).toHaveLength(0);
  });

  it("passes a drawing through the real route into editable Three.js geometry", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ ...analysis, construction: { unexpected: true } }) }] }],
      usage: { input_tokens: 2000, output_tokens: 500, output_tokens_details: { reasoning_tokens: 100 } },
    }));
    vi.stubGlobal("fetch", fetch);
    const response = await analyzeVision(request(true));
    const body = await response.json() as { ok: boolean; data: Analysis };
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.data.construction).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(payload.model).toBe("configured-test-model");
    const promptSchema = JSON.parse(payload.instructions.split("Return a JSON object matching this schema:\n")[1]);
    expect(promptSchema.properties).not.toHaveProperty("construction");
    expect(payload.instructions).toContain("Trace visible rooms, walls, doors, windows, stairs");
    expect(payload.input[0].content.some((part: { type: string }) => part.type === "input_image")).toBe(true);
    expect(ledger.calls.find(({ name }) => name === "finish_vision_request")?.args).toMatchObject({
      p_tokens_in: 2000, p_tokens_out: 400, p_thinking_tokens: 100, p_cost_usd: 0.009,
    });
    const sketch = buildSketchModel(body.data);
    expect(sketch?.spaces).toHaveLength(1);
    const built = buildingFromSketch(sketch!, [1]);
    expect(built.geometry).not.toBeNull();
    expect(validateGeometry(built.geometry!).ok).toBe(true);
    const scene = buildReferenceScene(built.geometry!, { textures: false, assets: false });
    let meshes = 0;
    scene.object.traverse((node) => { if ("isMesh" in node && node.isMesh) meshes++; });
    expect(meshes).toBeGreaterThan(0);
    scene.object.traverse((node) => { if ("geometry" in node && node.geometry && typeof node.geometry === "object" && "dispose" in node.geometry) (node.geometry as { dispose(): void }).dispose(); });
    scene.materials.forEach((material) => material.dispose());
    scene.textures.forEach((texture) => texture.dispose());
  });

  it("records an invalid response without retrying the provider", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      status: "incomplete", output: [], usage: { input_tokens: 100, output_tokens: 20 },
    }));
    vi.stubGlobal("fetch", fetch);
    const response = await analyzeVision(request(true));
    expect(response.status).toBe(502);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(ledger.calls.filter(({ name }) => name === "finish_vision_request")).toHaveLength(1);
  });

  it("uses focused interpretation for a floor plan described in a custom request", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(analysis) }] }],
      usage: { input_tokens: 100, output_tokens: 20 },
    }));
    vi.stubGlobal("fetch", fetch);
    const response = await analyzeVision(request(true, "custom", "Reconstruct this floor plan in 3D."));
    expect(response.status).toBe(200);
    const payload = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(payload.instructions).toContain("Trace visible rooms, walls, doors, windows, stairs");
  });
});
