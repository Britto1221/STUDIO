import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { componentFromWire, componentIssues, type ComponentSpec } from "@/lib/geometry/component-schema";
import { buildComponent } from "@/lib/geometry/components";

// Architectural detailing added to the existing components: semidomes, receding portal rings and the alfiz frame,
// fluted shafts, profiled entablatures and pediments, crocketed pinnacles, dentil cornices and star-and-cross screens.

const meshes = (spec: ComponentSpec) => buildComponent(spec, 1).build(() => new THREE.MeshStandardMaterial(), "c", "test");
const triangles = (spec: ComponentSpec) => meshes(spec).reduce((sum, mesh) => sum + mesh.geometry.getAttribute("position").count / 3, 0);
const bounds = (spec: ComponentSpec) => {
  const box = new THREE.Box3();
  for (const mesh of meshes(spec)) box.expandByObject(mesh);
  return box;
};

describe("architectural detailing", () => {
  it("builds a semidome as the half towards local +z, framed by an arch at its open face", () => {
    const box = bounds({ type: "dome", radius: 7, rise: 7, profile: "hemispherical", half: true });
    expect(box.min.z).toBeGreaterThan(-0.01);
    expect(box.max.z).toBeCloseTo(7, 0);
    expect(box.max.x - box.min.x).toBeGreaterThan(14);
  });

  it("steps a portal back in receding arch rings, with a doorway and window at the back of a blind niche", () => {
    const plain: ComponentSpec = { type: "gateway", width: 11, height: 15.5, depth: 2.4, span: 6.4, springing: 7.5, arch: "pointed", blind: true };
    const layered = { ...plain, layers: 2 } as ComponentSpec;
    expect(triangles(layered)).toBeGreaterThan(triangles(plain));
    expect(meshes(layered).some((mesh) => mesh.userData.slot === "glass")).toBe(true);
    expect(componentIssues({ ...plain, depth: 0.4, layers: 3 } as ComponentSpec).join(" ")).toMatch(/too shallow/);
    // The framed pishtaq rises above its frame in a parapet with corner finials.
    expect(bounds({ ...layered, framed: true } as ComponentSpec).max.y).toBeGreaterThan(15.5 + 0.5);
  });

  it("flutes a shaft, and carries an entablature and pediment back over a portico's depth", () => {
    const base: ComponentSpec = { type: "colonnade", length: 12, count: 6, radius: 0.45, height: 7, order: "doric", entablature: 1.3 };
    expect(triangles({ ...base, fluted: true } as ComponentSpec)).toBeGreaterThan(triangles(base) + 6 * 100);
    const portico = bounds({ ...base, depth: 4, pediment: 2.4 } as ComponentSpec);
    expect(portico.min.z).toBeLessThan(-3.9);
    expect(portico.max.y).toBeGreaterThan(7 + 1.3 + 2.3);
    expect(componentIssues({ ...base, entablature: undefined, pediment: 2 } as ComponentSpec).join(" ")).toMatch(/pediment needs an entablature/);
  });

  it("gives Corinthian capitals two tiers of leaves and Ionic cornices dentils", () => {
    const corinthian: ComponentSpec = { type: "colonnade", length: 12, count: 6, radius: 0.45, height: 7, order: "corinthian", entablature: 1.3 };
    const tuscan = { ...corinthian, order: "tuscan" } as ComponentSpec;
    expect(triangles(corinthian) - triangles(tuscan)).toBeGreaterThan(6 * 16 * 12 - 200);
  });

  it("pierces a star-and-cross screen with stars and crosses that never touch, within the hole budget", () => {
    const spec: ComponentSpec = { type: "screen", width: 2.4, height: 2.4, depth: 0.1, pattern: "star-cross", cell: 0.4 };
    const panel = meshes(spec)[0].geometry;
    // Front-face area: the extruded outline's area minus the holes; the strapwork keeps a large share solid.
    const position = panel.getAttribute("position"), normal = panel.getAttribute("normal");
    let front = 0;
    for (let t = 0; t < position.count; t += 3) {
      if (normal.getZ(t) < 0.99) continue;
      const a = new THREE.Vector3().fromBufferAttribute(position, t), b = new THREE.Vector3().fromBufferAttribute(position, t + 1), c = new THREE.Vector3().fromBufferAttribute(position, t + 2);
      front += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    expect(front).toBeGreaterThan(2.4 * 2.4 * 0.35);
    expect(front).toBeLessThan(2.4 * 2.4 * 0.8);
  });

  it("takes the new detailing through the flat wire form a model writes", () => {
    const parsed = componentFromWire({ type: "colonnade", count: 6, radius: 0.45, height: 7, length: 12, shape: "ionic", entablature: 1.3, fluted: true, depth: 4, pediment: 2.4 });
    expect(parsed.ok && parsed.spec).toMatchObject({ order: "ionic", fluted: true, depth: 4, pediment: 2.4 });
    const portal = componentFromWire({ type: "gateway", width: 11, height: 15, depth: 2.4, span: 6, springing: 7, blind: true, layers: 2, framed: true });
    expect(portal.ok && portal.spec).toMatchObject({ layers: 2, framed: true });
    const half = componentFromWire({ type: "dome", radius: 6, rise: 6, half: true });
    expect(half.ok && half.spec).toMatchObject({ half: true });
  });
});
