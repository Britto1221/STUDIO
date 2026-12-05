import * as THREE from 'three';
import { M, mat, mesh, box, at, onFace, FACES, inst, unitBox, surface } from '../helpers.js';
import { mergeByMaterial, gableRoof, jali } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { gothicWindow, gothicTurret, faceWindows } from '../parts/colonial.js';
import { addDetails } from '../details/calcutta-high-court.js';
import { detail } from '../detail.js';

// The Calcutta High Court (1864–72), after photographs of its south front on Esplanade Row West and
// the plan seen from the air. Walter Granville took the 13th-century Cloth Hall of Ypres for his
// model: a long front of red brick with cream stucco dressings in ranges round a court, about 130 m
// by 100 m; a vaulted cloister of pointed arches on stone columns along the ground storey, two
// floors of pointed windows in pairs over it, a pierced parapet and a steep roof; a square tower
// with an eight-sided turret at each corner standing forward at the middle of the front, under a
// steep pavilion roof (it is usually given as 180 ft, 55 m, and was never built as high as drawn,
// for the ground gave); and a pavilion with turrets and a steep roof of its own at each corner.
// The south front faces +z, at z = FZ; the tower stands forward of it. Shared with the detail file
// through HC.
export const HC = { W: 130, D: 100, FZ: 50, R: 17, G: 7.2, F1: 14.2, T: 19.2, vd: 2.6, PW: 15, PH: 23, PO: 1.5, TW: 14, TZ: 48.5, TH: 40, RH: 8.6 };
export const RED = surface(mat('#a3402e', 0.86), 'brick'), CREAM = mat('#ecdfc4', 0.85), SLATE = surface(mat('#5a5960', 0.8), 'tiles');

// A steep pavilion roof: w0 square at its foot, w1 square at its flat top, h high, on y = 0.
export function steepRoof(w0, w1, h, m) {
  const geo = new THREE.CylinderGeometry(w1 * Math.SQRT1_2, w0 * Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0).toNonIndexed();
  geo.computeVertexNormals();
  return mesh(geo, m);
}

// The bays of a face len long: [x of each bay], and the cells of its arches. Each bay has one wide
// arch of the cloister and, on each floor over it, a pair of pointed windows.
export function bays(len, pitch = 4.7) {
  const { G, F1 } = HC, n = Math.max(1, Math.round(len / pitch)), p = len / n, xs = [], low = [], up = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    xs.push(x); low.push([x, 0, Math.min(3.4, p - 1.3), 5.9, 'room']);
    for (const s of [-1, 1]) up.push([x + s * 0.98, 1.0, 1.4, 4.8, 'room'], [x + s * 0.98, F1 - G + 0.9, 1.0, 2.8, 'room']);
  }
  return { n, p, xs, low, up };
}

// One stretch of wall, len long and h high (the eaves by default), facing +z with its face at
// z = 0: the cloister vd deep behind its arches, the two floors of windows, a band at each floor,
// the corbelled cornice and the pierced parapet.
export function facade(len, { ring = true, h = HC.T, pitch = 4.7 } = {}) {
  const { G, F1, vd } = HC, g = new THREE.Group(), b = bays(len, pitch), corb = [];
  g.add(at(arcadeSkin(len, G, b.low, vd, RED, { trim: CREAM, ring }), 0, 0, -vd));
  g.add(box(len, h - G, vd - 0.7, RED, 0, G, -0.7 - (vd - 0.7) / 2), at(arcadeSkin(len, h - G, b.up, 0.7, RED, { trim: CREAM, ring }), 0, G, -0.7));
  for (const y of [G - 0.25, F1 - 0.2]) g.add(box(len, 0.5, 0.24, CREAM, 0, y, 0.12));
  g.add(box(len, 0.45, 0.75, CREAM, 0, h, 0.05), box(len, 1.1, 0.22, jali(CREAM), 0, h + 0.45, 0.1), box(len, 0.2, 0.36, CREAM, 0, h + 1.55, 0.1));
  for (let x = -len / 2 + 0.4; x < len / 2; x += 0.85) corb.push([x, h - 0.5, 0.14, 0.34, 0.5, 0.26]);
  g.add(inst(unitBox(), corb, CREAM));
  return g;
}

// A corner pavilion PW square and PH high on y = 0: three bays to a face, an eight-sided turret
// with a spirelet at each corner, and a steep roof with a flat top.
function pavilion() {
  const { PW, PH, vd } = HC, g = new THREE.Group();
  g.add(box(PW - 2 * vd, PH, PW - 2 * vd, RED));
  for (const a of FACES) g.add(onFace(facade(PW - 1.6, { h: PH, pitch: 4.4, ring: !detail.low }), a, PW / 2));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(at(gothicTurret(1.15, PH + 2.6, RED, CREAM, 4.6), x * (PW / 2 - 0.3), 0, z * (PW / 2 - 0.3)));
  g.add(at(steepRoof(PW - 1.2, 5.5, 9, SLATE), 0, PH + 0.45, 0), box(5.9, 0.3, 5.9, CREAM, 0, PH + 9.45, 0));
  return g;
}

