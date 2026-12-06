import * as THREE from "three";
import { tajMinaret } from "./vendor/monuments/details/taj-mahal.js";
import { partId, resetParts, tag } from "./vendor/monuments/anatomy.js";
import { detail } from "./vendor/monuments/detail.js";
import { canonicalSourceAssembly } from "./taj-dome-canonical";

/** Adapt the pinned Taj minaret builder, retaining its merged balcony and chhatri part tags. */
export function canonicalTajMinaret(input: { id: string; height: number; center: [number, number]; base: number; rotation: number }) {
  if (!Number.isFinite(input.height) || input.height <= 0 || input.height > 1000) throw new Error("Minaret height must be positive and at most 1,000 m.");
  const previous = detail.level;
  detail.level = "high";
  resetParts();
  try {
    const source = tag(tajMinaret(0) as THREE.Object3D, "minaret", { keep: true });
    source.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(source);
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height <= 0) throw new Error("The source minaret has invalid bounds.");
    source.position.y = -bounds.min.y;
    const root = new THREE.Group();
    root.add(source);
    root.scale.setScalar(input.height / height);
    root.rotation.y = THREE.MathUtils.degToRad(input.rotation);
    const parts = new Map<number, string>();
    source.traverse((node) => {
      const key = typeof node.userData.part === "string" ? node.userData.part : node.userData.partMark?.key;
      if (typeof key === "string" && key) parts.set(partId(key), key);
    });
    return canonicalSourceAssembly(root, input, "Taj minaret", "monuments-of-india/taj-mahal/tajMinaret@367d134e", parts);
  } finally {
    detail.level = previous;
  }
}
