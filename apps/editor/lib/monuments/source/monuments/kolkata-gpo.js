import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, photo, box, cyl, lathe, at, onFace, inst, unitBox, latheStripes, surface } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { column, drum } from '../parts/colonial.js';
import { entablature } from '../parts/sculpture.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/kolkata-gpo.js';
import { detail } from '../detail.js';

// The General Post Office, Kolkata (1864–68), after photographs from B.B.D. Bagh and the plan
// seen from the air. Walter Granville's building stands on the corner of Netaji Subhas Road and
// Koilaghat Street, on the site of the first Fort William: white-plastered brick, a rusticated
// base, and over it one giant order of Corinthian columns through two floors. The corner is a
// rotunda ringed by columns at the head of a flight of steps, under a tall ribbed dome on a
// windowed drum, with a lantern; the dome is said to rise over 220 ft (67 m), and the model is
// built to that. From the rotunda, between rusticated pylons, a colonnaded wing runs off along
// each street to a solid end pavilion.
// The rotunda stands at the origin and faces the corner (+x, +z); the Koilaghat Street wing runs
// towards -x with its front facing +z, the Netaji Subhas Road wing towards -z with its front
// facing +x. Shared with the detail file through GP.
export const GP = { B: 4.5, CH: 14.5, E: 3, T: 22, A: 2.2, RR: 14, F: 8.5, X0: 10, L: 58, WD: 22, CR: 0.76, DR: 10.3, DY: 27.4, DH: 11, DOME: 40.8 };
export const WHITE = photo(mat('#f1eee6', 0.82), 'plaster'), BASE = mat('#e3dfd3', 0.88), TRIM = mat('#f6f4ee', 0.8), LEAD = surface(mat('#e4e3dc', 0.62, 0.05), 'none'), ROOF = mat('#9a968f', 0.9);

// A solid pavilion w wide on y = 0, its face at z = 0: the rusticated base, a tall round-headed
// window on each of the two floors between corner pilasters, the entablature and an attic.
function pylon(w, n = 1) {
  const { B, CH, E, T, A } = GP, g = new THREE.Group(), p = w / (n + 0.6), cells = [...cellRow(n, p, 1.2, 1.7, 5.4), ...cellRow(n, p, 8.2, 1.7, 4.6)].map((c) => [...c, 'room']);
  g.add(at(arcadeSkin(w, B, cellRow(n, p, 1.0, 1.5, 2.6).map((c) => [...c, 'room']), 0.5, BASE, { trim: TRIM, pointed: false }), 0, 0, -0.5), box(w + 0.2, 0.4, 0.3, TRIM, 0, B - 0.4, 0.1));
  g.add(at(arcadeSkin(w, CH, cells, 0.5, WHITE, { trim: TRIM, pointed: false }), 0, B, -0.5));
  for (const s of [-1, 1]) g.add(box(1.3, CH - 0.02, 0.3, TRIM, s * (w / 2 - 0.65), B, 0.15), box(1.6, 0.6, 0.45, TRIM, s * (w / 2 - 0.65), B, 0.22), box(1.7, 1.2, 0.5, TRIM, s * (w / 2 - 0.65), B + CH - 1.2, 0.25));
  g.add(box(w, E, 0.5, WHITE, 0, B + CH, -0.25), at(entablature(w, E, TRIM), 0, B + CH, 0.02));
  g.add(box(w - 0.4, A, 1, WHITE, 0, T, -0.6), box(w, 0.3, 1.4, TRIM, 0, T + A, -0.6));
  return g;
}

