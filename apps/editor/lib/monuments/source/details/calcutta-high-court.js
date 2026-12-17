import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, unitCyl, unitSpire, tricolour, mown, sheet, surface } from '../helpers.js';
import { mergeByMaterial, railing } from '../parts/components.js';
import { steps } from '../parts/doorways.js';
import { gothicPinnacle } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { HC, RED, CREAM, SLATE, bays } from '../monuments/calcutta-high-court.js';

// The Calcutta High Court, finer detail. From photographs: each pier of the cloister is faced by a
// short stone column with a carved capital (no two alike) from which the arch springs; slim
// buttresses run up between the bays of the two floors above and end in pinnacles over the
// parapet; small lucarnes stand in rows on the steep roofs, which carry iron cresting along their
// ridges and round the flat tops of the pavilion roofs. Dimensions follow
// js/monuments/calcutta-high-court.js (HC).
const IRON = surface(mat('#2c2d30', 0.6, 0.5), 'none');

function architecture(f) {
  const d = new THREE.Group(), { W, D, FZ, R, G, T, PW, PO, TW, TZ, TH, RH } = HC, hx = W / 2, hz = D / 2;
  const px = hx - PW / 2 + PO, pz = hz - PW / 2 + PO, e = px - PW / 2, t = TW / 2 - 0.4;
  const shafts = [], blocks = [], strips = [], lucarnes = [], caps = [];
  // Columns, buttresses and pinnacles along one stretch of wall (angle and dist as onFace).
  const dress = (len, a, dist, lat, fine) => {
    const b = bays(len), c = Math.cos(a), s = Math.sin(a), P = (x, z) => [s * (dist + z) + c * (lat + x), c * (dist + z) - s * (lat + x)];
    for (let k = 0; k <= b.n; k++) {
      const x = -len / 2 + k * b.p, [cx, cz] = P(x, 0.2), [bx, bz] = P(x, 0.14);
      shafts.push([cx, 0.5, cz, 0.5, 2.6, 0.5]);
      blocks.push([cx, 0, cz, 0.8, 0.5, 0.8, a], [cx, 3.1, cz, 0.85, 0.5, 0.85, a]);
      strips.push([bx, G + 0.25, bz, 0.4, T - G - 0.75, 0.28, a]);
      if (fine && k % 2 === 0) d.add(onFace(at(gothicPinnacle(2.6, CREAM), x, T + 0.45, 0.1), a, dist, lat));
    }
  };
  for (const s of [-1, 1]) { dress(e - t, 0, FZ, s * (e + t) / 2, true); dress(2 * (pz - PW / 2), s * Math.PI / 2, hx, 0, !detail.low); }
  if (!detail.low) dress(2 * e, Math.PI, hz, 0, true);
  // Lucarnes on the outer slopes of the roofs, and iron cresting along the ridges.
  const up = 3.0, inn = (up / RH) * (R - 0.5) / 2 - 0.25, ly = T + 0.45 + up - 1.3;
  for (let x = -e + 5; x < e; x += 9.4) for (const s of [-1, 1]) if (s < 0 || Math.abs(x) > TW / 2 + 2) lucarnes.push([x, ly, s * (hz - 0.25 - inn), 1.3, 1.5, 1.6]);
  for (let z = -pz + PW / 2 + 5; z < pz - PW / 2; z += 9.4) for (const s of [-1, 1]) lucarnes.push([s * (hx - 0.25 - inn), ly, z, 1.6, 1.5, 1.3]);
  for (const l of lucarnes) caps.push([l[0], l[1] + 1.5, l[2], 2.0, 1.3, 2.0]);
  const ry = T + 0.45 + RH;
  for (const s of [-1, 1]) d.add(box(2 * e, 0.5, 0.08, IRON, 0, ry - 0.1, s * (hz - R / 2)), box(0.08, 0.5, 2 * (pz - PW / 2), IRON, s * (hx - R / 2), ry - 0.1, 0));
  // The cresting and corner finials of the pavilion roofs and of the tower's, and its flagstaff.
  const crest = (w, x, y, z) => {
    for (const s of [-1, 1]) d.add(box(w, 0.7, 0.08, IRON, x, y, z + s * w / 2), box(0.08, 0.7, w, IRON, x + s * w / 2, y, z));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) d.add(cyl(0, 0.16, 1.8, IRON, x + sx * w / 2, y, z + sz * w / 2, 6));
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) crest(5.6, sx * px, HC.PH + 9.75, sz * pz);
  crest(4.5, 0, TH + 11.45, TZ);
  // The steps up into the carriage porch under the tower, and lamps on piers either side of them.
  d.add(at(steps(9, 0.6, 3, CREAM, 0.4), 0, 0, TZ + TW / 2));
  for (const s of [-1, 1]) d.add(box(1.1, 1.6, 1.1, CREAM, s * 5.4, 0, TZ + TW / 2 + 0.9), cyl(0.08, 0.1, 1.6, IRON, s * 5.4, 1.6, TZ + TW / 2 + 0.9, 8), box(0.4, 0.5, 0.4, IRON, s * 5.4, 3.2, TZ + TW / 2 + 0.9));
  f.add(mergeByMaterial(d));
  f.add(inst(unitCyl(10), shafts, CREAM), inst(unitBox(), blocks, CREAM), inst(unitBox(), strips, CREAM), inst(unitBox(), lucarnes, RED), inst(unitSpire(), caps, SLATE));
  f.add(at(tricolour(7, 3.2), 0, TH + 11.4, TZ));
}

