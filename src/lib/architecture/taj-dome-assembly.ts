import * as THREE from "three";
import { M, at, cyl, mesh, onionDome } from "./vendor/monuments/helpers.js";
import { tag, tagged, join } from "./vendor/monuments/anatomy.js";
import { archSlab, aroundCircle, crescentFinial, petalRing } from "./vendor/monuments/parts/components.js";

/** Upstream Taj Mahal drum, shell, lotus and finial, assembled using its own construction functions. */
export function buildTajDomeAssembly(radius: number): THREE.Group {
  if (!Number.isFinite(radius) || radius <= 0 || radius > 1000) throw new Error("Dome radius must be positive and at most 1,000 m.");
  const group = new THREE.Group();
  group.name = "Taj Mahal dome assembly";
  // Source dimensions and calls follow monuments/taj-mahal.js and details/taj-mahal.js at the pinned revision.
  group.add(tagged("drum", cyl(14, 14, 7, M.marble, 0, 0, 0, 48), cyl(14.6, 14.6, 0.8, M.marbleShade, 0, 6.2, 0, 48)));
  group.add(tag(at(onionDome(14.5, M.marble, { crown: false, neck: false }), 0, 7, 0), "dome"));
  for (const [x, y, z, rotation] of aroundCircle(13.95, 24, 1)) {
    const arch = archSlab(2.5, 4.4, true, M.marbleShade, 0.12);
    arch.position.set(x, y, z);
    arch.rotation.y = rotation;
    group.add(join(arch, "drum"));
  }
  for (const y of [0.55, 5.75]) group.add(join(cyl(14.1, 14.1, 0.18, M.marble, 0, y, 0, 64), "drum"));
  group.add(join(at(mesh(new THREE.TorusGeometry(14.5 * 0.86 + 0.1, 0.28, 8, 72), M.marble), 0, 7.25, 0).rotateX(Math.PI / 2), "dome"));
  group.add(tagged("lotus", at(petalRing(3.25, 20, 3.4, 1.35, Math.PI - 0.82, M.marble, 0.25), 0, 7 + 14.5 * 1.585, 0), cyl(1, 1.6, 0.9, M.marble, 0, 7 + 14.5 * 1.79, 0, 24)));
  group.add(at(tag(crescentFinial(10.5), "finial"), 0, 7 + 14.5 * 1.83, 0));
  group.scale.setScalar(radius / 14.5);
  return group;
}
