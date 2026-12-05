import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { ANALYZE_SYSTEM } from "@/lib/gemini/prompts";

// The analyze route with three references: two plans and an elevation. The header call and every recognition
// pass are MOCKS, so this checks the server's handling: which references are recognised, how the call allowance
// is shared, how ids are kept distinct, and how the source links and uncertainty come out. It says nothing about
// what a real model would read from these drawings.

const state = vi.hoisted(() => ({
  reservations: 0,
  sessionLimit: 12,
  calls: [] as string[],
  header: null as unknown,
  joint: null as unknown,
}));

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => true,
  aiConfig: () => ({
    enabled: true, apiKey: "mock-api-key-0123456789", model: "mock-model", dailyLimit: 40,
    sessionLimit: state.sessionLimit, timeoutMs: 45_000, recognition: "multipass",
  }),
}));

vi.mock("@/lib/supabase/server", () => {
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
        : { project_id: null, instruction: "Understand these references", depth: "guided" }),
      rpc: async (name: string) => {
        if (name === "finish_vision_request") return { data: true, error: null };
        if (state.reservations >= state.sessionLimit) return { data: { action: "budget_session", today: 0, session: state.reservations }, error: null };
        state.reservations += 1;
        return { data: { action: "call", requestId: crypto.randomUUID(), today: state.reservations, session: state.reservations }, error: null };
      },
    }),
  };
});

const square = [{ x: 100, y: 100 }, { x: 500, y: 100 }, { x: 500, y: 500 }, { x: 100, y: 500 }];

function headerAnswer() {
  return {
    imageKind: "floor_plan", drawingType: "two plans and an elevation", recommendedMode: "render_floor_plan",
    designIntent: "Understand the references.", requestedChanges: [],
    elements: [
      // The model gives the same id to the plan's room and to the second plan's room: a claim of identity.
      { id: "room-1", type: "classroom", label: "Room A", region: null, attributes: [], dimension: null, evidence: "header", confidence: "medium", suggestedIntent: "unspecified", imageIndex: 0 },
      { id: "room-1", type: "classroom", label: "Room A", region: null, attributes: [], dimension: null, evidence: "header", confidence: "medium", suggestedIntent: "unspecified", imageIndex: 1 },
      { id: "pergola-1", type: "pergola", label: "Pergola", region: null, attributes: [], dimension: null, evidence: "header", confidence: "medium", suggestedIntent: "unspecified", imageIndex: 2 },
    ],
    relationships: [], scale: { present: false, note: "" }, visibleDimensions: [], uncertainDimensions: [],
    missingInformation: [], conflicts: [], questions: [], preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
    sources: [
      { imageIndex: 0, view: "plan", level: "ground", sameDrawingAs: null, sameBuildingAs: 1, evidence: "plan" },
      { imageIndex: 1, view: "plan", level: "ground", sameDrawingAs: null, sameBuildingAs: 0, evidence: "second plan" },
      { imageIndex: 2, view: "elevation", level: "ground", sameDrawingAs: null, sameBuildingAs: 0, side: "front", evidence: "elevation" },
    ],
    labels: [{ text: "Classroom", imageIndex: 0, region: null, elementId: null, confidence: "high" }],
  };
}

function passAnswer(kind: string) {
  if (kind === "understand") return { typology: "school", referenceType: "plan", levels: ["ground"], handwrittenAnnotations: ["Classroom"], configuration: "A plan.", curvedElements: [] };
  if (kind === "inventory") return { items: [{ label: "Classroom", kind: "classroom", labelSource: "written", level: "ground", box_2d: [100, 100, 500, 500] }] };
  if (kind === "coverage") return { missing: [] };
  if (kind === "joint") return state.joint ?? { references: [], correspondences: [], levels: [], summary: "" };
  return { shapes: [{ id: "classroom-1", kind: "polygon", points: square }] };
}

