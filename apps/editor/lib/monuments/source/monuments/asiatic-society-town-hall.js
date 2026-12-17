import * as THREE from 'three';
import { mat, box, cyl, at, group, onFace, inst, unitBox, hipRoof, ribbed } from '../helpers.js';
import { mergeByMaterial, windowFrame, gableRoof } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { classicalDoor, pediment } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/asiatic-society-town-hall.js';
import { detail } from '../detail.js';

// The Town Hall of Bombay (Col. Thomas Cowper, Bombay Engineers; begun 1821, finished 1833), the
// house of the Asiatic Society, after photographs of its west front on Horniman Circle: a white
// Greek Revival block 200 ft by 100 ft (61 m by 30 m). A rusticated basement storey carries the
// main floor; at the middle of the front a flight of thirty steps the width of the portico climbs
// to eight fluted Greek Doric columns under a pediment. A smaller portico of two columns between
// antae stands forward at each end of the front, and one of four columns on each short side; a
// Doric entablature with triglyphs runs round the whole building. The heights (basement 5.2 m,
// columns 9.6 m, entablature 2.4 m) are read off photographs against the 61 m front.
// The front faces +z, at z = FZ. Shared with the detail file through TH.
export const TH = { W: 61, D: 30, FZ: 15, B: 5.2, CH: 9.6, EN: 2.4, PW: 21.5, PD: 6.5, EW: 9, EP: 2.2, sk: 0.5, P: 61 / 18 };
export const WHITE = mat('#ebe6d8', 0.82), TRIM = mat('#f7f4ea', 0.75), STONE = mat('#d2cab7', 0.88), ROOF = mat('#8d8b86', 0.85);

// A Greek Doric column r in radius at its foot and h tall on y = 0: no base, a fluted shaft
// tapering to three quarters, the spreading echinus and a square abacus.
export function doric(r, h) {
  const g = new THREE.Group(), ab = r * 0.42, ec = r * 0.4;
  g.add(ribbed(cyl(r * 0.77, r, h - ab - ec, TRIM, 0, 0, 0, detail.low ? 20 : 40), 20, -0.035));
  g.add(cyl(r * 0.8, r * 0.8, r * 0.1, TRIM, 0, h - ab - ec - r * 0.22, 0, 20), cyl(r * 1.22, r * 0.78, ec, TRIM, 0, h - ab - ec, 0, 24), box(r * 2.55, ab, r * 2.55, TRIM, 0, h - ab, 0));
  return g;
}

// The Doric entablature round a block w by d centred on x = z = 0, from y = 0: architrave, a
// frieze of triglyphs, the cornice and a blocking course; `sides` leaves faces out of the frieze.
export function entablature(w, d, sides = [0, 1, 2, 3]) {
  const g = new THREE.Group(), tri = [];
  g.add(box(w + 0.2, 0.8, d + 0.2, TRIM), box(w + 0.1, 0.8, d + 0.1, WHITE, 0, 0.8, 0), box(w + 1.5, 0.3, d + 1.5, TRIM, 0, 1.6, 0), box(w + 1.7, 0.2, d + 1.7, TRIM, 0, 1.9, 0), box(w + 0.6, 0.3, d + 0.6, WHITE, 0, 2.1, 0));
  for (const k of sides) {
    const len = k % 2 ? d : w, n = Math.round(len / 1.37), a = k * Math.PI / 2, dist = (k % 2 ? w : d) / 2 + 0.07;
    for (let i = 0; i <= n; i++) {
      const lat = -len / 2 + 0.3 + (i * (len - 0.6)) / n;
      tri.push([Math.sin(a) * dist + Math.cos(a) * lat, 0.8, Math.cos(a) * dist - Math.sin(a) * lat, 0.44, 0.78, 0.07, a]);
    }
  }
  g.add(inst(unitBox(), tri, TRIM));
  return g;
}

