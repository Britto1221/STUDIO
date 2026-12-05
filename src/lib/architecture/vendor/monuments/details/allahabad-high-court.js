import * as THREE from 'three';
import { M, mat, box, cyl, at, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, railing, dentils } from '../parts/components.js';
import { balustrade } from '../parts/colonial.js';
import { urn } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, scatter, along, around, traffic, cityAround } from '../parts/realism.js';
import { AH, STONE, LT } from '../monuments/allahabad-high-court.js';

// Allahabad High Court, finer detail. From photographs: a dentil course under the cornice of the
// wings; urns on the corners of the pediments and of the middle block; a stone balustrade round
// the dome's base; ventilator turrets riding the tiled ridges; and the national flag on a mast
// before the entrance. Measures follow js/monuments/allahabad-high-court.js (AH).
function architecture(f) {
  const d = new THREE.Group(), { W, FZ, PL, T, CW, CP, CT, EW, EP, DZ } = AH, ex = W / 2 - EW / 2, wl = ex - EW / 2 - CW / 2, wx = (ex - EW / 2 + CW / 2) / 2;
  for (const s of [-1, 1]) {
    if (!detail.low) d.add(at(dentils(wl, 0.26, 0.26, 0.26, LT), s * wx, T - 0.78, FZ + 0.6));
    // Urns: on the pavilion's pediment and on the middle block.
    for (const x of [-EW / 2, 0, EW / 2]) d.add(at(urn(1.5, LT), s * ex + x, x ? T + 1.1 : T + 4.7, FZ + EP - 0.3));
    for (const x of [8.8, CW / 2 - 0.5]) d.add(at(urn(1.6, LT), s * x, CT + 1.55, FZ + CP - 0.25));
    d.add(at(urn(1.4, LT), s * 8.9, CT + 2.6, FZ + CP + 1.3));
    // Ventilators on the upper ridge of each wing.
    for (const k of [-1, 0, 1]) d.add(box(1.6, 1.5, 1.6, LT, s * (wx + k * 13), T + 5.2, 0), box(2.1, 0.25, 2.1, STONE, s * (wx + k * 13), T + 6.7, 0));
  }
  d.add(at(urn(1.6, LT), 0, CT + 7.0, FZ + CP + 1.3));
  // The balustrade round the dome's base.
  const by = CT + 2.8;
  for (const s of [-1, 1]) {
    d.add(at(balustrade(14.2, 1.0, LT), 0, by, DZ + s * 7.1));
    d.add(at(balustrade(14.2, 1.0, LT), s * 7.1, by, DZ).rotateY(Math.PI / 2));
  }
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(14, 4.2), -24, 0, FZ + CP + 22));
}

