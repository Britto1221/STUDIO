import { describe, expect, it } from "vitest";
import {
  UNIFIED_CAMERA_PRESETS,
  UnifiedWebGLRenderer,
  UnsupportedWebGLError,
} from "@/lib/3d-engine/unified-renderer";
import { buildSportsCoupeAssembly } from "@/lib/3d-engine/vehicle-builder";

describe("Unified Renderer Interface", () => {
  it("defines shared architectural and vehicle camera presets", () => {
    expect(UNIFIED_CAMERA_PRESETS["front-three-quarter"]).toBeDefined();
    expect(UNIFIED_CAMERA_PRESETS["side-profile"]).toBeDefined();
    expect(UNIFIED_CAMERA_PRESETS["rear-three-quarter"]).toBeDefined();
    expect(UNIFIED_CAMERA_PRESETS.perspective).toBeDefined();
    expect(UNIFIED_CAMERA_PRESETS.aerial).toBeDefined();
    expect(UNIFIED_CAMERA_PRESETS["human-eye"]).toBeDefined();
  });

  it("throws UnsupportedWebGLError in Node.js without silently falling back to software rasterization", () => {
    expect(() => new UnifiedWebGLRenderer()).toThrow(UnsupportedWebGLError);
  });

  it("builds a valid THREE.Group vehicle hierarchy compatible with UnifiedWebGLRenderer", () => {
    const coupe = buildSportsCoupeAssembly({ paintHex: "#c0c6ce" });
    expect(coupe.name).toBe("sports-coupe");
    expect(coupe.getObjectByName("main-body")).toBeDefined();
    expect(coupe.getObjectByName("wheels")).toBeDefined();
    expect(coupe.getObjectByName("details")).toBeDefined();
  });
});
