import { describe, expect, it } from "vitest";
import {
  compareQualityEvaluations,
  evaluateArchitecturalQuality,
  REQUIRED_INSPECTION_VIEWPOINTS,
} from "@/lib/agent";
import { inspectModel } from "@/lib/architecture/inspect";
import type { Geometry } from "@/lib/vision/schemas";

const validModel = (opts?: { confirmedHeight?: number; flat?: boolean }): Geometry => ({
  units: "m",
  floor: [[0, 0], [10, 0], [10, 8], [0, 8]],
  walls: [
    { id: "w-1", a: [0, 0], b: [10, 0], thickness: 0.25, height: opts?.confirmedHeight ?? 3.2, provenance: "confirmed" },
    { id: "w-2", a: [10, 0], b: [10, 8], thickness: 0.25, height: 3.2, provenance: "proposed" },
    { id: "w-3", a: [10, 8], b: [0, 8], thickness: 0.25, height: 3.2, provenance: "proposed" },
    { id: "w-4", a: [0, 8], b: [0, 0], thickness: 0.25, height: 3.2, provenance: "proposed" },
  ],
  openings: [
    { id: "d-1", wallId: "w-1", kind: "door", offset: 4, width: 1.2, height: 2.2, sill: 0, provenance: "confirmed" },
    { id: "win-1", wallId: "w-2", kind: "window", offset: 2, width: 2.0, height: 1.4, sill: 0.9, provenance: "proposed" },
  ],
  furniture: [],
  ceiling: true,
  roof: { kind: opts?.flat ? "flat" : "gable", pitchDeg: opts?.flat ? 0 : 22, provenance: "proposed" },
  materials: { floor: "#c9b79c", walls: "#f4f1ea", ceiling: "#f6f3ee", roof: "#4a4d52" },
  elementMaterials: [{ elementId: "w-2", material: "brick", color: "#b5654a" }],
  sceneSettings: { lightingPreset: "daylight", preferredView: "perspective" },
  revision: 1,
});

describe("independent architectural accuracy vs visual quality evaluation", () => {
  it("rejects a model that looks good visually when confirmed/protected geometry was altered", () => {
    const before = validModel({ confirmedHeight: 3.2 });
    const altered = { ...validModel({ confirmedHeight: 4.5 }), revision: 2 };
    const inspection = inspectModel(altered);
    const result = evaluateArchitecturalQuality(altered, inspection, {
      previousGeometry: before,
      capturedViews: REQUIRED_INSPECTION_VIEWPOINTS,
      requireAllViewpoints: true,
      minVisualScore: 60,
    });
    expect(result.visual.approved).toBe(true);
    expect(result.accuracy.approved).toBe(false);
    expect(result.overallApproved).toBe(false);
    expect(result.accuracy.defects.some((d) => d.id === "acc-protected-integrity")).toBe(true);
    expect(result.summary).toContain("Rejected for architectural accuracy");
  });

  it("holds back a geometrically valid model when required visual viewpoints or articulation are missing", () => {
    const model = validModel({ flat: true });
    const inspection = inspectModel(model);
    const result = evaluateArchitecturalQuality(model, inspection, {
      capturedViews: ["perspective"],
      requireAllViewpoints: true,
      minVisualScore: 85,
    });
    expect(result.accuracy.approved).toBe(true);
    expect(result.visual.approved).toBe(false);
    expect(result.overallApproved).toBe(false);
    expect(result.viewpointCoverage.complete).toBe(false);
    expect(result.viewpointCoverage.missing).toContain("rear");
    expect(result.summary).toContain("Held back for visual quality");
  });

  it("measures objective improvement or regression between two revisions", () => {
    const beforeModel = validModel({ flat: true });
    const beforeEval = evaluateArchitecturalQuality(beforeModel, inspectModel(beforeModel), {
      capturedViews: ["perspective"],
      requireAllViewpoints: true,
    });

    const afterModel = { ...validModel({ flat: false }), revision: 2 };
    const afterEval = evaluateArchitecturalQuality(afterModel, inspectModel(afterModel), {
      previousGeometry: beforeModel,
      capturedViews: REQUIRED_INSPECTION_VIEWPOINTS,
      requireAllViewpoints: true,
    });

    const diff = compareQualityEvaluations(beforeEval, afterEval);
    expect(diff.regressed).toBe(false);
    expect(diff.improved).toBe(true);
    expect(diff.visualDelta).toBeGreaterThan(0);
    expect(afterEval.viewpointCoverage.complete).toBe(true);
  });
});
