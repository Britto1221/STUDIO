import * as THREE from 'three';
import { M, mat, box, at, tricolour, mown, sheet, inst, unitBox, surface } from '../helpers.js';
import { mergeByMaterial, medallion, railing } from '../parts/components.js';
import { balustrade } from '../parts/colonial.js';
import { statue, urn } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { WB, RED, WHITE } from '../monuments/writers-building.js';

// Writers' Building, finer detail. From photographs: a balustrade runs along the parapet between
// the pavilions, with urns on its piers; Minerva stands over the apex of the middle pediment, the
// tympanum under her carrying a roundel; each of the four other pavilions has on its attic one of
// William Woodington's groups of 1883, a deity of the Greeks between a European and an Indian
// practitioner (Zeus for Justice, Hermes for Commerce, Athena for Science, Demeter for
// Agriculture). Dimensions follow js/monuments/writers-building.js (WB).
const STONE = mat('#dcd7ca', 0.8), IRON = surface(mat('#2b2e2c', 0.6, 0.5), 'none');

function architecture(f) {
  const d = new THREE.Group(), { W, D, FZ, T, CW, CP, PW, PP, PX } = WB;
  // The balustrade and its urns, along each stretch of the front and round the two ends.
  const edges = [CW / 2, PX[0] - PW / 2, PX[0] + PW / 2, PX[1] - PW / 2];
  for (const s of [-1, 1]) for (const k of [0, 2]) {
    const len = edges[k + 1] - edges[k], cx = s * (edges[k] + edges[k + 1]) / 2;
    d.add(detail.low ? box(len, 1.1, 0.2, WHITE, cx, T, FZ - 0.15) : at(balustrade(len - 0.8, 1.1, WHITE), cx, T, FZ - 0.12));
    for (const x of [-len / 2 + 0.4, 0, len / 2 - 0.4]) d.add(box(0.8, 1.2, 0.6, WHITE, cx + x, T, FZ - 0.12), at(urn(1.1, WHITE), cx + x, T + 1.2, FZ - 0.12));
  }
  // Minerva over the pediment, urns at its ends, and the roundel in the tympanum.
  const ay = T + 5.1, az = FZ + CP - 1.1;
  d.add(box(1.5, 0.9, 1.5, WHITE, 0, ay - 0.3, az), at(statue(4.2, STONE, 'robed'), 0, ay + 0.6, az));
  for (const s of [-1, 1]) d.add(box(1.1, 0.9, 1.1, WHITE, s * (CW / 2 + 0.1), T + 0.5, az + 0.4), at(urn(1.5, WHITE), s * (CW / 2 + 0.1), T + 1.4, az + 0.4));
  d.add(at(medallion(1.25, WHITE), 0, T + 2.2, FZ + CP + 0.3));
  // The four groups: a tall figure between two seated ones, on the attic of each pavilion.
  for (const s of [-1, 1]) for (const x of PX) {
    const z = FZ + PP / 2 - 0.2, y = T + 3.85;
    d.add(at(statue(3.6, STONE, 'robed'), s * x, y, z));
    for (const e of [-1, 1]) d.add(at(statue(2.5, STONE, detail.low ? 'robed' : 'seated'), s * x + e * 1.9, y, z + 0.1));
    for (const e of [-1, 1]) d.add(at(urn(1.2, WHITE), s * x + e * (PW / 2 - 0.5), T + 2.5, FZ + PP - 0.1));
  }
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(9, 4.2), 0, T + 2.7, FZ - 2));
}

// The setting: B.B.D. Bagh (Dalhousie Square). The road and its tram tracks run before the front;
// across it lies Lal Dighi, the old tank of the square, inside its railing and a belt of trees;
// the office blocks of the business quarter stand on the other sides.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, FZ, BACK } = WB, low = detail.low, KERB = mat('#d6d2c8', 0.85), back = -D / 2 - BACK;
  g.add(box(560, 0.15, 520, M.path, 0, 0, 40));
  g.add(box(560, 0.2, 22, M.asphalt, 0, 0, FZ + 21), box(18, 0.2, 520, M.asphalt, 118, 0, 40), box(18, 0.2, 520, M.asphalt, -118, 0, 40), box(560, 0.2, 18, M.asphalt, 0, 0, 196), box(560, 0.2, 12, M.asphalt, 0, 0, back - 12));
  // Tram tracks down the middle of the road.
  const rails = [];
  for (const z of [FZ + 18.2, FZ + 19.6, FZ + 22.4, FZ + 23.8]) rails.push([0, 0.2, z, 560, 0.03, 0.09]);
  g.add(inst(unitBox(), rails, IRON));
  g.add(traffic([[FZ + 14, 1], [FZ + 28, -1]], -270, 270, { y: 0.2, gap: low ? 40 : 20, seed: 5, taxis: 0.55, buses: 0.2, trucks: 0 }));
  // Lal Dighi: the tank in its stone edge, lawns round it, and the railing of the square.
  const z0 = FZ + 36, z1 = 184, zm = (z0 + z1) / 2, tank = new THREE.Group();
  g.add(mown(box(202, 0.2, z1 - z0, M.grass, 0, 0, zm)));
  tank.add(box(150, 0.5, z1 - z0 - 34, KERB, 0, 0, zm + 2));
  for (const [x, z, w, d] of [[0, z0, 202, 0.5], [0, z1, 202, 0.5], [-101, zm, 0.5, z1 - z0], [101, zm, 0.5, z1 - z0]]) tank.add(box(w, 0.5, d, KERB, x, 0, z));
  tank.add(at(railing(200, 1.7, 0.12, IRON, 3.2), 0, 0.5, z0), at(railing(200, 1.7, 0.12, IRON, 3.2), 0, 0.5, z1));
  g.add(mergeByMaterial(tank), sheet(146, z1 - z0 - 38, M.water, 0, 0.56, zm + 2));
  g.add(trees([...along(11, [-94, z0 + 7], [94, z0 + 7]), ...along(11, [-94, z1 - 7], [94, z1 - 7]), ...along(6, [-92, z0 + 26], [-92, z1 - 26]), ...along(6, [92, z0 + 26], [92, z1 - 26])], { kind: 'banyan', seed: 8, h: 10 }));
  g.add(trees(along(8, [-84, z0 + 14], [84, z0 + 14]), { kind: 'palm', seed: 3 }));
  g.add(shrubs(along(low ? 14 : 30, [-96, z0 + 3], [96, z0 + 3]).map(([x, z]) => [x, z, 1.1]), { flowers: '#e0a020', seed: 6 }));
  g.add(lampPosts([...along(14, [-260, FZ + 8.5], [260, FZ + 8.5]), ...along(9, [-100, z0 - 2], [100, z0 - 2])], { h: 5.5 }));
  g.add(trees(scatter(8, [-70, 70, -D / 2 - BACK + 20, -D / 2 - 4], { seed: 15, gap: 9, avoid: [-66, -33, 0, 33, 66].map((x) => [x - 10, x + 10, -200, 0]) }), { kind: 'neem', seed: 15, h: 8 }));
  // The business quarter round the square.
  g.add(cityAround([-128, 128, back - 18, 206], { rows: low ? 1 : 2, gap: 4, depth: [16, 22], width: [14, 26], storeys: [4, 7], seed: 44, every: low ? 2 : 1, tanks: 0.3,
    paint: ['#d9c7a8', '#c98f6a', '#e4d8c2', '#b9a27e', '#a9543f', '#c7c0b0', '#e9e4d8'] }));
}
