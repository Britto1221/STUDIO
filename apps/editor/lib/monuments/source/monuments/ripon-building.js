import * as THREE from 'three';
import { part } from '../anatomy.js';
import { mat, box, cyl, lathe, at, onFace, FACES, inst, unitBox, unitCyl, surface } from '../helpers.js';
import { mergeByMaterial, windowFrame, beltCourse } from '../parts/components.js';
import { GLASS, cutSlab, headRing, pediment } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/ripon-building.js';
import { detail } from '../detail.js';

// The Ripon Building, Chennai (1909–13, G. S. T. Harris; built by Loganatha Mudaliar), the seat
// of the Greater Chennai Corporation, after photographs of its south front and the dimensions in
// the Corporation's and Wikipedia's accounts: a rectangle 85 m long and 32 m deep, three storeys
// of open verandahs in brick and lime plaster painted white. The ground storey is an arcade of
// round arches; the first floor a colonnade of paired columns and the second one of single
// columns, each behind a balustrade, under a deep cornice and a balustraded parapet. A square
// pavilion stands forward at each corner and carries a small dome on an eight-sided drum; the
// middle of the front comes forward as a frontispiece of three arches under a pediment, and behind
// it the clock tower climbs in stages (a shaft, the clock stage with a 2.5 m dial to each side, an
// eight-columned lantern and a dome) to 43 m.
// The front faces +z at z = D / 2; heights are above the plinth, P above the lawn. Shared with the
// detail file through RB.
export const RB = { W: 85, D: 32, V: 3, P: 0.7, G: 5.6, F: 5.4, S: 5.0, T: 16, PW: 10, CW: 17, CZ: 3.6, TW: 9.4, TZ: 9.5, TOP: 43 };
export const WH = mat('#f3f0e8', 0.8), TR = mat('#e1dccf', 0.82), ROOF = mat('#a9a69e', 0.9), SHADE = mat('#57524a', 0.9);
export const LEAD = surface(mat('#d9d6cc', 0.6, 0.1), 'none');

// A classical dome r in radius on y = 0: a stilted hemisphere on a moulded foot, a small lantern
// and a ball at its crown. About 1.5 r high in all.
export function riponDome(r) {
  const g = new THREE.Group();
  g.add(lathe([[1.04, 0], [1.04, 0.07], [0.98, 0.09], [1, 0.2], [0.96, 0.42], [0.85, 0.66], [0.66, 0.86], [0.4, 1.0], [0.16, 1.07], [0.12, 1.08]].map(([x, y]) => [x * r, y * r]), LEAD, 32));
  g.add(cyl(r * 0.1, r * 0.13, r * 0.22, WH, 0, r * 1.07, 0, 10), cyl(r * 0.17, r * 0.17, r * 0.04, WH, 0, r * 1.29, 0, 10));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 10, 8), WH), 0, r * 1.41, 0));
  return g;
}

// A row of balusters between x0 and x1 at height y and depth z, pushed onto an inst() list.
const balusters = (list, x0, x1, y, z, h = 0.72) => { for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.34) list.push([x, y, z, 0.13, h, 0.13]); };

