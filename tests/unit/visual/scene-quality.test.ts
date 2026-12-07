import { describe, expect, it } from "vitest";
import * as THREE from "three";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { createReferenceCamera, createSectionPlane, defaultOrientation, interiorStation, referenceViews, sizeReferenceCamera, type ReferenceView } from "@/lib/geometry/camera-views";
import { buildLighting, renderQuality } from "@/lib/geometry/lighting";
import { surfaceFactory, surfacePattern } from "@/lib/geometry/pbr";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";
import { pointInPolygon, polygonArea } from "@/lib/geometry/validate";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";
import { compileConstruction } from "@/lib/vision/construction";
import { furnishedResidence } from "../../fixtures/architecture/furnished";

// Scene content, not camera placement: which meshes exist, what they are made of, whether they cast shadows,
// where the lights are, and what each view actually sees. Rendering to pixels needs a browser and is not tested here.

const school = (): Geometry => buildingFromSketch(SketchModel.parse(trace.model), [trace.aspect]).geometry!;

function meshes(object: THREE.Object3D) {
  const out: THREE.Mesh[] = [];
  object.traverse((node) => { if (node instanceof THREE.Mesh) out.push(node); });
  return out;
}
const ofKind = (object: THREE.Object3D, kind: string) => meshes(object).filter((mesh) => mesh.userData.kind === kind);

