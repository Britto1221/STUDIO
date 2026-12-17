import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, mown } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { figure } from '../parts/sculpture.js';
import { steps } from '../parts/doorways.js';
import { trees, shrubs, lampPosts, benches, scatter, along, around } from '../parts/realism.js';
import { detail } from '../detail.js';
import { IS, GR, LT, TILE } from '../monuments/iisc-bangalore.js';

const BRONZE = mat('#4f4a3a', 0.5, 0.55);

// The monument to Jamsetji Tata before the tower (by Gilbert Bayes), after photographs: a tall
// granite pedestal on steps carrying the bronze figure of Tata, who holds a model of the
// building; a lower wing either side of it, each with a seated bronze allegorical figure.
function tataMonument() {
  const g = new THREE.Group();
  g.add(cyl(5.2, 5.2, 0.3, LT, 0, 0, 0, 8).rotateY(Math.PI / 8), cyl(4.4, 4.4, 0.3, LT, 0, 0.3, 0, 8).rotateY(Math.PI / 8), cyl(3.6, 3.6, 0.3, LT, 0, 0.6, 0, 8).rotateY(Math.PI / 8));
  g.add(box(2.6, 0.7, 2.6, GR, 0, 0.9, 0), box(2.1, 3.9, 2.1, GR, 0, 1.6, 0), box(2.5, 0.25, 2.5, LT, 0, 5.5, 0), box(2.8, 0.25, 2.8, LT, 0, 5.75, 0), box(1.5, 0.3, 1.5, GR, 0, 6.0, 0));
  g.add(box(1.3, 1.5, 0.06, BRONZE, 0, 2.6, 1.06));
  g.add(at(figure(2.9, BRONZE, 'standing'), 0, 6.3, 0), box(0.5, 0.3, 0.35, BRONZE, 0.42, 7.75, 0.3));
  for (const s of [-1, 1]) {
    g.add(box(2.4, 1.9, 1.7, GR, s * 2.2, 0.9, 0.1), box(2.6, 0.2, 1.9, LT, s * 2.2, 2.8, 0.1), box(0.9, 0.5, 0.9, GR, s * 2.4, 3.0, 0.2));
    g.add(at(figure(1.9, BRONZE, 'seated'), s * 2.4, 3.5, 0.25));
  }
  return mergeByMaterial(g);
}

// The main building, finer detail. From photographs: stout stone brackets under the eaves, stone
// chimney stacks and small louvred vents on the tiled roofs, ball finials on the gables, a short
// flight of steps up to the verandah at the middle of each range and at the end pavilions.
// Dimensions follow js/monuments/iisc-bangalore.js (IS).
function architecture(f) {
  const d = new THREE.Group(), { L, T, FZ, PW, PZ, TW } = IS, hx = L / 2, x0 = TW / 2, x1 = hx - PW, brk = [], stacks = [];
  for (const s of [-1, 1]) {
    const cx = s * (x0 + x1) / 2, n = detail.low ? 0 : 24;
    // Studio: low detail places one bracket per side, centered on the range.
    for (let k = 0; k <= n; k++) for (const sz of [-1, 1]) brk.push([n === 0 ? cx : s * (x0 + 0.6 + (k * (x1 - x0 - 1.2)) / n), T - 0.42, sz * (FZ + 0.5), 0.24, 0.5, 0.95]);
    for (const dx of [-11, 0, 11]) stacks.push([cx + dx, T + 2.2, -2.4, 1.1, 3.4, 0.9], [cx + dx, T + 5.6, -2.4, 1.4, 0.25, 1.2]);
    // Vents on the front slope: a little gabled louvre.
    for (const dx of [-13, 13]) d.add(box(1.5, 0.9, 1.4, TILE, cx + dx, T + 1.5, 5.6), box(1.2, 0.6, 0.08, M.recess, cx + dx, T + 1.62, 6.32));
    d.add(onFace(steps(4.4, 0.55, 3, LT, 0.36), 0, FZ, cx), onFace(steps(3.2, 0.55, 3, LT, 0.36), 0, PZ, s * (hx - PW / 2)));
    // Ball finials on the gables of the end pavilions, front and back.
    d.add(box(0.5, 0.6, 0.5, LT, s * (hx - PW / 2), T + 5.5, PZ - 0.4), at(new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), LT), s * (hx - PW / 2), T + 6.4, PZ - 0.4));
  }
  d.add(inst(unitBox(), brk, GR), inst(unitBox(), stacks, GR));
  f.add(mergeByMaterial(d));
  f.add(at(tataMonument(), 0, 0.2, 58));
}

