import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { ANALYZE_SYSTEM } from "@/lib/gemini/prompts";

// Drives the real analyze route with a fake Supabase reservation table and a fake Gemini provider. The
// recognition passes, the cache, the budget and the element hand-over are the production code; only the
// network and the database are stand-ins. The model answers below are MOCKS, not Gemini output.

const state = vi.hoisted(() => ({
  reservations: 0,
  sessionLimit: 12,
  recognition: "multipass" as "single" | "multipass",
  passFails: false,
  calls: [] as string[],
}));

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => true,
  aiConfig: () => ({
    enabled: true, apiKey: "mock-api-key-0123456789", model: "mock-model", dailyLimit: 40,
    sessionLimit: state.sessionLimit, timeoutMs: 45_000, recognition: state.recognition,
  }),
}));

vi.mock("@/lib/supabase/server", () => {
  // A query chain that ends in the given row, whatever filters precede it.
  const chain = (row: unknown) => {
    const self: Record<string, unknown> = {
      select: () => self, eq: () => self, neq: () => self, order: () => self, limit: () => self,
      maybeSingle: async () => ({ data: row, error: null }),
    };
    return self;
  };
  return {
    currentUser: async () => ({ id: "11111111-1111-4111-8111-111111111111" }),
    supabaseServer: async () => ({
      from: (table: string) => chain(table === "profiles"
        ? { ai_enabled: true, ai_consent_at: "2026-01-01T00:00:00Z" }
        : { project_id: null, instruction: "Understand this school plan", depth: "guided" }),
      rpc: async (name: string) => {
        if (name === "finish_vision_request") return { data: true, error: null };
        if (state.reservations >= state.sessionLimit) return { data: { action: "budget_session", today: 0, session: state.reservations }, error: null };
        state.reservations += 1;
        return { data: { action: "call", requestId: crypto.randomUUID(), today: state.reservations, session: state.reservations }, error: null };
      },
    }),
  };
});

vi.mock("@/lib/gemini/provider", () => ({
  ProviderAttemptError: class extends Error { retryable = false; code = "provider_error"; },
  generateJson: vi.fn(),
}));

const HEADER = {
  imageKind: "floor_plan",
  drawingType: "school floor plan",
  recommendedMode: "render_floor_plan",
  designIntent: "Understand the plan.",
  requestedChanges: [{ id: "change-1", description: "Keep the plan", elementId: "header-1" }],
  elements: [{
    id: "header-1", type: "room", label: "Header room", region: null, attributes: [], dimension: null,
    evidence: "single call", confidence: "medium", suggestedIntent: "unspecified",
  }],
  relationships: [],
  scale: { present: false, note: "" },
  visibleDimensions: [],
  uncertainDimensions: [],
  missingInformation: [],
  conflicts: [],
  questions: [],
  preparation: [],
  visualisationRequirements: [],
  limitations: ["Single call limitation."],
  ignoredInstructions: [],
};

const PASS_ANSWERS: Record<string, unknown> = {
  understand: {
    typology: "school", referenceType: "plan", levels: ["ground floor"], handwrittenAnnotations: ["Classroom"],
    configuration: "A single classroom plan.", curvedElements: [],
  },
  inventory: { items: [{ label: "Classroom", kind: "classroom", labelSource: "written", level: "ground floor", box_2d: [100, 100, 500, 500] }] },
  coverage: { missing: [] },
  shapes: { shapes: [{ id: "classroom-1", kind: "polygon", points: [{ x: 100, y: 100 }, { x: 500, y: 100 }, { x: 500, y: 500 }, { x: 100, y: 500 }] }] },
};

function passKind(prompt: string) {
  if (prompt.startsWith("Classify this reference")) return "understand";
  if (prompt.includes("List every visible architectural element")) return "inventory";
  if (prompt.includes("The inventory so far lists")) return "coverage";
  if (prompt.includes("Trace an outline")) return "shapes";
  return "unknown";
}

// Same shape as the real generateJson: the parsed answer with its token counts.
async function model(args: { system: string; parts: { text?: string }[] }) {
  if (args.system === ANALYZE_SYSTEM) {
    state.calls.push("header");
    return { data: HEADER, tokensIn: 1, tokensOut: 1 };
  }
  const kind = passKind(args.parts[0]?.text ?? "");
  state.calls.push(kind);
  if (state.passFails) throw new (await import("@/lib/gemini/provider")).ProviderAttemptError({ code: "provider_error", retryable: false });
  return { data: PASS_ANSWERS[kind], tokensIn: 1, tokensOut: 1 };
}

