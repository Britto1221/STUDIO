import * as THREE from "three";
import { canonicalSourceAssembly } from "./taj-dome-canonical";

export type RakurakuSolid = { outer: [number, number][]; holes?: [number, number][][]; depth: number;
  origin?: [number, number, number]; xAxis?: [number, number, number]; zAxis?: [number, number, number] };
export type RakurakuMember = { solids: RakurakuSolid[]; color?: { r: number; g: number; b: number }; transparency?: number };

/** Adapt pinned source SolidSpec members with a single bounded, source-agnostic path. */
export function canonicalRakurakuSolids(members: RakurakuMember[], input: { id: string; center: [number, number]; base: number; rotation: number },
  label: string, source: string, partName: (member: number, solid: number) => string) {
  if (!members.length || members.reduce((count, member) => count + member.solids.length, 0) > 80) throw new Error("Source member exceeds the solid budget.");
  const root = new THREE.Group();
  for (const [memberIndex, member] of members.entries()) for (const [index, solid] of member.solids.entries()) {
    if (!Number.isFinite(solid.depth) || solid.depth <= 0 || solid.outer.length < 3 || solid.outer.length > 32 ||
        (solid.holes?.length ?? 0) > 4 || solid.holes?.some((hole) => hole.length < 3 || hole.length > 32)) throw new Error("Invalid source solid.");
    const x = new THREE.Vector3(...(solid.xAxis ?? [1, 0, 0]));
    const z = new THREE.Vector3(...(solid.zAxis ?? [0, 0, 1]));
    if (Math.abs(x.length() - 1) > 1e-8 || Math.abs(z.length() - 1) > 1e-8 || Math.abs(x.dot(z)) > 1e-8) throw new Error("Invalid source solid axes.");
    const y = new THREE.Vector3().crossVectors(z, x);
    const origin = new THREE.Vector3(...(solid.origin ?? [0, 0, 0]));
    const shape = new THREE.Shape(solid.outer.map(([px, py]) => new THREE.Vector2(px, py)));
    for (const hole of solid.holes ?? []) shape.holes.push(new THREE.Path(hole.map(([px, py]) => new THREE.Vector2(px, py))));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: solid.depth, bevelEnabled: false, curveSegments: 1 });
    const position = geometry.getAttribute("position");
    const vertex = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i);
      const sx = origin.x + x.x * vertex.x + y.x * vertex.y + z.x * vertex.z;
      const sy = origin.y + x.y * vertex.x + y.y * vertex.y + z.y * vertex.z;
      const sz = origin.z + x.z * vertex.x + y.z * vertex.y + z.z * vertex.z;
      position.setXYZ(i, sx, sz, -sy);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    const color = member.color ?? { r: 0.75, g: 0.75, b: 0.78 };
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: new THREE.Color(color.r, color.g, color.b), transparent: Boolean(member.transparency), opacity: 1 - (member.transparency ?? 0),
    }));
    mesh.userData.part = partName(memberIndex, index);
    root.add(mesh);
  }
  root.rotation.y = THREE.MathUtils.degToRad(input.rotation);
  return canonicalSourceAssembly(root, input, label, source);
}
