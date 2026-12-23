import { describe, expect, it } from "vitest";
import {
  createDesignRecord,
  declarationsForCoordinatorStage,
  dispatchCoordinatorTool,
  sanitiseToolArgs,
  type AuthorizationContext,
} from "@/lib/agent";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { SpatialProgram } from "@/lib/vision/spatial-program";
import type { ArchitecturalToolContext } from "@/lib/vision/tools";

const sampleProgram = (): SpatialProgram => SpatialProgram.parse({
  typology: "residence",
  intent: "Compact courtyard home with clear day/night zoning.",
  siteContext: "Urban 300 m² plot, street to south.",
  spaces: [
    {
      id: "living",
      name: "Living Room",
      category: "arrival",
      zone: "public",
      level: 0,
      targetAreaM2: 32,
      daylight: "high",
      acoustics: "open",
      entry: true,
      adjacentTo: ["bedroom_1"],
    },
    {
      id: "bedroom_1",
      name: "Bedroom 1",
      category: "program",
      zone: "restricted",
      level: 0,
      targetAreaM2: 18,
      daylight: "filtered",
      acoustics: "isolated",
      adjacentTo: ["living"],
    },
  ],
  circulation: {
    primarySpine: "Direct threshold through living hall",
    verticalCores: [],
    entrances: ["South street entry"],
  },
  hierarchy: {
    level1Site: "300 m² plot with street buffer",
    level2Massing: "Single-storey courtyard bar",
    level3Structure: "Load-bearing masonry walls",
    level4Envelope: "Deep recessed openings",
    level5Detailing: "Limewash plaster finish",
  },
});

const samplePlan = (): ConstructionPlan => ConstructionPlan.parse({
  title: "Courtyard Residence Draft",
  references: [],
  strategy: {
    typology: "residence",
    composition: "courtyard",
    primary: "Main Wing",
    assemblies: [{ name: "Main Wing", role: "primary-mass", method: "perimeter-walls" }],
  },
  design: {
    intent: "Compact single-storey residence.",
    confirmed: [],
    missing: [],
    styles: ["contemporary"],
    principles: ["proportion"],
    roofStrategy: "Flat parapet roof.",
    materialStrategy: "Limewash plaster walls.",
  },
  levels: [{
    name: "Ground Floor",
    height: 3.2,
    perimeter: [
      { at: [0, 0], thickness: 0.25, openings: [{ kind: "door", offset: 4.5, width: 1.2, height: 2.2, sill: 0 }] },
      { at: [10, 0], thickness: 0.25, openings: [{ kind: "window", offset: 3, width: 2, height: 1.4, sill: 0.9 }] },
      { at: [10, 8], thickness: 0.25 },
      { at: [0, 8], thickness: 0.25 },
    ],
    slabThickness: 0.25,
  }],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d8d2c6", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#4c535c" },
  assumptions: ["Plot orientation assumed north-up pending survey."],
});

const ownerAuth: AuthorizationContext = {
  userId: "user-owner",
  projectId: "proj-1",
  conversationId: "conv-1",
  canEdit: true,
};

