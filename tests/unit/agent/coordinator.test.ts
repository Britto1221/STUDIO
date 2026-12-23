import { describe, expect, it, vi } from "vitest";
import {
  authorizeAdditionalCycle,
  createDesignRecord,
  runArchitecturalCoordinator,
  type AdapterCallOutput,
  type AuthorizationContext,
  type CoordinatorModelAdapter,
  type DesignRecord,
} from "@/lib/agent";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import type { ArchitecturalToolContext } from "@/lib/vision/tools";

const mockProgram = () => SpatialProgram.parse({
  typology: "residence",
  intent: "Single-storey courtyard house.",
  siteContext: "300 m² urban plot.",
  spaces: [
    {
      id: "main",
      name: "Living Hall",
      category: "arrival",
      zone: "public",
      level: 0,
      targetAreaM2: 40,
      daylight: "high",
      acoustics: "open",
      entry: true,
    },
  ],
  circulation: {
    primarySpine: "Central entry axis",
    verticalCores: [],
    entrances: ["Front door"],
  },
  hierarchy: {
    level1Site: "Urban plot",
    level2Massing: "Simple rectangle",
    level3Structure: "Masonry walls",
    level4Envelope: "Recessed glazing",
    level5Detailing: "Limewash",
  },
});

const mockPlan = () => ConstructionPlan.parse({
  title: "Mock Courtyard House",
  references: [],
  strategy: {
    typology: "residence",
    composition: "courtyard",
    primary: "Hall",
    assemblies: [{ name: "Hall", role: "primary-mass", method: "perimeter-walls" }],
  },
  design: {
    intent: "Compact courtyard residence.",
    confirmed: [],
    missing: [],
    styles: ["contemporary"],
    principles: ["proportion"],
    roofStrategy: "Flat parapet roof.",
    materialStrategy: "Limewash plaster.",
  },
  levels: [{
    name: "Ground",
    height: 3.2,
    perimeter: [
      { at: [0, 0], thickness: 0.25, openings: [{ kind: "door", offset: 4, width: 1.2, height: 2.2, sill: 0 }] },
      { at: [10, 0], thickness: 0.25, openings: [{ kind: "window", offset: 3, width: 2, height: 1.4, sill: 0.9 }] },
      { at: [10, 8], thickness: 0.25 },
      { at: [0, 8], thickness: 0.25 },
    ],
    slabThickness: 0.25,
  }],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d8d2c6", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#4c535c" },
  assumptions: [],
});

const auth: AuthorizationContext = {
  userId: "user-1",
  projectId: "proj-1",
  conversationId: "conv-1",
  canEdit: true,
};

function makeMockAdapter(handler: (stage: string, callIndex: number) => AdapterCallOutput | Promise<AdapterCallOutput>): CoordinatorModelAdapter {
  let index = 0;
  return {
    provider: "mock",
    model: "mock-coordinator-v1",
    async generate(input) {
      return handler(input.stage, index++);
    },
  };
}

