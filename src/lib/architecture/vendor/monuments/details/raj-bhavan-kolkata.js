import * as THREE from 'three';
import { M, mat, box, cyl, at, archWall, inst, unitBox, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, dentils, railing } from '../parts/components.js';
import { balustrade } from '../parts/colonial.js';
import { urn } from '../parts/sculpture.js';
import { couchant } from '../parts/animals.js';
import { trees, shrubs, lampPosts, benches, fountains, traffic, scatter, along } from '../parts/realism.js';
import { detail } from '../detail.js';
import { RB, WASH, WHITE } from '../monuments/raj-bhavan-kolkata.js';

const IRON = mat('#2c2f2d', 0.6, 0.5), GRAVEL = mat('#b9785a', 0.95), KERB = mat('#d8d2c2', 0.9);

// A coat of arms on a parapet, as on the wings: a shield under a crown between two supporters
// (the lion and the unicorn), on a moulded block. About 2.6 m high, facing +z.
function arms() {
  const g = new THREE.Group();
  g.add(box(5.2, 0.5, 0.9, WHITE), box(4.6, 0.25, 0.7, WHITE, 0, 0.5, 0));
  const shield = cyl(0.85, 0.85, 0.3, WHITE, 0, 0, 0, 20);
  shield.rotation.x = Math.PI / 2; shield.position.set(0, 1.65, 0);
  g.add(shield, box(0.9, 0.4, 0.35, WHITE, 0, 2.45, 0), box(0.5, 0.3, 0.3, WHITE, 0, 2.85, 0));
  for (const s of [-1, 1]) {
    const b = box(0.7, 1.7, 0.4, WHITE, s * 1.35, 0.75, 0);
    b.rotation.z = -s * 0.22;
    g.add(b, box(0.5, 0.5, 0.42, WHITE, s * 1.25, 2.3, 0), box(1.1, 0.4, 0.4, WHITE, s * 2.0, 0.75, 0));
  }
  return g;
}

// Raj Bhavan, finer detail. From photographs: scrolled Ionic capitals on the six columns of the
// portico and round the bow; a dentil course under the cornices; a balustrade over the portico's
// podium and urns on the corners of the parapets; a coat of arms over each wing; the flag on its
// mast over the central block. Measures follow js/monuments/raj-bhavan-kolkata.js (RB).
function architecture(f) {
  const d = new THREE.Group(), { CW, CD, G, H, PAR, WW, WD, WX, WZ, PW, PD } = RB, fz = CD / 2;
  // The volutes: a scroll either side of each capital, lying front to back.
  const scroll = new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateX(Math.PI / 2), vol = [], r = 0.72, ph = H - G - 1.75;
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) vol.push([-PW / 2 + r * 1.5 + k * ((PW - 3 * r) / 5) + s * r * 1.05, G + ph - r * 0.75, fz + PD - r * 1.5, 0.52, 0.52, r * 2.5]);
  for (let k = 0; k < 8; k++) {
    const a = Math.PI + (k - 3.5) * 0.4, cx = Math.sin(a) * 7.7, cz = -fz + Math.cos(a) * 7.7;
    for (const s of [-1, 1]) vol.push([cx + s * Math.cos(a) * 0.63, H - 1.55 - 0.48, cz - s * Math.sin(a) * 0.63, 0.44, 0.44, 1.5, a]);
  }
  d.add(inst(scroll, vol, WHITE));
  // The dentils under the cornices of the north and south faces of the wings and the central block.
  if (!detail.low) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) d.add(at(dentils(WW, 0.22, 0.25, 0.25, WHITE), sx * WX, H - 0.75, sz * WZ + sz * (WD / 2 + 0.12)).rotateY(sz > 0 ? 0 : Math.PI));
    for (const sx of [-1, 1]) d.add(at(dentils(CD, 0.22, 0.25, 0.25, WHITE), sx * (CW / 2 + 0.12), H - 0.75, 0).rotateY(sx * Math.PI / 2));
  }
  // The balustrade at the head of the podium, either side of the steps, and round the bow's roof.
  for (const s of [-1, 1]) d.add(at(balustrade(PD - 0.4, 1.0, WHITE), s * (PW / 2 + 0.5), G, fz + PD / 2 + 0.3).rotateY(Math.PI / 2));
  // Urns on the corners of every parapet, and the arms over the wings (on their outer ends and
  // on the faces towards the forecourts).
  const urns = [], ug = urn(1.5, WHITE).geometry;
  const corners = (w, dd, x, z) => { for (const a of [-1, 1]) for (const b of [-1, 1]) urns.push([x + a * (w / 2 - 0.5), H + PAR + 0.2, z + b * (dd / 2 - 0.5), 1, 1, 1]); };
  corners(CW, CD, 0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    corners(WW, WD, sx * WX, sz * WZ);
    d.add(at(arms(), sx * (WX + WW / 2 - 0.7), H + PAR + 0.2, sz * WZ).rotateY(sx * Math.PI / 2));
    d.add(at(arms(), sx * WX, H + PAR + 0.2, sz * (WZ + WD / 2 - 0.7)).rotateY(sz > 0 ? 0 : Math.PI));
  }
  d.add(inst(ug, urns, WHITE));
  // The state emblem in the pediment.
  const em = cyl(1.25, 1.25, 0.16, M.gild, 0, 0, 0, 24);
  em.rotation.x = Math.PI / 2; em.position.set(0, H + 1.75, fz + PD + 0.36);
  d.add(em);
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(11, 4.8), 0, H + PAR + 0.2, 4));
}