// One stretch of the outer wall, len long, facing +z with its face at z = 0 and its verandahs
// running V back from it: the ground storey's arcade with moulded rings and keystones, paired
// columns on the first floor, single ones twice as close on the second, a balustrade to each, the
// cornice and the parapet. Doors stand in the back wall of every bay.
export function facade(len, parapet = true) {
  const { G, F, S, T, V } = RB, g = new THREE.Group(), n = Math.max(1, Math.round(len / 3.7)), p = len / n;
  const holes = [], cols = [], blocks = [], bal = [], doors = [], ring = headRing(2.3, 4.3, 'round', 0.26, 0.07, TR);
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    holes.push([x, 0, 2.3, 4.3, 'round']);
    g.add(at(ring.clone(), x, 0, 0));
    blocks.push([x, 4.12, 0.08, 0.34, 0.62, 0.2]);
    for (const [y, h] of [[0, 3.1], [G + 0.35, 3.0], [G + F + 0.35, 2.8]]) doors.push([x, y, -V + 0.04, 1.35, h, 0.06]);
    for (const [y, hh] of [[G, F], [G + F, S]]) {
      // The balustrade of the bay, its dado and rail.
      balusters(bal, x - p / 2 + 0.5, x + p / 2 - 0.5, y + 0.5, -0.35);
      blocks.push([x, y + 0.35, -0.35, p - 0.9, 0.15, 0.3], [x, y + 1.22, -0.35, p - 0.9, 0.13, 0.34]);
      if (hh === S) cols.push([x, y + 0.35, -0.35, 0.36, S - 1.3, 0.36]);
    }
  }
  for (let k = 0; k <= n; k++) {
    const x = -len / 2 + k * p, e = k === 0 ? 0.3 : k === n ? -0.3 : 0;
    // First floor: a pair of columns on a pedestal at each pier. Second floor: a single column.
    for (const s of [-0.36, 0.36]) cols.push([x + e + s, G + 1.35, -0.35, 0.44, F - 2.3, 0.44]);
    blocks.push([x + e, G + 0.35, -0.35, 1.3, 1.0, 0.62], [x + e, G + F - 0.95, -0.35, 1.36, 0.16, 0.66]);
    cols.push([x + e, G + F + 1.35, -0.35, 0.48, S - 2.3, 0.48]);
    blocks.push([x + e, G + F + 0.35, -0.35, 0.78, 1.0, 0.62], [x + e, G + F + S - 0.95, -0.35, 0.8, 0.16, 0.66]);
    // The pier of the arcade, rusticated in three bands, and its impost.
    blocks.push([x + e, 2.95, 0.04, p - 2.3 - 0.1, 0.22, 0.14]);
  }
  g.add(at(cutSlab(len, G, holes, 0.8, WH), 0, 0, -0.8));
  // Floors, entablatures and cornices: the top one deepest, on a row of blocks.
  for (const [y, hh] of [[G, F], [G + F, S]]) {
    g.add(box(len, 0.35, V - 0.02, WH, 0, y, -V / 2), box(len, 0.8, 0.7, WH, 0, y + hh - 0.8, -0.38));
    g.add(box(len, 0.2, 1.0, TR, 0, y - 0.08, -0.36));
  }
  g.add(box(len, 0.24, 1.5, TR, 0, T - 0.12, -0.2), box(len, 0.16, 1.8, WH, 0, T + 0.12, -0.2));
  for (let x = -len / 2 + 0.4; x < len / 2 - 0.2; x += 0.75) blocks.push([x, T - 0.42, 0.26, 0.26, 0.3, 0.5]);
  if (parapet) {
    g.add(box(len, 0.2, 0.4, WH, 0, T + 0.28, -0.5), box(len, 0.14, 0.44, TR, 0, T + 1.2, -0.5));
    for (let k = 0; k <= n; k++) blocks.push([-len / 2 + k * p + (k === 0 ? 0.3 : k === n ? -0.3 : 0), T + 0.28, -0.5, 0.6, 1.2, 0.5]);
    for (let k = 0; k < n; k++) balusters(bal, -len / 2 + k * p + 0.3, -len / 2 + (k + 1) * p - 0.3, T + 0.48, -0.5);
  }
  g.add(inst(unitCyl(detail.low ? 8 : 12), cols, WH), inst(unitBox(), blocks, TR), inst(unitBox(), doors, SHADE));
  if (!detail.low) g.add(inst(unitCyl(6), bal, WH));
  else for (const [y, hh] of [[G, F], [G + F, S]]) g.add(box(len - 1, 0.72, 0.1, TR, 0, y + 0.5, -0.35));
  return g;
}