function passKind(prompt: string) {
  if (prompt.startsWith("These references show one building")) return "joint";
  if (prompt.startsWith("Classify this reference")) return "understand";
  if (prompt.includes("List every visible architectural element")) return "inventory";
  if (prompt.includes("The inventory so far lists")) return "coverage";
  if (prompt.includes("Trace an outline")) return "shapes";
  return "unknown";
}

vi.mock("@/lib/gemini/provider", () => ({
  ProviderAttemptError: class extends Error { retryable = false; code = "provider_error"; },
  generateJson: vi.fn(),
}));

async function model(args: { system: string; parts: { text?: string }[] }) {
  if (args.system === ANALYZE_SYSTEM) {
    state.calls.push("header");
    return { data: state.header, tokensIn: 1, tokensOut: 1 };
  }
  const kind = passKind(args.parts[0]?.text ?? "");
  state.calls.push(kind);
  return { data: passAnswer(kind), tokensIn: 1, tokensOut: 1 };
}

let analyzeVision: (typeof import("@/lib/gemini/vision"))["analyzeVision"];
beforeAll(async () => {
  ({ analyzeVision } = await import("@/lib/gemini/vision"));
}, 60_000);

function jpeg(name: string) {
  return { mime: "image/jpeg" as const, data: fs.readFileSync(`tests/fixtures/sketches/${name}`).toString("base64") };
}

