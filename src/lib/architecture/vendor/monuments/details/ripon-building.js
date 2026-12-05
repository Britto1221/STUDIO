import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, FACES, inst, unitBox, tricolour, mown, hipRoof, surface } from '../helpers.js';
import { mergeByMaterial, clockFace, medallion, railing } from '../parts/components.js';
import { GLASS, faceWindows } from '../parts/colonial.js';
import { urn, statue } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, fountains, benches, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { RB, WH, TR } from '../monuments/ripon-building.js';

// The Ripon Building, finer detail. From photographs: the four dials of the Westminster chiming
// clock (Oakes & Co., 1913; 2.5 m across) in the tower's clock stage; urns on the piers of the
// parapet and the pediment's ends, a roundel in its tympanum; the national flag on the dome.
// Dimensions follow js/monuments/ripon-building.js (RB); heights here are above the plinth.
function architecture(f) {
  const d = new THREE.Group(), { W, D, T, PW, CW, CZ, TW, TZ, TOP, P } = RB, hx = W / 2, hz = D / 2, tz = hz - TZ + TW / 2;
  const faces = at(new THREE.Group(), 0, 0, tz);
  for (const a of FACES) faces.add(onFace(at(clockFace(1.4, 10, 10), 0, 28.45, 0), a, (TW - 1) / 2 + 0.12));
  f.add(faces);
  // Urns along the parapet (every third pier; the front only on phones) and on the pediment.
  const fx0 = CW / 2, fx1 = hx - PW + 1, row = (len, a, dist, lat = 0) => {
    const n = Math.round(len / 3.7), p = len / n;
    for (let k = 0; k <= n; k += 3) d.add(onFace(at(urn(1.0, WH), -len / 2 + k * p + (k === 0 ? 0.3 : k === n ? -0.3 : 0), T + 1.48, -0.5), a, dist, lat));
  };
  for (const s of [-1, 1]) { row(fx1 - fx0, 0, hz, s * (fx0 + fx1) / 2); if (!detail.low) row(D - 2 * PW + 2, s * Math.PI / 2, hx); }
  if (!detail.low) row(2 * fx1, Math.PI, hz);
  for (const x of [-CW / 2 - 0.1, 0, CW / 2 + 0.1]) d.add(at(urn(1.3, WH), x, x ? T + 1.5 : T + 4.7, hz + CZ - 0.6));
  d.add(at(medallion(1.0, TR), 0, T + 2.3, hz + CZ - 0.42));
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(4.2, 2.4), 0, TOP - P - 0.25, tz));
}

// The neighbours: the Corporation's annexe of 2015 behind (a plain white block), and to the east
// Chisholm's Victoria Public Hall (1887) in red brick, with its square tower under a pyramid of tiles.
function neighbours(g) {
  const n = new THREE.Group(), BRICK = surface(mat('#a8452f', 0.85), 'brick'), STONE = mat('#e6dcc8', 0.85), TILE = mat('#8b4b39', 0.8), wins = [];
  n.add(box(78, 21, 20, WH, 0, 0, -56), box(79, 0.5, 21, TR, 0, 21, -56));
  for (let k = 0; k < 5; k++) n.add(box(72, 1.7, 0.1, GLASS, 0, 2 + k * 3.9, -45.94));
  const vx = 96, vz = -6;
  n.add(box(26, 15, 48, BRICK, vx, 0, vz), at(hipRoof(27, 49, 7, TILE), vx, 15.3, vz), box(26.6, 0.4, 48.6, STONE, vx, 15, vz), box(26.4, 0.5, 48.4, STONE, vx, 7.4, vz));
  n.add(box(8, 30, 8, BRICK, vx - 9, 0, vz + 24), box(8.8, 0.5, 8.8, STONE, vx - 9, 30, vz + 24), at(hipRoof(8.4, 8.4, 9, TILE), vx - 9, 30.5, vz + 24), box(8.3, 0.5, 8.3, STONE, vx - 9, 22, vz + 24));
  faceWindows(26, 48, [[1.6, 4.4], [9, 4.4]], { x: vx, z: vz, faces: ['left', 'right'], pitch: 5, margin: 4, ww: 2.2, list: wins });
  for (let k = 0; k < 4; k++) for (const y of [1.6, 9]) wins.push([vx - 1 + k * 4.4, y, vz + 24.03, 2.2, 4.4, 0.08]);
  g.add(mergeByMaterial(n), inst(unitBox(), wins, M.recess));
}

