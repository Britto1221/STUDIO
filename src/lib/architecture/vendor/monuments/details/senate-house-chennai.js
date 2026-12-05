import * as THREE from 'three';
import { M, mat, box, cyl, at, sheet, inst, unitBox, unitCyl, mown, hipRoof, surface, kalash } from '../helpers.js';
import { mergeByMaterial, frieze } from '../parts/components.js';
import { statue } from '../parts/sculpture.js';
import { faceWindows } from '../parts/colonial.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, boats, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { SH, BRICK, STONE, TILE, paintedDome } from '../monuments/senate-house-chennai.js';

// Senate House, finer detail. From photographs: a carved band under the hall's cornice, stone
// finials over the columns of the porches and on the gables, a cresting of small blocks along the
// roof's ridge and vents in its slopes. Dimensions follow js/monuments/senate-house-chennai.js
// (SH); heights here are above the plinth.
function architecture(f) {
  const d = new THREE.Group(), { L, D, H, RH, PL, PD, PH } = SH, hz = D / 2, posts = [], blocks = [];
  for (const s of [-1, 1]) {
    // Finials on the porch parapet over each column and at its ends.
    for (const x of [-PL / 2 + 0.4, ...[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k) => k * 6.4), PL / 2 - 0.4]) {
      posts.push([x, PH + 0.36, s * (hz + PD - 0.3), 0.5, 1.5, 0.5]);
      d.add(at(kalash(0.7, STONE), x, PH + 1.86, s * (hz + PD - 0.3)));
    }
    if (!detail.low) d.add(box(L - 13.8, 0.7, 0.08, frieze(STONE), 0, H - 1.35, s * (hz + 0.05)));
    // Vents in the roof's slopes: small gabled louvres.
    for (const x of [-15, -5, 5, 15]) blocks.push([x, H + 0.22 + RH * 0.45, s * (hz * 0.52), 1.6, 1.1, 1.8]);
    d.add(at(kalash(1.3, STONE), s * (L / 2 - 0.4), H + RH + 0.5, 0));
  }
  for (let x = -L / 2 + 1.5; x < L / 2 - 1; x += 1.6) blocks.push([x, H + RH + 0.45, 0, 0.5, 0.45, 0.3]);
  d.add(inst(unitBox(), posts, STONE), inst(unitBox(), blocks, TILE));
  f.add(mergeByMaterial(d));
}

// The campus round it: to the north the University's later red-brick buildings, the library with
// its clock tower under a dome; plain brick blocks behind.
function campus(g) {
  const n = new THREE.Group(), wins = [], nx = -112;
  n.add(box(52, 15, 20, BRICK, nx, 0, -6), at(hipRoof(53, 21, 5, TILE), nx, 15.4, -6), box(52.6, 0.4, 20.6, STONE, nx, 15, -6), box(52.4, 0.4, 20.4, STONE, nx, 7.6, -6));
  n.add(box(8, 30, 8, BRICK, nx, 0, 6), box(9, 0.5, 9, STONE, nx, 30, 6), cyl(3.2, 3.3, 1.4, BRICK, nx, 30.5, 6, 12), at(paintedDome(3.4), nx, 31.9, 6));
  for (const y of [9, 18, 24]) n.add(box(8.3, 0.4, 8.3, STONE, nx, y, 6));
  faceWindows(52, 20, [[1.8, 4.2], [9.2, 4.2]], { x: nx, z: -6, faces: ['front'], pitch: 4.5, margin: 3.5, ww: 1.8, skip: [[-5, 5]], list: wins });
  for (const [x, z, w, dd, h] of [[-60, -78, 44, 18, 13], [30, -92, 60, 18, 16], [118, -30, 20, 54, 12]]) {
    n.add(box(w, h, dd, BRICK, x, 0, z), box(w + 0.6, 0.5, dd + 0.6, STONE, x, h, z), box(w + 0.3, 0.4, dd + 0.3, STONE, x, h / 2, z));
    faceWindows(w, dd, [[1.6, h / 2 - 3], [h / 2 + 1.4, h / 2 - 3]], { x, z, faces: ['front'], pitch: 4.5, margin: 2.6, ww: 1.7, list: wins });
  }
  g.add(mergeByMaterial(n), inst(unitBox(), wins, M.recess));
}

