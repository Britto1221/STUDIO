import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { Geometry } from "@/lib/vision/schemas";

// A rectangle of four walls. The fixture only tests rules and rendering, not any building.
const wall = (id: string, a: [number, number], b: [number, number]) => ({ id, a, b, thickness: 0.2, height: 3, provenance: "observed" as const });
const rectangle = () => Geometry.parse({
  units: "m", floor: [[0, 0], [6, 0], [6, 4], [0, 4]],
  walls: [wall("w1", [0, 0], [6, 0]), wall("w2", [6, 0], [6, 4]), wall("w3", [6, 4], [0, 4]), wall("w4", [0, 4], [0, 0])],
  openings: [], furniture: [], ceiling: false, roof: { kind: "none", pitchDeg: 0 },
  materials: { floor: "#c8b99a", walls: "#f4f1ea", ceiling: "#ffffff", roof: "#8a8a8a" }, revision: 0,
});

function colours(object: THREE.Object3D): Set<string> {
  const found = new Set<string>();
  object.traverse((node) => {
    if (node instanceof THREE.Mesh) found.add((node.material as THREE.MeshStandardMaterial).color.getHexString());
  });
  return found;
}

describe("element materials in the 3D scene", () => {
  it("draws the element's own colour and keeps the building colour elsewhere", () => {
    const scene = buildReferenceScene({ ...rectangle(), elementMaterials: [{ elementId: "w2", material: "brick", color: "#b5654a" }] });
    const found = colours(scene.object);
    expect(found.has("b5654a")).toBe(true);
    expect(found.has("f4f1ea")).toBe(true);
  });

  it("without an element material, draws only the building colours", () => {
    const found = colours(buildReferenceScene(rectangle()).object);
    expect(found.has("b5654a")).toBe(false);
  });

  it("returns the element materials so the viewer can dispose them", () => {
    const scene = buildReferenceScene({ ...rectangle(), elementMaterials: [{ elementId: "w2", material: "brick", color: "#b5654a" }] });
    const colourMaterials = scene.materials.filter((material) => (material as THREE.MeshStandardMaterial).color?.getHexString() === "b5654a");
    expect(colourMaterials).toHaveLength(1);
  });
});
