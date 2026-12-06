import * as THREE from "three";

/** The byte budget estimates unique geometry buffers and base-level textures; it is not total browser memory. */
/** Triangle limits count expanded instances. Nothing is silently dropped. */
export type MonumentBudget = { meshes: number; triangles: number; bytes: number };
export const MONUMENT_BUDGET: MonumentBudget = { meshes: 4000, triangles: 1_000_000, bytes: 128 * 1024 * 1024 };

export type MonumentScene = {
  root: THREE.Object3D;
  /** Source builder's architectural subject, separate from the complete site. */
  subjectBounds?: THREE.Box3;
  /** Pinned source builder's preferred architectural viewing direction, when provided. */
  subjectView?: { azimuth: number; elevation: number };
  components: Map<string, THREE.Object3D[]>;
  /** Source part numbers let a viewer resolve per-vertex tags in merged meshes. */
  partNumbers?: Map<number, string>;
  stats: { meshes: number; triangles: number; bytes: number; geometries: number; materials: number; instances: number };
};

/** Resolve a hit against original tags or the part attribute retained in merged source meshes. */
export function monumentPartAtHit(scene: MonumentScene, hit: THREE.Intersection): string | null {
  const object = hit.object;
  if (object instanceof THREE.Mesh && hit.face) {
    const attribute = object.geometry.getAttribute("part");
    const part = attribute?.getX(hit.face.a);
    if (part) return scene.partNumbers?.get(part) ?? null;
  }
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (typeof current.userData.part === "string") return current.userData.part;
  }
  return null;
}

/** Bounding box for tagged source parts, including markers retained after source batching. */
export function monumentPartBounds(scene: MonumentScene, part: string): THREE.Box3 | null {
  const result = new THREE.Box3();
  scene.root.updateMatrixWorld(true);
  for (const node of scene.components.get(part) ?? []) {
    const marker = node.userData.partMark as { box?: unknown } | undefined;
    if (Array.isArray(marker?.box) && marker.box.length === 6 && marker.box.every((n: unknown) => typeof n === "number" && Number.isFinite(n))) {
      const values = marker.box as number[];
      const box = new THREE.Box3(new THREE.Vector3(values[0], values[1], values[2]), new THREE.Vector3(values[3], values[4], values[5]));
      if (!box.isEmpty()) result.union(box.applyMatrix4(node.matrixWorld));
    } else {
      result.union(new THREE.Box3().setFromObject(node));
    }
  }
  return result.isEmpty() ? null : result;
}

/** Fit all corners of the focus box to the perspective viewport without treating its depth as screen width. */
export function fitMonumentPerspective(camera: THREE.PerspectiveCamera, target: THREE.Vector3, bounds: THREE.Box3): void {
  const vertical = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const horizontal = vertical * camera.aspect;
  const inverseRotation = camera.quaternion.clone().invert();
  let distance = 0;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const point = new THREE.Vector3(x, y, z).sub(target).applyQuaternion(inverseRotation);
    distance = Math.max(distance, point.z + Math.max(Math.abs(point.x) / horizontal, Math.abs(point.y) / vertical));
  }
  if (!Number.isFinite(distance) || distance <= 0) return;
  const direction = camera.position.clone().sub(target).normalize();
  camera.position.copy(target).addScaledVector(direction, distance * 1.12);
  camera.near = Math.max(0.01, distance / 10_000);
  camera.far = Math.max(camera.far, distance * 20);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Index an upstream scene in place, preserving hierarchy, shared resources and instancing. */