// The setting: the strip of lawn and the iron railing before the south front, Esplanade Row West
// with its taxis, the garden in the court, the trees of the Maidan's edge to the south, the old
// office streets of Dalhousie to the north and east, and the Hooghly beyond the Strand to the west.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, R } = HC, hx = W / 2, hz = D / 2, low = detail.low;
  g.add(box(640, 0.15, 560, M.path, 20, 0, 10));
  g.add(mown(box(W + 30, 0.2, 16, M.grass, 0, 0, hz + 15)), mown(box(W - 2 * R - 14, 0.2, D - 2 * R - 14, M.grass, 0, 0, 0)));
  g.add(box(640, 0.2, 16, M.asphalt, 20, 0, hz + 36), box(16, 0.2, 560, M.asphalt, hx + 26, 0, 10), box(16, 0.2, 560, M.asphalt, -hx - 26, 0, 10), box(640, 0.2, 12, M.asphalt, 20, 0, -hz - 22));
  g.add(box(640, 0.22, 0.3, mat('#e8e6df', 0.8), 20, 0, hz + 36));
  // The railing along the road, open before the tower.
  const fence = new THREE.Group();
  for (const s of [-1, 1]) fence.add(at(railing(hx + 8, 1.9, 0.12, IRON, 3), s * (hx + 20) / 2, 0.5, hz + 24.5), box(hx + 8, 0.5, 0.5, CREAM, s * (hx + 20) / 2, 0, hz + 24.5), box(1.3, 3.2, 1.3, RED, s * 6, 0, hz + 24.5), box(1.6, 0.3, 1.6, CREAM, s * 6, 3.2, hz + 24.5));
  g.add(mergeByMaterial(fence));
  g.add(box(10, 0.22, 20, M.path, 0, 0, hz + 15));
  g.add(traffic([[hz + 32, 1], [hz + 40, -1]], -280, 320, { y: 0.2, gap: low ? 40 : 22, seed: 7, taxis: 0.5, buses: 0.15, trucks: 0 }));
  // Trees: palms and shrubs on the lawn and in the court, rain trees along the road and to the south.
  g.add(trees([-1, 1].flatMap((s) => along(6, [s * 14, hz + 17], [s * (hx + 4), hz + 17])), { kind: 'palm', seed: 4 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(low ? 8 : 16, [s * 9, hz + 21.5], [s * (hx + 8), hz + 21.5])).map(([x, z]) => [x, z, 1.1]), { flowers: '#d8442f', seed: 6 }));
  g.add(trees(scatter(10, [-hx + R + 12, hx - R - 12, -hz + R + 12, hz - R - 12], { seed: 9, gap: 10 }), { kind: 'mango', seed: 9, h: 9 }));
  g.add(trees([...along(12, [-250, hz + 47], [300, hz + 47]), ...along(8, [hx + 36, -hz], [hx + 36, hz + 20])], { kind: 'banyan', seed: 12, h: 11 }));
  g.add(trees(scatter(low ? 26 : 44, [-260, 320, hz + 54, hz + 200], { seed: 21, gap: 13 }), { kind: 'neem', seed: 21 }));
  g.add(lampPosts([...along(12, [-250, hz + 27], [300, hz + 27]), ...along(12, [-250, hz + 45], [300, hz + 45])], { h: 5.5 }));
  // The city to the north and east, and the river to the west.
  g.add(cityAround([-hx - 36, hx + 36, -hz - 30, hz + 26], { rows: low ? 1 : 2, gap: 6, depth: [14, 20], width: [12, 22], storeys: [3, 6], seed: 33, every: low ? 2 : 1, tanks: 0.3,
    paint: ['#d9c7a8', '#c98f6a', '#e4d8c2', '#b9a27e', '#a9543f', '#c7c0b0'], keep: [[-2000, 2000, hz + 20, 2000], [-2000, -hx - 150, -2000, 2000]] }));
  g.add(box(900, 0.5, 6, CREAM, -hx - 240, 0, 10).rotateY(Math.PI / 2), sheet(700, 1400, M.river, -hx - 595, 0.1, 10));
}
