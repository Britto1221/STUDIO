import * as THREE from 'three';
import { M, mat, box, cyl, lathe, at, onFace, inst, unitBox, ribbed, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, railingRing, medallion, jharokha, railing } from '../parts/components.js';
import { GLASS } from '../parts/colonial.js';
import { statue } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { HC, BRICK, STONE, GRAN, CREAM, courtDome, turret } from '../monuments/madras-high-court.js';

// The old Madras lighthouse (begun 1838, lit 1 January 1844, dark from 1894): a fluted Doric
// column of Pallavaram granite on a square pedestal, the shaft 84 ft high and tapering from 16 ft
// to 11 ft across, with a railed gallery and a lantern on its capital; 125 ft (38 m) in all.
function oldLighthouse() {
  const g = new THREE.Group(), sh = 25.6, y0 = 5.6, top = y0 + sh + 1.5;
  g.add(box(9.4, 0.6, 9.4, GRAN), box(8.2, 0.6, 8.2, GRAN, 0, 0.6, 0), box(6.6, 3.8, 6.6, GRAN, 0, 1.2, 0), box(7.2, 0.6, 7.2, GRAN, 0, 5.0, 0));
  g.add(box(1.2, 2.3, 0.08, M.recess, 0, 1.3, 3.31), ribbed(cyl(1.68, 2.44, sh, GRAN, 0, y0, 0, 80), 20, 0.04));
  g.add(cyl(2.6, 1.75, 0.9, GRAN, 0, y0 + sh, 0, 32), box(5.4, 0.6, 5.4, GRAN, 0, y0 + sh + 0.9, 0), at(railingRing(2.5, 1.0, M.stoneDark, M.stoneDark), 0, top, 0));
  g.add(cyl(1.5, 1.6, 0.9, GRAN, 0, top, 0, 16), cyl(1.35, 1.35, 2.6, GLASS, 0, top + 0.9, 0, 12), cyl(1.5, 1.5, 0.2, GRAN, 0, top + 3.5, 0, 16));
  g.add(at(lathe([[1.55, 0], [1.2, 0.6], [0.5, 1.1], [0.2, 1.25], [0.2, 1.6], [0, 1.9]], mat('#6f7775', 0.6, 0.3), 16), 0, top + 3.7, 0));
  return mergeByMaterial(g);
}

// Finer architecture, from photographs: a domed balcony (jharokha) over the entrance arch of the
// main tower and on each face of its eight-sided stage's foot, roundels in the spandrels of the
// great arch, and the national flag before the tower. Dimensions follow HC.
function architecture(f) {
  const d = new THREE.Group(), { D, T, TW, TZ, S1 } = HC, tz = D / 2 + TZ - TW / 2, fz = tz + TW / 2;
  d.add(at(jharokha(3.4, 3.6, STONE, { roof: 'dome', roofM: CREAM }), 0, T + 0.2, fz + 0.2));
  for (const s of [-1, 1]) {
    d.add(at(medallion(0.75, STONE), s * 3.6, 9.6, fz + 0.06));
    if (!detail.low) d.add(onFace(at(jharokha(2.6, 3.0, STONE, { roof: 'dome', roofM: CREAM }), 0, T + 0.4, 0), s * Math.PI / 2, TW / 2 + 0.2).translateX(-s * tz));
  }
  f.add(mergeByMaterial(d));
  f.add(at(oldLighthouse(), 94, 0, 34), at(tricolour(16, 4.5), -24, 0, fz + 14));
}

