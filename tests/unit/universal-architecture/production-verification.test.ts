import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  buildArchitecturalModelFromAiSpec,
} from "@/lib/3d-engine/ai-architect";
import { buildArchitecturalBuildingGroup } from "@/lib/3d-engine/architectural-model";
import {
  executeArchitectural3DTurn,
  type UniversalTypology,
} from "@/lib/universal-architecture";
import { exportUniversalArchSpecGlb } from "@/lib/universal-architecture/glb-exporter";

function inspectThreeScene(root: THREE.Object3D): {
  meshes: number;
  triangles: number;
  materials: number;
  size: [number, number, number];
} {
  let meshes = 0;
  let triangles = 0;
  const matSet = new Set<string>();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshes++;
      const geo = obj.geometry;
      if (geo.index) triangles += geo.index.count / 3;
      else if (geo.attributes.position) triangles += geo.attributes.position.count / 3;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) matSet.add(m.uuid);
    }
  });
  const box = new THREE.Box3().setFromObject(root);
  const sz = new THREE.Vector3();
  box.getSize(sz);
  return {
    meshes,
    triangles: Math.round(triangles),
    materials: matSet.size,
    size: [
      Math.round(sz.x * 100) / 100,
      Math.round(sz.y * 100) / 100,
      Math.round(sz.z * 100) / 100,
    ],
  };
}

function disposeThreeScene(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      geos.add(obj.geometry);
      const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of ms) mats.add(m);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

const ELEVEN_BRIEFS: Array<{ typology: UniversalTypology; prompt: string }> = [
  { typology: "residence", prompt: "Create a contemporary two-storey residence with four bedrooms, a central staircase, living room, dining area, kitchen, balconies and a flat roof." },
  { typology: "office_tower", prompt: "Generate an 18-storey contemporary office tower with a podium, central core, repeated office floor plates and an architectural crown." },
  { typology: "school", prompt: "Design a G+3 brick primary school campus with classrooms, corridors, toilets and shared commons." },
  { typology: "hospital", prompt: "Design a 5-storey concrete and glass hospital with clinical spaces, circulation and service core." },
  { typology: "mosque", prompt: "Generate a contemporary marble mosque with prayer hall, courtyard and minarets." },
  { typology: "museum", prompt: "Design a 2-storey stone and glass contemporary museum with galleries and atrium." },
  { typology: "airport", prompt: "Generate a 2-storey steel and glass airport terminal with concourse." },
  { typology: "stadium", prompt: "Generate an open-air sports stadium with seating tiers and central field." },
  { typology: "hotel", prompt: "Design a 7-storey stone and timber resort hotel with guest floors and core." },
  { typology: "industrial", prompt: "Create a steel and concrete industrial warehouse with large-span production space." },
  { typology: "pavilion", prompt: "Design a timber and glass architectural pavilion." },
];