describe("materials and glazing", () => {
  const g = school();
  const { object } = buildReferenceScene(g);

  it("draws every wall, slab, stair and opening frame, and every solid casts and receives shadows", () => {
    const wallIds = new Set(ofKind(object, "wall").map((mesh) => mesh.userData.id));
    expect(wallIds).toEqual(new Set(g.walls.filter((wall) => !wall.glazed).map((wall) => wall.id)));
    expect(ofKind(object, "slab").length).toBe(g.slabs!.length);
    expect(new Set(ofKind(object, "stair").map((mesh) => mesh.userData.id)).size).toBe(g.stairs!.length);
    for (const mesh of [...ofKind(object, "wall"), ...ofKind(object, "slab"), ...ofKind(object, "stair")]) {
      expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
    }
  });

  it("uses physically based surfaces with a texture on walls and floors, and a transparent physical glass", () => {
    const wall = ofKind(object, "wall")[0].material as THREE.MeshStandardMaterial;
    expect(wall).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(wall.map).toBeInstanceOf(THREE.DataTexture);
    expect(wall.roughness).toBeGreaterThan(0.5);
    const slab = ofKind(object, "slab")[0].material as THREE.MeshStandardMaterial;
    expect(slab.map).toBeTruthy();
    const glass = ofKind(object, "glass");
    const windows = g.openings.filter((o) => o.kind === "window").length;
    expect(glass.length).toBe(windows);
    for (const pane of glass) {
      const material = pane.material as THREE.MeshPhysicalMaterial;
      expect(material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect(material.transparent && material.opacity < 0.5 && material.roughness < 0.1).toBe(true);
    }
  });

  it("draws a glazed curved wall as glass between mullions, and an element material with its own surface", () => {
    const glazed = { ...g, walls: g.walls.map((wall) => (wall.curveId === "art_room.curve" ? { ...wall, glazed: true } : wall)),
      elementMaterials: [{ elementId: g.walls[0].id, material: "brick", color: "#b5654a" }] };
    const scene = buildReferenceScene(glazed).object;
    const curve = new Set(glazed.walls.filter((w) => w.glazed).map((w) => w.id));
    expect(new Set(ofKind(scene, "glass").map((m) => m.userData.id)).size).toBeGreaterThanOrEqual(curve.size);
    expect(ofKind(scene, "wall").some((m) => curve.has(m.userData.id))).toBe(false);
    expect(ofKind(scene, "frame").some((m) => curve.has(m.userData.id))).toBe(true);
    const brick = ofKind(scene, "wall").find((m) => m.userData.id === g.walls[0].id)!.material as THREE.MeshStandardMaterial;
    expect(brick.userData.surface).toBe("brick");
    expect(brick.color.getHexString()).toBe("b5654a");
  });

  it("brick coursing has mortar joints; low quality has no textures", () => {
    const pattern = surfacePattern("brick");
    const values = new Set(Array.from(pattern.filter((_, i) => i % 4 === 0)));
    expect(values.has(252)).toBe(true);
    const plain = buildReferenceScene(g, { textures: false }).object;
    expect(meshes(plain).some((mesh) => (mesh.material as THREE.MeshStandardMaterial).map)).toBe(false);
  });

  it("uses the ceiling finish on the underside of the upper storey's floor plate", () => {
    const { geometry } = compileConstruction(furnishedResidence.plan, furnishedResidence.sources);
    const scene = buildReferenceScene(geometry!, { textures: false });
    try {
      const upper = scene.object.getObjectByName(geometry!.slabs!.find(({ base, role }) => base > 0 && !role)!.id);
      expect(upper).toBeInstanceOf(THREE.Mesh);
      const { material, geometry: solid } = upper as THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
      const groups = solid.groups.map(({ start, count, materialIndex }) => ({
        indices: [start, start + count - 1],
        surface: material[materialIndex!].userData.surface,
      }));
      expect(groups.slice(0, 2).map(({ surface }) => surface)).toEqual(["plaster", "tile"]);
      const normals = solid.getAttribute("normal");
      const normalY = (i: number) => new THREE.Vector3().fromBufferAttribute(normals, i).applyQuaternion(upper!.quaternion).y;
      expect(groups[0].indices.every((i) => normalY(i) < -0.99)).toBe(true);
      expect(groups[1].indices.every((i) => normalY(i) > 0.99)).toBe(true);
    } finally {
      meshes(scene.object).forEach(({ geometry }) => geometry.dispose());
      scene.materials.forEach((material) => material.dispose());
    }
  });
});

describe("lighting and quality", () => {
  it("chooses less work for phones and low-memory devices", () => {
    const phone = renderQuality({ width: 390, devicePixelRatio: 3, cores: 6, memoryGb: 4, coarsePointer: true });
    const desktop = renderQuality({ width: 1600, devicePixelRatio: 2, cores: 12, memoryGb: 16, coarsePointer: false });
    const weak = renderQuality({ width: 1200, devicePixelRatio: 1, cores: 2, memoryGb: 2, coarsePointer: false });
    expect(phone).toMatchObject({ tier: "medium", ambientOcclusion: false, pixelRatio: 1.5 });
    expect(desktop).toMatchObject({ tier: "high", ambientOcclusion: true, shadows: true, shadowMapSize: 2048 });
    expect(weak).toMatchObject({ tier: "low", shadows: false, textures: false, interiorLights: 0 });
    // A CPU rasteriser on a strong machine still renders every fragment in software: no relief or AO.
    const software = renderQuality({ width: 1600, devicePixelRatio: 1, cores: 16, memoryGb: 16, coarsePointer: false, softwareGpu: true });
    expect(software).toMatchObject({ tier: "medium", textures: true, relief: false, ambientOcclusion: false, shadowMapSize: 512, antialias: false, pixelRatio: 1 });
    expect(desktop.relief).toBe(true);
    expect(phone.relief).toBe(false);
  });

  it("leaves normal maps out when relief is off and keeps the colour patterns", () => {
    const surfaces = surfaceFactory({ relief: false });
    const flat = surfaces.get("brick", "#a0522d") as THREE.MeshStandardMaterial;
    expect(flat.map).toBeTruthy();
    expect(flat.normalMap).toBeNull();
    expect((surfaceFactory().get("brick", "#a0522d") as THREE.MeshStandardMaterial).normalMap).toBeTruthy();
  });

  it("fits the sun's shadow camera around the whole building", () => {
    const g = school();
    const { object } = buildReferenceScene(g);
    const bounds = new THREE.Box3().setFromObject(object);
    const { sun } = buildLighting(g, bounds, renderQuality({ width: 1600, devicePixelRatio: 1, cores: 8, memoryGb: 8, coarsePointer: false }));
    expect(sun.castShadow).toBe(true);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    sun.shadow.updateMatrices(sun);
    const frustum = new THREE.Frustum().setFromProjectionMatrix(sun.shadow.matrix.clone().premultiply(new THREE.Matrix4().makeTranslation(-0.5, -0.5, -0.5).premultiply(new THREE.Matrix4().makeScale(2, 2, 2))));
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      expect(frustum.containsPoint(new THREE.Vector3(x, y, z))).toBe(true);
    }
  });

  it("puts interior lights inside the largest rooms, below their storey's top", () => {
    const g = school();
    const { object } = buildReferenceScene(g);
    const { interior } = buildLighting(g, new THREE.Box3().setFromObject(object), renderQuality({ width: 1600, devicePixelRatio: 1, cores: 8, memoryGb: 8, coarsePointer: false }));
    expect(interior.length).toBe(Math.min(8, g.slabs!.length));
    for (const light of interior) {
      const slab = g.slabs!.find((s) => `interior:${s.spaceId}` === light.name)!;
      const level = g.levels!.find((l) => l.base === slab.base)!;
      expect(light.position.y).toBeGreaterThan(slab.base);
      expect(light.position.y).toBeLessThan(slab.base + level.height);
      // Inside the room it lights, L-shaped and curved rooms included.
      expect(pointInPolygon([light.position.x, -light.position.z], slab.outline)).toBe(true);
    }
  });
});