// The setting: the formal garden before the south front, a round plot with the Tata monument at
// its middle and the drive running round it to the porch under the tower; clipped hedges and beds
// of cannas, lawns either side; and the Institute's tall old trees: rain trees and mahogany (as
// banyans and mangoes) over the lawns and the avenue, slim ashokas beside the drive, and thick
// wood behind the building.
export function addDetails(f, g) {
  architecture(f);
  const { L, FZ, PZ } = IS, KERB = mat('#cfccc4', 0.85), MZ = 58, ROAD_Z = 118;
  g.add(mown(box(300, 0.15, 300, M.grass, 0, 0, 20)));
  g.add(box(300, 0.2, 12, M.asphalt, 0, 0, ROAD_Z), box(300, 0.22, 3, M.path, 0, 0, ROAD_Z - 8));
  // The drive: from the avenue up the axis, round the plot, and across the front.
  const ring = new THREE.Mesh(new THREE.RingGeometry(17, 24, 48).rotateX(-Math.PI / 2), M.path);
  ring.position.set(0, 0.19, MZ);
  g.add(ring, box(8, 0.2, ROAD_Z - MZ - 20, M.path, 0, 0, (ROAD_Z + MZ + 20) / 2), box(L + 16, 0.2, 7, M.path, 0, 0, PZ + 12), box(9, 0.2, MZ - 22 - PZ - 6, M.path, 0, 0, (MZ - 20 + PZ + 12) / 2));
  for (const s of [-1, 1]) g.add(box(5, 0.19, 2 * FZ + 60, M.path, s * (L / 2 + 8), 0, -8));
  // The plot: a kerb, four paths to the monument, flower beds in the quarters, a low hedge.
  g.add(cyl(17, 17, 0.3, KERB, 0, 0, MZ, 48), cyl(16.6, 16.6, 0.34, M.grass, 0, 0, MZ, 48), box(3, 0.38, 33, M.path, 0, 0, MZ), box(33, 0.37, 3, M.path, 0, 0, MZ));
  g.add(shrubs(around(detail.low ? 20 : 40, 15.6, 0, MZ).filter(([x, z]) => Math.abs(x) > 2.4 && Math.abs(z - MZ) > 2.4).map(([x, z]) => [x, z, 0.9]), { seed: 3, y: 0.3 }));
  g.add(shrubs([1, 3, 5, 7].flatMap((k) => around(7, 3.2, Math.cos(k * Math.PI / 4) * 9.5, MZ + Math.sin(k * Math.PI / 4) * 9.5)).map(([x, z]) => [x, z, 1.0]), { flowers: '#d8442f', seed: 5, y: 0.3 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 7 : 14, [s * 8, PZ + 6], [s * (L / 2 - 16), PZ + 6])).map(([x, z]) => [x, z, 1.1]), { flowers: '#e0a020', seed: 7 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 10 : 22, [s * 6, MZ + 28], [s * 6, ROAD_Z - 12])).map(([x, z]) => [x, z, 1.2]), { seed: 9 }));
  // Trees.
  g.add(trees([-1, 1].flatMap((s) => along(4, [s * 34, PZ + 22], [s * 34, MZ + 16])), { kind: 'ashoka', seed: 3, h: 13 }));
  g.add(trees(scatter(16, [-140, 140, 30, 108], { seed: 17, gap: 17, avoid: [[-52, 70, 0, 130]] }), { kind: 'banyan', seed: 17, h: 17 }));
  g.add(trees(scatter(14, [-140, 140, 28, 108], { seed: 19, gap: 14, avoid: [[-50, 72, 0, 130]] }), { kind: 'mango', seed: 19, h: 14 }));
  g.add(trees(along(detail.low ? 10 : 16, [-145, ROAD_Z + 10], [145, ROAD_Z + 10]).filter(([x]) => Math.abs(x) > 60), { kind: 'banyan', seed: 21, h: 18 }));
  g.add(trees(scatter(detail.low ? 30 : 54, [-145, 145, -125, -44], { seed: 23, gap: 11 }), { kind: 'mango', seed: 23, h: 15 }));
  g.add(trees(scatter(16, [-145, 145, -125, -46], { seed: 27, gap: 15 }), { kind: 'banyan', seed: 27, h: 18 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(10, [s > 0 ? L / 2 + 14 : -145, s > 0 ? 145 : -L / 2 - 14, -40, 26], { seed: 30 + s, gap: 12 })), { kind: 'tamarind', seed: 31, h: 14 }));
  g.add(lampPosts([...around(8, 25.5, 0, MZ, Math.PI / 8), ...along(6, [-50, PZ + 16.5], [50, PZ + 16.5]).filter(([x]) => Math.abs(x) > 8)], { h: 4.6 }));
  g.add(benches([[-21, MZ - 12], [21, MZ - 12], [-21, MZ + 12], [21, MZ + 12]]));
}
