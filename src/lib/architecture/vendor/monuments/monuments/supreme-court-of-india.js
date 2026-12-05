import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, cyl, at, onFace, FACES, inst, unitBox, unitCyl, curvedBand, chhatri } from '../helpers.js';
import { mergeByMaterial, chhajja, chhajjaRing, jali, columnTrim, windowFrame } from '../parts/components.js';
import { column, drum, domeShell } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/supreme-court-of-india.js';
import { detail } from '../detail.js';

// The Supreme Court of India, Tilak Marg, New Delhi (foundation stone 1954, opened 1958), designed
// by Ganesh Bhikaji Deolalikar of the Central Public Works Department in the red and buff
// sandstone of Lutyens' Delhi. After the court's own account of the building (sci.gov.in, History)
// and photographs of its front and from the air: the plan is a pair of scales. The central wing,
// with the Chief Justice's court under the dome (27.6 m to its crown), is the middle of the beam;
// the beam runs out either side as two-storey ranges behind colonnaded verandahs; and each end
// curls forward into a semicircular wing, the pan. The whole stands on a high plinth, with a broad
// flight of steps up to a porch of tall columns before the central wing, and chhatris on the roofs.
// The dome is the shallow "sola topi" its critics called it, on a drum ringed with colonnettes.
// The plot is 17 acres; the front as modelled is about 210 m from pan to pan (the 1979 and 1994
// wings behind are left out). The front faces +z. Shared with the detail file through SC.
export const SC = { P: 2, F1: 7, T: 12, BX: 72, BD: 16, CW: 44, CD: 36, DZ: -4, PZ: 20, CH: 16, RM: 26, PC: 26, vd: 2.4 };
export const RED = M.red, BUFF = M.buff, CREAM = M.cream, ROOF = mat('#a89c8a', 0.95);

// Windows on a plain wall, instanced: spots are [x, y, z, turn], the middle of each sill on the
// wall's face; each is a dark opening w × h between buff jambs, on a sill and under a hood.
export function windows(spots, w, h, trim = BUFF) {
  const dark = [], frame = [];
  for (const [x, y, z, ry = 0] of spots) {
    const sx = Math.sin(ry), cz = Math.cos(ry);
    dark.push([x, y, z, w, h, 0.06, ry]);
    frame.push([x + sx * 0.08, y - 0.18, z + cz * 0.08, w + 0.5, 0.18, 0.3, ry], [x + sx * 0.12, y + h, z + cz * 0.12, w + 0.7, 0.2, 0.4, ry]);
    for (const e of [-1, 1]) frame.push([x + cz * e * (w / 2 + 0.1) + sx * 0.03, y, z - sx * e * (w / 2 + 0.1) + cz * 0.03, 0.2, h, 0.14, ry]);
  }
  return new THREE.Group().add(inst(unitBox(), dark, M.recess), inst(unitBox(), frame, trim));
}

// One stretch of the beam's front, len long, facing +z with its face at z = 0 and the verandahs
// running vd back from it: round buff columns on the plinth, square piers and a pierced balustrade
// on the first floor, doors at the back of both, a deep eave and the parapet.
export function range(len) {
  const { P, F1, T, vd } = SC, g = new THREE.Group(), n = Math.round(len / 3.4), p = len / n;
  const cols = [], piers = [], doors = [];
  for (let k = 0; k <= n; k++) {
    const x = -len / 2 + k * p;
    cols.push([x, P, -0.5, 0.64, F1 - P - 0.5, 0.64]);
    piers.push([x, F1 + 0.3, -0.5, 0.6, T - F1 - 0.9, 0.6]);
    if (k < n) doors.push([x + p / 2, P + 0.05, -vd + 0.03, 1.3, 3.0, 0.06], [x + p / 2, F1 + 0.35, -vd + 0.03, 1.3, 2.8, 0.06]);
  }
  g.add(inst(unitCyl(12), cols, BUFF), columnTrim(cols, BUFF), inst(unitBox(), piers, BUFF), inst(unitBox(), doors, M.recess));
  g.add(box(len, 0.5, 1, RED, 0, F1 - 0.5, -0.5), box(len, 0.3, vd, BUFF, 0, F1, -vd / 2), box(len, 0.9, 0.12, jali(BUFF), 0, F1 + 0.3, -0.3));
  g.add(box(len, 1.7, 1, RED, 0, T - 0.6, -0.5), at(chhajja(len, 1.3, 0.4, 0.14, BUFF), 0, T + 0.3, 0.02));
  return g;
}

