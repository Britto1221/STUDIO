import { describe, expect, it, vi } from "vitest";
import {
  captureBuildingV2Views,
  executeArchitectural3DTurn,
  runVisualArchitecturalCritique,
} from "@/lib/universal-architecture";

describe("AI Visual Architectural Critique & Bounded Self-Improvement", () => {
  it("combines bounded views + structured evidence and applies targeted shading revision without altering rooms", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000801",
    });
    const invokeVisionCritique = vi.fn().mockResolvedValue({
      strengths: ["Clear two-storey massing and symmetrical openings"],
      weaknesses: ["West facade lacks sufficient shading against low afternoon sun"],
      prioritizedImprovements: ["Add vertical fins on the west facade"],
      updatedShadingType: "vertical_fins",
      updatedShadedFacades: ["west"],
    });

    const out = await runVisualArchitecturalCritique({
      buildingV2: turn.payload.buildingV2,
      validation: turn.payload.v2Validation,
      views: [
        { viewName: "axonometric", dataUrl: "data:image/png;base64,AA==" },
        { viewName: "front", dataUrl: "data:image/png;base64,AA==" },
        { viewName: "floor-plan", dataUrl: "data:image/png;base64,AA==" },
        { viewName: "side", dataUrl: "data:image/png;base64,AA==" },
      ],
      invokeVisionCritique,
    });

    expect(invokeVisionCritique).toHaveBeenCalledTimes(1);
    expect(invokeVisionCritique.mock.calls[0][0].views).toHaveLength(3);
    expect(out.revisionApplied).toBe(true);
    expect(out.revisedBuildingV2.orientation?.shadingType).toBe("vertical_fins");
    expect(out.revisedBuildingV2.orientation?.shadedFacades).toEqual(["west"]);
    // Unaffected rooms preserved verbatim
    expect(out.revisedBuildingV2.floors).toEqual(turn.payload.buildingV2.floors);
  });

  it("skips invocation when disabled or no views are provided", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000802",
    });
    const invokeVisionCritique = vi.fn();
    const out = await runVisualArchitecturalCritique({
      buildingV2: turn.payload.buildingV2,
      validation: turn.payload.v2Validation,
      views: [],
      invokeVisionCritique,
    });
    expect(invokeVisionCritique).not.toHaveBeenCalled();
    expect(out.invocations).toBe(0);
    expect(out.revisionApplied).toBe(false);
  });

  it("applies targeted room dimension and arrangement edits while preserving unaffected rooms", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000803",
    });
    const origLiving = turn.payload.buildingV2.floors[0].rooms.find((r) => r.name === "Living Room")!;
    const origKitchen = turn.payload.buildingV2.floors[0].rooms.find((r) => r.name === "Kitchen")!;

    const out = await runVisualArchitecturalCritique({
      buildingV2: turn.payload.buildingV2,
      validation: turn.payload.v2Validation,
      views: [{ viewName: "floor-plan", dataUrl: "data:image/png;base64,AA==" }],
      invokeVisionCritique: async () => ({
        weaknesses: ["Living room feels narrow; switch to courtyard arrangement"],
        updatedArrangement: "courtyard",
        roomEdits: [{ roomName: "Living Room", widthDeltaM: 1.0 }],
      }),
    });

    expect(out.revisionApplied).toBe(true);
    expect(out.invocations).toBe(1);
    expect(out.revisedBuildingV2.arrangement).toBe("courtyard");
    const newLiving = out.revisedBuildingV2.floors[0].rooms.find((r) => r.name === "Living Room")!;
    const newKitchen = out.revisedBuildingV2.floors[0].rooms.find((r) => r.name === "Kitchen")!;
    expect(newLiving.width).toBeCloseTo(origLiving.width + 1.0, 2);
    expect(newKitchen).toEqual(origKitchen);
  });

  it("handles real view capture gracefully and never throws when headless rasterizer is unavailable", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000804",
    });
    const captured = await captureBuildingV2Views(turn.payload.buildingV2, { width: 256, height: 192 });
    expect(captured.views.length + captured.failedViews.length).toBe(3);
    for (const v of captured.views) {
      expect(v.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    }
  });
});