// One of the great gateways of the compound, facing +z: a tall arch under an attic on which a
// lion lies, between two lower arches for people on foot, each under a sphinx (blocked out).
function gateway() {
  const g = new THREE.Group();
  g.add(archWall(9.4, 9.6, 3.2, 4.8, 7.2, false, WASH), box(10.2, 0.5, 4, WHITE, 0, 9.6, 0), box(8.2, 1.7, 2.8, WASH, 0, 10.1, 0), box(8.8, 0.3, 3.3, WHITE, 0, 11.8, 0), box(4.2, 0.6, 2, WHITE, 0, 12.1, 0));
  const lion = detail.low ? box(1.1, 1.2, 2.8, WHITE) : couchant(WHITE);
  lion.rotation.y = Math.PI / 2;
  g.add(at(lion, 0, 12.7, 0));
  for (const s of [-1, 1]) {
    g.add(at(archWall(5, 6.2, 2.4, 2.3, 4.3, false, WASH), s * 7.1, 0, 0), box(5.5, 0.4, 3, WHITE, s * 7.2, 6.2, 0), box(2.4, 0.5, 1.2, WHITE, s * 7.2, 6.6, 0));
    g.add(box(1.9, 0.6, 0.7, WHITE, s * 7.2, 7.1, 0), box(0.6, 0.9, 0.6, WHITE, s * 7.2 - 0.75, 7.5, 0));
    for (const x of [-1, 1]) g.add(box(0.7, 9.6, 0.3, WHITE, x * 4.2, 0, 1.7), box(0.7, 9.6, 0.3, WHITE, x * 4.2, 0, -1.7));
  }
  // The iron leaves, standing open.
  for (const s of [-1, 1]) g.add(at(railing(2.3, 4.6, 0.08, IRON, 0.5), s * 2.3, 0, -2.7).rotateY(Math.PI / 2));
  return mergeByMaterial(g);
}