// A pan: the half ring a beam end curls forward into, on the side s. Its middle line is RM from
// the centre (s·BX, PC); the verandahs are on the inner, concave side, which looks onto the pan's
// own round lawn, and windows on the outer. Curved walls are built as continuous bands.
function pan(s) {
  const { P, F1, T, BX, BD, RM, PC, vd } = SC, g = new THREE.Group(), h = BD / 2, N = 40;
  const pt = (t, r) => [s * BX + s * r * Math.sin(t), PC - r * Math.cos(t)], pts = [];
  for (let k = 0; k <= N; k++) { const t = (k / N) * Math.PI; pts.push([...pt(t, RM), s * Math.sin(t), -Math.cos(t)]); }
  const band = (a, b, y0, y1, m) => g.add(curvedBand(pts, a, b, y0, y1, m));
  band(-h - 0.6, h + 0.6, 0, P, RED); band(-h + vd, h, P, T, RED); band(-h + 1, h - 0.5, T, T + 0.3, ROOF);
  band(-h, -h + 1, F1 - 0.5, F1, RED); band(-h - 0.02, -h + vd, F1, F1 + 0.3, BUFF); band(-h + 0.24, -h + 0.36, F1 + 0.3, F1 + 1.2, jali(BUFF));
  band(-h, -h + 1, T - 0.6, T + 1.1, RED); band(h - 0.5, h, T, T + 1.1, RED);
  band(-h - 1.2, -h - 0.02, T + 0.1, T + 0.28, BUFF); band(h + 0.02, h + 1.2, T + 0.1, T + 0.28, BUFF);
  band(h + 0.02, h + 0.2, F1 - 0.3, F1, BUFF);
  // The colonnade round the inside, its doors, and the windows round the outside.
  const cols = [], piers = [], doors = [], wins = [], nc = 22, nw = 30;
  for (let k = 0; k <= nc; k++) {
    const t = (k / nc) * Math.PI, ry = Math.atan2(-s * Math.sin(t), Math.cos(t)), [x, z] = pt(t, RM - h + 0.5);
    cols.push([x, P, z, 0.64, F1 - P - 0.5, 0.64, ry]); piers.push([x, F1 + 0.3, z, 0.6, T - F1 - 0.9, 0.6, ry]);
    if (k < nc) { const u = t + Math.PI / nc / 2, [dx, dz] = pt(u, RM - h + vd), dr = Math.atan2(-s * Math.sin(u), Math.cos(u)); doors.push([dx, P + 0.05, dz, 1.2, 3, 0.06, dr], [dx, F1 + 0.35, dz, 1.2, 2.8, 0.06, dr]); }
  }
  for (let k = 0; k < nw; k++) {
    const t = ((k + 0.5) / nw) * Math.PI, ry = Math.atan2(s * Math.sin(t), -Math.cos(t)), [x, z] = pt(t, RM + h);
    wins.push([x, P + 1.3, z, ry], [x, F1 + 1.2, z, ry]);
  }
  g.add(inst(unitCyl(12), cols, BUFF), columnTrim(cols, BUFF), inst(unitBox(), piers, BUFF), inst(unitBox(), doors, M.recess), windows(wins, 1.4, 2.5));
  return g;
}

// A pavilion at each end of a pan (where it leaves the beam, and at its tip): a block a little
// higher than the ranges, w × d, with windows on two floors, an eave, a parapet and a chhatri.
function pavilion(w, d) {
  const { P, F1, T } = SC, g = new THREE.Group(), top = T + 1.6, spots = [];
  g.add(box(w + 1.2, P, d + 1.2, RED), box(w, top + 1.3 - P, d, RED, 0, P, 0), box(w - 1.2, 0.1, d - 1.2, ROOF, 0, top + 1.3, 0));
  for (const a of FACES) {
    const len = Math.abs(Math.sin(a)) > 0.5 ? d : w, dist = (Math.abs(Math.sin(a)) > 0.5 ? w : d) / 2;
    g.add(onFace(at(chhajja(len + 0.4, 1.2, 0.38, 0.14, BUFF), 0, top + 0.3, 0), a, dist + 0.02), onFace(box(len + 0.3, 0.3, 0.2, BUFF, 0, F1 - 0.3, 0.1), a, dist));
    for (let k = 0, n = Math.round(len / 3.6); k < n; k++) for (const y of [P + 1.3, F1 + 1.2]) {
      const lat = -len / 2 + (k + 0.5) * (len / n);
      spots.push([Math.sin(a) * dist + Math.cos(a) * lat, y, Math.cos(a) * dist - Math.sin(a) * lat, a]);
    }
  }
  g.add(at(chhatri(1.7, 5, BUFF, CREAM), 0, top + 1.3, 0));
  return new THREE.Group().add(mergeByMaterial(g), windows(spots, 1.4, 2.6));
}

