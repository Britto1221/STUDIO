import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { LUNA_SINGLE, openLunaSingleAdapter, openStudioComparisonArm, STUDIO_COMPARISON } from "../../eval/support/luna-single-adapter";
import { assertComparisonLiveApproved, comparisonPreflightSummary, scoreComparisonOutcome } from "../../eval/support/comparison-harness";
import { lunaInput } from "../../eval/support/luna-wire";
import { runLunaStudioTurn } from "../../eval/support/luna-single-workflow";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database }));
const body = { contents: [{ role: "user", parts: [{ text: "Plan a weather observation room." }] }], systemInstruction: { parts: [{ text: "Use Studio." }] } };
const measured = { input_tokens: 10, output_tokens: 5, output_tokens_details: { reasoning_tokens: 2 } };
const count = (input_tokens = 100) => Response.json({ input_tokens });
const output = (usage: unknown, items: object[] = []) => Response.json({ status: "completed", model: LUNA_SINGLE.model, service_tier: "default", output: items, usage });

it.each(["luna", "sol"] as const)("reserves the full %s comparison cost before dispatch and stops at its phase and run limits", async (arm) => {
  const directory = mkdtempSync(join(tmpdir(), "studio-model-comparison-"));
  const profile = STUDIO_COMPARISON[arm];
  const attemptsCost = 16_000 * profile.inputRate + 4096 * profile.outputRate;
  const send = vi.fn<Parameters<typeof openLunaSingleAdapter>[1]>(async (path, request) => {
    expect(request).toMatchObject({ model: profile.model });
    if (path) return count(16_000);
    const journal = JSON.parse(readFileSync(join(directory, `comparison-${arm}-budget.json`), "utf8"));
    expect(journal.attempts.at(-1)).toMatchObject({ input: 16_000 });
    expect(journal.attempts.length * attemptsCost).toBeLessThan(profile.ceiling);
    expect(request).toMatchObject({ max_output_tokens: 4096, service_tier: "default", store: false });
    return Response.json({ status: "completed", model: profile.model, service_tier: "default", output: [] });
  });
  let adapter = openStudioComparisonArm(directory, send, arm, "planning");
  try {
    for (const [phase, paid] of [["planning", 3], ["envelope", 3], ["site", 2]] as const) {
      adapter.close();
      adapter = openStudioComparisonArm(directory, send, arm, phase);
      for (let i = 0; i < paid; i++) expect((await adapter.generate(body)).status).toBe(200);
      expect((await adapter.generate(body)).status).toBe(429);
    }
    expect(adapter.status()).toMatchObject({ checks: 8, calls: 8, reservedNanodollars: arm === "luna" ? 35_686_400 : 1_064_448_000 });
    expect(send).toHaveBeenCalledTimes(16);
  } finally {
    adapter.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("retains an incomplete response reservation and preserves capacity for a later phase", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-luna-continuation-"));
  const limits = { attempts: 4, phaseAttempts: 1, failureLimit: 3, durationMs: 60_000 };
  const send = vi.fn<Parameters<typeof openLunaSingleAdapter>[1]>()
    .mockResolvedValueOnce(count()).mockResolvedValueOnce(Response.json({ status: "incomplete", model: LUNA_SINGLE.model,
      service_tier: "default", output: [{ type: "function_call", name: "create_architectural_program", call_id: "draft", arguments: '{"plan":' }] }))
    .mockResolvedValueOnce(count()).mockResolvedValueOnce(output(undefined));
  let adapter = openLunaSingleAdapter(directory, send, 150_000_000, { limits, phase: "planning" });
  try {
    const incomplete = await adapter.generate(body);
    expect(await incomplete.json()).toMatchObject({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }] });
    expect((await adapter.generate(body)).status).toBe(429);
    expect(adapter.status()).toMatchObject({ calls: 1, reservedNanodollars: 4_519_400 });
    adapter.close();
    adapter = openLunaSingleAdapter(directory, send, 150_000_000, { limits, phase: "envelope" });
    expect((await adapter.generate(body)).status).toBe(200);
    expect(adapter.status()).toMatchObject({ calls: 2, reservedNanodollars: 9_038_800 });
  } finally {
    adapter.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("charges every retry, reconciles measured tokens, retains missing usage and reopens the same ledger", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-luna-budget-"));
  const cap = 9_030_000;
  const journal = join(directory, "budget.json");
  const send = vi.fn<Parameters<typeof openLunaSingleAdapter>[1]>()
    .mockResolvedValueOnce(count()).mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(count(10)).mockResolvedValueOnce(output(measured))
    .mockResolvedValueOnce(count()).mockResolvedValueOnce(output(undefined));
  let adapter = openLunaSingleAdapter(directory, async (path, request, signal) => {
    const saved = JSON.parse(readFileSync(journal, "utf8"));
    if (path === "") {
      expect(saved.attempts.at(-1)).toEqual({ input: saved.attempts.length === 1 ? 100 : 10 });
      expect(request).toMatchObject({ model: LUNA_SINGLE.model, max_output_tokens: LUNA_SINGLE.output, service_tier: "default", store: false });
    } else expect(saved.checks).toBeGreaterThan(0);
    return send(path, request, signal);
  }, cap);
  try {
    expect(() => openLunaSingleAdapter(directory, send, cap)).toThrow(/EEXIST/);
    expect((await adapter.generate(body)).status).toBe(503);
    expect(adapter.status().reservedNanodollars).toBe(4_519_400);
    const reconciled = await adapter.generate(body);
    expect(await reconciled.json()).toMatchObject({ usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 3, thoughtsTokenCount: 2 } });
    expect(adapter.status().reservedNanodollars).toBe(4_523_530);
    adapter.close();
    adapter = openLunaSingleAdapter(directory, send, cap);
    expect((await adapter.generate(body)).status).toBe(429);
    expect(send).toHaveBeenCalledTimes(5);
    expect(adapter.status()).toMatchObject({ checks: 3, calls: 2, reservedNanodollars: 4_523_530 });
    adapter.close();
    adapter = openLunaSingleAdapter(directory, send);
    send.mockReset().mockResolvedValueOnce(count()).mockResolvedValueOnce(output(undefined));
    expect(await (await adapter.generate(body)).json()).not.toHaveProperty("usageMetadata");
    expect(adapter.status()).toMatchObject({ calls: 3, reservedNanodollars: 9_042_930 });
  } finally {
    adapter.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("enforces both request and input ceilings and keeps the reservation on an interrupted transmission", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-luna-quotas-"));
  const abort = new AbortController();
  const send = vi.fn<Parameters<typeof openLunaSingleAdapter>[1]>(async (path) => {
    if (path) return count(100_001);
    throw new Error("Expected no paid generation.");
  });
  send.mockResolvedValueOnce(count(5)).mockImplementationOnce(async () => {
    abort.abort();
    throw abort.signal.reason;
  });
  const adapter = openLunaSingleAdapter(directory, send);
  try {
    await expect(adapter.generate(body, abort.signal)).rejects.toThrow();
    expect(adapter.status()).toMatchObject({ checks: 1, calls: 1, reservedNanodollars: 4_506_290 });
    await expect(adapter.generate(body, abort.signal)).rejects.toThrow();
    for (let i = 1; i < LUNA_SINGLE.attempts; i++) expect((await adapter.generate(body)).status).toBe(422);
    expect((await adapter.generate(body)).status).toBe(429);
    expect(adapter.status()).toMatchObject({ checks: 24, calls: 1 });
    expect(send).toHaveBeenCalledTimes(25);
  } finally {
    adapter.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("reconciles reported cache reads and writes and halts if usage exceeds the reservation", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-luna-receipts-"));
  const send = vi.fn<Parameters<typeof openLunaSingleAdapter>[1]>()
    .mockResolvedValueOnce(count(10)).mockResolvedValueOnce(output({ ...measured, input_tokens_details: { cached_tokens: 4, cache_write_tokens: 3 } }))
    .mockResolvedValueOnce(count(10)).mockResolvedValueOnce(output({ ...measured, output_tokens: 8193 }));
  const adapter = openLunaSingleAdapter(directory, send);
  try {
    expect((await adapter.generate(body)).status).toBe(200);
    expect(adapter.status().reservedNanodollars).toBe(3 * 110 + 4 * 11 + 3 * 138 + 5 * 550);
    expect((await adapter.generate(body)).status).toBe(422);
    expect(adapter.status()).toMatchObject({ calls: 2, halted: true });
    expect((await adapter.generate(body)).status).toBe(429);
    expect(send).toHaveBeenCalledTimes(4);
  } finally {
    adapter.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it("persists a staged programme after provider interruption and resumes it across local database restarts", async () => {
  const directory = mkdtempSync(join(tmpdir(), "studio-luna-workflow-"));
  const program = { typology: "Observation shelter", intent: "Shelter visitors at a weather display", siteContext: "Park edge",
    spaces: [{ id: "hall", name: "Observation room", category: "arrival", zone: "public", level: 0, targetAreaM2: 19, daylight: "filtered", acoustics: "open" }],
    circulation: { primarySpine: "Entrance", verticalCores: [], entrances: ["Park path"] },
    hierarchy: { level1Site: "Park edge", level2Massing: "Shelter", level3Structure: "Walls", level4Envelope: "Roof", level5Detailing: "Display" } };
  const ring = [[0, 0], [6, 0], [6, 4], [0, 4]];
  const plan = { title: program.typology, references: [], assumptions: [],
    levels: [{ name: "Ground", height: 3, slabThickness: 0.2,
      perimeter: ring.map((at, i) => ({ at, thickness: 0.2, ...(i ? {} : { openings: [{ kind: "door", offset: 2, width: 1.3, height: 2.2, sill: 0 }] }) })),
      rooms: [{ spaceId: "hall", label: "Observation room", outline: ring }] }], roof: { kind: "flat", pitchDeg: 0 },
    materials: { roof: "#b0b0b0", walls: "#e6e2d9", floor: "#bba177", ceiling: "#f3f2ec" } };
  const tool = (name: string, args: object = {}) => ({ type: "function_call", name, call_id: `call_${name}`, arguments: JSON.stringify(args) });
  const replies = [output(measured, [tool("create_spatial_program", { program })]), Response.json({}, { status: 429 }),
    output(measured, [tool("create_architectural_program", { plan })]), output(measured, [tool("execute_construction_program")]),
    output(measured, [{ type: "message", content: [{ type: "output_text", text: "Saved the observation room." }] }])];
  const run = (message: string) => runLunaStudioTurn({ directory, message,
    setAuth: (database, id) => { auth.database = database; auth.id = id; },
    send: async (path, request) => {
      if (path) return count();
      const reply = replies.shift();
      if (!reply) throw new Error("Unexpected mocked generation call.");
      expect(request).toHaveProperty("tools");
      return reply;
    } });
  try {
    const stopped = await run("Design an observation shelter and stage its room programme.");
    expect(stopped.turn.assistantMessage.content).toMatch(/saved.*draft/i);
    expect(stopped.turn.assistantMessage.errorCode).toBe("rate_limited");
    const resumed = await run("Resume the saved architectural programme and build the editable observation shelter.");
    expect(resumed.turn.conversationId).toBe(stopped.turn.conversationId);
    expect(resumed.turn.assistantMessage.blocks).toContainEqual(expect.objectContaining({ type: "artifact_3d" }));
    expect(resumed.turn.savedArtifactId).toBeTruthy();
    expect(resumed.ledger).toMatchObject({ checks: 5, calls: 5 });
    expect(replies).toHaveLength(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 120_000);

it("prints effective comparison limits and blocks live dispatch without STUDIO_COMPARISON_LIVE=1", () => {
  const preflight = comparisonPreflightSummary(["luna", "sol"], {});
  expect(preflight.liveEnabled).toBe(false);
  expect(preflight.combinedCeilingUsd).toBe(1.12);
  expect(preflight.summary).toContain("gpt-6-luna");
  expect(preflight.summary).toContain("gpt-6.2-sol");
  expect(() => assertComparisonLiveApproved({})).toThrow(/STUDIO_COMPARISON_LIVE=1/);

  const wired = lunaInput({
    systemInstruction: { parts: [{ text: "Studio" }] },
    contents: [{
      role: "user",
      parts: [
        { text: "Studio model visual checkpoint 1: perspective" },
        { inlineData: { mimeType: "image/png", data: "AAAA" } },
      ],
    }],
  }, STUDIO_COMPARISON.luna.model);
  expect(wired.input).toEqual([{
    role: "user",
    content: [
      { type: "input_text", text: "Studio model visual checkpoint 1: perspective" },
      { type: "input_image", image_url: "data:image/png;base64,AAAA", detail: "auto" },
    ],
  }]);

  const score = scoreComparisonOutcome({
    arm: "sol",
    geometry: null,
    toolCalls: [{ name: "compose_architectural_assembly", ok: true }, { name: "apply_architectural_operation", ok: false }],
  });
  expect(score).toMatchObject({ arm: "sol", toolCalls: 2, rejectedToolCalls: 1, toolSuccessRate: 0.5 });
});
