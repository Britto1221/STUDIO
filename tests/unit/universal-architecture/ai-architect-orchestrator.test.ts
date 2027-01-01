import { describe, expect, it, vi } from "vitest";
import {
  executeArchitectural3DTurn,
  runAiArchitecturalDesignLoop,
} from "@/lib/universal-architecture";

describe("AI-Native Architectural Design Intelligence Orchestrator", () => {
  it("tags decisionSource as deterministic-fallback when no AI callback is supplied", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000301",
    });
    const res = await runAiArchitecturalDesignLoop({
      brief: "Create a contemporary two-storey residence",
      baseArchSpec: turn.payload.archSpec,
    });
    expect(res.decisionSource).toBe("deterministic-fallback");
    expect(res.validation.valid).toBe(true);
    expect(res.iterations).toBe(1);
  });

  it("executes bounded self-revision when validateBuildingV2() reports overlapping rooms", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000302",
    });

    const invokeModel = vi
      .fn()
      // Iteration 1 intentionally triggers overlap error
      .mockResolvedValueOnce({
        title: "Privacy Residence Draft 1",
        arrangement: "courtyard",
        stairType: "dog_legged",
        rationale: "Initial draft separating public living from private suites.",
        assumptions: ["North orientation assumed"],
        rooms: [
          { name: "Living Pavilion", roomType: "living", floor: 0, privacy: "public", daylightRequired: true, adjacentTo: [] },
          { name: "Master Retreat", roomType: "bedroom", floor: 1, privacy: "private", daylightRequired: true, adjacentTo: [] },
        ],
        forceOverlapTestBug: true,
      })
      // Iteration 2 receives real validation error and revises cleanly
      .mockResolvedValueOnce({
        title: "Privacy Residence Revised",
        arrangement: "courtyard",
        stairType: "dog_legged",
        rationale: "Resolved room overlap by separating ground living and upper master suite around courtyard.",
        assumptions: ["North orientation assumed"],
        rooms: [
          { name: "Living Pavilion", roomType: "living", floor: 0, privacy: "public", daylightRequired: true, adjacentTo: [] },
          { name: "Master Retreat", roomType: "bedroom", floor: 1, privacy: "private", daylightRequired: true, adjacentTo: [] },
        ],
      });

    const res = await runAiArchitecturalDesignLoop({
      brief: "Two-storey residence with private master bedroom",
      baseArchSpec: turn.payload.archSpec,
      maxIterations: 3,
      invokeModel,
    });

    expect(invokeModel).toHaveBeenCalledTimes(2);
    expect(res.decisionSource).toBe("ai");
    expect(res.iterations).toBe(2);
    expect(res.revisionHistory[0].valid).toBe(false);
    expect(res.revisionHistory[0].criticalErrors.some((e) => /overlap/i.test(e))).toBe(true);
    expect(res.revisionHistory[1].valid).toBe(true);
    expect(res.buildingV2.arrangement).toBe("courtyard");
    expect(res.buildingV2.title).toBe("Privacy Residence Revised");
  });

  it("produces meaningfully different spatial arrangements for different briefs of the same typology", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000303",
    });

    const courtyardRes = await runAiArchitecturalDesignLoop({
      brief: "Courtyard family residence",
      baseArchSpec: turn.payload.archSpec,
      invokeModel: async () => ({
        title: "Courtyard House",
        arrangement: "courtyard",
        stairType: "l_shaped",
        rationale: "Central courtyard maximizes daylight and privacy.",
        rooms: [{ name: "Courtyard Lounge", roomType: "living", floor: 0 }],
      }),
    });

    const linearRes = await runAiArchitecturalDesignLoop({
      brief: "Narrow urban linear residence",
      baseArchSpec: turn.payload.archSpec,
      invokeModel: async () => ({
        title: "Linear Townhouse",
        arrangement: "linear",
        stairType: "straight",
        rationale: "Linear plan optimizes narrow urban lot depth.",
        rooms: [{ name: "Entry Gallery", roomType: "lobby", floor: 0 }],
      }),
    });

    expect(courtyardRes.buildingV2.arrangement).toBe("courtyard");
    expect(linearRes.buildingV2.arrangement).toBe("linear");
    expect(courtyardRes.explanation).not.toBe(linearRes.explanation);
  });

  it("falls back cleanly to valid BuildingV2Spec on AI provider error", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000304",
    });

    const res = await runAiArchitecturalDesignLoop({
      brief: "Residence during provider outage",
      baseArchSpec: turn.payload.archSpec,
      invokeModel: async () => {
        throw new Error("Upstream 429 rate limit");
      },
    });

    expect(res.decisionSource).toBe("deterministic-fallback");
    expect(res.validation.valid).toBe(true);
    expect(res.buildingV2.floors.length).toBe(2);
  });
});
