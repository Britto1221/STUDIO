import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, railing } from '../parts/components.js';
import { urn } from '../parts/sculpture.js';
import { steps } from '../parts/doorways.js';
import { trees, shrubs, lampPosts, benches, scatter, along, around, traffic } from '../parts/realism.js';
import { detail } from '../detail.js';
import { HC, RED, WHITE } from '../monuments/karnataka-high-court.js';

// Attara Kacheri, finer detail. From photographs: a gilt roundel with the state's emblem in each
// pediment, urns on the points and feet of the pediments and along the parapets of the pavilions,
// white pilaster strips at the pavilions' corners, short flights of steps up to the verandahs, and
// the national flag over the middle. Dimensions follow js/monuments/karnataka-high-court.js (HC).
function architecture(f) {
  const d = new THREE.Group(), { L, G, U, T, LZ, CW, CZ, EW, EZ, PW, PD } = HC;
  const wings = [[0, CZ, PW + 1.2, PD], [L / 2 - EW / 2, EZ, 17, 0], [-(L / 2 - EW / 2), EZ, 17, 0]];
  for (const [x, hz, pw] of wings) for (const a of [0, Math.PI]) {
    const w = new THREE.Group(), ph = pw * 0.2, py = T + 1.3 + Math.min(0.5, ph * 0.18);
    // The emblem in the tympanum, and urns on the pediment and the attic.
    w.add(cyl(ph * 0.26, ph * 0.26, 0.12, M.gild, 0, 0, 0, 20).rotateX(Math.PI / 2).translateY(-0.02).translateZ(-(py + ph * 0.36)));
    w.add(at(urn(1.5, WHITE), 0, py + ph + 0.25, -0.7));
    for (const s of [-1, 1]) w.add(at(urn(1.3, WHITE), s * (pw / 2 - 0.2), T + 1.3, -0.7));
    d.add(onFace(w, a, hz, a === 0 ? x : -x));
  }
  // The middle portico: the emblem is in the pavilion's pediment behind it; urns on its attic.
  for (const a of [0, Math.PI]) for (const s of [-1, 1]) d.add(onFace(at(urn(1.3, WHITE), s * (PW / 2 - 0.4), T + 1.3, PD - 0.9), a, CZ));
  // Urns along the parapets of the pavilions, and corner strips.
  for (const [x, hz, , , ] of wings) {
    const w = x === 0 ? CW : EW;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      d.add(at(urn(1.2, WHITE), x + sx * (w / 2 - 0.55), T + 1.11, sz * (hz - 0.55)));
      d.add(box(0.9, G - 0.92, 0.9, WHITE, x + sx * (w / 2 - 0.42), 0.9, sz * (hz - 0.42)));
    }
  }
  // Steps up to the verandahs: at the middle of each range and each end pavilion, on both fronts.
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      d.add(onFace(steps(5, 0.9, 5, WHITE, 0.34), sz > 0 ? 0 : Math.PI, LZ, sx * (CW / 2 + L / 2 - EW) / 2));
      d.add(onFace(steps(6, 0.9, 5, WHITE, 0.34), sz > 0 ? 0 : Math.PI, EZ, sx * (L / 2 - EW / 2)));
    }
  }
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(9, 4.2), 0, T + 1.3, CZ - 6));
}