// One wing, len long, its face at z = 0 and its rotunda end at x = s * len / 2: the pylon next to
// the rotunda, the colonnade before the recessed wall of two floors, and the end pavilion.
export function wing(len, s) {
  const { B, CH, E, T, A, CR, WD } = GP, g = new THREE.Group(), pw = 8.5, ew = 11.5, cl = len - pw - ew, cx = s * (ew - pw) / 2, rec = 3.4;
  g.add(box(len, T, WD - rec - 0.5, WHITE, 0, 0, -rec - 0.5 - (WD - rec - 0.5) / 2));
  g.add(at(pylon(pw), s * (len - pw) / 2, 0, 1), at(pylon(ew, 2), -s * (len - ew) / 2, 0, 1));
  for (const [w, x] of [[pw, s * (len - pw) / 2], [ew, -s * (len - ew) / 2]]) g.add(box(w, T, rec + 1, WHITE, x, 0, (1 - 0.5 - rec - 0.5) / 2 + 0.0));
  // The base under the colonnade, the recessed wall, the columns, the entablature and parapet.
  const n = Math.round(cl / 4.1), p = cl / n;
  g.add(box(cl, B, rec, BASE, cx, 0, -0.5 - rec / 2), at(arcadeSkin(cl, B, cellRow(n, p, 1.0, 1.5, 2.6).map((c) => [...c, 'room']), 0.5, BASE, { trim: TRIM, pointed: false, ring: !detail.low }), cx, 0, -0.5));
  g.add(box(cl, 0.42, rec + 0.4, TRIM, cx, B - 0.4, -rec / 2 + 0.12));
  const cells = [...cellRow(n, p, 0.5, 1.8, 5.6), ...cellRow(n, p, 8.0, 1.8, 4.4)].map((c) => [...c, 'room']);
  g.add(at(arcadeSkin(cl, CH, cells, 0.5, WHITE, { trim: TRIM, pointed: false }), cx, B, -rec - 0.5));
  for (let k = 1; k < n; k++) g.add(at(column(CR, CH, TRIM, { order: 'corinthian' }), cx - cl / 2 + k * p, B, -CR * 1.4));
  g.add(box(cl, E, rec + 0.5, WHITE, cx, B + CH, -(rec + 0.5) / 2), at(entablature(cl, E, TRIM), cx, B + CH, 0.02));
  g.add(box(cl, A * 0.7, 0.5, WHITE, cx, T, -0.6), box(cl, 0.25, 0.8, TRIM, cx, T + A * 0.7, -0.6));
  return g;
}

// The dome on y = 0 (the top of its drum's attic): a tall, slightly pointed ribbed shell, and the
// lantern on its crown: eight small columns round a glazed drum, a cap and a finial.
function dome(r) {
  const g = new THREE.Group(), h = r * 1.36;
  const pts = [];
  for (let k = 0; k <= 14; k++) { const a = (k / 14) * (Math.PI / 2) * 0.83; pts.push([r * Math.cos(a) * (1 - 0.02 * k / 14), h * Math.pow(Math.sin(a), 0.92)]); }
  g.add(lathe(pts, LEAD, 64), latheStripes(pts, 16, 0.14, TRIM, 3, 0.12));
  const top = pts[pts.length - 1][1], lr = pts[pts.length - 1][0] + 0.3;
  g.add(cyl(lr + 0.3, lr + 0.5, 1, TRIM, 0, top - 0.3, 0, 24), cyl(lr - 0.8, lr - 0.8, 5, M.recess, 0, top + 0.7, 0, 16));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; g.add(at(column(0.22, 5, TRIM), Math.sin(a) * (lr - 0.2), top + 0.7, Math.cos(a) * (lr - 0.2))); }
  g.add(cyl(lr + 0.35, lr + 0.25, 0.5, TRIM, 0, top + 5.7, 0, 24));
  g.add(at(lathe([[lr, 0], [lr * 0.94, 0.9], [lr * 0.7, 1.9], [lr * 0.35, 2.6], [0.25, 2.9], [0.18, 3.6], [0.4, 4.0], [0.3, 4.5], [0.06, 4.8], [0.05, 6.4], [0, 6.5]], LEAD, 24), 0, top + 6.2, 0));
  return g;
}

