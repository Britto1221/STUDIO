import * as THREE from 'three';
import { M, mat, box, cyl, at, inst, unitBox, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, dentils, railing } from '../parts/components.js';
import { balustrade } from '../parts/colonial.js';
import { urn } from '../parts/sculpture.js';
import { trees, shrubs, lampPosts, benches, fountains, traffic, scatter, along, around } from '../parts/realism.js';
import { detail } from '../detail.js';
import { PH, CREAM, WHITE } from '../monuments/patna-high-court.js';

const IRON = mat('#2c2f2d', 0.6, 0.5), KERB = mat('#d8d2c2', 0.9);

// Patna High Court, finer detail. From photographs: the Doric frieze of triglyphs over the
// portico and a dentil course under the cornices of the verandahs; a balustrade round the roof of
// the central block and urns at its corners and on the pavilions' pediments; the state emblem in
// the portico's pediment; the flag on its mast before the portico. Measures follow
// js/monuments/patna-high-court.js (PH).
function architecture(f) {
  const d = at(new THREE.Group(), 0, PH.PL, 0), { W, G, H, PAR, CW, CZ, CH, PW, PD, EW, EP } = PH, hx = W / 2, x0 = CW / 2, x1 = hx - EW;
  // Triglyphs along the portico's frieze (its entablature is 2 m tall from CH - 1.7).
  const tri = [];
  for (let k = 0; k < 22; k++) tri.push([-PW / 2 + 0.5 + k * ((PW - 1) / 21), CH - 1.7 + 0.82, PD - 0.04, 0.42, 0.6, 0.08]);
  d.add(at(inst(unitBox(), tri, WHITE), 0, 0, CZ));
  if (!detail.low) for (const sx of [-1, 1]) d.add(at(dentils(x1 - x0, 0.2, 0.22, 0.22, WHITE), sx * (x0 + x1) / 2, H - 0.24, 0.02));
  // The balustrade over the central block's front, either side of the pediment, and its urns.
  for (const sx of [-1, 1]) d.add(at(balustrade(5.2, 1.1, WHITE), sx * (CW / 2 - 2.9), CH + 0.45 + PAR, CZ - 0.5));
  const urns = [], ug = urn(1.5, WHITE).geometry;
  for (const sx of [-1, 1]) {
    urns.push([sx * (CW / 2 - 0.5), CH + 0.45 + PAR, CZ - 0.5, 1, 1, 1], [sx * (PW / 2), CH + 0.45, CZ + PD - 0.6, 1, 1, 1]);
    for (const e of [-1, 0, 1]) urns.push([sx * (hx - EW / 2) + e * (EW / 2 - 0.2), H + 1.1 + (e ? 0 : 3.4), EP - 0.3, 0.8, 0.8, 0.8]);
  }
  d.add(inst(ug, urns, WHITE));
  const em = cyl(1.3, 1.3, 0.16, M.gild, 0, 0, 0, 24);
  em.rotation.x = Math.PI / 2; em.position.set(0, CH + 2.1, CZ + PD + 0.36);
  d.add(em);
  void G;
  f.add(mergeByMaterial(d));
}

