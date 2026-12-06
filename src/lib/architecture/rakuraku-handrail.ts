import * as THREE from "three";
import { z } from "zod";
import { canonicalSourceAssembly } from "./taj-dome-canonical";
import { generateHandrail } from "./vendor/rakuraku/members/handrail.js";

export const rakurakuHandrailParameters = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]),
  base: z.number().min(0).max(100000),
  rotation: z.number().min(-360).max(360),
  length: z.number().min(0.5).max(20),
  railHeight: z.number().min(0.5).max(1.5),
  railDiameter: z.number().min(0.01).max(0.1),
  postPitch: z.number().min(0.3).max(3),
  midRails: z.number().int().min(0).max(3),
  toeboard: z.boolean(),
});
export type RakurakuHandrailParameters = z.infer<typeof rakurakuHandrailParameters>;

type SourceSolid = { outer: [number, number][]; depth: number; origin?: [number, number, number];
  xAxis?: [number, number, number]; zAxis?: [number, number, number] };

/** Execute the pinned MIT source generator and adapt each source solid as a selectable canonical part. */
export function canonicalRakurakuHandrail(raw: RakurakuHandrailParameters) {
  const input = rakurakuHandrailParameters.parse(raw);
  const member = generateHandrail(input)[0] as { solids: SourceSolid[] };
  if (!member || member.solids.length > 80) throw new Error("Railing exceeds the source solid budget.");
  const root = new THREE.Group();
  for (const [index, solid] of member.solids.entries()) {
    if (!Number.isFinite(solid.depth) || solid.depth <= 0 || solid.outer.length < 3 || solid.outer.length > 32) throw new Error("Invalid source solid.");
    const x = new THREE.Vector3(...(solid.xAxis ?? [1, 0, 0]));
    const z = new THREE.Vector3(...(solid.zAxis ?? [0, 0, 1]));
    if (Math.abs(x.length() - 1) > 1e-8 || Math.abs(z.length() - 1) > 1e-8 || Math.abs(x.dot(z)) > 1e-8) throw new Error("Invalid source solid axes.");
    const y = new THREE.Vector3().crossVectors(z, x);
    const origin = new THREE.Vector3(...(solid.origin ?? [0, 0, 0]));
    const shape = new THREE.Shape(solid.outer.map(([px, py]) => new THREE.Vector2(px, py)));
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
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xbfc0c7 }));
    mesh.userData.part = index === 0 ? "top-rail" : index <= input.midRails ? `middle-rail-${index}`
      : index === member.solids.length - 1 && input.toeboard ? "toeboard" : `post-${index - input.midRails}`;
    root.add(mesh);
  }
  root.rotation.y = THREE.MathUtils.degToRad(input.rotation);
  return canonicalSourceAssembly(root, input, "Handrail", "rakuraku-IFC/generateHandrail@7493d246");
}