// The setting: the lawns before the south front with the drive sweeping up to the steps from the
// two gates, a round bed with a fountain on the axis, the iron railing along the road, old neem and
// peepal trees round the building, and the houses of Civil Lines behind it.
export function addDetails(f, g) {
  architecture(f);
  const { W, FZ, CP } = AH, IRON = mat('#2c2f2d', 0.6, 0.5), KERB = mat('#d9d2c2', 0.85), front = FZ + CP;
  g.add(mown(box(360, 0.15, 330, M.grass, 0, 0, 0)));
  // The road, its pavements and its traffic.
  g.add(box(360, 0.2, 16, M.asphalt, 0, 0, 126), box(360, 0.24, 4, M.path, 0, 0, 115.5), box(360, 0.24, 4, M.path, 0, 0, 136.5));
  g.add(traffic([[122.5, 1], [129.5, -1]], -175, 175, { y: 0.2, gap: 40, seed: 5 }));
  // The drive: along the front, out to the two gates, and round the bed on the axis.
  g.add(box(W + 30, 0.2, 9, M.path, 0, 0, front + 12), box(12, 0.21, 12, M.path, 0, 0, front + 5.5));
  for (const s of [-1, 1]) g.add(box(8, 0.2, 84, M.path, s * 60, 0, front + 54), box(7, 0.2, 150, M.path, s * (W / 2 + 12), 0, -20));
  g.add(box(W + 30, 0.2, 7, M.path, 0, 0, -75));
  g.add(cyl(13, 13, 0.19, M.path, 0, 0, front + 50, 48), cyl(8.5, 8.5, 0.45, KERB, 0, 0, front + 50, 40), cyl(7.9, 7.9, 0.5, M.grass, 0, 0, front + 50, 40), box(7, 0.19, 30, M.path, 0, 0, front + 28));
  g.add(cyl(2.6, 2.6, 0.9, KERB, 0, 0, front + 50, 24), cyl(2.3, 2.3, 0.95, M.water, 0, 0, front + 50, 24));
  // The railing along the road on a stone kerb, with piers at the two gates.
  const fence = new THREE.Group();
  for (const [x0, x1] of [[-178, -65], [-55, 55], [65, 178]]) fence.add(at(railing(x1 - x0, 1.5, 0.1, IRON, 3), (x0 + x1) / 2, 0.5, 112), box(x1 - x0, 0.5, 0.5, STONE, (x0 + x1) / 2, 0, 112));
  for (const x of [-65, -55, 55, 65]) fence.add(box(1.5, 3.4, 1.5, STONE, x, 0, 112), box(1.9, 0.3, 1.9, LT, x, 3.4, 112), at(urn(1, LT), x, 3.7, 112));
  g.add(mergeByMaterial(fence));
  // Beds and clipped hedges on the lawns, benches by the bed.
  g.add(shrubs([...around(detail.low ? 10 : 20, 7, 0, front + 50), ...[-1, 1].flatMap((s) => along(detail.low ? 6 : 12, [s * 14, front + 20], [s * 52, front + 20]))].map(([x, z]) => [x, z, 1.1]), { flowers: '#d7482e', seed: 4 }));
  g.add(shrubs(along(detail.low ? 30 : 70, [-176, 109.6], [176, 109.6]).filter(([x]) => Math.abs(Math.abs(x) - 60) > 7).map(([x, z]) => [x, z, 1.3]), { seed: 9 }));
  g.add(benches([[-16, front + 50], [16, front + 50]]));
  // Trees: ashoka along the drives, neem and peepal on the lawns and behind, mango by the sides.
  g.add(trees([-1, 1].flatMap((s) => [...along(5, [s * 66, front + 56], [s * 66, 104]), ...along(5, [s * 54, front + 56], [s * 54, 104])]), { kind: 'ashoka', seed: 2 }));
  g.add(trees(scatter(14, [-170, 170, front + 22, 104], { seed: 12, gap: 15, avoid: [[-70, 70, 0, 120]] }), { kind: 'neem', seed: 12 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(4, [s > 0 ? 80 : -170, s > 0 ? 170 : -80, front + 30, 100], { seed: 31 + s, gap: 22 })), { kind: 'peepal', seed: 31, h: 12 }));
  g.add(trees(scatter(30, [-175, 175, -160, -84], { seed: 21, gap: 13 }), { kind: 'neem', seed: 21, h: 13 }));
  g.add(trees(scatter(10, [-56, 56, -72, -14], { seed: 23, gap: 12, avoid: [[-16, 16, -80, 0]] }), { kind: 'peepal', seed: 23, h: 17 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(12, [s > 0 ? 96 : -175, s > 0 ? 175 : -96, -78, 40], { seed: 44 + s, gap: 13 })), { kind: 'mango', seed: 45 }));
  g.add(lampPosts([...along(10, [-170, 114], [170, 114]), ...along(6, [-70, front + 18], [70, front + 18]).filter(([x]) => Math.abs(x) > 8)], { h: 5 }));
  // Houses of Civil Lines behind the court.
  g.add(cityAround([-180, 180, -165, 138], { rows: detail.low ? 1 : 2, gap: 14, storeys: [2, 3], seed: 27, keep: [[-400, 400, -150, 400]] }));
}
