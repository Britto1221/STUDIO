import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, photo, box, cyl, at, onFace, inst, unitBox, unitCyl } from '../helpers.js';
import { mergeByMaterial, pilasters } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { classicalDoor, porch, pediment, balustrade, drum, domeShell, lantern } from '../parts/colonial.js';
import { addDetails } from '../details/patna-high-court.js';
import { detail } from '../detail.js';

// Patna High Court (foundation stone 1 December 1913, opened 3 February 1916), after photographs
// of its north front on Bailey Road: a long two-storey building on a U-shaped plan in the
// Palladian manner, of brick plastered and washed cream. The front is a verandah on both floors,
// round arches below and a colonnade of plain Doric columns above, between a central block and
// two end pavilions that stand forward under pediments. At the centre a portico of tall Doric
// columns carries a pediment; behind it, over the central (Marble) hall, a dome on an eight-sided
// drum with a lantern. Two ranges run back from the ends of the front.
// No survey is published: the front is taken as 140 m long with storeys of about 6 m, from the
// count of its bays in photographs. The front faces +z, the verandah's face at z = 0. Shared with
// the detail file through PH.
export const PH = { W: 140, D: 17, PL: 0.9, G: 6.2, H: 12.6, PAR: 1.3, vd: 2.8, CW: 34, CZ: 5, CH: 15, PW: 22, PD: 7.5, EW: 16, EP: 3.5, RW: 17, BACK: 54, DZ: -5 };
export const CREAM = photo(mat('#eee4c6', 0.86), 'plaster'), WHITE = mat('#f6f2e8', 0.8), DOME = mat('#e6e1d2', 0.7), ROOF = mat('#b3ab99', 0.9);

// One stretch of the verandahs, len long, facing +z with its face at z = 0 and running vd back:
// an arcade of round arches on the ground floor; on the first floor Doric columns over the piers
// with a balustrade between them and the doors of the court rooms in the wall behind; an
// entablature, a cornice and a parapet.
export function verandah(len, fine = true) {
  const { G, H, PAR, vd } = PH, g = new THREE.Group(), n = Math.round(len / 3.9), p = len / n, sh = [], caps = [], doors = [], trim = [];
  g.add(at(arcadeSkin(len, G, cellRow(n, p, 0, 2.5, 4.7), vd, CREAM, { trim: WHITE, pointed: false, fill: 'room', ring: fine }), 0, 0, -vd));
  g.add(box(len, 0.35, vd - 0.04, WHITE, 0, G, -vd / 2), box(len + 0.02, 0.3, 0.3, WHITE, 0, G - 0.32, 0.1));
  const y0 = G + 0.35, ch = H - 1.1 - y0;
  for (let k = 0; k <= n; k++) {
    const x = -len / 2 + k * p, xx = k === 0 ? x + 0.4 : k === n ? x - 0.4 : x;
    sh.push([xx, y0 + 0.3, -0.55, 0.62, ch - 0.6, 0.62]);
    caps.push([xx, y0, -0.55, 0.95, 0.3, 0.95], [xx, y0 + ch - 0.3, -0.55, 0.95, 0.3, 0.95]);
    if (fine) trim.push([x, 0, 0.07, 0.75, G - 0.32, 0.14]);
  }
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    doors.push([x, y0, -vd + 0.03, 1.5, 3.3, 0.06]);
    trim.push([x, y0 + 3.3, -vd + 0.08, 2.0, 0.22, 0.16], [x - 0.84, y0, -vd + 0.06, 0.18, 3.3, 0.12], [x + 0.84, y0, -vd + 0.06, 0.18, 3.3, 0.12]);
  }
  g.add(inst(unitCyl(14), sh, WHITE), inst(unitBox(), caps, WHITE), inst(unitBox(), doors, M.recess), inst(unitBox(), trim, WHITE));
  if (fine) g.add(at(balustrade(len - 1.2, 0.95, WHITE), 0, y0, -0.2));
  else g.add(box(len - 1.2, 0.95, 0.16, WHITE, 0, y0, -0.2));
  g.add(box(len, 1.1, 1.0, WHITE, 0, H - 1.1, -0.55), box(len + 0.02, 0.25, vd, ROOF, 0, H - 0.26, -vd / 2), box(len + 0.3, 0.35, 1.7, WHITE, 0, H, -0.3));
  g.add(box(len, PAR, 0.45, CREAM, 0, H + 0.35, -0.5), box(len + 0.04, 0.2, 0.7, WHITE, 0, H + 0.35 + PAR, -0.5));
  return g;
}