// The vision module graph is loaded once, before the tests. Alone it takes about a second; with the whole
// suite running in parallel it can exceed a test timeout. Loading is setup, so it gets its own hook timeout,
// and the 5 s test timeout measures the route only.
let analyzeVision: (typeof import("@/lib/gemini/vision"))["analyzeVision"];
beforeAll(async () => {
  ({ analyzeVision } = await import("@/lib/gemini/vision"));
}, 60_000);

async function analyse(textOnly = false) {
  const images = textOnly ? [] : [{ mime: "image/jpeg", data: fs.readFileSync("tests/fixtures/sketches/school-plan-a.jpg", "base64") }];
  const body = JSON.stringify({
    sessionId: "22222222-2222-4222-8222-222222222222",
    images,
    instruction: textOnly ? "Design a two-storey clinic with a courtyard" : "Understand this school plan",
    taskMode: textOnly ? "custom" : "render_floor_plan",
    depth: "guided",
  });
  const request = new Request("http://localhost/api/vision/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body,
  });
  const response = await analyzeVision(request);
  return { status: response.status, json: await response.json() as Record<string, unknown> & { data?: { elements: { id: string; label: string }[]; limitations: string[]; plan?: { scope: string; scopeSource: string; modelling: string; rendering: string; questions: unknown[]; hasModel?: boolean } } } };
}

beforeEach(async () => {
  state.reservations = 0;
  state.sessionLimit = 12;
  state.recognition = "multipass";
  state.passFails = false;
  state.calls = [];
  const provider = await import("@/lib/gemini/provider");
  vi.mocked(provider.generateJson).mockReset();
  vi.mocked(provider.generateJson).mockImplementation(model as never);
});

describe("analyze route with multipass recognition", () => {
  it("plans from a written idea without making image recognition calls", async () => {
    const { status, json } = await analyse(true);
    expect(status).toBe(200);
    expect(json.data?.plan).toMatchObject({ scope: "concept_text", modelling: "conceptual" });
    expect(state.calls).toEqual(["header"]);
    expect(state.reservations).toBe(1);
  });

  it("replaces the single call's elements with recognised ones and reserves every model call", async () => {
    const { status, json } = await analyse();
    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.data?.elements.map((e) => e.id)).toEqual(["classroom-1"]);
    expect(json.data?.elements[0].label).toBe("Classroom");
    // The planner runs on the route output: a scope, at most three initial questions, and no model without a project.
    expect(json.data?.plan).toBeDefined();
    expect(json.data?.plan?.questions.length).toBeLessThanOrEqual(3);
    expect(json.data?.plan?.scope).toBeDefined();
    expect(json.data?.plan?.scopeSource).toBeDefined();
    expect(json.data?.plan?.modelling).toBeDefined();
    expect(json.data?.plan?.rendering).toBeDefined();
    expect(state.calls[0]).toBe("header");
    expect(state.calls).toEqual(expect.arrayContaining(["understand", "inventory", "coverage", "shapes"]));
    expect(state.reservations).toBe(state.calls.length);
    expect(state.reservations).toBeLessThanOrEqual(10);
  });

  it("keeps the single call's elements and says so when recognition fails", async () => {
    state.passFails = true;
    const { status, json } = await analyse();
    expect(status).toBe(200);
    expect(json.data?.elements.map((e) => e.id)).toEqual(["header-1"]);
    expect(json.data?.limitations.join(" ")).toMatch(/single analysis elements are shown/);
  });

  it("stops recognition at the session budget and keeps the single call's result", async () => {
    state.reservations = 11;
    const { status, json } = await analyse();
    expect(status).toBe(200);
    expect(state.calls).toEqual(["header"]);
    expect(state.reservations).toBe(12);
    expect(json.data?.elements.map((e) => e.id)).toEqual(["header-1"]);
  });

  it("makes one call and keeps the single result when recognition is off", async () => {
    state.recognition = "single";
    const { status, json } = await analyse();
    expect(status).toBe(200);
    expect(state.calls).toEqual(["header"]);
    expect(json.data?.elements.map((e) => e.id)).toEqual(["header-1"]);
  });
});
