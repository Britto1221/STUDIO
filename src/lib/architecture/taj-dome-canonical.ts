import * as THREE from "three";
import { Form, type Form as CanonicalForm } from "@/lib/geometry/form-schema";
import { buildTajDomeAssembly } from "./taj-dome-assembly";

/** Convert source triangles to bounded canonical meshes grouped by source architectural part. */
export function canonicalTajAssembly(input: { id: string; radius: number; center: [number, number]; base: number }) {
  if (!/^[a-zA-Z0-9_-]{1,38}$/.test(input.id)) throw new Error("Use a short alphanumeric assembly id.");
  const root = buildTajDomeAssembly(input.radius);
  return canonicalSourceAssembly(root, input, "Taj", "monuments-of-india/taj-mahal@367d134e");
}

/** Convert trusted source assemblies, including merged per-triangle part tags, to canonical mesh forms. */
export function canonicalSourceAssembly(root: THREE.Object3D, input: { id: string; center: [number, number]; base: number },
  label: string, sourceProgram: string, partNumbers: ReadonlyMap<number, string> = new Map()) {
  if (!/^[a-zA-Z0-9_-]{1,38}$/.test(input.id)) throw new Error("Use a short alphanumeric assembly id.");
  root.position.set(input.center[0], input.base, -input.center[1]);
  root.updateMatrixWorld(true);
  const forms: CanonicalForm[] = [];
  const materials: { elementId: string; material: string; color: string }[] = [];
  const parts = new Map<string, string>();
  let sourceVertices = 0;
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
    const index = node.geometry.index;
    const count = index?.count ?? position.count;
    if (count % 3) throw new Error("A source mesh contains incomplete triangles.");
    sourceVertices += count;
    if (sourceVertices > 160 * 2400) throw new Error("The source assembly exceeds the canonical vertex budget.");
    const color = node.material instanceof THREE.MeshStandardMaterial ? `#${node.material.color.getHexString()}` : "#ffffff";
    const point = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(node.matrixWorld);
    const partAttribute = node.geometry.getAttribute("part");
    const triangles = new Map<string, number[]>();
    for (let i = 0; i < count; i += 3) {
      const first = index ? index.getX(i) : i;
      const partNumber = partAttribute?.getX(first) ?? 0;
      if (partNumber && partNumbers.size && !partNumbers.has(partNumber)) throw new Error("A merged source part has no stable identifier.");
      const sourcePart = partNumbers.get(partNumber) ?? part;
      const bucket = triangles.get(sourcePart) ?? [];
      bucket.push(i, i + 1, i + 2);
      triangles.set(sourcePart, bucket);
    }
    for (const [sourcePart, positions] of triangles) for (let start = 0; start < positions.length; start += 2400) {
      const safePart = sourcePart.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 12);
      if (!safePart || (parts.has(safePart) && parts.get(safePart) !== sourcePart)) throw new Error("Source assembly part identifiers collide.");
      parts.set(safePart, sourcePart);
      const vertices: [number, number, number][] = [];
      const normals: [number, number, number][] = [];
      const uvs: [number, number][] = [];
      const end = Math.min(positions.length, start + 2400);
      for (let i = start; i < end; i++) {
        const positionIndex = positions[i];
        const vertex = index ? index.getX(positionIndex) : positionIndex;
        point.fromBufferAttribute(position, vertex).applyMatrix4(node.matrixWorld);
        vertices.push([point.x, -point.z, point.y]);
        if (normal) {
          point.fromBufferAttribute(normal, vertex).applyNormalMatrix(normalMatrix);
          normals.push([point.x, -point.z, point.y]);
        }
        if (uv) uvs.push([uv.getX(vertex), uv.getY(vertex)]);
      }
      const id = `${input.id}-${forms.length}`;
      const form = Form.parse({ id, label: `${label} ${sourcePart} ${forms.length + 1}`, role: sourcePart === "drum" || sourcePart === "minaret" ? "tower" : sourcePart === "dome" ? "dome" : "ornament",
        assemblyId: `${input.id}-${safePart}`, base: 0, provenance: "derived", kind: "mesh", vertices,
        indices: vertices.map((_, i) => i), ...(normal ? { normals } : {}), ...(uv ? { uvs } : {}),
        sourceProgram });
      forms.push(form);
      materials.push({ elementId: id, material: color === "#d6a640" ? "metal" : "stone", color });
    }
  });
  if (!forms.length || forms.length > 160) throw new Error("The source assembly exceeds the canonical form budget.");
  return { forms, materials, assemblies: [...parts].map(([part, name]) => ({ id: `${input.id}-${part}`, label: `${label} ${name}`, role: "ornament" as const })) };
}
