import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { SketchModel } from "@/lib/vision/schemas";

// Drives the real edit route with a fake reservation table and a fake Gemini provider. The reply is a MOCK plan,
// not Gemini output. What is under test is the server side: authentication, the budget, validation of what the
// model returns, and that no acknowledgement reaches the client.

const state = vi.hoisted(() => ({
  signedIn: true,
  reservations: 0,
  sessionLimit: 12,
  plan: null as unknown,
  calls: 0,
  malformed: false,
  finish: null as Record<string, unknown> | null,
}));

vi.mock("@/lib/env", () => ({
  isSupabaseConfigured: () => true,
  aiConfig: () => ({
    enabled: true, apiKey: "mock-api-key-0123456789", model: "mock-model", dailyLimit: 40,
    sessionLimit: state.sessionLimit, timeoutMs: 45_000, recognition: "single",
  }),
}));

vi.mock("@/lib/supabase/server", () => {
  const chain = (row: unknown) => {
    const self: Record<string, unknown> = {
      select: () => self, eq: () => self, order: () => self, limit: () => self,
      maybeSingle: async () => ({ data: row, error: null }),
    };
    return self;
  };
  return {
    currentUser: async () => (state.signedIn ? { id: "11111111-1111-4111-8111-111111111111" } : null),
    supabaseServer: async () => ({
      from: (table: string) => chain(table === "profiles"
        ? { ai_enabled: true, ai_consent_at: "2026-01-01T00:00:00Z" }
        : { project_id: null, instruction: "Edit the model", depth: "guided" }),
      rpc: async (name: string, args: Record<string, unknown>) => {
        if (name === "finish_vision_request") { state.finish = args; return { data: true, error: null }; }
        if (state.reservations >= state.sessionLimit) return { data: { action: "budget_session" }, error: null };
        state.reservations += 1;
        return { data: { action: "call", requestId: crypto.randomUUID(), today: state.reservations, session: state.reservations }, error: null };
      },
    }),
  };
});

vi.mock("@/lib/gemini/provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/gemini/provider")>();
  const { AiError } = await import("@/lib/gemini/policy");
  return { ...actual,
  generateJson: vi.fn(async () => {
    state.calls += 1;
    if (state.malformed) throw new actual.ProviderOutputError(new AiError("invalid_output", "Malformed"), { tokensIn: 8, tokensOut: 3, thinkingTokens: 11 });
    return { data: state.plan, tokensIn: 1, tokensOut: 1 };
  }),
}; });

let editVision: (typeof import("@/lib/gemini/vision"))["editVision"];
beforeAll(async () => {
  ({ editVision } = await import("@/lib/gemini/vision"));
}, 60_000);

const model = buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

function post(body: unknown) {
  return new Request("http://localhost/api/vision/edit", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}

const body = (request = "Make the roof a gable") => ({
  sessionId: "22222222-2222-4222-8222-222222222222", model, request,
});

beforeEach(() => {
  state.signedIn = true;
  state.reservations = 0;
  state.sessionLimit = 12;
  state.calls = 0;
  state.malformed = false;
  state.finish = null;
  state.plan = {
    operations: [
      { kind: "set_roof", roofKind: "gable", pitchDeg: 30 },
      { kind: "set_wall_height", wallId: "not-a-wall-kind-field-missing", acknowledge: true },
      { kind: "remove_wall", wallId: model.walls[0]!.id, acknowledge: true },
    ],
    summary: "Make the roof a gable and remove one wall.",
    unsupported: ["Adding a floor needs a level."],
  };
});

describe("the edit route returns a checked plan and changes nothing", () => {
  it("records reported usage even when the provider response is malformed", async () => {
    state.malformed = true;
    const response = await editVision(post(body()));
    expect(response.status).toBe(502);
    expect(state.finish).toMatchObject({ p_error: "invalid_output", p_tokens_in: 8, p_tokens_out: 3, p_thinking_tokens: 11 });
  });
  it("drops an operation that does not validate, keeps the others, and strips every acknowledgement", async () => {
    const response = await editVision(post(body()));
    expect(response.status).toBe(200);
    const json = await response.json() as { ok: true; data: { operations: { kind: string; acknowledge?: boolean }[]; unsupported: string[] } };
    expect(json.ok).toBe(true);
    expect(json.data.operations.map((op) => op.kind)).toEqual(["set_roof", "remove_wall"]);
    expect(json.data.operations.every((op) => op.acknowledge === undefined)).toBe(true);
    expect(json.data.unsupported).toContain("Adding a floor needs a level.");
    expect(json.data.unsupported.some((line) => line.includes("Operation 2 was left out"))).toBe(true);
    expect(state.reservations).toBe(1);
  });

  it("refuses a request with no model or an empty request, before any reservation", async () => {
    const response = await editVision(post({ sessionId: body().sessionId, request: "" }));
    expect(response.status).toBe(400);
    expect(state.reservations).toBe(0);
    expect(state.calls).toBe(0);
  });

  it("a signed-out caller gets no reservation and no model call", async () => {
    state.signedIn = false;
    const response = await editVision(post(body()));
    expect(response.status).toBe(401);
    expect(state.calls).toBe(0);
  });

  it("stops at the session budget before calling the model", async () => {
    state.reservations = 12;
    const response = await editVision(post(body()));
    expect(response.status).toBe(429);
    expect(state.calls).toBe(0);
  });

  it("a plan that is not a plan is refused as invalid output, not passed on", async () => {
    state.plan = { hello: "world" };
    const response = await editVision(post(body()));
    expect(response.status).toBe(502);
  });
});
