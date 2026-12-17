import * as THREE from 'three';
import { M, mat, V, box, cyl, at, inst, unitBox, tricolour, mown, wheel, capsule, ellipsoid } from '../helpers.js';
import { mergeByMaterial, railing, jali } from '../parts/components.js';
import { urn } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, fountains, benches, scatter, along, around } from '../parts/realism.js';
import { SC, RED, BUFF, CREAM } from '../monuments/supreme-court-of-india.js';

// The Supreme Court of India, finer detail. From photographs of the front: over the porch stands
// a buff tablet with the court's emblem (the wheel over the Lion Capital, here the gilt wheel);
// pierced sandstone parapets run along the roofs of the beam; flat pilasters mark the piers of
// the central wing between its windows; urns stand on the cheek walls of the steps; and the
// national flag flies from the crown of the dome. Dimensions follow
// js/monuments/supreme-court-of-india.js (SC).
function architecture(f) {
  const d = new THREE.Group(), { P, T, BX, BD, CW, CD, DZ, PZ, CH } = SC, hb = BD / 2, front = DZ + CD / 2;
  // The tablet and emblem over the porch.
  d.add(box(8, 2.3, 0.9, BUFF, 0, 14.75, PZ - 0.6), box(8.6, 0.3, 1.1, BUFF, 0, 17.05, PZ - 0.6), box(6.6, 1.5, 0.08, RED, 0, 15.15, PZ - 0.13));
  d.add(at(wheel(0.62, M.gild), 0, 15.9, PZ - 0.04));
  for (const s of [-1, 1]) d.add(box(1.6, 1.2, 0.9, BUFF, s * 14.6, 14.75, PZ - 0.6), at(urn(1.3, BUFF), s * 14.6, 15.95, PZ - 0.6), at(urn(1.5, BUFF), s * 14.6, P + 0.75, PZ + 4.6));
  // Pilasters on the front and sides of the central wing, and its red plinth course.
  const pil = [];
  for (const s of [-1, 1]) {
    for (const x of [15.8, 18.35, CW / 2 - 0.5]) pil.push([s * x, P, front + 0.07, 0.8, CH - P, 0.16]);
    for (let z = DZ - CD / 2 + 0.5; z <= front; z += 3.5) if (Math.abs(z) > hb + 0.6) pil.push([s * (CW / 2 + 0.07), P, z, 0.16, CH - P, 0.8]);
  }
  d.add(inst(unitBox(), pil, BUFF));
  // Pierced parapets on the beam's roofs, front and back, between the central wing and the pavilions.
  if (!detail.low) for (const s of [-1, 1]) {
    const x0 = CW / 2, len = BX - 5 - x0, xc = s * (x0 + len / 2);
    d.add(box(len, 0.7, 0.12, jali(BUFF), xc, T + 1.12, hb - 0.5), box(len, 0.14, 0.3, BUFF, xc, T + 1.82, hb - 0.5));
  }
  f.add(mergeByMaterial(d));
  // The flag on the dome: its staff stands on the finial, 27.6 m up.
  f.add(at(tricolour(3.6, 2.4), 0, CH + 11.6, DZ));
}

// "Mother and Child" (Chintamoni Kar, bronze, 2.1 m, set up on the front lawn in 1978): Mother
// India as a woman bending to shelter the young republic, a child holding an open book of law.
// The forms are smooth and half abstract, as the sculpture's are.
const BRONZE = mat('#3d3027', 0.42, 0.6), GRANITE = mat('#2c2b2d', 0.35);
function motherAndChild() {
  const g = new THREE.Group(), y = 1.1;
  g.add(box(1.9, 0.25, 1.5, GRANITE), box(1.6, 0.7, 1.2, GRANITE, 0, 0.25, 0), box(1.75, 0.15, 1.35, GRANITE, 0, 0.95, 0));
  // The mother: a long robed body leaning forward, her head bowed over the child, an arm round it.
  g.add(capsule(V(-0.1, y, -0.12), V(-0.02, y + 1.3, 0.02), 0.36, BRONZE, 0.24), capsule(V(-0.02, y + 1.3, 0.02), V(0.1, y + 1.72, 0.2), 0.24, BRONZE, 0.13));
  g.add(ellipsoid(0.16, 0.19, 0.17, BRONZE, 0.14, y + 1.93, 0.3), capsule(V(-0.2, y + 1.55, 0.1), V(0.3, y + 0.95, 0.42), 0.09, BRONZE, 0.07));
  // The child before her, and the open book it holds.
  g.add(capsule(V(0.28, y, 0.3), V(0.28, y + 0.62, 0.32), 0.17, BRONZE, 0.13), ellipsoid(0.12, 0.13, 0.12, BRONZE, 0.28, y + 0.9, 0.34));
  for (const s of [-1, 1]) g.add(at(box(0.2, 0.025, 0.28, BRONZE), 0.28 + s * 0.1, y + 0.5, 0.52).rotateZ(s * 0.3));
  return mergeByMaterial(g);
}