// A window in a moulded surround on a wall at z = 0: round-headed on the ground floor, flat with
// a cornice hood above.
function win(w, h, round) {
  const g = windowFrame(w, h, TR, { shape: round ? 'round' : 'flat', frame: 0.24, back: GLASS });
  if (!round) g.add(box(w + 1.0, 0.16, 0.34, TR, 0, h + 0.42, 0.17), box(w + 0.6, 0.18, 0.2, WH, 0, h + 0.24, 0.1));
  return g;
}

// A corner pavilion, PW square: three storeys of windows between corner pilasters, an attic with
// a round light to each side, and the dome on its eight-sided drum.
function pavilion() {
  const { G, F, T, PW } = RB, g = new THREE.Group(), h = T + 0.3, aw = PW - 2.2, ah = 3.6;
  g.add(box(PW, h, PW, WH));
  for (const [y, hh, pr] of [[G - 0.1, 0.3, 0.14], [G + F - 0.1, 0.3, 0.14], [T - 0.4, 0.4, 0.3], [T, 0.3, 0.55]]) g.add(beltCourse(PW, PW, y, hh, pr, TR));
  for (const a of FACES) {
    for (const s of [-2.3, 2.3]) {
      g.add(onFace(at(win(1.5, 3.4, true), 0, 0.9, 0), a, PW / 2, s), onFace(at(win(1.4, 2.9, false), 0, G + 1.2, 0), a, PW / 2, s), onFace(at(win(1.4, 2.7, false), 0, G + F + 1.1, 0), a, PW / 2, s));
    }
    for (const s of [-1, 0, 1]) g.add(onFace(box(0.8, h - 0.4, 0.16, TR, s * (PW / 2 - 0.4), 0, 0.08), a, PW / 2));
    // The attic's face: a round light between pilasters.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.14, 6, 20), TR), eye = cyl(0.85, 0.85, 0.06, GLASS, 0, 0, 0, 20);
    eye.rotation.x = Math.PI / 2;
    g.add(onFace(at(ring, 0, h + 1.9, 0.04), a, aw / 2), onFace(at(eye, 0, h + 1.9, 0.02), a, aw / 2));
    for (const s of [-1, 1]) g.add(onFace(box(0.6, ah, 0.14, TR, s * (aw / 2 - 0.3), h + 0.02, 0.07), a, aw / 2));
  }
  g.add(box(aw, ah, aw, WH, 0, h, 0), beltCourse(aw, aw, h + ah - 0.3, 0.3, 0.4, TR), box(aw + 0.5, 0.2, aw + 0.5, WH, 0, h + ah + 0.02, 0));
  const drum = cyl(3.0, 3.1, 1.7, WH, 0, h + ah + 0.2, 0, 8);
  drum.rotation.y = Math.PI / 8;
  g.add(drum, cyl(3.3, 3.3, 0.22, TR, 0, h + ah + 1.9, 0, 24), at(riponDome(3.0), 0, h + ah + 2.12, 0));
  // An urn-like block at each corner of the pavilion's cornice and of the attic.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.7, 1.3, 0.7, WH, sx * (PW / 2 - 0.2), h + 0.3, sz * (PW / 2 - 0.2)), box(0.9, 0.14, 0.9, TR, sx * (PW / 2 - 0.2), h + 1.6, sz * (PW / 2 - 0.2)));
  return mergeByMaterial(g);
}

