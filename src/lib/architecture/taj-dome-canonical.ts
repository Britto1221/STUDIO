import * as THREE from "three";
import { Form, type Form as CanonicalForm } from "@/lib/geometry/form-schema";
import { buildTajDomeAssembly } from "./taj-dome-assembly";

/** Convert source triangles to bounded canonical meshes grouped by source architectural part. */
export function canonicalTajAssembly(input: { id: string; radius: number; center: [number, number]; base: number }) {
  if (!/^[a-zA-Z0-9_-]{1,38}$/.test(input.id)) throw new Error("Use a short alphanumeric assembly id.");
  const root = buildTajDomeAssembly(input.radius);
  root.position.set(input.center[0], input.base, -input.center[1]);
  root.updateMatrixWorld(true);
  const forms: CanonicalForm[] = [];
  const materials: { elementId: string; material: string; color: string }[] = [];
  const parts = new Set<string>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node instanceof THREE.InstancedMesh || Array.isArray(node.material)) throw new Error("This source assembly has unsupported instancing or multiple materials.");
    const position = node.geometry.getAttribute("position");
    const normal = node.geometry.getAttribute("normal");
    const uv = node.geometry.getAttribute("uv");
    if (!position) throw new Error("A source mesh has no positions.");
    let part = "assembly";
    for (let parent: THREE.Object3D | null = node; parent; parent = parent.parent) {
      if (typeof parent.userData.part === "string") { part = parent.userData.part; break; }
    }
    const safePart = part.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 12);
    parts.add(safePart);
    const index = node.geometry.index;
    const count = index?.count ?? position.count;
    if (count % 3) throw new Error("A source mesh contains incomplete triangles.");
    const color = node.material instanceof THREE.MeshStandardMaterial ? `#${node.material.color.getHexString()}` : "#ffffff";
    const point = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld);
    for (let start = 0; start < count; start += 2400) {
      const vertices: [number, number, number][] = [];
      const normals: [number, number, number][] = [];
      const uvs: [number, number][] = [];
      const end = Math.min(count, start + 2400);
      for (let i = start; i < end; i++) {
        const vertex = index ? index.getX(i) : i;
        point.fromBufferAttribute(position, vertex).applyMatrix4(node.matrixWorld);
        vertices.push([point.x, -point.z, point.y]);
        if (normal) {
          point.fromBufferAttribute(normal, vertex).applyNormalMatrix(normalMatrix);
          normals.push([point.x, -point.z, point.y]);
        }
        if (uv) uvs.push([uv.getX(vertex), uv.getY(vertex)]);
      }
      const id = `${input.id}-${forms.length}`;
      const form = Form.parse({ id, label: `Taj ${part} ${forms.length + 1}`, role: part === "drum" ? "tower" : part === "dome" ? "dome" : "ornament",
        assemblyId: `${input.id}-${safePart}`, base: 0, provenance: "derived", kind: "mesh", vertices,
        indices: vertices.map((_, i) => i), ...(normal ? { normals } : {}), ...(uv ? { uvs } : {}),
        sourceProgram: "monuments-of-india/taj-mahal@367d134e" });
      forms.push(form);
      materials.push({ elementId: id, material: color === "#d6a640" ? "metal" : "stone", color });
    }
  });
  if (!forms.length || forms.length > 160) throw new Error("The source assembly exceeds the canonical form budget.");
  return { forms, materials, assemblies: [...parts].map((part) => ({ id: `${input.id}-${part}`, label: `Taj ${part}`, role: "ornament" as const })) };
}
