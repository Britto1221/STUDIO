import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, mown } from '../helpers.js';
import { mergeByMaterial, railing, gableRoof } from '../parts/components.js';
import { figureGeo, gothicPinnacle } from '../parts/sculpture.js';
import { gothicWindow, oculus } from '../parts/colonial.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { RT, STONE, TRIM, SLATE, AP, gablet } from '../monuments/rajabai-clock-tower.js';

// Rajabai Clock Tower, finer detail. From photographs: twenty-four stone figures, the castes and
// communities of western India, stand round the tower on corbels, eight at each of three levels;
// lucarnes break the foot of the spire; a pierced parapet with pinnacles over the piers runs along
// the library's eaves, and an iron cresting along its ridge. Dimensions follow
// js/monuments/rajabai-clock-tower.js (RT).
function architecture(f) {
  const d = new THREE.Group(), { L, D, FZ, E, RH, TW, TZ, OC, R, LT } = RT, hx = L / 2, figs = [], corbels = [];
  // The figures: at the two string courses of the octagon, before its angles, and on the upper
  // gallery before the lantern's faces.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8, h = 2.5;
    for (const y of [33.2, 44.2]) {
      const r = R + 0.55;
      figs.push([Math.sin(a) * r, y + 0.3, TZ + Math.cos(a) * r, h * 0.36, h, h * 0.24, a]);
      corbels.push([Math.sin(a) * (r - 0.1), y - 0.5, TZ + Math.cos(a) * (r - 0.1), 0.9, 0.8, 0.9, a]);
    }
    const a2 = (k / 8) * Math.PI * 2, r2 = 2.7 * AP + 0.45;
    figs.push([Math.sin(a2) * r2, OC + 0.1, TZ + Math.cos(a2) * r2, 2.2 * 0.36, 2.2, 2.2 * 0.24, a2]);
    // Lucarnes on four faces of the spire.
    if (k % 2 === 0) d.add(at(onFace(at(gablet(1.3, 2.2, 0.9, TRIM), 0, LT + 3.6, 0), a2, 1.35), Math.sin(a2) * 1.35, LT + 3.6, TZ + Math.cos(a2) * 1.35));
  }
  f.add(inst(figureGeo('robed'), detail.low ? figs.filter((_, i) => i % 3 !== 2) : figs, TRIM), inst(unitBox(), corbels, TRIM));
  // The library's eaves: the parapet, a pinnacle over each pier, and the ridge cresting.
  const x0 = TW / 2 + 0.9, x1 = hx - 4.2, p = (x1 - x0) / 5;
  for (const s of [-1, 1]) {
    d.add(at(railing(x1 - x0, 1.0, 0.2, TRIM, p / 2), s * (x0 + x1) / 2, E + 0.5, FZ + 0.1));
    for (let k = 0; k <= 5; k++) d.add(at(gothicPinnacle(detail.low ? 2.4 : 2.8, TRIM), s * (x0 + k * p), E + 0.5, FZ + 0.1), box(0.5, E, 0.22, STONE, s * (x0 + k * p), 0, FZ + 0.11));
  }
  if (!detail.low) {
    d.add(at(railing(L - 2, 1.0, 0.2, TRIM, 2.2), 0, E + 0.5, -D / 2 - 0.1), box(L - 3, 0.5, 0.12, mat('#3a3d40', 0.6, 0.4), 0, E + 0.5 + RH, 0));
    for (let k = 0; k < 10; k++) d.add(at(gothicPinnacle(2.4, TRIM), -hx + 4.6 + k * (L - 4.6) / 9 - 2.3, E + 0.5, -D / 2 - 0.1));
  }
  f.add(mergeByMaterial(d));
}

// The Convocation Hall (Scott, 1874), which stands south of the library in the same garden: a
// long gabled hall with an apse, a rose window over its porch and a stair turret at each corner
// of the front. A plain likeness, to place the tower in its garden.
function convocationHall() {
  const g = new THREE.Group(), w = 17, len = 44, h = 15;
  g.add(box(w, h, len, STONE), at(gableRoof(w + 0.6, len - 1.6, 8, SLATE), 0, h, 0), cyl(w / 2 - 0.5, w / 2 - 0.5, h, STONE, 0, 0, -len / 2, 12), cyl(0.2, w / 2 - 0.2, 6, SLATE, 0, h, -len / 2, 12));
  for (const s of [-1, 1]) {
    g.add(at(gableRoof(w + 0.2, 0.9, 8.8, STONE), 0, h, s * (len / 2 - 0.45)));
    g.add(cyl(1.7, 1.7, h + 4, STONE, s * (w / 2 - 0.4), 0, len / 2 - 0.4, 8), cyl(0.1, 1.9, 6, STONE, s * (w / 2 - 0.4), h + 4, len / 2 - 0.4, 8));
    const win = gothicWindow(1.7, 7, { m: STONE, trim: TRIM, depth: 0.2 });
    for (let k = 0; k < 7; k++) g.add(onFace(at(win.clone(), 0, 5.6, 0), s * Math.PI / 2, w / 2, -len / 2 + 5 + k * 5.6));
  }
  g.add(box(9, 7.5, 4, STONE, 0, 0, len / 2 + 2), at(gableRoof(9.4, 4.2, 2.6, SLATE), 0, 7.5, len / 2 + 2), at(gothicWindow(3, 5.6, { m: STONE, trim: TRIM, depth: 0.2 }), 0, 0.4, len / 2 + 4));
  g.add(at(oculus(2.6, { m: STONE, trim: TRIM, frame: 0.6 }), 0, 13.2, len / 2));
  return mergeByMaterial(g);
}