// The clock tower from the roof up (y = 0 at the plinth): the shaft with a tall window to each
// side, the clock stage, the lantern of eight columns and the dome. The dials are in the detail file.
function tower() {
  const { T, TW, TOP, P } = RB, g = new THREE.Group(), y1 = 25.5, y2 = 31.6, cw = TW - 1.0;
  g.add(box(TW, y1 - T + 3, TW, WH, 0, T - 3, 0), beltCourse(TW, TW, T + 1.4, 0.3, 0.2, TR), beltCourse(TW, TW, y1 - 0.5, 0.5, 0.35, TR), box(TW + 1.3, 0.22, TW + 1.3, WH, 0, y1, 0));
  g.add(box(cw, y2 - y1, cw, WH, 0, y1 + 0.2, 0), beltCourse(cw, cw, y2 - 0.4, 0.45, 0.35, TR), box(cw + 1.2, 0.22, cw + 1.2, WH, 0, y2 + 0.2, 0));
  for (const a of FACES) {
    g.add(onFace(at(win(1.7, 4.6, true), 0, T + 2.4, 0), a, TW / 2));
    for (const s of [-1, 1]) g.add(onFace(box(1.0, y1 - T - 1.9, 0.18, TR, s * (TW / 2 - 0.5), T + 1.7, 0.09), a, TW / 2), onFace(box(0.9, y2 - y1 - 0.5, 0.16, TR, s * (cw / 2 - 0.45), y1 + 0.2, 0.08), a, cw / 2));
    // The square frame the dial sits in.
    g.add(onFace(box(3.8, 3.8, 0.1, TR, 0, y1 + 1.05, 0.05), a, cw / 2));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(cyl(0.34, 0.42, 1.5, WH, sx * (TW / 2 - 0.1), y1 + 0.22, sz * (TW / 2 - 0.1), 8), at(new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), WH), sx * (TW / 2 - 0.1), y1 + 1.95, sz * (TW / 2 - 0.1)));
    g.add(cyl(0.3, 0.38, 1.3, WH, sx * (cw / 2), y2 + 0.42, sz * (cw / 2), 8), at(new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), WH), sx * (cw / 2), y2 + 1.95, sz * (cw / 2)));
  }
  // The lantern: an eight-sided core with a dark arch to each face, ringed by eight columns.
  const y3 = y2 + 0.42, lh = 5.0, core = cyl(2.5, 2.5, lh, WH, 0, y3, 0, 8);
  core.rotation.y = Math.PI / 8;
  g.add(cyl(3.9, 4.0, 0.5, WH, 0, y3 - 0.02, 0, 8).rotateY(Math.PI / 8), core);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.add(onFace(at(windowFrame(1.0, 3.3, TR, { shape: 'round', frame: 0.14, back: SHADE }), 0, y3 + 0.9, 0), a, 2.32));
    g.add(cyl(0.26, 0.3, lh - 0.5, WH, Math.sin(a + Math.PI / 8) * 3.3, y3 + 0.48, Math.cos(a + Math.PI / 8) * 3.3, 10));
  }
  g.add(cyl(3.75, 3.75, 0.5, WH, 0, y3 + lh, 0, 24), cyl(4.0, 4.0, 0.2, TR, 0, y3 + lh + 0.5, 0, 24), cyl(3.1, 3.2, 0.7, WH, 0, y3 + lh + 0.7, 0, 24));
  // The dome, scaled so that its ball stands TOP above the lawn.
  const dy = y3 + lh + 1.4, r = (TOP - P - dy) / 1.5;
  g.add(at(riponDome(r), 0, dy, 0));
  return mergeByMaterial(g);
}