describe("every view sees the building", () => {
  const g = school();
  const { object } = buildReferenceScene(g);
  object.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  const walls = ofKind(object, "wall");
  const views = Object.keys(referenceViews) as ReferenceView[];

  it.each(views)("the %s view has walls in frame", (view) => {
    const section = { axis: "z" as const, position: 50, flipped: false };
    const { camera, halfFrame, extent } = createReferenceCamera(bounds, view, defaultOrientation(view, section));
    sizeReferenceCamera(camera, 16 / 9, halfFrame, extent);
    camera.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const seen = walls.filter((mesh) => frustum.intersectsObject(mesh)).length;
    // Exterior views frame the whole building; the interior view stands inside it and sees part of it.
    if (view === "interior") expect(seen).toBeGreaterThan(0);
    else expect(seen / walls.length).toBeGreaterThan(0.9);
  });

  it("stands the interior view inside the largest room, not in the wall at the building's centre", () => {
    const station = interiorStation(g)!;
    const largest = [...g.slabs!].sort((a, b) => Math.abs(polygonArea(b.outline)) - Math.abs(polygonArea(a.outline)))[0];
    expect(pointInPolygon([station.at[0], -station.at[1]], largest.outline)).toBe(true);
    const { camera, halfFrame, extent } = createReferenceCamera(bounds, "interior", { azimuth: 0, elevation: 0 }, null, station);
    sizeReferenceCamera(camera, 16 / 9, halfFrame, extent);
    camera.updateMatrixWorld();
    // Looking along the room: the nearest wall straight ahead is at least a metre away.
    const ray = new THREE.Raycaster(camera.position, camera.getWorldDirection(new THREE.Vector3()));
    const hit = ray.intersectObjects(walls, false)[0];
    expect(hit?.distance ?? Infinity).toBeGreaterThan(1);
  });

  it("frames across a furnished storey when a partition blocks the default floor-plate station", () => {
    const { geometry } = compileConstruction(furnishedResidence.plan, furnishedResidence.sources);
    const scene = buildReferenceScene(geometry!, { textures: false });
    try {
      const bounds = new THREE.Box3().setFromObject(scene.object);
      const station = interiorStation(geometry!)!;
      const { camera } = createReferenceCamera(bounds, "interior", { azimuth: 0, elevation: 0 }, null, station);
      for (const turn of [-0.33, 0, 0.33]) {
        const angle = station.yaw + turn;
        const ray = new THREE.Raycaster(camera.position, new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)));
        const hit = ray.intersectObjects(ofKind(scene.object, "wall"))[0];
        expect(hit?.distance ?? Infinity).toBeGreaterThan(3);
      }
    } finally {
      meshes(scene.object).forEach(({ geometry }) => geometry.dispose());
      scene.materials.forEach((material) => material.dispose());
    }
  });

  it("cuts walls and floor slabs in section", () => {
    const plane = createSectionPlane(bounds, { axis: "x", position: 50, flipped: false });
    const plain = buildSectionFaces(object, plane, 1e-5).getAttribute("position").count;
    const withoutSlabs = object.clone();
    withoutSlabs.traverse((node) => { if (node.userData.kind === "slab") node.userData = { ...node.userData, kind: "removed" }; });
    const wallsOnly = buildSectionFaces(withoutSlabs, plane, 1e-5).getAttribute("position").count;
    expect(plain).toBeGreaterThan(wallsOnly);
  });

  it("caps sectionable instances in their placed coordinates", () => {
    const group = new THREE.Group();
    const body = new THREE.BoxGeometry(2, 2, 2);
    const material = new THREE.MeshBasicMaterial();
    const copies = new THREE.InstancedMesh(body, material, 2);
    copies.userData.sectionSolid = true;
    copies.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 2, 0));
    copies.setMatrixAt(1, new THREE.Matrix4().makeTranslation(6, 2, 8));
    group.position.z = 2;
    group.add(copies);
    const cap = buildSectionFaces(group, new THREE.Plane(new THREE.Vector3(0, 0, 1), -2), 0);
    try {
      cap.computeBoundingBox();
      expect(cap.boundingBox!.min.toArray()).toEqual([2, 1, 2]);
      expect(cap.boundingBox!.max.toArray()).toEqual([4, 3, 2]);
    } finally {
      cap.dispose();
      copies.dispose();
      material.dispose();
      body.dispose();
    }
  });
});

describe("Pascal and Three.js read one model", () => {
  it("both hold the same walls and openings, and the same storeys", () => {
    const g = school();
    const pascal = pascalSceneFromGeometry(g);
    const three = buildReferenceScene(g).object;
    const pascalWalls = Object.values(pascal.nodes).filter((n) => n.type === "wall").length;
    expect(pascalWalls).toBe(g.walls.length);
    expect(new Set(ofKind(three, "wall").map((m) => m.userData.id)).size).toBe(g.walls.length);
    const pascalOpenings = Object.values(pascal.nodes).filter((n) => n.type === "door" || n.type === "window").length;
    expect(pascalOpenings).toBe(g.openings.length);
    expect(Object.values(pascal.nodes).filter((n) => n.type === "level").length).toBe(g.levels!.length);
  });
});