// The tower, TW square and TH to its cornice on y = 0: the great arch of the carriage porch, a
// stage of three lancets, a tall traceried window, the belfry stage of paired openings, a
// corbelled cornice and parapet, the steep roof, and the four turrets.
function tower() {
  const { TW, TH, G, T } = HC, g = new THREE.Group(), r = TW / 2, d = 1.2, corb = [];
  g.add(box(TW - 2 * d, TH, TW - 2 * d, RED));
  const cells = [[0, 0, 5.6, 9.6, 'room']];
  for (const x of [-3, 0, 3]) cells.push([x, 12, 1.5, 5, 'room']);
  for (const x of [-2.3, 2.3]) cells.push([x, 30.2, 2.3, 7.6, 'jali']);
  for (const a of FACES) {
    g.add(onFace(arcadeSkin(TW - 2.4, TH, a === Math.PI ? cells.slice(4) : cells, d, RED, { trim: CREAM }), a, r - d));
    if (a !== Math.PI) g.add(onFace(at(gothicWindow(3.6, 7.4, { m: RED, trim: CREAM, depth: 0.3 }), 0, 20.4, 0), a, r));
    for (const y of [G - 0.25, 11, T, 29, TH]) g.add(onFace(box(TW - 2.2, y === TH ? 0.6 : 0.45, y === TH ? 0.8 : 0.25, CREAM, 0, y, y === TH ? 0.1 : 0.125), a, r));
    g.add(onFace(box(TW - 2.4, 1.3, 0.24, jali(CREAM), 0, TH + 0.6, 0.1), a, r), onFace(box(TW - 2.4, 0.22, 0.4, CREAM, 0, TH + 1.9, 0.1), a, r));
    for (let x = -r + 1.6; x < r - 1.4; x += 0.9) corb.push([Math.sin(a) * (r + 0.16) + Math.cos(a) * x, TH - 0.6, Math.cos(a) * (r + 0.16) - Math.sin(a) * x, 0.36, 0.6, 0.36]);
  }
  g.add(inst(unitBox(), corb, CREAM));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(at(gothicTurret(1.6, TH + 3.6, RED, CREAM, 6.6), x * (r - 0.3), 0, z * (r - 0.3)));
  g.add(at(steepRoof(TW - 2, 4.4, 10.5, SLATE), 0, TH + 0.6, 0), box(4.8, 0.35, 4.8, CREAM, 0, TH + 11.1, 0));
  return g;
}

export function buildCalcuttaHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, FZ, R, T, vd, PW, PO, TW, TZ, RH } = HC;
  g.add(f);
  const hx = W / 2, hz = D / 2, b = new THREE.Group();

  /* The four ranges round the court, each under its steep roof. */
  const rd = R - vd;
  for (const s of [-1, 1]) {
    b.add(box(W - 2 * vd, T, rd, RED, 0, 0, s * (hz - vd - rd / 2)), box(rd, T, D - 2 * R + 0.04, RED, s * (hx - vd - rd / 2), 0, 0));
    b.add(at(gableRoof(R - 0.5, W - 2 * PW + 4, RH, SLATE, { axis: 'x' }), 0, T + 0.45, s * (hz - R / 2)));
    b.add(at(gableRoof(R - 0.5, D - 2 * PW + 4, RH, SLATE), s * (hx - R / 2), T + 0.45, 0));
  }
  // The court's own walls: bands at the floors and three rows of dark windows.
  const cx = hx - R, cz = hz - R;
  b.add(inst(unitBox(), faceWindows(2 * cx, 2 * cz, [[1.2, 4.4], [8.4, 3.2], [15.2, 3.2]], { inside: true, pitch: 4.6, margin: 2.4, ww: 1.6 }), M.recess));
  for (const s of [-1, 1]) for (const y of [7, 14, T - 0.5]) b.add(box(2 * cx, 0.4, 0.2, CREAM, 0, y, s * (cz - 0.1)), box(0.2, 0.4, 2 * cz - 0.4, CREAM, s * (cx - 0.1), y, 0));
  // The outer walls between the pavilions, and between the pavilions and the tower.
  const px = hx - PW / 2 + PO, pz = hz - PW / 2 + PO, e = px - PW / 2, t = TW / 2 - 0.4;
  for (const s of [-1, 1]) {
    b.add(onFace(facade(e - t), 0, FZ, s * (e + t) / 2));
    b.add(onFace(facade(2 * (pz - PW / 2), { ring: !detail.low }), s * Math.PI / 2, hx));
    for (const z of [-1, 1]) b.add(at(pavilion(), s * px, 0, z * pz));
  }
  b.add(onFace(facade(2 * e, { ring: !detail.low }), Math.PI, hz));
  b.add(at(tower(), 0, 0, TZ));
  f.add(mergeByMaterial(b));

  addDetails(f, g);
  // The home view: the south front and its tower from across Esplanade Row, a little to the east.
  return { views: VIEWS, group: g, focus: f, view: [0.42, 0.09, 1], zoom: 0.58 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the street', pos: [-17, 4.1, 132], target: [0.0, 24, 2.0], fov: 52 },
  { id: 'tower', name: 'Central tower', box: [-12, 0, 36, 12, 58, 57], az: 20, el: 6 },
  { id: 'along', name: 'Along the front', pos: [-84, 12, 98], target: [-6.8, 23, 46], fov: 38 },
  { id: 'court', name: 'Court and cloister', box: [-68, 0, -53, 68, 30, 57], az: -35, el: 38 },
];
