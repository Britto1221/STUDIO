import * as THREE from "three";
import type {
  HeritageConversionReport,
  HeritageEditability,
  SemanticArchitecturalComponent,
} from "./asset-types";

export function validateHeritageGeometry(input: {
  assetId: string;
  sourceFormat: string;
  root: THREE.Object3D;
  components: SemanticArchitecturalComponent[];
  editability: HeritageEditability;
}): HeritageConversionReport {
  input.root.updateMatrixWorld(true);
  let meshCount = 0;
  let triangleCount = 0;
  let degenerateTriangles = 0;
  const issues: string[] = [];
  const warnings: string[] = [];
  const box = new THREE.Box3();

  input.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount++;
    box.expandByObject(obj);

    const geom = obj.geometry;
    if (!(geom instanceof THREE.BufferGeometry)) {
      issues.push(`Mesh "${obj.name || "unnamed"}" is missing BufferGeometry.`);
      return;
    }
    const pos = geom.getAttribute("position");
    if (!pos || pos.count === 0) {
      issues.push(`Mesh "${obj.name || "unnamed"}" has empty position buffer.`);
      return;
    }
    for (let i = 0; i < pos.count; i++) {
      if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
        issues.push(`Mesh "${obj.name || "unnamed"}" contains non-finite vertex coordinates.`);
        break;
      }
    }

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    triangleCount += triCount;

    if (!geom.getAttribute("normal")) {
      warnings.push(`Mesh "${obj.name || "unnamed"}" lacked vertex normals (auto-computable).`);
    }
    if (!obj.material) {
      issues.push(`Mesh "${obj.name || "unnamed"}" has no material assigned.`);
    }

    // Sample up to 200 triangles per mesh for degenerate area check
    const checkCount = Math.min(triCount, 200);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    for (let t = 0; t < checkCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      if (ab.cross(ac).lengthSq() < 1e-12) {
        degenerateTriangles++;
      }
    }
  });

  if (meshCount === 0) {
    issues.push("Converted asset contains zero meshes.");
  }
  if (box.isEmpty()) {
    issues.push("Bounding box is empty.");
  }

  const size = new THREE.Vector3();
  if (!box.isEmpty()) box.getSize(size);

  return {
    assetId: input.assetId,
    sourceFormat: input.sourceFormat,
    valid: issues.length === 0,
    editability: input.editability,
    meshCount,
    triangleCount,
    degenerateTriangles,
    boundingBox: {
      min: box.isEmpty() ? [0, 0, 0] : [Number(box.min.x.toFixed(3)), Number(box.min.y.toFixed(3)), Number(box.min.z.toFixed(3))],
      max: box.isEmpty() ? [0, 0, 0] : [Number(box.max.x.toFixed(3)), Number(box.max.y.toFixed(3)), Number(box.max.z.toFixed(3))],
      size: [Number(size.x.toFixed(3)), Number(size.y.toFixed(3)), Number(size.z.toFixed(3))],
    },
    componentCount: input.components.length,
    editableComponentCount: input.components.filter((c) => c.editable).length,
    issues,
    warnings,
  };
}