// The dome over the Chief Justice's court, on y = 0 at the central wing's roof: a square base, the
// drum in a ring of colonnettes under a round eave, and the shallow dome with its finial.
function dome() {
  const g = new THREE.Group();
  g.add(box(18, 1.8, 18, RED), box(18.5, 0.3, 18.5, BUFF, 0, 1.8, 0), cyl(7.5, 7.5, 0.35, BUFF, 0, 2.1, 0, 48));
  g.add(at(drum(6.3, 3.4, RED, { trim: BUFF, windows: 12, win: { w: 1.1, h: 2.2, y: 0.55, frame: 0.16, screen: jali(BUFF), phase: 0.5 }, columns: { n: 24, R: 7, r: 0.21, h: 3.1, trim: false } }), 0, 2.45, 0));
  g.add(cyl(7.3, 7.3, 0.3, BUFF, 0, 5.55, 0, 48), chhajjaRing(6.6, 8.3, 6.15, 0.4, 0.12, BUFF, 48), cyl(6.5, 6.9, 0.85, BUFF, 0, 5.85, 0, 48));
  const shell = domeShell(6.3, CREAM, { profile: 'shallow' });
  g.add(at(shell, 0, 6.7, 0), cyl(0.5, 0.8, 0.3, BUFF, 0, 6.7 + shell.userData.top - 0.02, 0, 16));
  return g;
}

