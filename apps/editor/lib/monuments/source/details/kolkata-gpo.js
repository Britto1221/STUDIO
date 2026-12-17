import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, mown, sheet, surface } from '../helpers.js';
import { mergeByMaterial, clockFace, railing } from '../parts/components.js';
import { pediment, balustrade } from '../parts/colonial.js';
import { urn } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { GP, WHITE, TRIM } from '../monuments/kolkata-gpo.js';

// The General Post Office, finer detail. From photographs: the clock (set up in 1896) stands in a
// pedimented frame on the rotunda's attic, facing the square; blocks (modillions) carry the
// rotunda's cornice; balustrades run along the wings' parapets between the pavilions, which carry
// urns at their corners; the faces away from the streets are plain, three floors of windows under
// bands. A brass line let into the steps marks the line of the old fort's wall. Dimensions follow
// js/monuments/kolkata-gpo.js (GP).
const IRON = surface(mat('#2b2e2c', 0.6, 0.5), 'none');

function architecture(f) {
  const d = new THREE.Group(), { B, CH, E, T, A, RR, F, X0, L, WD } = GP, DG = Math.PI / 4, far = X0 + L;
  // The clock in its frame on the attic.
  const c = new THREE.Group();
  c.add(box(5.6, 4.4, 1.4, WHITE, 0, 0, -0.7), box(6.2, 0.4, 1.7, TRIM, 0, 4.4, -0.7), at(pediment(6.2, 1.5, 1.6, WHITE, TRIM), 0, 5.0, -1.5), at(clockFace(1.6, 10, 10), 0, 2.3, 0.02));
  for (const s of [-1, 1]) c.add(box(0.6, 4.4, 0.25, TRIM, s * 2.5, 0, 0.1));
  d.add(onFace(at(c, 0, T + 0.3, 0), DG, RR + 0.6));
  // Modillions under the rotunda's cornice, and the brass line in the steps.
  const mods = [];
  for (let k = 0; k < 96; k++) { const a = (k / 96) * Math.PI * 2; mods.push([Math.sin(a) * (RR + 1.05), B + CH + E * 0.7 - 0.36, Math.cos(a) * (RR + 1.05), 0.34, 0.34, 0.5, a]); }
  d.add(onFace(box(15, 0.03, 0.12, M.gold, 0, 2.06, 3.4), DG, RR + 1.0));
  // Balustrades over the colonnades and urns on the pavilions (local to a wing facing +z).
  const pw = 8.5, ew = 11.5, cl = L - pw - ew;
  for (const [a, s] of [[0, 1], [Math.PI / 2, -1]]) {
    const lat = (a ? 1 : -1) * (X0 + L / 2), cx = s * (ew - pw) / 2;
    if (!detail.low) d.add(onFace(at(balustrade(cl - 0.6, 1.1, TRIM), cx, T + A * 0.7 + 0.25, -0.1), a, F, lat));
    for (const [w, x] of [[pw, s * (L - pw) / 2], [ew, -s * (L - ew) / 2]]) for (const e of [-1, 1]) d.add(onFace(at(urn(1.5, TRIM), x + e * (w / 2 - 0.7), T + A + 0.3, 0.4), a, F, lat));
  }
  // Lamp standards on the cheeks of the steps.
  for (const s of [-1, 1]) d.add(onFace(cyl(0.09, 0.14, 2.6, IRON, s * 8.2, B + 1.2, 5.2, 8), DG, RR + 0.4), onFace(box(0.5, 0.6, 0.5, IRON, s * 8.2, B + 3.8, 5.2), DG, RR + 0.4));
  f.add(mergeByMaterial(d), inst(unitBox(), mods, TRIM));
  // The plain faces to the north and west, and the far ends of the wings: windows and bands.
  const wins = [], bands = [];
  for (const y of [1.4, 6.4, 13.6]) for (let k = -far + 3; k < F - 2; k += 4.2) {
    const h = y < 2 ? 2.8 : 4.2;
    if (k < F - WD - 2) wins.push([k, y, -far - 0.03, 1.6, Math.min(h, T - 4 - y), 0.06], [-far - 0.03, y, k, 0.06, Math.min(h, T - 4 - y), 1.6]);
    else wins.push([k, y, -far - 0.03, 1.6, h, 0.06], [-far - 0.03, y, k, 0.06, h, 1.6]);
  }
  for (const y of [B - 0.4, 12.6]) bands.push([(F - far) / 2, y, -far - 0.1, far + F, 0.4, 0.2], [-far - 0.1, y, (F - far) / 2, 0.2, 0.4, far + F]);
  f.add(inst(unitBox(), wins, M.recess), inst(unitBox(), bands, TRIM));
}