async function analyse(duplicates?: { index: number; of: number; verdict: "same_drawing" | "similar" }[]) {
  const body = {
    sessionId: "22222222-2222-4222-8222-222222222222",
    images: [jpeg("school-plan-a.jpg"), jpeg("school-pergola-plan.jpg"), jpeg("school-curved-elevation.jpg")],
    instruction: "Understand these references",
    taskMode: "render_floor_plan",
    depth: "guided",
    ...(duplicates ? { localEvidence: { consent: true, duplicates } } : {}),
  };
  const request = new Request("http://localhost/api/vision/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
  const response = await analyzeVision(request);
  return { status: response.status, json: await response.json() as { ok: boolean; data?: { elements: { id: string; imageIndex?: number; uncertainty?: { level: string } }[]; sources?: { imageIndex: number; sameDrawingAs: number | null }[]; missingInformation: string[]; conflicts: unknown[]; limitations: string[] } } };
}

beforeEach(async () => {
  state.reservations = 0;
  state.sessionLimit = 12;
  state.calls = [];
  state.header = headerAnswer();
  state.joint = null;
  const provider = await import("@/lib/gemini/provider");
  vi.mocked(provider.generateJson).mockReset();
  vi.mocked(provider.generateJson).mockImplementation(model as never);
});

describe("analyze route across several references", () => {
  it("recognises each plan reference, not only the first, and leaves the elevation to the single call", async () => {
    const { status, json } = await analyse();
    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    const elements = json.data!.elements;
    // Recognised outlines from both plans, plus the elevation's single-call pergola.
    expect(elements.filter((e) => e.imageIndex === 0).length).toBeGreaterThan(0);
    expect(elements.filter((e) => e.imageIndex === 1).length).toBeGreaterThan(0);
    expect(elements.find((e) => e.imageIndex === 2)?.id).toBe("pergola-1");
    // The first plan keeps the plain id; the second plan's recognised room is namespaced.
    expect(elements.some((e) => e.id === "classroom-1" && e.imageIndex === 0)).toBe(true);
    expect(elements.some((e) => e.id === "r1-classroom-1" && e.imageIndex === 1)).toBe(true);
  });

  it("keeps element ids unique within each reference, and distinct across references the joint pass does not link", async () => {
    const { json } = await analyse();
    const ids = json.data!.elements.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("reads all references together after recognition and links only what it can check", async () => {
    state.joint = {
      references: [
        { imageIndex: 0, view: "plan", level: "ground", side: null, role: "primary", evidence: "plan" },
        { imageIndex: 1, view: "plan", level: "ground", side: null, role: "supplementary", evidence: "plan" },
        { imageIndex: 2, view: "elevation", level: null, side: "front", role: "supplementary", evidence: "elevation" },
      ],
      correspondences: [
        { a: "classroom-1", b: "r1-classroom-1", relation: "same_element", evidence: "same room" },
        { a: "classroom-1", b: "pergola-1", relation: "same_element", evidence: "wrong kind" },
      ],
      levels: ["ground"],
      summary: "One school.",
    };
    const { json } = await analyse();
    expect(state.calls).toContain("joint");
    const linked = json.data!.elements.filter((e) => e.id === "classroom-1");
    // One room, seen in both plans: one id, two references, so its uncertainty drops.
    expect(linked.map((e) => e.imageIndex).sort()).toEqual([0, 1]);
    expect(linked.every((e) => e.uncertainty?.level === "low")).toBe(true);
    // The classroom and the pergola are different kinds: refused, reported, not merged.
    expect(json.data!.elements.find((e) => e.id === "pergola-1")?.imageIndex).toBe(2);
    expect(json.data!.conflicts.some((c) => JSON.stringify(c).includes("not linked"))).toBe(true);
  });

  it("keeps calls for corrections: a small session allowance recognises fewer references and skips the joint pass", async () => {
    state.sessionLimit = 6;
    const { status } = await analyse();
    expect(status).toBe(200);
    // header + two recognition calls; three of six stay for clarification, prompt and corrections.
    expect(state.reservations).toBeLessThanOrEqual(3);
    expect(state.calls).not.toContain("joint");
  });

  it("reuses the recognition of a drawing for its duplicate photograph", async () => {
    await analyse([{ index: 1, of: 0, verdict: "same_drawing" }]);
    expect(state.calls.filter((c) => c === "inventory").length).toBe(1);
  });

  it("recognises a photograph the fingerprint only finds similar, when the reading does not call it the same drawing", async () => {
    await analyse([{ index: 1, of: 0, verdict: "similar" }]);
    expect(state.calls.filter((c) => c === "inventory").length).toBe(2);
  });

  it("reuses a similar photograph when the reading also calls it the same drawing", async () => {
    const header = headerAnswer();
    state.header = { ...header, sources: header.sources.map((s) => (s.imageIndex === 1 ? { ...s, sameDrawingAs: 0 } : s)) };
    await analyse([{ index: 1, of: 0, verdict: "similar" }]);
    expect(state.calls.filter((c) => c === "inventory").length).toBe(1);
  });

  it("shares the recognition allowance between plan references and stays within the per-analysis budget", async () => {
    await analyse();
    // header + two plans, each at most its share of the nine recognition calls
    expect(state.reservations).toBeLessThanOrEqual(10);
    expect(state.calls[0]).toBe("header");
    expect(state.calls.filter((c) => c === "inventory").length).toBe(2);
  });

  it("records a duplicate the local fingerprint found, and leaves the other pairs alone", async () => {
    const { json } = await analyse([{ index: 1, of: 0, verdict: "same_drawing" }]);
    const sources = json.data!.sources!;
    expect(sources.find((s) => s.imageIndex === 1)?.sameDrawingAs).toBe(0);
    expect(sources.find((s) => s.imageIndex === 0)?.sameDrawingAs).toBe(1);
    expect(sources.find((s) => s.imageIndex === 2)?.sameDrawingAs).toBeNull();
  });

  it("gives every element an uncertainty, and a single-call element is never described as undrawn", async () => {
    const { json } = await analyse();
    for (const element of json.data!.elements) {
      expect(element.uncertainty?.level).toMatch(/low|medium|high/);
    }
    const all = json.data!.limitations.concat(json.data!.missingInformation).join(" ");
    expect(all).not.toMatch(/undrawn|not drawn/i);
  });

  it("reports a pergola that no plan locates", async () => {
    const { json } = await analyse();
    expect(json.data!.missingInformation.some((line) => line.includes("pergola"))).toBe(true);
  });
});