// The rotunda: base and steps, the ring of twelve columns before the round wall, the entablature
// and attic, and over them the stepped foot, the drum with its windows and pilasters, and the dome.
function rotunda() {
  const { B, CH, E, T, A, RR, CR, DR, DY, DH, DOME } = GP, g = new THREE.Group(), D = Math.PI / 4, wr = RR - 3.6;
  g.add(cyl(RR + 1.1, RR + 1.1, B, BASE, 0, 0, 0, 64), cyl(RR + 1.3, RR + 1.3, 0.4, TRIM, 0, B - 0.4, 0, 64), cyl(wr, wr, CH + 0.1, WHITE, 0, B, 0, 48));
  g.add(onFace(at(steps(15, B - 0.4, 22, TRIM, 0.36), 0, 0, 0), D, RR + 1.0));
  for (const s of [-1, 1]) g.add(onFace(box(1.4, B + 0.9, 5.4, BASE, s * 8.2, 0, 2.7), D, RR + 0.4), onFace(box(1.7, 0.3, 5.7, TRIM, s * 8.2, B + 0.9, 2.7), D, RR + 0.4));
  // Columns, and a door and a window in the round wall behind each gap.
  const doors = [], frames = [];
  for (let k = 0; k < 12; k++) {
    const a = D + (k - 5.5) * (Math.PI / 12);
    g.add(at(column(CR + 0.04, CH, TRIM, { order: 'corinthian' }), Math.sin(a) * RR, B, Math.cos(a) * RR));
    if (k === 11) continue;
    const m = a + Math.PI / 24, sx = Math.sin(m), cz = Math.cos(m);
    doors.push([sx * (wr + 0.02), B + 0.2, cz * (wr + 0.02), 2.2, 5.6, 0.1, m], [sx * (wr + 0.02), B + 8, cz * (wr + 0.02), 2.0, 3.8, 0.1, m]);
    frames.push([sx * (wr + 0.05), B + 5.8, cz * (wr + 0.05), 2.9, 0.4, 0.3, m], [sx * (wr + 0.05), B + 7.6, cz * (wr + 0.05), 2.6, 0.3, 0.3, m], [sx * (wr + 0.05), B + 11.8, cz * (wr + 0.05), 2.6, 0.35, 0.3, m]);
  }
  g.add(inst(unitBox(), doors, M.recess), inst(unitBox(), frames, TRIM));
  // Entablature, cornice and the attic with its coping.
  const ey = B + CH;
  g.add(cyl(RR + 0.95, RR + 0.95, E * 0.36, TRIM, 0, ey, 0, 64), cyl(RR + 0.85, RR + 0.85, E * 0.34, WHITE, 0, ey + E * 0.36, 0, 64), cyl(RR + 1.9, RR + 1.2, E * 0.3, TRIM, 0, ey + E * 0.7, 0, 64));
  g.add(cyl(RR + 0.5, RR + 0.5, A, WHITE, 0, T, 0, 64), cyl(RR + 0.75, RR + 0.75, 0.3, TRIM, 0, T + A, 0, 64));
  // The stepped foot of the drum, the drum, its cornice and attic.
  g.add(cyl(DR + 1.6, DR + 2.2, DY - T - A - 0.3, WHITE, 0, T + A + 0.3, 0, 48), at(drum(DR, DH, WHITE, { trim: TRIM, windows: 16, win: { w: 1.6, h: 5.2, y: 2.2, frame: 0.26 }, pilasters: { w: 0.7, d: 0.3, pair: 1.13, y: 0.5, h: DH - 1.7 }, base: [0.5, 0.5] }), 0, DY, 0));
  g.add(cyl(DR + 0.35, DR + 0.35, 0.7, TRIM, 0, DY + DH - 1.2, 0, 48), cyl(DR + 1.0, DR + 0.5, 0.5, TRIM, 0, DY + DH - 0.5, 0, 48), cyl(DR - 0.1, DR - 0.1, DOME - DY - DH - 0.25, WHITE, 0, DY + DH, 0, 48), cyl(DR + 0.15, DR + 0.15, 0.25, TRIM, 0, DOME - 0.25, 0, 48));
  g.add(at(dome(DR - 0.25), 0, DOME, 0));
  return g;
}

export function buildKolkataGpo() {
  const g = new THREE.Group(), f = new THREE.Group(), { T, F, X0, L, WD } = GP;
  g.add(f);
  const b = new THREE.Group(), c = X0 + L / 2, far = X0 + L;
  b.add(onFace(wing(L, 1), 0, F, -c), onFace(wing(L, -1), Math.PI / 2, F, c));
  // The block in the angle of the wings (the sorting halls), a little lower, and the flat roofs.
  const iw = far + F - WD;
  b.add(part('hall', box(iw, T - 2.5, iw, WHITE, -far + iw / 2, 0, -far + iw / 2), box(iw - 1, 0.3, iw - 1, ROOF, -far + iw / 2, T - 2.5, -far + iw / 2)));
  b.add(part('hall', box(far + F - 2, 0.2, WD - 2.4, ROOF, (F - far) / 2 - 0.4, T + 0.04, F - WD / 2 - 0.6), box(WD - 2.4, 0.2, far + F - 2, ROOF, F - WD / 2 - 0.6, T + 0.06, (F - far) / 2 - 0.4)));
  // The corner behind the rotunda, joining the two wings.
  b.add(box(X0 + F - 3.4, T, X0 + F - 3.4, WHITE, (F - 3.4 - X0) / 2, 0, (F - 3.4 - X0) / 2));
  b.add(rotunda());
  f.add(mergeByMaterial(b));

  addDetails(f, g);
  // The home view: the corner and its dome from across the crossing, both wings running away.
  return { views: VIEWS, group: g, focus: f, view: [1, 0.1, 0.9], zoom: 0.72 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the corner', pos: [70, 3, 70], target: [-10, 26, -10], fov: 54 },
  { id: 'dome', name: 'Dome and drum', box: [-14, 22, -14, 14, 67, 14], az: 45, el: 8 },
  { id: 'colonnade', name: 'Colonnade', pos: [-30, 8, 60], target: [-36, 12, 6], fov: 46 },
  { id: 'site', name: 'Two street fronts', box: [-69, 0, -69, 22, 67, 22], az: 45, el: 34, pad: 0.8 },
];