// The windows of one stretch of the main floor at the bays xs, on a wall at z = 0: a tall sash
// window in an architrave under a cornice, and a square attic light above it.
function windows(xs, fine = !detail.low) {
  const g = new THREE.Group(), { B } = TH;
  for (const x of xs) {
    g.add(at(fine ? classicalDoor(1.6, 4.4, { m: WHITE, trim: TRIM, shape: 'flat', fill: 'glass', top: 'cornice', depth: 0.25, frame: 0.3 }) : windowFrame(1.6, 4.4, TRIM, { shape: 'flat' }), x, B + 1.3, 0.01));
    g.add(at(windowFrame(1.3, 1.2, TRIM, { shape: 'flat', frame: 0.18 }), x, B + 7.4, 0.01));
  }
  return g;
}

export function buildAsiaticSocietyTownHall() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, FZ, B, CH, EN, PW, PD, EW, EP, sk, P } = TH;
  g.add(f);
  const m = new THREE.Group(), TOP = B + CH + EN, hx = W / 2, bays = Array.from({ length: 18 }, (_, k) => (k - 8.5) * P);

  /* The block: the basement behind its skin of round arches, the main floor, the entablature and
     a low hipped roof behind the blocking course. */
  m.add(box(W - 2 * sk, B, D - 2 * sk, STONE), box(W, CH, D, WHITE, 0, B, 0), box(W + 0.5, 0.35, D + 0.5, TRIM, 0, B - 0.2, 0), box(W + 0.3, 0.5, D + 0.3, STONE, 0, 0, 0));
  // (base: a stretch of the basement's skin, its face at z = 0.)
  const base = (len, n, skip) => group(at(arcadeSkin(len, B - 0.2, cellRow(n, len / n, 1.1, 1.6, 2.9, skip).map((c) => [...c, 'shutters']), sk, STONE, { trim: TRIM, pointed: false, ring: !detail.low }), 0, 0, -sk));
  m.add(at(base(W, 18, [[-PW / 2, PW / 2], [-hx, -hx + EW], [hx - EW, hx]]), 0, 0, FZ), onFace(base(W, 18), Math.PI, FZ));
  for (const s of [-1, 1]) m.add(onFace(base(D - 2 * sk, 8, [[-7, 7]]), s * Math.PI / 2, hx));
  m.add(at(entablature(W, D), 0, B + CH, 0), at(hipRoof(W - 1.5, D - 1.5, 2.0, ROOF), 0, TOP, 0));
  // Windows: three bays to each wing of the front, the whole of the back, three either side of the
  // end porticoes; flat pilasters between the bays of the back.
  for (const s of [-1, 1]) m.add(onFace(windows(bays.filter((x) => x * s > PW / 2 && x * s < hx - EW)), 0, FZ), onFace(windows([-11.2, -8, 8, 11.2]), s * Math.PI / 2, hx));
  m.add(onFace(windows(bays, false), Math.PI, FZ));
  const pil = [];
  for (let k = 0; k <= 18; k += 3) pil.push([(k - 9) * P * 0.985, B, -FZ - 0.14, 1.1, CH, 0.28]);
  m.add(inst(unitBox(), pil, TRIM));

  /* The great portico: a podium the height of the basement, the flight of thirty steps between
     cheek walls, eight columns, the entablature and the pediment, a roof running back from it. */
  const pz = FZ + PD;
  m.add(box(PW + 2.6, B, PD, STONE, 0, 0, FZ + PD / 2), box(PW + 2.8, 0.25, PD + 0.1, TRIM, 0, B - 0.2, FZ + PD / 2 + 0.05));
  m.add(at(steps(PW - 0.4, B, 30, STONE, 0.36), 0, 0, pz));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) m.add(box(1.5, B - k * 1.72 + 0.35, 3.62, STONE, s * (PW / 2 + 0.55), 0, pz + 1.81 + k * 3.62), box(1.7, 0.2, 3.7, TRIM, s * (PW / 2 + 0.55), B - k * 1.72 + 0.35, pz + 1.81 + k * 3.62));
  for (let k = 0; k < 8; k++) m.add(at(doric(0.86, CH - 0.05), (k - 3.5) * 2.78, B + 0.05, pz - 1.15));
  for (const s of [-1, 1]) m.add(box(1.5, CH, 0.4, TRIM, s * 9.73, B, FZ + 0.2));
  m.add(at(entablature(PW, PD + 1, [0, 1, 3]), 0, B + CH, FZ + PD / 2 - 0.5));
  m.add(at(pediment(PW + 1.7, 3.7, 2.2, WHITE, TRIM), 0, TOP, pz + 0.85 - 2.25), at(gableRoof(PW + 1.2, PD + 5.7, 3.6, ROOF), 0, TOP + 0.02, FZ + (PD - 8.3) / 2));
  // The three doors at the back of the portico.
  for (const x of [-5.56, 0, 5.56]) m.add(at(classicalDoor(x ? 2.0 : 2.4, x ? 5.2 : 5.8, { m: WHITE, trim: TRIM, shape: 'flat', top: 'cornice', depth: 0.3 }), x, B + 0.05, FZ + 0.01));

  /* The end porticoes of the front: two columns between antae on the basement, standing EP
     forward; and a portico of four columns on each short side. */
  for (const s of [-1, 1]) {
    const px = s * (hx - EW / 2), e = new THREE.Group();
    e.add(box(EW - 2 * sk, B, EP, STONE, 0, 0, EP / 2 - sk), at(base(EW, 3), 0, 0, EP), box(EW + 0.4, 0.3, EP + 0.2, TRIM, 0, B - 0.2, EP / 2 + 0.1));
    for (const x of [-1, 1]) e.add(box(1.35, CH, 1.35, TRIM, x * (EW / 2 - 0.675), B, EP - 0.675), at(doric(0.72, CH - 0.05), x * 1.7, B + 0.05, EP - 0.9));
    e.add(at(entablature(EW, EP + 1, [0, 1, 3]), 0, B + CH, EP / 2 - 0.5), box(EW - 1, 0.7, EP, WHITE, 0, TOP, EP / 2 - 0.3), windows([0]));
    m.add(at(e, px, 0, FZ));
    const q = new THREE.Group(), qw = 12.5, qd = 3.4;
    q.add(box(qw - 2 * sk, B, qd, STONE, 0, 0, qd / 2 - sk), at(base(qw, 4), 0, 0, qd), box(qw + 0.4, 0.3, qd + 0.2, TRIM, 0, B - 0.2, qd / 2 + 0.1));
    for (let k = 0; k < 4; k++) q.add(at(doric(0.78, CH - 0.05), (k - 1.5) * 3.3, B + 0.05, qd - 1.05));
    q.add(at(entablature(qw, qd + 1, [0, 1, 3]), 0, B + CH, qd / 2 - 0.5), box(qw - 1, 0.7, qd, WHITE, 0, TOP, qd / 2 - 0.3));
    for (const x of [-3.3, 0, 3.3]) q.add(at(classicalDoor(1.7, 4.8, { m: WHITE, trim: TRIM, shape: 'flat', fill: x ? 'glass' : 'door', top: 'cornice', depth: 0.25 }), x, B + 0.05, 0.01));
    m.add(onFace(q, s * Math.PI / 2, hx));
  }
  f.add(mergeByMaterial(m));

  addDetails(f, g);
  // The home view: the west front and its steps from the edge of Horniman Circle, a little to one
  // side.
  return { views: VIEWS, group: g, focus: f, view: [0.5, 0.13, 1.2], zoom: 0.7 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From Horniman Circle', pos: [8.6, 6, 71], target: [0.0, 13, 8.0], fov: 52 },
  { id: 'portico', name: 'Steps and portico', box: [-14, 0, 14, 14, 24, 33], az: 25, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-43, 6.0, 53], target: [-3.5, 12, 27], fov: 38 },
  { id: 'pediment', name: 'Pediment', box: [-13, 15, 8, 13, 23, 23], az: 15, el: 6 },
];