describe("bounded AI architectural coordinator (Stages A–F, mocked)", () => {
  it("runs Understand -> Design -> Construct -> Inspect -> Critique -> Improve and persists before next AI call", async () => {
    const events: string[] = [];
    const savedSnapshots: DesignRecord[] = [];
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const record = createDesignRecord({
      userId: "user-1",
      projectId: "proj-1",
      conversationId: "conv-1",
      brief: "Design a contemporary tropical house with courtyard.",
      maxCritiqueCycles: 2,
    });

    const adapter = makeMockAdapter(async (stage, idx) => {
      events.push(`ai:${stage}`);
      if (stage === "understand") {
        return {
          rawJson: {
            observations: [],
            assumptions: [{ statement: "North assumed upward pending survey.", basis: "typology_norm", confidence: "low" }],
            questions: [],
            summary: "Brief understood with stated orientation assumption.",
          },
          tokensIn: 1000, tokensOut: 200, reasoningTokens: 50,
        };
      }
      if (stage === "design") {
        return {
          rawJson: {
            conceptTitle: "Shaded Courtyard Pavilion",
            conceptExplanation: "Single compact volume with shaded front porch.",
            spatialProgramArgs: { program: mockProgram() },
            constructionPlanArgs: { plan: mockPlan() },
            decisions: [{
              title: "Single-storey courtyard bar",
              explanation: "Fits brief with minimal circulation.",
              affectedElementIds: [],
              evidenceSummary: "Derived from brief.",
            }],
          },
          tokensIn: 2000, tokensOut: 500, reasoningTokens: 100,
        };
      }
      if (stage === "critique" && idx === 2) {
        const rearWall = ctx.model?.walls[2]?.id ?? "level-1-wall-3";
        return {
          rawJson: {
            summary: "Rear wall height can be tuned; natural ventilation not simulated.",
            findings: [{
              kind: "design_weakness",
              category: "spatial-proportion",
              severity: "note",
              message: "Rear wall daylight autonomy is improved by raising wall.",
              elementIds: [rearWall],
            }],
            performanceClaims: ["Cross-ventilation airflow rate is optimal."],
            proposal: {
              toolName: "apply_targeted_correction",
              args: { operations: [{ kind: "set_wall_height", wallId: rearWall, height: 3.4 }] },
              rationale: "Raise rear wall slightly for clerestory proportion.",
              expectedOutcome: "Wall height becomes 3.4 m.",
              findingIndices: [0],
            },
          },
          tokensIn: 1500, tokensOut: 300, reasoningTokens: 80,
        };
      }
      return {
        rawJson: { summary: "No further targeted corrections needed.", findings: [], performanceClaims: [] },
        tokensIn: 1200, tokensOut: 150, reasoningTokens: 20,
      };
    });

    const result = await runArchitecturalCoordinator({
      record,
      ctx,
      auth,
      adapter,
      captureViews: false,
      persist: async (rec, geom) => {
        events.push(`persist:rev${geom?.revision ?? -1}:${rec.stage}`);
        savedSnapshots.push(rec);
      },
    });

    expect(result.stopReason).toBe("complete");
    expect(result.geometry?.walls[2]?.height).toBe(3.4);
    expect(result.record.critiqueCyclesUsed).toBe(2);
    expect(result.costReport.measurementKind).toBe("mock_only");
    expect(result.costReport.disclaimer).toContain("does NOT prove");

    // Persistence happened BEFORE the first critique AI call after construction!
    const constructPersistIdx = events.findIndex((e) => e.startsWith("persist:") && e.endsWith(":construct"));
    const firstCritiqueIdx = events.indexOf("ai:critique");
    expect(constructPersistIdx).toBeGreaterThan(-1);
    expect(constructPersistIdx).toBeLessThan(firstCritiqueIdx);

    // Unsupported physical performance claims were reclassified as unverified_assumption!
    const perfFindings = result.record.findings.filter((f) => f.kind === "unverified_assumption");
    expect(perfFindings.length).toBeGreaterThanOrEqual(2);
  });

  it("stops immediately in Stage A when material architectural information is missing", async () => {
    const adapter = makeMockAdapter(() => ({
      rawJson: {
        observations: [],
        assumptions: [],
        questions: [{
          question: "What are the plot width, depth, and street-facing side?",
          reason: "Footprint and privacy orientation depend on site dimensions.",
          blocksDesign: true,
        }],
      },
      tokensIn: 500, tokensOut: 100, reasoningTokens: 0,
    }));

    const result = await runArchitecturalCoordinator({
      record: createDesignRecord({ userId: "user-1", projectId: "proj-1", conversationId: "conv-1", brief: "300 m² tropical house." }),
      ctx: { sourceCount: 0 },
      auth,
      adapter,
      captureViews: false,
    });
    expect(result.stopReason).toBe("missing_required_information");
    expect(result.record.status).toBe("paused");
    expect(result.geometry).toBeUndefined();
    expect(result.stageHistory).toEqual(["understand"]);
  });

  it("preserves previously accepted geometry when a subsequent AI critique is malformed or throws", async () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const startRecord = createDesignRecord({ userId: "user-1", projectId: "proj-1", conversationId: "conv-1", brief: "Build house." });

    // Run once with malformed critique
    const malformed = await runArchitecturalCoordinator({
      record: startRecord,
      ctx,
      auth,
      captureViews: false,
      adapter: makeMockAdapter((stage) => {
        if (stage === "understand") return { rawJson: { observations: [], assumptions: [], questions: [] }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
        if (stage === "design") return { rawJson: { conceptTitle: "Test", conceptExplanation: "Test", spatialProgramArgs: { program: mockProgram() }, constructionPlanArgs: { plan: mockPlan() }, decisions: [] }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
        return { rawJson: { completelyWrong: true }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
      }),
    });
    expect(malformed.stopReason).toBe("invalid_model_response");
    expect(malformed.geometry).toBeDefined();
    expect(malformed.geometry?.walls.length).toBe(4);
    const savedRevision = malformed.geometry!.revision;

    // Resume after provider throws error — accepted geometry still intact
    const thrown = await runArchitecturalCoordinator({
      record: { ...malformed.record, stage: "inspect", status: "active" },
      ctx,
      auth,
      captureViews: false,
      adapter: makeMockAdapter(() => { throw new Error("provider 503"); }),
    });
    expect(thrown.stopReason).toBe("provider_error");
    expect(thrown.geometry?.revision).toBe(savedRevision);
    expect(thrown.geometry?.walls.length).toBe(4);
  });

  it("enforces max 2 critique cycles and allows user to explicitly authorize another bounded cycle", async () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    let heightStep = 3.2;
    const adapter = makeMockAdapter((stage) => {
      if (stage === "understand") return { rawJson: { observations: [], assumptions: [], questions: [] }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
      if (stage === "design") return { rawJson: { conceptTitle: "Loop", conceptExplanation: "Loop", constructionPlanArgs: { plan: mockPlan() }, decisions: [] }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
      heightStep += 0.1;
      return {
        rawJson: {
          summary: "Propose another tweak.",
          findings: [],
          performanceClaims: [],
          proposal: {
            toolName: "apply_targeted_correction",
            args: { operations: [{ kind: "set_wall_height", wallId: ctx.model!.walls[1].id, height: Number(heightStep.toFixed(2)) }] },
            rationale: "Incremental height adjustment.",
            expectedOutcome: "Height updated.",
          },
        },
        tokensIn: 100, tokensOut: 50, reasoningTokens: 0,
      };
    });

    const firstRun = await runArchitecturalCoordinator({
      record: createDesignRecord({ userId: "user-1", projectId: "proj-1", conversationId: "conv-1", brief: "Cycle limit test." }),
      ctx,
      auth,
      adapter,
      captureViews: false,
    });
    expect(firstRun.stopReason).toBe("max_critique_cycles_reached");
    expect(firstRun.record.critiqueCyclesUsed).toBe(2);
    expect(firstRun.record.maxCritiqueCycles).toBe(2);

    // User explicitly grants 1 additional bounded cycle.
    const resumedRecord = authorizeAdditionalCycle(firstRun.record, 1);
    expect(resumedRecord.maxCritiqueCycles).toBe(3);
    const secondRun = await runArchitecturalCoordinator({
      record: resumedRecord,
      ctx,
      auth,
      adapter,
      captureViews: false,
    });
    expect(secondRun.stopReason).toBe("max_critique_cycles_reached");
    expect(secondRun.record.critiqueCyclesUsed).toBe(3);
  });

  it("stops after repeated tool failures in Improve stage", async () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const result = await runArchitecturalCoordinator({
      record: createDesignRecord({ userId: "user-1", projectId: "proj-1", conversationId: "conv-1", brief: "Tool failure test.", maxCritiqueCycles: 5 }),
      ctx,
      auth,
      captureViews: false,
      maxConsecutiveToolFailures: 2,
      adapter: makeMockAdapter((stage) => {
        if (stage === "understand") return { rawJson: { observations: [], assumptions: [], questions: [] }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
        if (stage === "design") return { rawJson: { conceptTitle: "Fail", conceptExplanation: "Fail", constructionPlanArgs: { plan: mockPlan() }, decisions: [] }, tokensIn: 100, tokensOut: 50, reasoningTokens: 0 };
        return {
          rawJson: {
            summary: "Bad tool args.",
            findings: [],
            performanceClaims: [],
            proposal: {
              toolName: "apply_targeted_correction",
              args: { operations: [{ kind: "set_wall_height", wallId: "nonexistent", height: 4 }] },
              rationale: "Intentional failing edit.",
              expectedOutcome: "Should fail safely.",
            },
          },
          tokensIn: 100, tokensOut: 50, reasoningTokens: 0,
        };
      }),
    });
    expect(result.stopReason).toBe("repeated_tool_failures");
    expect(result.geometry?.revision ?? 0).toBe(0);
    expect(result.record.proposals.every((p) => p.status === "failed")).toBe(true);
  });

  it("resumes gracefully when budget is exhausted and preserves accepted progress", async () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };
    const persist = vi.fn();
    const result = await runArchitecturalCoordinator({
      record: createDesignRecord({
        userId: "user-1",
        projectId: "proj-1",
        conversationId: "conv-1",
        brief: "Budget exhaustion test.",
        maxBudgetUsd: 0.005,
        liveExecutionAuthorized: true,
      }),
      ctx,
      auth,
      persist,
      captureViews: false,
      adapter: {
        provider: "gemini",
        model: "gemini-4-hydrogen",
        async generate() { throw new Error("Must never be called when budget cannot cover reservation."); },
      },
    });
    expect(result.stopReason).toBe("budget_exhausted");
    expect(result.record.status).toBe("paused");
    expect(persist).toHaveBeenCalled();
  });
});