describe("stage-dependent tool orchestrator and security guardrails", () => {
  it("strips acknowledge and prototype keys from untrusted tool arguments", () => {
    const clean = sanitiseToolArgs({
      operations: [{ kind: "set_wall_height", wallId: "w-1", height: 4.0, acknowledge: true }],
      nested: { acknowledge: true, keep: 1 },
    });
    expect(clean).toEqual({
      operations: [{ kind: "set_wall_height", wallId: "w-1", height: 4.0 }],
      nested: { keep: 1 },
    });
  });

  it("enforces user/project isolation, stage allow-lists, and forbids arbitrary code execution tools", async () => {
    const record = createDesignRecord({
      userId: "user-owner",
      projectId: "proj-1",
      conversationId: "conv-1",
      brief: "Security test.",
    });
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };

    const crossUser = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: { ...ownerAuth, userId: "user-attacker" },
      stage: "design",
      toolName: "create_spatial_program",
      rawArgs: { program: sampleProgram() },
    });
    expect(crossUser.ok).toBe(false);
    expect(crossUser.status).toBe("rejected");

    const wrongStage = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "understand",
      toolName: "execute_construction_program",
      rawArgs: {},
    });
    expect(wrongStage.ok).toBe(false);
    expect(wrongStage.error).toContain("not permitted");

    const forbidden = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "design",
      toolName: "eval_custom_script",
      rawArgs: { code: "process.exit(1)" },
    });
    expect(forbidden.ok).toBe(false);
    expect(forbidden.error).toContain("prohibited");

    // Read-only / monument model cannot be mutated
    const monument = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: { ...ownerAuth, isSourceMonument: true },
      stage: "improve",
      toolName: "apply_targeted_correction",
      rawArgs: { operations: [] },
    });
    expect(monument.ok).toBe(false);
    expect(declarationsForCoordinatorStage("construct", ctx, { ...ownerAuth, canEdit: false })).toEqual([]);
  });

  it("reuses existing Studio tools, blocks confirmed-element override, ignores replay IDs, and preserves geometry on failure", async () => {
    let record = createDesignRecord({
      userId: "user-owner",
      projectId: "proj-1",
      conversationId: "conv-1",
      brief: "Full tool orchestration test.",
    });
    const ctx: ArchitecturalToolContext = { sourceCount: 0 };

    const sp = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "design",
      toolName: "create_spatial_program",
      rawArgs: { program: sampleProgram() },
    });
    expect(sp.ok).toBe(true);
    record = sp.record;

    const cp = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "design",
      toolName: "create_architectural_program",
      rawArgs: { plan: samplePlan() },
    });
    expect(cp.ok).toBe(true);
    record = cp.record;

    const built = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "construct",
      toolName: "execute_construction_program",
      rawArgs: {},
      operationId: "op-build-1",
    });
    expect(built.ok).toBe(true);
    expect(ctx.model).toBeDefined();
    expect(built.affectedElementIds.length).toBeGreaterThan(0);
    record = built.record;
    const revAfterBuild = ctx.model!.revision ?? 0;

    // Replay of accepted operationId is ignored
    const replay = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "construct",
      toolName: "execute_construction_program",
      rawArgs: {},
      operationId: "op-build-1",
    });
    expect(replay.status).toBe("duplicate_ignored");

    // Mark wall 0 confirmed and confirm AI cannot override it even when injecting acknowledge: true
    ctx.model = {
      ...ctx.model!,
      walls: ctx.model!.walls.map((w, i) => (i === 0 ? { ...w, provenance: "confirmed" as const } : w)),
    };
    const confirmedWallId = ctx.model.walls[0].id;
    const overrideAttempt = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "improve",
      toolName: "apply_targeted_correction",
      rawArgs: {
        operations: [{ kind: "set_wall_height", wallId: confirmedWallId, height: 6.0, acknowledge: true }],
      },
      actor: "ai",
    });
    expect(overrideAttempt.ok).toBe(false);
    expect(ctx.model.walls[0].height).toBe(3.2);

    // Failed invalid mutation preserves previous revision
    const invalidEdit = await dispatchCoordinatorTool({
      record,
      ctx,
      auth: ownerAuth,
      stage: "improve",
      toolName: "apply_targeted_correction",
      rawArgs: { operations: [{ kind: "set_wall_height", wallId: "does-not-exist", height: -5 }] },
    });
    expect(invalidEdit.ok).toBe(false);
    expect(ctx.model.revision ?? 0).toBe(revAfterBuild);

    // Valid edit on proposed wall succeeds and bumps revision
    const proposedWallId = ctx.model.walls[1].id;
    const validEdit = await dispatchCoordinatorTool({
      record: invalidEdit.record,
      ctx,
      auth: ownerAuth,
      stage: "improve",
      toolName: "apply_targeted_correction",
      rawArgs: { operations: [{ kind: "set_wall_height", wallId: proposedWallId, height: 3.5 }] },
      actor: "ai",
      rationale: "Improve clerestory clearance on rear wing.",
    });
    expect(validEdit.ok).toBe(true);
    expect(validEdit.sceneRevision).toBe(revAfterBuild + 1);
    expect(validEdit.affectedElementIds).toContain(proposedWallId);
    expect(ctx.model.walls[1].height).toBe(3.5);
    expect(validEdit.record.revisions.length).toBeGreaterThanOrEqual(2);
  });
});