// An end pavilion EW wide, standing forward of the verandahs: three bays between four pilasters
// through both floors, arched windows below and pedimented ones above, under a pediment.
function pavilion() {
  const { EW, G, H, PAR } = PH, g = new THREE.Group();
  for (const x of [-4.6, 0, 4.6]) {
    g.add(at(classicalDoor(1.9, 4.2, { m: CREAM, trim: WHITE, fill: x ? 'glass' : 'door', top: null, depth: 0.3 }), x, x ? 1.0 : 0, 0.02));
    g.add(at(classicalDoor(1.8, 3.6, { m: CREAM, trim: WHITE, shape: 'flat', fill: 'glass', top: 'pediment', depth: 0.3 }), x, G + 1.1, 0.02));
  }
  g.add(at(pilasters(EW - 1.5, 4, 0.95, H - 1.1, 0.28, WHITE), 0, 0, 0), box(EW + 0.1, 0.3, 0.3, WHITE, 0, G - 0.32, 0.1));
  g.add(box(EW + 0.2, 1.1, 0.5, WHITE, 0, H - 1.1, 0.1), box(EW + 0.9, 0.35, 1.3, WHITE, 0, H, 0.2));
  g.add(at(pediment(EW + 0.9, 3.3, 2.2, CREAM, WHITE), 0, H + 0.85, -1.35));
  g.add(box(EW, PAR, 0.5, CREAM, 0, H + 0.35, -1.6));
  return g;
}