// The setting: the court's own lawns and beds behind an iron fence on Dr Ambedkar Veedhi, the wide
// road with its median (Vidhana Soudha is across it, behind the viewer), a round bed and the drive
// before the carriage porch, and the old rain trees, mangoes and bamboo-green of Cubbon Park behind
// and at both ends.
export function addDetails(f, g) {
  architecture(f);
  const { L, CZ, PD } = HC, IRON = mat('#2b2e2c', 0.6, 0.5), KERB = mat('#d6d2c8', 0.85), ROAD_Z = 96, FZ = 76;
  g.add(mown(box(460, 0.15, 380, M.grass, 0, 0, 10)));
  g.add(box(460, 0.2, 26, M.asphalt, 0, 0, ROAD_Z), box(460, 0.24, 1.2, KERB, 0, 0, ROAD_Z), box(460, 0.24, 5, M.path, 0, 0, ROAD_Z - 15.5), box(460, 0.24, 5, M.path, 0, 0, ROAD_Z + 15.5));
  // The drive: in at one gate, past the porch, out at the other; a paved walk along the front.
  g.add(box(L + 30, 0.2, 8, M.path, 0, 0, CZ + PD + 5), box(L + 20, 0.19, 4, M.path, 0, 0, -(CZ + PD + 4)));
  for (const s of [-1, 1]) g.add(box(8, 0.2, FZ - CZ - PD - 1, M.path, s * 60, 0, (FZ + CZ + PD + 9) / 2), box(6, 0.19, 2 * CZ + 60, M.path, s * (L / 2 + 12), 0, 0));
  // The fence along the road, with granite piers at the two gates.
  const fence = new THREE.Group();
  for (const [x0, x1] of [[-225, -65], [-55, 55], [65, 225]]) fence.add(at(railing(x1 - x0, 2.0, 0.12, IRON, 3), (x0 + x1) / 2, 0.5, FZ), box(x1 - x0, 0.5, 0.5, KERB, (x0 + x1) / 2, 0, FZ));
  for (const x of [-65, -55, 55, 65]) fence.add(box(1.3, 3.2, 1.3, RED, x, 0, FZ), box(1.7, 0.3, 1.7, WHITE, x, 3.2, FZ));
  g.add(mergeByMaterial(fence));
  // The round bed before the porch, and beds of cannas along the front.
  g.add(cyl(8, 8, 0.4, KERB, 0, 0, CZ + PD + 26, 36), cyl(7.5, 7.5, 0.46, M.grass, 0, 0, CZ + PD + 26, 36));
  g.add(shrubs(around(14, 6, 0, CZ + PD + 26).map(([x, z]) => [x, z, 1.1]), { flowers: '#d8442f', seed: 5, y: 0.4 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 8 : 18, [s * 28, CZ + 14], [s * (L / 2 - 4), CZ + 14])).map(([x, z]) => [x, z, 1.2]), { flowers: '#e0a020', seed: 7 }));
  g.add(shrubs(along(detail.low ? 30 : 70, [-220, FZ - 2], [220, FZ - 2]).filter(([x]) => Math.abs(Math.abs(x) - 60) > 7).map(([x, z]) => [x, z, 1.3]), { seed: 14 }));
  // Trees: ashoka by the gates, rain trees (as banyans) on the lawns and through the park behind.
  g.add(trees([-1, 1].flatMap((s) => [...along(4, [s * 52, 40], [s * 52, 70]), ...along(4, [s * 68, 40], [s * 68, 70])]), { kind: 'ashoka', seed: 3 }));
  g.add(trees(scatter(14, [-215, 215, 34, 70], { seed: 17, gap: 18, avoid: [[-76, 76, 20, 80]] }), { kind: 'banyan', seed: 17, h: 14 }));
  g.add(trees(scatter(detail.low ? 34 : 60, [-225, 225, -170, -34], { seed: 23, gap: 12 }), { kind: 'banyan', seed: 23, h: 15 }));
  g.add(trees(scatter(26, [-225, 225, -170, -36], { seed: 29, gap: 12 }), { kind: 'mango', seed: 29 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(12, [s > 0 ? L / 2 + 18 : -225, s > 0 ? 225 : -L / 2 - 18, -30, 66], { seed: 40 + s, gap: 13 })), { kind: 'tamarind', seed: 41 }));
  g.add(lampPosts([...along(12, [-210, ROAD_Z - 14], [210, ROAD_Z - 14]), ...along(8, [-90, CZ + PD + 10], [90, CZ + PD + 10]).filter(([x]) => Math.abs(x) > 16)], { h: 5 }));
  g.add(benches(along(6, [-90, CZ + 16], [90, CZ + 16]).filter(([x]) => Math.abs(x) > 20)));
  g.add(traffic([[ROAD_Z - 8, 1], [ROAD_Z - 4, 1], [ROAD_Z + 4, -1], [ROAD_Z + 8, -1]], -225, 225, { y: 0.2, gap: 30, seed: 4, buses: 0.15 }));
}