// The setting: the university garden with its royal palms and old trees, the Convocation Hall to
// the south, the railing and the road along the garden's west side, the open grass of the Oval
// Maidan across it with its palms, and Fort behind.
export function addDetails(f, g) {
  architecture(f);
  const { TZ, TW } = RT, IRON = mat('#2b2e2c', 0.6, 0.5), RZ = 58;
  g.add(mown(box(300, 0.15, 150, M.grass, 10, 0, -22)), box(300, 0.2, 16, M.asphalt, 10, 0, RZ + 8), box(300, 0.24, 4, M.path, 10, 0, RZ - 2.5), box(300, 0.24, 4, M.path, 10, 0, RZ + 18));
  g.add(mown(box(300, 0.15, 150, M.grass, 10, 0, RZ + 95)), box(300, 0.22, 5, mat('#b98a5e', 0.95), 10, 0, RZ + 60));
  // Paths: to the porch from the gate, along the west front and round to the Convocation Hall.
  g.add(box(7, 0.22, RZ - 4 - TZ, M.path, 0, 0, (RZ - 4 + TZ) / 2), box(130, 0.21, 5, M.path, 20, 0, TZ + TW / 2 + 9), box(16, 0.23, 16, M.path, 0, 0, TZ));
  g.add(at(convocationHall(), 76, 0, 0));
  // The garden railing on its stone kerb, with gate piers on the tower's axis.
  const fence = new THREE.Group();
  for (const [a, b] of [[-140, -4.5], [4.5, 160]]) fence.add(at(railing(b - a, 1.9, 0.1, IRON, 3), (a + b) / 2, 0.5, RZ - 5), box(b - a, 0.5, 0.5, STONE, (a + b) / 2, 0, RZ - 5));
  for (const x of [-4.5, 4.5]) fence.add(box(1.2, 3.4, 1.2, STONE, x, 0, RZ - 5), at(gothicPinnacle(1.6, TRIM), x, 3.4, RZ - 5));
  g.add(mergeByMaterial(fence));
  // Royal palms before the front and along the railing; rain trees and mangoes in the garden.
  g.add(trees([...[-1, 1].flatMap((s) => [[s * 12, 40], [s * 30, 24]]), ...along(11, [-130, RZ - 9], [-18, RZ - 9]), ...along(11, [18, RZ - 9], [150, RZ - 9])], { kind: 'palm', seed: 4, h: 15 }));
  g.add(trees(scatter(16, [-130, 150, 16, 46], { seed: 9, gap: 15, avoid: [[-36, 40, 0, 60], [60, 92, 10, 40]] }), { kind: 'banyan', seed: 9, h: 13 }));
  g.add(trees(scatter(22, [-130, 150, -60, -14], { seed: 12, gap: 12, avoid: [[-10, 10, -20, -8], [62, 90, -30, 30]] }), { kind: 'mango', seed: 12, h: 11 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 5 : 10, [s * 6, 20], [s * 6, 50])).map(([x, z]) => [x, z, 1.1]), { flowers: '#e0b83a', seed: 6 }));
  g.add(benches([[-14, 26, Math.PI], [14, 26, Math.PI], [-26, 26, Math.PI], [26, 26, Math.PI]]));
  g.add(lampPosts([...along(10, [-130, RZ - 1.5], [150, RZ - 1.5]), ...along(10, [-130, RZ + 17.5], [150, RZ + 17.5]), [-5, 30], [5, 30], [-5, 44], [5, 44]], { h: 5 }));
  g.add(traffic([[RZ + 4.5, 1], [RZ + 11.5, -1]], -135, 155, { y: 0.2, gap: 30, seed: 6, taxis: 0.3 }));
  // The Oval: palms along its edge, the open ground beyond.
  g.add(trees(along(16, [-135, RZ + 24], [155, RZ + 24]), { kind: 'palm', seed: 15, h: 13 }));
  g.add(cityAround([-140, 160, -64, 60], { rows: 2, gap: 8, depth: [14, 20], storeys: [3, 5], seed: 37, every: detail.low ? 2 : 1, keep: [[-999, 999, -20, 999]],
    paint: ['#d8c9ac', '#c9b08a', '#e2d6bf', '#b9a58a', '#d6cfc2', '#cdb594'] }));
}