// The setting: the lawn before the south front with its drive, beds and fountain, the statue on
// the axis, the railing along Periyar E.V.R. Salai (Poonamallee High Road), the road itself and
// Park Town round it.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, CZ } = RB, hz = D / 2, IRON = mat('#2b2e2c', 0.6, 0.5), KERB = mat('#d6d2c8', 0.85), RZ = 88;
  g.add(box(640, 0.12, 560, M.bank, 0, 0, 0), mown(box(170, 0.16, 54, M.grass, 0, 0, 46)), box(190, 0.15, 60, M.grass, 0, 0, -14));
  g.add(box(640, 0.2, 24, M.asphalt, 0, 0, RZ), box(640, 0.22, 1.2, KERB, 0, 0, RZ), box(640, 0.24, 5, M.path, 0, 0, RZ - 14.5), box(640, 0.24, 5, M.path, 0, 0, RZ + 14.5));
  // The drive: in at one gate, past the porch and out at the other, and the walk on the axis.
  g.add(box(W + 36, 0.2, 9, M.path, 0, 0, hz + CZ + 6.5), box(7, 0.2, 46, M.path, 0, 0, 51));
  for (const s of [-1, 1]) g.add(box(8, 0.2, 54, M.path, s * (W / 2 + 14), 0, 46), box(8, 0.2, D + 40, M.path, s * (W / 2 + 14), 0, -8));
  // The railing on its dwarf wall, with white gate piers.
  const fence = new THREE.Group(), FZ = 72.5;
  for (const [x0, x1] of [[-84, -61], [-52, -4.5], [4.5, 52], [61, 84]]) fence.add(at(railing(x1 - x0, 1.9, 0.1, IRON, 3), (x0 + x1) / 2, 0.6, FZ), box(x1 - x0, 0.6, 0.5, WH, (x0 + x1) / 2, 0, FZ));
  for (const x of [-61, -52, -4.5, 4.5, 52, 61]) fence.add(box(1.3, 3.4, 1.3, WH, x, 0, FZ), box(1.7, 0.3, 1.7, TR, x, 3.4, FZ), at(urn(0.9, WH), x, 3.7, FZ));
  g.add(mergeByMaterial(fence));
  // A round basin with jets either side of the walk, flower beds, and the statue on the axis.
  const jets = [], beds = new THREE.Group();
  for (const s of [-1, 1]) {
    beds.add(cyl(7, 7, 0.5, KERB, s * 30, 0, 47, 32), cyl(6.5, 6.5, 0.56, M.water, s * 30, 0, 47, 32));
    jets.push([s * 30, 47], [s * 33, 47], [s * 27, 47], [s * 30, 50], [s * 30, 44]);
  }
  beds.add(cyl(4.2, 4.2, 0.4, KERB, 0, 0, 40, 28), at(statue(5.2, M.bronze, 'standing', mat('#cfc8ba', 0.85)), 0, 0.4, 40));
  g.add(mergeByMaterial(beds), fountains(jets, { y: 0.56, h: 2.8 }));
  g.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 5 : 11, [s * 8, 30], [s * 8, 68]), ...along(detail.low ? 6 : 14, [s * 14, 68], [s * 50, 68]), ...along(detail.low ? 4 : 9, [s * 14, 31], [s * 48, 31])]).map(([x, z]) => [x, z, 1.1]), { flowers: '#d8442f', seed: 6 }));
  g.add(shrubs(along(detail.low ? 18 : 40, [-82, 70.6], [82, 70.6]).filter(([x]) => Math.abs(x) > 6 && Math.abs(Math.abs(x) - 56.5) > 6).map(([x, z]) => [x, z, 1.3]), { seed: 12 }));
  // Palms beside the walk and at the lawn's corners, rain trees (as banyans) and neem round the lawn.
  g.add(trees([-1, 1].flatMap((s) => [...along(4, [s * 5.5, 46], [s * 5.5, 67]), [s * 58, 27], [s * 64, 66]]), { kind: 'palm', seed: 4, h: 10 }));
  g.add(trees([-1, 1].flatMap((s) => [[s * 66, 36], [s * 74, 60], [s * 78, 22]]), { kind: 'banyan', seed: 9, h: 12 }));
  g.add(trees(scatter(18, [-92, 92, -40, 12], { seed: 15, gap: 11, avoid: [[-52, 52, -30, 30]] }), { kind: 'neem', seed: 15, h: 10 }));
  g.add(trees(along(14, [-300, RZ + 15.5], [300, RZ + 15.5]), { kind: 'tamarind', seed: 21, h: 10, y: 0.2 }));
  g.add(lampPosts([...along(16, [-300, RZ - 13], [300, RZ - 13]), ...along(16, [-300, RZ + 13], [300, RZ + 13]), ...[-1, 1].flatMap((s) => along(4, [s * 12, hz + CZ + 12.5], [s * 48, hz + CZ + 12.5]))], { h: 5.5, y: 0.2 }));
  g.add(benches([-1, 1].flatMap((s) => [[s * 20, 56], [s * 40, 56]])));
  g.add(traffic([[RZ - 9, 1], [RZ - 5.5, 1], [RZ - 2, 1], [RZ + 2, -1], [RZ + 5.5, -1], [RZ + 9, -1]], -310, 310, { y: 0.2, gap: 20, seed: 5, buses: 0.2, trucks: 0.04, taxis: 0.1 }));
  neighbours(g);
  // Park Town: offices and houses behind the compound and across the road.
  g.add(cityAround([-96, 124, -80, RZ + 18], { rows: detail.low ? 1 : 2, gap: 8, depth: [12, 18], storeys: [2, 6], seed: 37, every: detail.low ? 2 : 1,
    paint: ['#e3d6bd', '#d9c2a0', '#c9b79a', '#e9e1d0', '#c6a98a', '#d2cdc2'], keep: [[-2000, 2000, RZ - 18, RZ + 18]] }));
}