export function indexMonumentScene(root: THREE.Object3D, budget: MonumentBudget = MONUMENT_BUDGET): MonumentScene {
  const geometries = new Set<THREE.BufferGeometry>();
  const buffers = new Set<ArrayBufferLike>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const components = new Map<string, THREE.Object3D[]>();
  let meshes = 0, triangles = 0, bytes = 0, instances = 0;
  const addBuffer = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null) => {
    if (!attribute) return;
    const array = attribute instanceof THREE.InterleavedBufferAttribute ? attribute.data.array : attribute.array;
    if (!buffers.has(array.buffer)) { buffers.add(array.buffer); bytes += array.buffer.byteLength; }
  };
  root.traverse((node) => {
    const part = node.userData.part;
    if (typeof part === "string" && part) components.set(part, [...(components.get(part) ?? []), node]);
    const marker = node.userData.partMark as { key?: unknown } | undefined;
    if (typeof marker?.key === "string" && marker.key) components.set(marker.key, [...(components.get(marker.key) ?? []), node]);
    if (!(node instanceof THREE.Mesh)) return;
    meshes++;
    const geometry = node.geometry;
    if (!geometries.has(geometry)) {
      geometries.add(geometry);
      addBuffer(geometry.index);
      for (const attribute of Object.values(geometry.attributes) as (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[]) addBuffer(attribute);
      for (const attributes of Object.values(geometry.morphAttributes) as THREE.BufferAttribute[][]) for (const attribute of attributes) addBuffer(attribute);
    }
    const copies = node instanceof THREE.InstancedMesh ? node.count : 1;
    if (node instanceof THREE.InstancedMesh) { instances += copies; addBuffer(node.instanceMatrix); addBuffer(node.instanceColor); }
    const available = geometry.index?.count ?? geometry.attributes.position?.count ?? 0;
    const count = Math.max(0, Math.min(available - geometry.drawRange.start, geometry.drawRange.count));
    triangles += Math.floor(count / 3) * copies;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (materials.has(material)) continue;
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture && !textures.has(value)) {
        textures.add(value);
        const image = value.image as { width?: number; height?: number } | undefined;
        if (image?.width && image.height) bytes += image.width * image.height * 4;
      }
    }
  });
  if (meshes > budget.meshes || triangles > budget.triangles || bytes > budget.bytes) {
    throw new Error(`Monument exceeds resource budget: ${meshes} meshes, ${triangles} triangles, ${bytes} bytes.`);
  }
  return { root, components, stats: { meshes, triangles, bytes, geometries: geometries.size, materials: materials.size, instances } };
}

/** Only pinned, bundled builders are executable; a user-provided path or URL is never imported. */
export async function loadMonumentScene(id: string, level: "low" | "high" = "low"): Promise<MonumentScene> {
  const [{ detail }, { resetParts, partId }, catalogue] = await Promise.all([
    import("./vendor/monuments/detail.js"),
    import("./vendor/monuments/anatomy.js"),
    import("./vendor/monuments/data.js"),
  ]);
  const entries = catalogue.MONUMENTS as unknown as { id: string; fn: string; load: () => Promise<Record<string, () => { group: THREE.Object3D; focus?: THREE.Object3D; subject?: number[]; view?: number[] }>> }[];
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error("This monument builder is not available.");
  const sourceModule = await entry.load();
  const build = sourceModule[entry.fn];
  if (typeof build !== "function") throw new Error("This monument builder is unavailable in the pinned source.");
  // The upstream builder reads this shared setting synchronously during construction.
  detail.level = level;
  resetParts();
  const built = build();
  const scene = indexMonumentScene(built.group, level === "low"
    ? { meshes: 4000, triangles: 300_000, bytes: 128 * 1024 * 1024 }
    : MONUMENT_BUDGET);
  built.group.updateMatrixWorld(true);
  const values = built.subject;
  if (Array.isArray(values) && values.length === 6 && values.every(Number.isFinite)) {
    const box = new THREE.Box3(new THREE.Vector3(...values.slice(0, 3) as [number, number, number]), new THREE.Vector3(...values.slice(3, 6) as [number, number, number]));
    if (!box.isEmpty()) scene.subjectBounds = box.applyMatrix4(built.group.matrixWorld);
  }
  if (!scene.subjectBounds && built.focus && built.focus instanceof THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(built.focus);
    if (!box.isEmpty()) scene.subjectBounds = box;
  }
  if (Array.isArray(built.view) && built.view.length === 3 && built.view.every(Number.isFinite)) {
    const [x, y, z] = built.view;
    if (Math.hypot(x, y, z) > 0.0001) scene.subjectView = {
      azimuth: THREE.MathUtils.radToDeg(Math.atan2(x, z)),
      elevation: THREE.MathUtils.radToDeg(Math.atan2(y, Math.hypot(x, z))),
    };
  }
  scene.partNumbers = new Map();
  for (const key of scene.components.keys()) {
    const number = partId(key);
    const existing = scene.partNumbers.get(number);
    if (existing && existing !== key) throw new Error(`Upstream part identifiers collide: ${existing} and ${key}.`);
    scene.partNumbers.set(number, key);
  }
  return scene;
}