describe("Production Geometry Quality, High-Rise Scaling & GLTFLoader Round-Trip", () => {
  it("benchmarks all 11 typologies with REAL Three.js meshes and triangles", async () => {
    const rows: Array<Record<string, unknown>> = [];
    for (const item of ELEVEN_BRIEFS) {
      const t0 = performance.now();
      const res = await executeArchitectural3DTurn({
        message: item.prompt,
        conversationId: "00000000-0000-0000-0000-000000000010",
      });
      const t1 = performance.now();
      const model = buildArchitecturalModelFromAiSpec(res.payload.archSpec);
      const group = buildArchitecturalBuildingGroup(model, {
        paintHex: res.payload.archSpec.materials.wallHex,
      });
      const t2 = performance.now();
      const stats = inspectThreeScene(group);
      disposeThreeScene(group);

      expect(res.typology).toBe(item.typology);
      expect(stats.meshes).toBeGreaterThan(0);
      expect(stats.triangles).toBeGreaterThan(0);
      expect(stats.size[1]).toBeGreaterThan(2);

      rows.push({
        typology: item.typology,
        floors: res.payload.archSpec.footprint.floors,
        planMs: Math.round((t1 - t0) * 100) / 100,
        meshMs: Math.round((t2 - t1) * 100) / 100,
        meshes: stats.meshes,
        triangles: stats.triangles,
        materials: stats.materials,
        bboxM: stats.size.join("x"),
      });
    }
    console.log("TYPOLOGY_BENCHMARKS_JSON=" + JSON.stringify(rows));
    expect(rows).toHaveLength(11);
  });

  it("scales high-rise office towers across 6F, 12F, 18F, 30F, and 40F without silent clamping", async () => {
    const heights = [6, 12, 18, 30, 40];
    const results: Array<Record<string, unknown>> = [];
    let prevTotalH = 0;

    for (const floors of heights) {
      const t0 = performance.now();
      const res = await executeArchitectural3DTurn({
        message: `Generate a ${floors}-storey contemporary office tower with a podium, central core, repeated floor plates and crown.`,
        conversationId: `00000000-0000-0000-0000-0000000000${floors}`,
      });
      const model = buildArchitecturalModelFromAiSpec(res.payload.archSpec);
      const group = buildArchitecturalBuildingGroup(model, {
        paintHex: res.payload.archSpec.materials.wallHex,
      });
      const stats = inspectThreeScene(group);
      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
      disposeThreeScene(group);

      expect(res.payload.archSpec.footprint.floors).toBe(floors);
      expect(res.payload.archSpec.levels).toHaveLength(floors);
      expect(res.payload.archSpec.footprint.totalHeightM).toBeGreaterThan(prevTotalH);
      prevTotalH = res.payload.archSpec.footprint.totalHeightM;
      expect(stats.meshes).toBeGreaterThan(0);
      expect(stats.size[1]).toBeGreaterThanOrEqual(res.payload.archSpec.footprint.totalHeightM * 0.95);

      results.push({
        floors,
        declaredHeightM: res.payload.archSpec.footprint.totalHeightM,
        bboxHeightM: stats.size[1],
        meshes: stats.meshes,
        triangles: stats.triangles,
        elapsedMs,
        strategy: res.payload.validation.structuralStrategy,
      });
    }
    console.log("HIGH_RISE_BENCHMARKS_JSON=" + JSON.stringify(results));
    expect(results).toHaveLength(5);
  });

  it("performs real GLTFLoader binary GLB round-trip for 2F residence, 3F school, and 18F office tower", async () => {
    const targets = [
      { label: "2F-residence", prompt: "Create a contemporary two-storey residence with four bedrooms and flat roof." },
      { label: "3F-school", prompt: "Design a 3-storey brick primary school campus." },
      { label: "18F-office-tower", prompt: "Generate an 18-storey contemporary office tower with podium and crown." },
    ];
    const loader = new GLTFLoader();
    const roundTrip: Array<Record<string, unknown>> = [];

    for (const target of targets) {
      const t0 = performance.now();
      const res = await executeArchitectural3DTurn({
        message: target.prompt,
        conversationId: "00000000-0000-0000-0000-000000000099",
      });
      const blob = await exportUniversalArchSpecGlb(res.payload.archSpec);
      const buffer = await blob.arrayBuffer();
      const exportMs = Math.round((performance.now() - t0) * 100) / 100;

      // Verify GLB binary magic + version + declared length
      const view = new DataView(buffer);
      expect(view.getUint32(0, true)).toBe(0x46546c67);
      expect(view.getUint32(4, true)).toBe(2);
      expect(view.getUint32(8, true)).toBe(buffer.byteLength);

      // Re-open with Three.js GLTFLoader!
      const gltf = await loader.parseAsync(buffer, "");
      const loadedStats = inspectThreeScene(gltf.scene);
      disposeThreeScene(gltf.scene);

      expect(loadedStats.meshes).toBeGreaterThan(0);
      expect(loadedStats.triangles).toBeGreaterThan(0);
      expect(loadedStats.size[1]).toBeGreaterThan(2);

      roundTrip.push({
        label: target.label,
        bytes: buffer.byteLength,
        exportMs,
        loadedMeshes: loadedStats.meshes,
        loadedTriangles: loadedStats.triangles,
        loadedMaterials: loadedStats.materials,
        loadedBboxM: loadedStats.size.join("x"),
      });
    }
    console.log("GLTF_ROUNDTRIP_JSON=" + JSON.stringify(roundTrip));
    expect(roundTrip).toHaveLength(3);
  });

  it("verifies full v1 -> v2 -> v3 -> v4 modification chain preserving parent linkage", async () => {
    const v1 = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000088",
    });
    const v2 = await executeArchitectural3DTurn({
      message: "Add another floor",
      conversationId: "00000000-0000-0000-0000-000000000088",
      previousArtifact: { id: "00000000-0000-0000-0000-00000000a001", version: v1.version, title: v1.title, payload: v1.payload as unknown as Record<string, unknown> },
    });
    const v3 = await executeArchitectural3DTurn({
      message: "Change the facade material to exposed brick",
      conversationId: "00000000-0000-0000-0000-000000000088",
      previousArtifact: { id: "00000000-0000-0000-0000-00000000a002", version: v2.version, title: v2.title, payload: v2.payload as unknown as Record<string, unknown> },
    });
    const v4 = await executeArchitectural3DTurn({
      message: "Add an internal courtyard",
      conversationId: "00000000-0000-0000-0000-000000000088",
      previousArtifact: { id: "00000000-0000-0000-0000-00000000a003", version: v3.version, title: v3.title, payload: v3.payload as unknown as Record<string, unknown> },
    });

    expect([v1.version, v2.version, v3.version, v4.version]).toEqual([1, 2, 3, 4]);
    expect(v2.parentArtifactId).toBe("00000000-0000-0000-0000-00000000a001");
    expect(v3.parentArtifactId).toBe("00000000-0000-0000-0000-00000000a002");
    expect(v4.parentArtifactId).toBe("00000000-0000-0000-0000-00000000a003");
    expect(v4.payload.archSpec.footprint.floors).toBe(3);
    expect(v4.payload.archSpec.materials.wallHex).toBe("#9C4C3A");
    expect(v4.payload.archSpec.rooms.some((r) => /courtyard/i.test(r.name))).toBe(true);
  });
});
