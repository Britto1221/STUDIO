import * as THREE from 'three';
import { M, mat, mesh, box, cyl, at } from '../helpers.js';
import { mergeByMaterial, railing } from '../parts/components.js';
import { figure, gothicPinnacle } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, lampPosts, along, cityAround, townHouses, traffic } from '../parts/realism.js';
import { BM, STONE, TRIM, BRONZE, wingFrame } from '../monuments/bmc-building.js';

// The Municipal Corporation Building, finer detail. From photographs: the winged figure of "Urbs
// Prima in Indis", about 13 ft (4 m) of stone, stands on the apex of the front gable, a ship in
// her hand; pierced parapets with pinnacles over the piers run along the eaves of both wings;
// the bronze of Sir Pherozeshah Mehta (1923) stands on a tall stone pedestal before the porch,
// facing the terminus. Dimensions follow js/monuments/bmc-building.js (BM).
function wingedFigure() {
  const g = new THREE.Group(), s = new THREE.Shape();
  s.moveTo(0, 0); s.bezierCurveTo(0.5, 1.5, 1.3, 2.4, 1.9, 2.7); s.bezierCurveTo(1.7, 1.6, 1.5, 0.4, 1.1, -1.2); s.bezierCurveTo(0.8, -0.6, 0.4, -0.2, 0, 0);
  const wg = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 8 });
  g.add(figure(4, TRIM, 'robed'));
  for (const sx of [-1, 1]) { const w = mesh(wg, TRIM, sx * 0.25, 2.9, -0.4); w.scale.x = sx; w.rotation.y = sx * 0.35; g.add(w); }
  return g;
}

function architecture(f) {
  const d = new THREE.Group(), { Y, WD, GB } = BM, top = Y[3];
  f.add(at(wingedFigure(), 0, top + 0.2 + 10.5 + 0.8, 0.6));
  // The eaves of each wing, along its street front: the parapet and a pinnacle over each pier.
  for (const s of [-1, 1]) {
    const w = wingFrame(s), len = w.L - 11 - 3, o = new THREE.Group(), n = Math.round(len / 4.3);
    o.add(at(railing(len, 1.0, 0.2, TRIM, len / n / 2), -s * 4, top + 0.45, WD / 2 + 0.15));
    for (let k = 1; k < n; k++) if ((!detail.low || k % 2 === 0) && Math.abs(-s * 4 - len / 2 + k * (len / n) + s * 5.5) > 5) o.add(at(gothicPinnacle(2.3, TRIM), -s * 4 - len / 2 + k * (len / n), top + 0.45, WD / 2 + 0.15));
    o.rotation.y = w.turn;
    d.add(at(o, w.centre[0], 0, w.centre[1]));
  }
  for (const s of [-1, 1]) d.add(at(railing(3.2, 1.0, 0.2, TRIM, 1.1), s * (GB + 2.2), top + 0.45, 0.15));
  // Pherozeshah Mehta on his pedestal.
  const GRANITE = mat('#b8ada0', 0.8);
  d.add(box(4.2, 0.5, 4.2, GRANITE, 0, 0, 17), box(3.2, 0.5, 3.2, GRANITE, 0, 0.5, 17), box(2.3, 3.4, 2.3, GRANITE, 0, 1.0, 17), box(2.7, 0.35, 2.7, GRANITE, 0, 4.4, 17), at(figure(3.1, BRONZE, 'robed'), 0, 4.75, 17));
  d.add(at(railing(6.4, 1.0, 0.08, mat('#2b2e2c', 0.6, 0.5), 1.1), 0, 0.2, 20.2));
  f.add(mergeByMaterial(d));
}

// The setting: the square where Dadabhai Naoroji Road and Mahapalika Marg part, the two roads
// running back along the wings under old rain trees, traffic on all three, and Fort round about.
export function addDetails(f, g) {
  architecture(f);
  const { WD } = BM, KERB = mat('#d6d2c8', 0.85), PAINT = ['#d8c9ac', '#c9b08a', '#e2d6bf', '#b9a58a', '#d6cfc2', '#cdb594'];
  g.add(box(460, 0.15, 400, M.asphalt, 0, 0, -40), box(30, 0.24, 12, M.path, 0, 0, 6), cyl(7, 7, 0.26, M.path, 0, 0, 17, 24), box(300, 0.22, 0.4, KERB, 0, 0, 40), box(300, 0.24, 6, M.path, 0, 0, 58));
  const rows = [], spots = [], lamps = [];
  for (const s of [-1, 1]) {
    const w = wingFrame(s), along2 = (t, o) => [w.p0[0] + w.d[0] * t + w.n[0] * o, w.p0[1] + w.d[1] * t + w.n[1] * o];
    // The pavement along the wing, the road's centre line, and the far pavement.
    for (const [o, wd, m, y] of [[3.4, 6.4, M.path, 0.24], [14.5, 0.3, KERB, 0.22], [26, 5, M.path, 0.24]]) {
      const p = box(w.L + 60, y, wd, m, 0, 0, 0), c = along2(w.L / 2 + 22, o);
      p.rotation.y = w.turn;
      g.add(at(p, c[0], y / 2, c[1]));
    }
    for (let t = 12; t < w.L + 50; t += 13) { if (t % 26 === 12) rows.push(along2(t + 4, 27)); if (t > w.L + 6) rows.push(along2(t, 4)); lamps.push(along2(t + 6, 1.2), along2(t + 6, 27.4)); }
    // The street wall across the road, parallel to the wing.
    for (let t = 30, k = 0; t < w.L + 60; k++) { const wd = 11 + ((k * 7) % 5); spots.push([...along2(t + wd / 2, 36), wd - 0.3, 14, 3 + ((k * 3) % 3), w.turn + Math.PI]); t += wd; }
    const tr = traffic([[10.5, s], [18.5, -s]], s > 0 ? 8 : -w.L - 50, s > 0 ? w.L + 50 : -8, { y: 0.15, gap: 24, seed: 5 + s, taxis: 0.35, buses: 0.15 });
    tr.rotation.y = w.turn;
    g.add(at(tr, w.p0[0], 0, w.p0[1]));
    // Trees in the court between the wings.
    rows.push(...[30, 44, 58].map((t) => along2(t, -WD - 4 - (t - 30) * 0.25)));
  }
  g.add(trees(rows, { kind: 'neem', seed: 13, h: 10 }));
  g.add(townHouses(spots, { seed: 23, paint: PAINT, fine: !detail.low }));
  g.add(lampPosts([...lamps, ...along(9, [-120, 26], [120, 26]).filter(([x]) => Math.abs(x) > 12), ...along(9, [-120, 54], [120, 54])], { h: 5 }));
  g.add(traffic([[33, 1], [47, -1]], -150, 150, { y: 0.15, gap: 22, seed: 3, taxis: 0.4, buses: 0.15 }));
  g.add(cityAround([-125, 125, -112, 58], { rows: 2, gap: 6, depth: [14, 20], storeys: [3, 6], seed: 67, every: detail.low ? 2 : 1, keep: [[-999, 999, 50, 999]], paint: PAINT }));
}