// The setting: the crossing of Netaji Subhas Road (along the east front) and Koilaghat Street
// (along the south), with their taxis and buses; B.B.D. Bagh across the road to the east, Lal
// Dighi lying in it inside a belt of trees; and the office blocks of the business quarter.
export function addDetails(f, g) {
  architecture(f);
  const { F, X0, L } = GP, far = X0 + L, low = detail.low, r0 = F + 12, KERB = mat('#d6d2c8', 0.85);
  g.add(box(620, 0.15, 620, M.path, 30, 0, -30));
  g.add(box(620, 0.2, 16, M.asphalt, 30, 0, r0 + 8), box(16, 0.2, 620, M.asphalt, r0 + 8, 0, -30), box(620, 0.2, 12, M.asphalt, 30, 0, -far - 16), box(12, 0.2, 620, M.asphalt, -far - 16, 0, -30));
  g.add(traffic([[r0 + 4.5, 1], [r0 + 11.5, -1]], -270, 330, { y: 0.2, gap: low ? 40 : 22, seed: 3, taxis: 0.55, buses: 0.15, trucks: 0 }));
  const ns = traffic([[-r0 - 4.5, 1], [-r0 - 11.5, -1]], -330, 270, { y: 0.2, gap: low ? 40 : 22, seed: 8, taxis: 0.5, buses: 0.2, trucks: 0 });
  ns.rotation.y = Math.PI / 2;
  g.add(ns);
  // B.B.D. Bagh: lawns, the tank in its stone edge, a railing along the road and trees.
  const x0 = r0 + 22, x1 = 230, z0 = -210, z1 = 2, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, sq = new THREE.Group();
  g.add(mown(box(x1 - x0, 0.2, z1 - z0, M.grass, xm, 0, zm)));
  sq.add(box(x1 - x0 - 44, 0.5, z1 - z0 - 50, KERB, xm + 4, 0, zm - 4));
  const rail = at(railing(z1 - z0, 1.7, 0.12, IRON, 3.2), x0, 0.5, zm);
  rail.rotation.y = Math.PI / 2;
  sq.add(rail, box(0.5, 0.5, z1 - z0, KERB, x0, 0, zm), at(railing(x1 - x0, 1.7, 0.12, IRON, 3.2), xm, 0.5, z1), box(x1 - x0, 0.5, 0.5, KERB, xm, 0, z1));
  g.add(mergeByMaterial(sq), sheet(x1 - x0 - 48, z1 - z0 - 54, M.water, xm + 4, 0.56, zm - 4));
  g.add(trees([...along(11, [x0 + 8, z0 + 10], [x0 + 8, z1 - 10]), ...along(8, [x0 + 30, z1 - 9], [x1 - 10, z1 - 9])], { kind: 'banyan', seed: 8, h: 10 }));
  g.add(trees(along(7, [x0 + 15, z0 + 20], [x0 + 15, z1 - 24]), { kind: 'palm', seed: 3 }));
  g.add(shrubs(along(low ? 12 : 26, [x0 + 3, z0 + 6], [x0 + 3, z1 - 6]).map(([x, z]) => [x, z, 1.1]), { flowers: '#e0a020', seed: 6 }));
  g.add(lampPosts([...along(12, [-250, r0 - 1.5], [8, r0 - 1.5]), ...along(12, [r0 - 1.5, -250], [r0 - 1.5, 8]), ...along(9, [x0 - 3, z0], [x0 - 3, z1])], { h: 5.5 }));
  g.add(trees(scatter(low ? 6 : 10, [-far + 4, F - 4, r0 - 8, r0 - 3], { seed: 19, gap: 12, avoid: [[-12, 40, 0, 40]] }), { kind: 'neem', seed: 19, h: 7 }));
  // The business quarter: south of Koilaghat Street, and to the west and north.
  g.add(cityAround([-far - 22, r0 + 16, -far - 22, r0 + 16], { rows: low ? 1 : 2, gap: 4, depth: [16, 22], width: [14, 26], storeys: [4, 7], seed: 52, every: low ? 2 : 1, tanks: 0.3,
    paint: ['#d9c7a8', '#c98f6a', '#e4d8c2', '#b9a27e', '#a9543f', '#c7c0b0', '#e9e4d8'], keep: [[r0 + 14, 2000, -2000, 8], [-26, 2000, r0 + 10, 2000]] }));
  g.add(cityAround([x0 - 6, 2000, -2000, r0 + 16], { rows: low ? 1 : 2, gap: 4, depth: [16, 22], width: [14, 26], storeys: [4, 7], seed: 57, every: low ? 2 : 1, tanks: 0.3,
    keep: [[-2000, r0 + 40, -2000, 2000], [300, 5000, -5000, 5000], [-2000, 2000, 140, 5000], [-2000, 5000, -5000, r0 + 10]] }));
}
