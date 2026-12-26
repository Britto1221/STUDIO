import { describe, expect, it } from "vitest";
import { Geometry } from "@/lib/vision/schemas";
import { validateGeometry } from "@/lib/geometry/validate";
import { renderModelViews } from "@/lib/geometry/software-render";
import { buildSportsCoupeAssembly, validateVehicleAssembly } from "@/lib/3d-engine/vehicle-builder";

describe("Phase 4.2 — Renderer Regression (Architecture + Vehicle)", () => {
  it("preserves architectural Geometry validation and software rendering", () => {
    const villa = Geometry.parse({
      units: "m",
      floor: [[-8, -6], [8, -6], [8, 6], [-8, 6]],
      walls: [
        { id: "w1", a: [-8, -6], b: [8, -6], thickness: 0.3, height: 3.2 },
        { id: "w2", a: [8, -6], b: [8, 6], thickness: 0.3, height: 3.2 },
        { id: "w3", a: [8, 6], b: [-8, 6], thickness: 0.3, height: 3.2 },
        { id: "w4", a: [-8, 6], b: [-8, -6], thickness: 0.3, height: 3.2 },
      ],
      openings: [],
      furniture: [],
      ceiling: true,
      roof: { kind: "flat", pitchDeg: 0 },
      materials: { floor: "#d9cdb8", walls: "#e6dfd3", ceiling: "#f5f2eb", roof: "#4a4640" },
      sceneSettings: { lightingPreset: "golden-hour", preferredView: "perspective" },
    });
    expect(validateGeometry(villa).ok).toBe(true);
    const views = renderModelViews(villa, ["perspective"], { width: 160, height: 120 });
    expect(views).toHaveLength(1);
    expect(views[0].view).toBe("perspective");
  });

  it("preserves vehicle geometry integrity across all three paint finishes", () => {
    for (const paintHex of ["#1e4d8c", "#9b1c2c", "#c0c6ce"]) {
      const coupe = buildSportsCoupeAssembly({ paintHex });
      const res = validateVehicleAssembly(coupe);
      expect(res.valid).toBe(true);
      expect(res.wheelCount).toBe(4);
    }
  });
});