// The setting: the University's lawns and old trees, Wallajah Road to the south (+x), and to the
// east (+z) Kamarajar Salai, the promenade, the wide sand of the Marina and the Bay of Bengal.
export function addDetails(f, g) {
  architecture(f);
  const { L, D, PD, TW } = SH, hz = D / 2 + PD, SAND = surface(mat('#dcc9a2', 0.95), 'ground'), KERB = mat('#d6d2c8', 0.85), RZ = 84, WX = 88;
  g.add(mown(box(150, 0.16, 124, M.grass, -2, 0, 8)), box(420, 0.12, 250, M.bank, -30, 0, -55));
  // Kamarajar Salai and its pavements; Wallajah Road meeting it at the corner.
  g.add(box(600, 0.2, 22, M.asphalt, 0, 0, RZ), box(600, 0.22, 1.0, KERB, 0, 0, RZ), box(600, 0.24, 4, M.path, 0, 0, RZ - 13), box(600, 0.26, 12, M.path, 0, 0, RZ + 17));
  g.add(box(16, 0.2, 250, M.asphalt, WX, 0, -55), box(3, 0.24, 250, M.path, WX - 9.5, 0, -55));
  // The beach and the sea.
  g.add(box(600, 0.14, 240, SAND, 0, 0, RZ + 143), sheet(2400, 1500, M.sea, 0, -0.25, RZ + 250 + 750));
  // Paths: round the building, and out to the gates on both roads.
  g.add(box(L + 2 * TW + 14, 0.2, 5, M.path, 0, 0, hz + 5), box(L + 2 * TW + 14, 0.2, 5, M.path, 0, 0, -hz - 5), box(6, 0.2, RZ - 15 - hz - 5, M.path, 0, 0, (RZ - 15 + hz + 5) / 2));
  for (const s of [-1, 1]) g.add(box(5, 0.2, 2 * hz + 15, M.path, s * (L / 2 + TW + 4.5), 0, 0));
  g.add(box(WX - 9.5 - L / 2 - TW - 4, 0.2, 6, M.path, (WX - 9.5 + L / 2 + TW + 4) / 2, 0, 0));
  // The compound wall along both roads: brick piers and a low wall coped in stone.
  const wall = new THREE.Group(), FZ = RZ - 15.5;
  for (const [x0, x1] of [[-74, -4], [4, WX - 11.5]]) wall.add(box(x1 - x0, 1.3, 0.45, BRICK, (x0 + x1) / 2, 0, FZ), box(x1 - x0, 0.14, 0.6, STONE, (x0 + x1) / 2, 1.3, FZ));
  for (const [z0, z1] of [[-54, -4.5], [4.5, FZ]]) wall.add(box(0.45, 1.3, z1 - z0, BRICK, WX - 11.5, 0, (z0 + z1) / 2), box(0.6, 0.14, z1 - z0, STONE, WX - 11.5, 1.3, (z0 + z1) / 2));
  for (const [x, z] of [[-4, FZ], [4, FZ], [WX - 11.5, -4.5], [WX - 11.5, 4.5], [WX - 11.5, FZ]]) wall.add(box(1.1, 2.6, 1.1, BRICK, x, 0, z), box(1.4, 0.25, 1.4, STONE, x, 2.6, z), at(kalash(0.7, STONE), x, 2.85, z));
  // A statue on the lawn before the south end, towards Wallajah Road.
  wall.add(cyl(3.2, 3.2, 0.4, KERB, 62, 0, 30, 24), at(statue(5, M.bronze, 'robed', mat('#cfc8ba', 0.85)), 62, 0.4, 30).rotateY(Math.PI / 2));
  g.add(mergeByMaterial(wall));
  // Planting: rain trees (as banyans) and neem on the lawns, palms along the sea front.
  g.add(trees(scatter(12, [-74, 70, 22, 64], { seed: 7, gap: 13, avoid: [[-8, 80, 0, 80], [-40, 40, 0, 46]] }), { kind: 'banyan', seed: 7, h: 12 }));
  g.add(trees(scatter(22, [-76, 74, -52, -22], { seed: 12, gap: 10 }), { kind: 'neem', seed: 12, h: 10 }));
  g.add(trees([...along(13, [-250, RZ + 21], [250, RZ + 21]), ...along(5, [WX - 14, -50], [WX - 14, 60])], { kind: 'palm', seed: 5, h: 10, y: 0.2 }));
  g.add(trees(scatter(14, [-260, 260, RZ + 40, RZ + 80], { seed: 31, gap: 22 }), { kind: 'palm', seed: 31, h: 9 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 5 : 12, [s * 6, 22], [s * 6, 64])).map(([x, z]) => [x, z, 1.1]), { flowers: '#d0306f', seed: 8 }));
  g.add(lampPosts([...along(14, [-270, RZ - 12], [270, RZ - 12]), ...along(14, [-270, RZ + 12.5], [270, RZ + 12.5]), ...along(10, [-250, RZ + 22.5], [250, RZ + 22.5])], { h: 5.5, y: 0.2 }));
  g.add(benches(along(8, [-200, RZ + 20], [200, RZ + 20]), { y: 0.26 }));
  g.add(traffic([[RZ - 8, 1], [RZ - 4.5, 1], [RZ + 4.5, -1], [RZ + 8, -1]], -280, 280, { y: 0.2, gap: 22, seed: 4, buses: 0.15, taxis: 0.1 }));
  // Fishing boats drawn up on the sand.
  g.add(boats([[-150, RZ + 205, 0.3], [-132, RZ + 212, 0.1], [-60, RZ + 215, -0.2], [40, RZ + 208, 0.2], [58, RZ + 216, 0.5], [170, RZ + 210, -0.1]], { y: 0.3, size: 1.5 }));
  campus(g);
  // Chepauk and Triplicane behind the campus.
  g.add(cityAround([-170, 150, -110, RZ + 20], { rows: detail.low ? 1 : 2, gap: 10, depth: [12, 18], storeys: [2, 5], seed: 43, every: detail.low ? 2 : 1,
    paint: ['#e3d6bd', '#d9c2a0', '#c9b79a', '#e9e1d0', '#c6a98a', '#d2cdc2'], keep: [[-2000, 2000, RZ - 40, 3000], [WX - 14, WX + 12, -3000, 3000]] }));
}