export function buildRiponBuilding() {
  const g = new THREE.Group(), f = at(new THREE.Group(), 0, RB.P, 0), { W, D, V, P, G, F, S, T, PW, CW, CZ, TW, TZ } = RB;
  g.add(f);
  const hx = W / 2, hz = D / 2, px = hx - PW / 2 + 1, pz = hz - PW / 2 + 1, b = new THREE.Group();
  // The plinth, the core behind the verandahs and its flat roof.
  g.add(part('plinth', box(W + 3, P, D + 3, TR, 0, 0, 0)));
  b.add(part('hall', box(W - 2 * V, T, D - 2 * V, WH), box(W - 2, 0.3, D - 2, ROOF, 0, T + 0.02, 0)));
  // The verandahs between the corner pavilions and the frontispiece, and the pavilions.
  const fx0 = CW / 2, fx1 = px - PW / 2, walls = new THREE.Group();
  for (const s of [-1, 1]) {
    walls.add(onFace(facade(fx1 - fx0), 0, hz, s * (fx0 + fx1) / 2));
    walls.add(onFace(facade(2 * (pz - PW / 2)), s * Math.PI / 2, hx));
    for (const sz of [-1, 1]) f.add(at(pavilion(), s * px, 0, sz * pz));
  }
  walls.add(onFace(facade(2 * fx1), Math.PI, hz));
  f.add(walls);
  // The frontispiece: three tall arches to the carriage porch, the two upper verandahs between
  // solid ends, and a pediment over the cornice.
  const c = new THREE.Group(), cz = hz + CZ, ends = 3.4, mid = CW - 2 * ends;
  c.add(box(CW - 0.6, T, CZ + V, WH, 0, 0, hz - V + (CZ + V) / 2 - 0.4));
  c.add(at(facade(mid, false), 0, 0, cz));
  for (const s of [-1, 1]) {
    const x = s * (CW / 2 - ends / 2);
    c.add(box(ends, T + 0.3, 1.0, WH, x, 0, cz - 0.5), box(ends + 0.3, 0.3, 1.3, TR, x, G - 0.1, cz - 0.5), box(ends + 0.3, 0.3, 1.3, TR, x, G + F - 0.1, cz - 0.5));
    c.add(at(win(1.3, 3.2, true), x, 0.9, cz), at(win(1.2, 2.8, false), x, G + 1.2, cz), at(win(1.2, 2.6, false), x, G + F + 1.1, cz));
    for (const e of [-1, 1]) c.add(box(0.6, T, 0.16, TR, x + e * (ends / 2 - 0.3), 0, cz + 0.08));
    // The returns of the frontispiece.
    c.add(box(1.0, T + 0.3, CZ, WH, s * (CW / 2 - 0.5), 0, hz + CZ / 2 - 0.5), onFace(at(win(1.2, 2.8, false), 0, G + 1.2, 0), s * Math.PI / 2, CW / 2, -s * (hz + CZ / 2 - 0.4)));
  }
  c.add(box(CW + 1.2, 0.3, 1.8, TR, 0, T, cz - 0.3), box(CW + 0.6, 0.9, 1.0, WH, 0, T + 0.3, cz - 0.5));
  c.add(at(pediment(CW + 1.0, 3.4, 1.2, WH, TR), 0, T + 1.2, cz - 1.1));
  f.add(mergeByMaterial(c));
  f.add(at(steps(mid + 2, P, 4, TR, 0.4), 0, -P, cz));
  f.add(at(tower(), 0, 0, hz - TZ + TW / 2));
  // Smaller towers behind the pediment's ends, either side of the clock tower's foot.
  const lesser = new THREE.Group();
  for (const s of [-1, 1]) {
    lesser.add(part('tower', box(4.6, 3.6, 4.6, WH, s * 10.6, T + 0.3, hz - 4), beltCourse(4.6, 4.6, T + 3.6, 0.3, 0.3, TR).translateX(s * 10.6).translateZ(hz - 4)));
    lesser.add(part('tower', cyl(1.9, 2.0, 1.1, WH, s * 10.6, T + 4.2, hz - 4, 8), at(riponDome(1.9), s * 10.6, T + 5.3, hz - 4)));
  }
  b.add(lesser);
  f.add(mergeByMaterial(b));
  addDetails(f, g);
  // The home view: the white south front and its clock tower from across the lawn, a little to
  // one side.
  return { views: VIEWS, group: g, focus: f, view: [0.36, 0.14, 1], zoom: 0.62, target: [0, 14, 0] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the street', pos: [-13, 4.2, 80], target: [0.0, 20, 1.0], fov: 52 },
  { id: 'tower', name: 'Clock tower', box: [-8, 16, -6, 8, 47, 16], az: 20, el: 6 },
  { id: 'centre', name: 'Central bay', box: [-14, 0, 4, 14, 24, 21], az: 15, el: 6 },
  { id: 'along', name: 'Along the front', pos: [-55, 10, 46], target: [-4.4, 19, 16], fov: 38 },
];