export function buildPatnaHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), b = at(new THREE.Group(), 0, PH.PL, 0);
  g.add(f); f.add(b);
  const { W, D, PL, G, H, PAR, vd, CW, CZ, CH, PW, PD, EW, EP, RW, BACK, DZ } = PH, hx = W / 2, s = new THREE.Group(), wins = [], wtrim = [];
  // The plinth the whole building stands on.
  f.add(part('plinth', box(W + 1.2, PL, D + EP + 1.2, CREAM, 0, 0, (EP - D) / 2), box(CW + 1.2, PL, 12, CREAM, 0, 0, 6)));
  for (const sx of [-1, 1]) f.add(part('plinth', box(RW + 1.2, PL, BACK + 0.6, CREAM, sx * (hx - RW / 2), 0, -D - BACK / 2)));

  /* The front range behind its verandahs, the end pavilions, and the two ranges running back. */
  const x0 = CW / 2, x1 = hx - EW, top = H + 0.2;
  s.add(box(W - 2 * vd - 0.04, top, D - vd, CREAM, 0, 0, -(D + vd) / 2), box(W - 2 * vd - 1, 0.3, D - vd - 1, ROOF, 0, top, -(D + vd) / 2));
  for (const sx of [-1, 1]) {
    s.add(at(verandah(x1 - x0), sx * (x0 + x1) / 2, 0, 0));
    s.add(box(EW - vd, H + 0.35 + PAR, D + EP - 0.02, CREAM, sx * (hx - vd - (EW - vd) / 2), 0, (EP - D) / 2), at(pavilion(), sx * (hx - EW / 2), 0, EP));
    // The pavilion's outer side, and the range behind it with its own verandah towards the road
    // on each side.
    const side = verandah(BACK + D - 4, !detail.low);
    s.add(onFace(side, sx * Math.PI / 2, hx, sx * (4 + D + BACK - (BACK + D - 4) / 2 - 4)));
    s.add(box(RW - vd, top, BACK, CREAM, sx * (hx - vd - (RW - vd) / 2), 0, -D - BACK / 2), box(RW - vd - 1, 0.3, BACK - 1, ROOF, sx * (hx - vd - (RW - vd) / 2), top, -D - BACK / 2));
    s.add(box(vd, H + 0.35 + PAR, 4.02 + EP, CREAM, sx * (hx - vd / 2), 0, (EP - 4) / 2));
    // Windows on the faces towards the court and on the back.
    for (const y of [1.2, G + 1.3]) {
      for (let k = 0; k < 13; k++) wins.push([sx * (hx - RW - 0.02), y, -D - 2.6 - k * 4, 0.06, 2.8, 1.5]);
      for (let k = 0; k < 9; k++) wins.push([sx * (19.5 + k * 3.7), y, -D - 0.02, 1.5, 2.8, 0.06]);
      for (let k = 0; k < 4; k++) wins.push([sx * (hx - 2.4 - k * 3.8), y, -D - BACK - 0.02, 1.5, 2.8, 0.06]);
    }
  }
  for (const [x, y, z, sx, sy, sz] of wins) wtrim.push(sx < 1 ? [x - Math.sign(x) * 0.05, y - 0.15, z, 0.2, 0.15, sz + 0.4] : [x, y - 0.15, z - 0.05, sx + 0.4, 0.15, 0.2]);
  s.add(inst(unitBox(), wins, M.recess), inst(unitBox(), wtrim, WHITE));

  /* The central block: higher than the ranges and standing forward of them, a window bay each
     side of the portico; the portico of eight Doric columns under its pediment, on its steps. */
  s.add(box(CW, CH, D + CZ + 6, CREAM, 0, 0, (CZ - D - 6) / 2), box(CW + 0.8, 0.45, D + CZ + 6.8, WHITE, 0, CH, (CZ - D - 6) / 2), box(CW - 0.6, PAR, D + CZ + 5.4, CREAM, 0, CH + 0.45, (CZ - D - 6) / 2));
  s.add(box(CW + 0.3, 0.3, 0.3, WHITE, 0, G - 0.32, CZ + 0.02), box(CW + 0.3, 1.0, 0.3, WHITE, 0, CH - 1.0, CZ + 0.02));
  for (const x of [-14, 14]) {
    s.add(at(classicalDoor(2, 4.2, { m: CREAM, trim: WHITE, fill: 'glass', top: null, depth: 0.3 }), x, 1.0, CZ + 0.02));
    s.add(at(classicalDoor(1.9, 3.8, { m: CREAM, trim: WHITE, shape: 'flat', fill: 'glass', top: 'pediment', depth: 0.3 }), x, G + 1.1, CZ + 0.02));
    for (const e of [-2.4, 2.4]) s.add(box(0.9, CH - 1, 0.25, WHITE, x + e, 0, CZ + 0.14));
  }
  for (const x of [-7, 0, 7]) s.add(at(classicalDoor(1.9, 3.6, { m: CREAM, trim: WHITE, shape: 'flat', fill: 'glass', top: 'cornice', depth: 0.3 }), x, G + 1.4, CZ + 0.02));
  for (const x of [-7, 7]) s.add(at(classicalDoor(2.2, 4.4, { m: CREAM, trim: WHITE, top: null, depth: 0.35 }), x, 0.25, CZ + 0.02));
  const door = classicalDoor(3, 5, { m: CREAM, trim: WHITE, depth: 0.45, frame: 0.5, top: 'cornice' });
  f.add(at(porch(PW, PD, CH - 1.7, { m: CREAM, trim: WHITE, cols: 8, r: 0.62, top: 'pediment', door, stepsDown: PL }), 0, PL, CZ));

  /* The dome over the central hall: a square base, the eight-sided drum with a window in each
     face between pilasters, a cornice, the ribbed dome and its lantern. */
  const d = new THREE.Group(), by = CH + 0.45;
  d.add(box(17, 2.6, 17, CREAM, 0, by, 0), box(17.8, 0.4, 17.8, WHITE, 0, by + 2.6, 0));
  d.add(at(drum(6.9, 5.4, CREAM, { sides: 8, trim: WHITE, win: { w: 1.7, h: 3.4, y: 0.9, frame: 0.22 }, pilasters: { w: 0.55, d: 0.22, pair: 0.78, y: 0, h: 5.4 }, cornice: [0.4, 0.5] }), 0, by + 3, 0));
  d.add(cyl(6.6, 6.6, 0.7, CREAM, 0, by + 8.9, 0, 32));
  const shell = domeShell(6.5, DOME, { profile: 'stilted', ribs: 16 });
  d.add(at(shell, 0, by + 9.6, 0), at(lantern(1.05, 2, CREAM, { trim: WHITE }), 0, by + 9.6 + shell.userData.top - 0.1, 0));
  b.add(at(mergeByMaterial(d), 0, 0, DZ));
  b.add(mergeByMaterial(s));

  addDetails(f, g);
  // From the lawn across Bailey Road, a little to the east of the axis.
  return { views: VIEWS, group: g, focus: f, view: [0.36, 0.15, 1.1], zoom: 0.62 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the forecourt', pos: [16, 2.7, 85], target: [0.0, 16, -28], fov: 52 },
  { id: 'portico', name: 'Portico and dome', box: [-14, 0, -16, 14, 38, 16], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-88, 7.6, 57], target: [-7.1, 15, 5.5], fov: 38 },
  { id: 'wings', name: 'Rear wings', box: [-71, 0, -71, 71, 24, 14], az: 150, el: 34 },
];