// The Law College (Henry Irwin, 1899) in the west of the compound: red brick again, two domed
// towers on its front.
function lawCollege(g) {
  const n = new THREE.Group(), x = -142, z = 12, wins = [];
  n.add(box(30, 13, 56, BRICK, x, 0, z), box(30.8, 0.4, 56.8, STONE, x, 13, z), box(30.5, 0.4, 56.5, STONE, x, 6.5, z), box(29, 1.0, 55, BRICK, x, 13.4, z));
  for (const s of [-1, 1]) n.add(box(8, 20, 8, BRICK, x + 12, 0, z + s * 18), box(8.8, 0.4, 8.8, STONE, x + 12, 20, z + s * 18), cyl(3.0, 3.1, 1.6, BRICK, x + 12, 20.4, z + s * 18, 8), at(courtDome(3.0), x + 12, 22, z + s * 18));
  for (let k = 0; k < 11; k++) for (const y of [1.5, 8]) wins.push([x + 15.03, y, z - 25 + k * 5, 0.08, 3.8, 1.8]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) n.add(at(turret(18, 0.8), x + sx * 15, 0, z + sz * 28));
  g.add(mergeByMaterial(n), inst(unitBox(), wins, M.recess));
}

// The setting: the leafy compound with its drives and the statue of Manu Needhi Cholan before
// the tower; N. S. C. Bose Road along the south (+z) and Rajaji Salai along the east (+x), with
// the compound wall the Emden's shells struck in 1914; George Town's close-built streets beyond.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, WX, WW, WL, TZ } = HC, hz = D / 2, KERB = mat('#d6d2c8', 0.85), IRON = mat('#2b2e2c', 0.6, 0.5), RZ = 112, RX = 152;
  g.add(box(760, 0.12, 640, M.bank, -20, 0, -20), mown(box(RX + 178, 0.16, RZ - 14 + 96, M.grass, (RX - 14 - 192) / 2, 0, (RZ - 14 - 96) / 2)));
  g.add(box(760, 0.2, 20, M.asphalt, -20, 0, RZ), box(760, 0.22, 0.8, KERB, -20, 0, RZ), box(760, 0.24, 4, M.path, -20, 0, RZ - 12), box(760, 0.24, 4, M.path, -20, 0, RZ + 12));
  g.add(box(20, 0.2, 640, M.asphalt, RX, 0, -20), box(4, 0.24, 640, M.path, RX - 12, 0, -20), box(4, 0.24, 640, M.path, RX + 12, 0, -20));
  // The forecourt before the tower, the drive along the front and round the wings, the gates.
  g.add(box(64, 0.2, 30, M.path, 0, 0, hz + TZ + 17), box(W + 44, 0.2, 8, M.path, 0, 0, hz + TZ + 6), box(10, 0.2, RZ - 14 - hz - TZ - 30, M.path, 0, 0, (RZ - 14 + hz + TZ + 32) / 2));
  for (const s of [-1, 1]) g.add(box(8, 0.2, WL + D + 40, M.path, s * (W / 2 + 18), 0, -WL / 2));
  g.add(box(W + 44, 0.2, 8, M.path, 0, 0, -hz - WL - 12), box(RX - 14 - W / 2 - 22, 0.2, 8, M.path, (RX - 14 + W / 2 + 22) / 2, 0, hz + TZ + 6));
  // The compound wall: brick piers and iron railings on a dwarf wall, open at the gates.
  const wall = new THREE.Group(), FZ = RZ - 14.5, FX = RX - 14.5;
  for (const [x0, x1] of [[-190, -7], [7, FX]]) wall.add(box(x1 - x0, 0.9, 0.5, BRICK, (x0 + x1) / 2, 0, FZ), box(x1 - x0, 0.12, 0.62, STONE, (x0 + x1) / 2, 0.9, FZ), at(railing(x1 - x0, 1.5, 0.1, IRON, 3.4), (x0 + x1) / 2, 1.0, FZ));
  for (const [z0, z1] of [[-150, hz + TZ + 1], [hz + TZ + 11, FZ]]) wall.add(box(0.5, 2.4, z1 - z0, BRICK, FX, 0, (z0 + z1) / 2), box(0.62, 0.14, z1 - z0, STONE, FX, 2.4, (z0 + z1) / 2));
  for (const [x, z] of [[-7, FZ], [7, FZ], [FX, hz + TZ + 1], [FX, hz + TZ + 11], [FX, FZ]]) wall.add(box(1.4, 3.6, 1.4, BRICK, x, 0, z), box(1.8, 0.3, 1.8, STONE, x, 3.6, z), at(courtDome(0.8), x, 3.9, z));
  // The statue of Manu Needhi Cholan on its pedestal in a round bed.
  wall.add(cyl(4.4, 4.4, 0.4, KERB, 0, 0, hz + TZ + 24, 28), at(statue(5.6, M.bronze, 'standing', GRAN), 0, 0.4, hz + TZ + 24));
  g.add(mergeByMaterial(wall));
  // Old rain trees (as banyans), neem and tamarind all through the compound, clear of the ranges,
  // the forecourt and the view of the tower; ashoka by the walk from the gate.
  const built = [[-W / 2 - 6, W / 2 + 6, -hz - 6, hz + TZ + 34], ...[-WX, 0, WX].map((x) => [x - WW / 2 - 6, x + WW / 2 + 6, -hz - WL - 8, 0]), [-12, 70, 0, RZ], [80, 108, 20, 48], [-162, -122, -22, 46]];
  g.add(trees(scatter(26, [-188, FX - 6, 30, FZ - 6], { seed: 11, gap: 15, avoid: built }), { kind: 'banyan', seed: 11, h: 13 }));
  g.add(trees(scatter(detail.low ? 24 : 40, [-188, FX - 6, -150, -hz - 4], { seed: 19, gap: 11, avoid: built }), { kind: 'neem', seed: 19, h: 10 }));
  g.add(trees(scatter(14, [W / 2 + 8, FX - 6, -80, 24], { seed: 23, gap: 12, avoid: built }), { kind: 'tamarind', seed: 23, h: 11 }));
  g.add(trees([-1, 1].flatMap((s) => along(5, [s * 8, hz + TZ + 42], [s * 8, FZ - 6])), { kind: 'ashoka', seed: 3 }));
  g.add(shrubs([...along(detail.low ? 10 : 24, [-70, hz + TZ + 11.5], [-36, hz + TZ + 11.5]), ...along(detail.low ? 10 : 24, [36, hz + TZ + 11.5], [70, hz + TZ + 11.5])].map(([x, z]) => [x, z, 1.1]), { flowers: '#d8442f', seed: 6 }));
  g.add(lampPosts([...along(18, [-380, RZ - 11], [340, RZ - 11]).filter(([x]) => Math.abs(x - RX) > 14), ...along(18, [-380, RZ + 11], [340, RZ + 11]).filter(([x]) => Math.abs(x - RX) > 14), ...along(12, [RX - 11, -320], [RX - 11, 90]), ...[-1, 1].flatMap((s) => along(4, [s * 34, hz + TZ + 31], [s * 34, hz + TZ + 3]))], { h: 5.5, y: 0.2 }));
  g.add(benches([[-20, hz + TZ + 34], [20, hz + TZ + 34]]));
  g.add(traffic([[RZ - 7, 1], [RZ - 3.5, 1], [RZ + 3.5, -1], [RZ + 7, -1]], -390, RX - 14, { y: 0.2, gap: 18, seed: 7, buses: 0.22, taxis: 0.1, trucks: 0.05 }));
  lawCollege(g);
  // George Town: Parry's Corner across the road, the streets north and west, the port side east.
  g.add(cityAround([-196, RX + 12, -156, RZ + 12], { rows: detail.low ? 1 : 2, gap: 8, width: [10, 18], depth: [12, 18], storeys: [2, 6], seed: 53, every: detail.low ? 2 : 1,
    paint: ['#e3d6bd', '#d9c2a0', '#c9b79a', '#e9e1d0', '#c6a98a', '#d2cdc2', '#b98a6a'], keep: [[-2000, 2000, RZ - 14, RZ + 14], [RX - 14, RX + 14, -2000, 2000]] }));
}