// The compound: eleven hectares of lawn and old trees behind a balustraded wall, with the north
// gate on the axis of the steps and two gateways on each of the east and west sides; red gravel
// drives; a tank in the south garden; the streets of Esplanade outside, with their yellow taxis.
export function addDetails(f, g) {
  architecture(f);
  const X = 165, ZN = 185, ZS = -150, cz = (ZN + ZS) / 2, dz = ZN - ZS, { CD, PD } = RB, foot = CD / 2 + PD + 15;
  g.add(mown(box(2 * X, 0.12, dz, M.grass, 0, 0, cz)), box(2 * X + 90, 0.1, dz + 90, M.asphalt, 0, -0.02, cz));
  // The drives: from the north gate to the foot of the steps, round the house, and to the side gates.
  const drive = (w, d, x, z) => g.add(box(w, 0.08, d, GRAVEL, x, 0.1, z));
  drive(14, ZN - foot - 20, 0, (ZN + foot + 20) / 2); drive(64, 22, 0, foot + 9);
  for (const s of [-1, 1]) { drive(9, 150, s * 72, -5); drive(X - 76, 9, s * (X + 76) / 2, 62); drive(X - 76, 9, s * (X + 76) / 2, -62); }
  drive(153, 9, 0, 66); drive(153, 9, 0, -76);
  // The wall: a low plinth and an iron railing between piers, open at the gates.
  const wall = new THREE.Group(), piers = [];
  const run = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), turn = Math.abs(x1 - x0) > 1 ? 0 : Math.PI / 2, n = Math.round(len / 9);
    wall.add(at(box(len, 0.9, 0.6, WASH), (x0 + x1) / 2, 0.45, (z0 + z1) / 2).rotateY(turn), at(railing(len, 1.8, 0.1, IRON, 0.6), (x0 + x1) / 2, 0.9, (z0 + z1) / 2).rotateY(turn));
    for (let k = 0; k <= n; k++) piers.push([x0 + ((x1 - x0) * k) / n, 0, z0 + ((z1 - z0) * k) / n, 1, 3.2, 1], [x0 + ((x1 - x0) * k) / n, 3.2, z0 + ((z1 - z0) * k) / n, 1.3, 0.25, 1.3]);
  };
  for (const s of [-1, 1]) { run(s * 10, ZN, s * X, ZN); run(s * X, ZS, s * X, -72); run(s * X, -52, s * X, 52); run(s * X, 72, s * X, ZN); }
  run(-X, ZS, X, ZS);
  wall.add(inst(unitBox(), piers, WHITE));
  g.add(mergeByMaterial(wall));
  for (const s of [-1, 1]) for (const z of [-62, 62]) g.add(at(gateway(), s * X, 0, z).rotateY(s * Math.PI / 2));
  g.add(at(gateway(), 0, 0, ZN));
  // The tank in the south garden, and round beds before the steps.
  g.add(box(70, 0.3, 34, KERB, 0, 0, -112), box(67, 0.34, 31, M.water, 0, 0, -112));
  for (const s of [-1, 1]) g.add(cyl(8, 8, 0.3, KERB, s * 44, 0, 96, 32), cyl(7.4, 7.4, 0.35, M.water, s * 44, 0, 96, 32));
  g.add(fountains([[-44, 96], [44, 96]], { y: 0.35, h: 3 }));
  // The Chinese cannon on its dragon carriage, on a plinth at the foot of the steps.
  const gun = cyl(0.3, 0.42, 4.2, M.bronze, 0, 0, 0, 14);
  gun.rotation.x = Math.PI / 2 - 0.1; gun.position.set(0, 2.5, foot + 9);
  g.add(box(3, 1.2, 6, WHITE, 0, 0.1, foot + 9), box(1.4, 0.9, 3.6, M.bronze, 0, 1.3, foot + 8.6), gun);
  // Trees: old banyans, mangoes and neem on the lawns, palms by the drive and the tank.
  const keep = [[-78, 78, -82, 130], [-9, 9, 60, ZN], [-40, 40, -132, -92], [-X, X, 55, 69], [-X, X, -69, -55], [-56, 56, 84, 108]];
  g.add(trees(scatter(detail.low ? 22 : 34, [-X + 8, X - 8, ZS + 8, ZN - 8], { seed: 7, gap: 20, avoid: keep }), { kind: 'banyan', seed: 7, h: 14 }));
  g.add(trees(scatter(detail.low ? 26 : 40, [-X + 6, X - 6, ZS + 6, ZN - 6], { seed: 19, gap: 15, avoid: keep }), { kind: 'mango', seed: 19, h: 10 }));
  g.add(trees(scatter(26, [-X + 6, X - 6, ZS + 6, ZN - 6], { seed: 31, gap: 16, avoid: keep }), { kind: 'neem', seed: 31, h: 12 }));
  g.add(trees([-1, 1].flatMap((s) => [...along(5, [s * 11, 132], [s * 11, ZN - 14]), ...along(4, [s * 40, -131], [s * 40, -93])]), { kind: 'palm', seed: 5, h: 14 }));
  g.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 8 : 16, [s * 9.5, 92], [s * 9.5, ZN - 12]), ...along(8, [s * 34, foot + 22], [s * 34, foot - 2])]).map(([x, z]) => [x, z, 1.1]), { seed: 9, flowers: '#d6453a' }));
  g.add(lampPosts([-1, 1].flatMap((s) => [...along(6, [s * 8.2, 80], [s * 8.2, ZN - 10]), ...along(4, [s * 30, foot - 2], [s * 30, foot + 20])]), { h: 4.6 }));
  g.add(benches([[-52, 80], [52, 80], [-30, -90], [30, -90]]));
  // Esplanade Row and Old Court House Street outside the wall.
  if (!detail.low) g.add(traffic([[ZN + 14, 1], [ZN + 20, -1]], -X - 30, X + 30, { y: 0.08, gap: 22, seed: 4, taxis: 0.4, buses: 0.15, trucks: 0 }));
  g.add(trees([...along(14, [-X, ZN + 30], [X, ZN + 30]), ...along(12, [-X - 30, ZS], [-X - 30, ZN]), ...along(12, [X + 30, ZS], [X + 30, ZN])], { kind: 'jamun', seed: 44 }));
}