// The grounds: a formal lawn before the front, with a round garden and a fountain on the axis
// and a drive sweeping in from two gates to the portico; the railing along Bailey Road (Nehru
// Path) and its traffic; neem, mango and ashoka trees round the court.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, BACK, CZ, PD } = PH, ZR = 128, X = 135;
  g.add(mown(box(2 * X, 0.12, ZR + D + BACK + 60, M.grass, 0, 0, (ZR - D - BACK - 60) / 2)));
  // The forecourt and the drives.
  g.add(box(64, 0.08, 16, M.path, 0, 0.1, CZ + PD + 9), box(W + 30, 0.08, 8, M.path, 0, 0.1, 22));
  for (const s of [-1, 1]) g.add(box(8, 0.08, ZR - 22, M.path, s * 62, 0.1, (ZR + 22) / 2), box(8, 0.08, D + BACK + 50, M.path, s * (W / 2 + 11), 0.1, -(D + BACK + 10) / 2 + 20));
  g.add(box(W + 30, 0.08, 8, M.path, 0, 0.1, -D - BACK - 16), box(6, 0.08, ZR - 78, M.path, 0, 0.1, (ZR + 78) / 2));
  // The round garden on the axis: a kerbed basin with a fountain in a ring of beds.
  g.add(cyl(11, 11, 0.3, KERB, 0, 0.02, 64, 40), cyl(10.2, 10.2, 0.36, M.water, 0, 0.02, 64, 40), cyl(1.6, 2, 1.4, KERB, 0, 0.3, 64, 16));
  g.add(fountains([[0, 64], ...around(6, 6, 0, 64)], { y: 0.4, h: 3.4 }));
  g.add(shrubs(around(detail.low ? 12 : 24, 15, 0, 64).map(([x, z]) => [x, z, 1.1]), { seed: 3, flowers: '#d8442f' }));
  g.add(at(tricolour(16, 5.4), 30, 0.1, 36));
  // The railing on its low wall along the road, with gate piers at the two drives.
  const fence = new THREE.Group(), piers = [];
  for (const [a, b] of [[-X, -67], [-57, 57], [67, X]]) fence.add(box(b - a, 0.7, 0.5, CREAM, (a + b) / 2, 0, ZR), at(railing(b - a, 1.9, 0.1, IRON, 0.7), (a + b) / 2, 0.7, ZR));
  for (const x of [-67, -57, 57, 67]) piers.push([x, 0, ZR, 1.5, 4, 1.5], [x, 4, ZR, 1.9, 0.3, 1.9], [x, 4.3, ZR, 0.8, 0.8, 0.8]);
  for (let x = -X; x <= X; x += 13) if (Math.abs(Math.abs(x) - 62) > 7) piers.push([x, 0, ZR, 0.8, 2.9, 0.8]);
  fence.add(inst(unitBox(), piers, WHITE));
  g.add(mergeByMaterial(fence));
  // Bailey Road.
  g.add(box(2 * X + 60, 0.1, 26, M.asphalt, 0, 0, ZR + 17), box(2 * X + 60, 0.12, 0.4, KERB, 0, 0, ZR + 17), box(2 * X + 60, 0.14, 4, M.path, 0, 0, ZR + 2.6));
  if (!detail.low) g.add(traffic([[ZR + 9, 1], [ZR + 13, 1], [ZR + 21, -1], [ZR + 25, -1]], -X - 20, X + 20, { y: 0.1, gap: 24, seed: 6, buses: 0.12, trucks: 0.04 }));
  // Trees: ashoka along the drives, neem and mango on the lawns and behind, a row across the road.
  const keep = [[-W / 2 - 16, W / 2 + 16, -D - BACK - 22, 30], [-20, 20, 30, ZR], [-67, -57, 20, ZR], [57, 67, 20, ZR]];
  g.add(trees([-1, 1].flatMap((s) => [...along(8, [s * 68.5, 34], [s * 68.5, ZR - 10]), ...along(9, [s * (W / 2 + 17), -D - BACK], [s * (W / 2 + 17), 10])]), { kind: 'ashoka', seed: 2 }));
  g.add(trees(scatter(detail.low ? 14 : 22, [-X + 6, X - 6, 30, ZR - 6], { seed: 12, gap: 15, avoid: [...keep, [-52, 52, 26, ZR - 30]] }), { kind: 'neem', seed: 12, h: 11 }));
  g.add(trees(scatter(detail.low ? 20 : 34, [-X + 6, X - 6, -D - BACK - 56, 26], { seed: 27, gap: 13, avoid: keep }), { kind: 'mango', seed: 27, h: 10 }));
  g.add(trees(scatter(8, [-52, 52, ZR - 28, ZR - 8], { seed: 8, gap: 12, avoid: [[-8, 8, 0, ZR]] }), { kind: 'peepal', seed: 8, h: 11 }));
  g.add(trees(along(16, [-X - 10, ZR + 36], [X + 10, ZR + 36]), { kind: 'jamun', seed: 31 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 10 : 22, [s * 12, 27.5], [s * 56, 27.5])).map(([x, z]) => [x, z, 1.0]), { seed: 6 }));
  g.add(lampPosts([...[-1, 1].flatMap((s) => [...along(5, [s * 57, 36], [s * 57, ZR - 8]), ...along(4, [s * 14, 27], [s * 50, 27])])], { h: 4.6 }));
  g.add(benches([[-18, 58], [18, 58], [-18, 70], [18, 70]]));
}