export function buildSupremeCourtOfIndia() {
  const g = new THREE.Group(), f = new THREE.Group(), { P, F1, T, BX, BD, CW, CD, DZ, PZ, CH, RM, PC, vd } = SC, hb = BD / 2;
  g.add(f);

  /* The beam: a two-storey range either side of the central wing, verandahs to the front and
     windows to the back, ending in a pavilion where the pan begins. */
  const b = new THREE.Group(), rear = [];
  for (const s of [-1, 1]) {
    const x0 = CW / 2, len = BX - 5 - x0, xc = s * (x0 + len / 2);
    b.add(box(len, P, BD + 1.2, RED, xc, 0, 0), box(len, T - P, BD - vd, RED, xc, P, -vd / 2), box(len, 1.1, 0.5, RED, xc, T, -hb + 0.25), box(len - 0.6, 0.3, BD - 1.4, ROOF, xc, T, 0));
    b.add(at(chhajja(len, 1.2, 0.38, 0.14, BUFF), xc, T + 0.3, -hb - 0.02).rotateY(Math.PI));
    f.add(at(range(len), xc, 0, hb));
    for (let k = 0, n = Math.round(len / 3.4); k < n; k++) for (const y of [P + 1.3, F1 + 1.2]) rear.push([xc - len / 2 + (k + 0.5) * (len / n), y, -hb, Math.PI]);
    f.add(pan(s), at(pavilion(10, BD + 2), s * BX, 0, 0), at(pavilion(10, BD + 2), s * (BX - 4), 0, PC + RM));
    // A short flight up to each verandah, midway along it.
    b.add(at(steps(9, P, 10, BUFF, 0.36), xc, 0, hb + 0.6));
  }
  f.add(mergeByMaterial(b), windows(rear, 1.4, 2.5));

  /* The central wing: a taller block standing forward of the beam, the porch of eight columns at
     the head of the steps, chhatris on its corners and the dome over the middle. */
  const c = new THREE.Group(), hd = CD / 2, pd = PZ - (DZ + hd), side = [];
  c.add(box(CW + 1.2, P, CD + 1.2, RED), box(CW, CH + 1.3 - P, CD, RED, 0, P, 0), box(CW - 1.2, 0.1, CD - 1.2, ROOF, 0, CH + 1.3, 0));
  for (const a of FACES) {
    const along = Math.abs(Math.sin(a)) > 0.5, len = along ? CD : CW, dist = along ? CW / 2 : hd;
    c.add(onFace(at(chhajja(len + 0.4, 1.5, 0.45, 0.16, BUFF), 0, CH + 0.3, 0), a, dist + 0.02), onFace(box(len + 0.3, 0.35, 0.22, BUFF, 0, T, 0.11), a, dist));
    // Small windows in the attic over the ranges' roofs, and two floors of them at the back.
    for (let k = 0, n = Math.round(len / 3.6); k < n; k++) {
      const lat = -len / 2 + (k + 0.5) * (len / n), q = (y) => [Math.sin(a) * dist + Math.cos(a) * lat, y, DZ + Math.cos(a) * dist - Math.sin(a) * lat, a];
      if (a !== 0 || Math.abs(lat) > 16) side.push(q(T + 1.3));
      if (a === Math.PI || (a === 0 && Math.abs(lat) > 16) || (along && Math.abs(q(0)[2]) > hb + 1.5)) side.push(q(P + 1.3), q(F1 + 1.2));
    }
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) c.add(at(chhatri(2, 5.6, BUFF, CREAM), x * (CW / 2 - 3.4), CH + 1.3, z * (hd - 3.4)));
  // The porch: its floor, the wall behind with three tall doors under a row of windows, the
  // columns between two piers, the entablature and the attic over it.
  c.add(part('portico', box(31, P, pd + 0.5, RED, 0, 0, hd + pd / 2)));
  for (const x of [-9, 0, 9]) c.add(at(windowFrame(x ? 2.4 : 3, x ? 5 : 5.6, BUFF, { shape: 'round', frame: 0.3 }), x, P + 0.05, hd + 0.02));
  for (let k = -3; k <= 3; k++) c.add(at(windowFrame(1.5, 2.2, BUFF, { shape: 'flat', frame: 0.2 }), k * 4, 8.6, hd + 0.02));
  for (let k = 0; k < 8; k++) c.add(at(column(0.62, 9.4, BUFF), -12.25 + k * 3.5, P, hd + pd - 1.2));
  for (const s of [-1, 1]) c.add(part('portico', box(1.8, 9.4, 1.8, RED, s * 14.6, P, hd + pd - 1.2), box(2.1, 0.3, 2.1, BUFF, s * 14.6, P + 9.1, hd + pd - 1.2)));
  c.add(box(31.2, 1.5, 2.3, BUFF, 0, 11.4, hd + pd - 1.2), box(31.2, 0.4, pd - 2.3, RED, 0, 12.5, hd + (pd - 2.3) / 2), at(chhajja(31.4, 1.3, 0.4, 0.15, BUFF), 0, 13.25, hd + pd - 0.03));
  c.add(box(31.2, 1.6, 1, RED, 0, 12.9, hd + pd - 0.55), box(31.5, 0.25, 1.2, BUFF, 0, 14.5, hd + pd - 0.55));
  // The steps, between cheek walls.
  c.add(at(steps(27.4, P, 12, BUFF, 0.42), 0, 0, hd + pd + 0.25));
  for (const s of [-1, 1]) c.add(box(1.8, P + 0.5, 5.6, RED, s * 14.6, 0, hd + pd + 2.8), box(2.1, 0.25, 5.9, BUFF, s * 14.6, P + 0.5, hd + pd + 2.8));
  c.add(at(dome(), 0, CH, 0));
  f.add(at(mergeByMaterial(c), 0, 0, DZ), windows(side, 1.4, 2.4));

  addDetails(f, g);
  // The home view: from the lawn before the steps, raised enough to show the plan of the scales.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.2, 1.2], zoom: 0.46 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the lawn', pos: [12, 2.5, 115], target: [0.0, 13, 19], fov: 52 },
  { id: 'dome', name: 'Dome', box: [-9, 16, -13, 9, 31, 5], az: 25, el: 12 },
  { id: 'portico', name: 'Portico', box: [-18, 0, 10, 18, 14, 26], az: 20, el: 8 },
  { id: 'scales', name: 'Wings like scales', box: [-106, 0, -24, 106, 31, 62], az: 0, el: 50 },
];