// The setting: the lawns before the court with the sculpture in the round lawn on the axis, the
// forecourt drive, a round lawn and fountain in each pan, the railing and gates on Tilak Marg and
// Bhagwan Das Road, and the neem, jamun and ashoka of the estate.
export function addDetails(f, g) {
  architecture(f);
  const { BX, PZ, PC, RM, BD } = SC, KERB = mat('#d9cdb4', 0.85), IRON = mat('#2b2e2c', 0.6, 0.5), CZ = 70;
  g.add(mown(box(380, 0.15, 330, M.grass, 0, 0, 40)));
  // The forecourt and the drives: along the front, round the central lawn and out to the gates.
  g.add(box(2 * BX - 20, 0.2, 9, M.path, 0, 0, PZ + 12), box(34, 0.21, 10, M.path, 0, 0, PZ + 7), cyl(26, 26, 0.19, M.path, 0, 0, CZ, 64), mown(cyl(19, 19, 0.26, M.grass, 0, 0, CZ, 64)));
  g.add(cyl(3.2, 3.2, 0.32, KERB, 0, 0, CZ, 32), at(motherAndChild(), 0, 0.32, CZ));
  g.add(box(10, 0.2, 40, M.path, 0, 0, CZ + 44));
  for (const s of [-1, 1]) {
    g.add(box(8, 0.2, 100, M.path, s * 50, 0, PZ + 62), cyl(RM - BD / 2 - 0.6, RM - BD / 2 - 0.6, 0.19, M.path, s * BX, 0, PC, 48), mown(cyl(12, 12, 0.25, M.grass, s * BX, 0, PC, 48)));
    g.add(cyl(3.4, 3.4, 0.5, KERB, s * BX, 0, PC, 28), cyl(3, 3, 0.56, M.water, s * BX, 0, PC, 28));
  }
  g.add(fountains([-1, 1].flatMap((s) => [[s * BX, PC], ...around(4, 1.6, s * BX, PC)]), { y: 0.56, h: 2.6 }));
  // The railing on a red sandstone plinth along the road, with piers at the three gates.
  const fence = new THREE.Group(), FZ = 136;
  for (const [x0, x1] of [[-185, -56], [-44, -7], [7, 44], [56, 185]]) fence.add(at(railing(x1 - x0, 2, 0.12, IRON, 3), (x0 + x1) / 2, 0.6, FZ), box(x1 - x0, 0.6, 0.6, RED, (x0 + x1) / 2, 0, FZ));
  for (const x of [-56, -44, -7, 7, 44, 56]) fence.add(box(1.5, 3.4, 1.5, RED, x, 0, FZ), box(1.9, 0.3, 1.9, BUFF, x, 3.4, FZ), cyl(0.3, 0.45, 0.6, CREAM, x, 3.7, FZ, 8));
  g.add(mergeByMaterial(fence));
  g.add(box(380, 0.2, 18, M.asphalt, 0, 0, FZ + 14), box(380, 0.24, 4, M.path, 0, 0, FZ + 3), box(380, 0.24, 4, M.path, 0, 0, FZ + 25));
  // Flower beds round the central lawn and hedges along the drives.
  g.add(shrubs(around(detail.low ? 12 : 28, 20.5, 0, CZ).map(([x, z]) => [x, z, 0.9]), { flowers: '#d8442f', seed: 4 }));
  g.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 8 : 20, [s * 30, PZ + 18.5], [s * (BX - 14), PZ + 18.5]), ...along(detail.low ? 8 : 18, [s * 44.5, PZ + 24], [s * 44.5, 128])]).map(([x, z]) => [x, z, 1.1]), { seed: 9 }));
  g.add(benches([[-24, CZ - 22, 0.6], [24, CZ - 22, -0.6], [-30, CZ + 12, 1.8], [30, CZ + 12, -1.8]]));
  // Trees: ashoka by the gates' drives, neem and jamun on the lawns and behind the court, and the
  // avenue trees of Tilak Marg.
  g.add(trees([-1, 1].flatMap((s) => along(9, [s * 56.5, PZ + 22], [s * 56.5, 128])), { kind: 'ashoka', seed: 3 }));
  g.add(trees(scatter(24, [-180, 180, 30, 128], { seed: 12, gap: 15, avoid: [[-62, 62, 0, 135], [-112, -40, 0, 66], [40, 112, 0, 66]] }), { kind: 'neem', seed: 12 }));
  g.add(trees(scatter(detail.low ? 24 : 40, [-185, 185, -120, -30], { seed: 27, gap: 12 }), { kind: 'jamun', seed: 27 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(8, [s > 0 ? 116 : -185, s > 0 ? 185 : -116, -28, 30], { seed: 33 + s, gap: 13 })), { kind: 'neem', seed: 35 }));
  g.add(trees([...along(13, [-180, FZ + 3], [180, FZ + 3]), ...along(13, [-180, FZ + 25], [180, FZ + 25])].filter(([x]) => ![50, 0].some((c) => Math.abs(Math.abs(x) - c) < 8)), { kind: 'jamun', seed: 44 }));
  g.add(lampPosts([...along(8, [-(BX - 16), PZ + 17.5], [BX - 16, PZ + 17.5]).filter(([x]) => Math.abs(x) > 18), ...around(8, 27, 0, CZ, 0.39), ...along(10, [-170, FZ + 1.6], [170, FZ + 1.6])], { h: 4.6 }));
}
