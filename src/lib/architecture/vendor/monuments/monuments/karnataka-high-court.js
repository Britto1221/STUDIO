import * as THREE from 'three';
import { mat, photo, surface, box, at, onFace, inst, unitBox } from '../helpers.js';
import { mergeByMaterial, jali, gableRoof } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { pediment } from '../parts/colonial.js';
import { addDetails } from '../details/karnataka-high-court.js';
import { detail } from '../detail.js';

// The Karnataka High Court, "Attara Kacheri", Bengaluru (1864–68, Col. Richard Sankey, chief
// engineer of Mysore), after photographs of its west front on Dr Ambedkar Veedhi, opposite Vidhana
// Soudha, and the description in the Wikipedia article "Attara Kacheri": a long two-storeyed
// building in the Graeco-Roman manner, the ground floor of gneiss and the upper of brick, both
// plastered and painted Pompeian red with the mouldings picked out in white. Verandahs run all
// round it: round arches on piers below, Ionic columns above carrying an entablature and a
// parapet. A pavilion stands forward in the middle and at each end, and each wing's front is an
// Ionic portico under a pediment; the middle one has a carriage porch of five arches under its
// columns. Low tiled roofs lie behind the parapets.
// The front here is about 204 m long (measured off the map) and 15 m to the parapet, 20 m to the
// point of the middle pediment. It faces +z. Shared with the detail file through HC.
export const HC = { L: 204, G: 6.2, U: 6.0, ENT: 1.5, T: 13.7, vd: 3.2, LZ: 13, CW: 44, CZ: 20, EW: 28, EZ: 17, PW: 25, PD: 5.5 };
export const RED = photo(mat('#b2382c', 0.86), 'plaster'), WHITE = mat('#f1eadb', 0.8), TILE = surface(mat('#8a6453', 0.85), 'tiles');
const DARK = mat('#3a2a26', 0.9);

// Ionic columns, instanced: each [x, y, z, r, h, turn] is a plinth and base, a shaft tapering a
// little, and a capital of two scrolls (volutes, seen end on from the front) under an abacus.
const SHAFT = new THREE.CylinderGeometry(0.43, 0.5, 1, 14).translate(0, 0.5, 0);
const DISC = new THREE.CylinderGeometry(0.5, 0.5, 1, 14).translate(0, 0.5, 0);
const VOLUTE = new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2).translate(0, 0.5, 0);
export function ionic(list, m = RED, capM = WHITE) {
  const g = new THREE.Group(), shafts = [], blocks = [], discs = [], scrolls = [];
  for (const [x, y, z, r, h, ry = 0] of list) {
    const c = Math.cos(ry), s = Math.sin(ry);
    blocks.push([x, y, z, 2.8 * r, 0.5 * r, 2.8 * r, ry], [x, y + h - 0.42 * r, z, 3.1 * r, 0.42 * r, 2.8 * r, ry]);
    discs.push([x, y + 0.5 * r, z, 2.4 * r, 0.4 * r, 2.4 * r, ry], [x, y + h - 1.5 * r, z, 2.2 * r, 0.3 * r, 2.2 * r, ry]);
    shafts.push([x, y + 0.9 * r, z, 2 * r, h - 2.4 * r, 2 * r, ry]);
    for (const d of [-1.2, 1.2]) scrolls.push([x + c * d * r, y + h - 1.42 * r, z - s * d * r, 1.05 * r, 1.05 * r, 2.5 * r, ry]);
  }
  g.add(inst(SHAFT, shafts, m), inst(unitBox(), blocks, capM), inst(DISC, discs, capM), inst(VOLUTE, scrolls, capM));
  return g;
}

// One stretch of the outer wall, len long, facing +z with its face at z = 0 and the verandahs
// running vd back from it: the arcade on its plinth below, and above it the colonnade with a
// pierced railing between the columns, shuttered doors on the wall behind, the entablature and
// the parapet.
export function range(len, { ring = true, parapet = true } = {}) {
  const { G, U, ENT, T, vd } = HC, g = new THREE.Group(), n = Math.max(1, Math.round(len / 3.4)), p = len / n;
  const low = [], cols = [], doors = [], frames = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    low.push([x, 0.9, p - 1.25, 4.5, 'room']);
    frames.push([x, G + 0.3, -vd, 1.9, 4.0, 0.08]); doors.push([x, G + 0.3, -vd + 0.03, 1.4, 3.7, 0.06]);
  }
  for (let k = 0; k <= n; k++) cols.push([-len / 2 + k * p, G + 0.3, -0.5, 0.36, U - 0.3]);
  g.add(at(arcadeSkin(len, G, low, vd, RED, { trim: WHITE, pointed: false, ring }), 0, 0, -vd));
  // The plinth course, the verandah floor and its railing.
  g.add(box(len, 0.25, 0.3, WHITE, 0, 0.62, 0.06), box(len, 0.3, vd + 0.5, WHITE, 0, G, -vd / 2 + 0.2));
  g.add(box(len, 0.85, 0.12, jali(WHITE), 0, G + 0.3, -0.5), box(len, 0.12, 0.26, WHITE, 0, G + 1.15, -0.5));
  g.add(ionic(cols), inst(unitBox(), frames, WHITE), inst(unitBox(), doors, DARK));
  // Architrave, frieze and cornice, the roof of the verandah behind them, and the parapet.
  g.add(box(len, ENT - 0.05, vd, RED, 0, G + U, -vd / 2 - 0.02));
  g.add(box(len, 0.55, 0.95, WHITE, 0, G + U, -0.5), box(len, 0.5, 0.85, RED, 0, G + U + 0.55, -0.5), box(len, 0.45, 1.7, WHITE, 0, G + U + 1.05, -0.35));
  if (parapet) g.add(box(len, 0.95, 0.4, RED, 0, T, -0.55), box(len, 0.16, 0.56, WHITE, 0, T + 0.95, -0.55));
  return g;
}

// A pavilion w wide and 2 × hz deep on y = 0, its front at z = hz and its back at -hz: verandahs
// on both, the side walls where they stand clear of the ranges (from z = LZ outward), and a gable
// roof behind a pediment pw wide at each front.
function pavilion(w, hz, pw) {
  const { T, vd, LZ } = HC, g = new THREE.Group(), ph = pw * 0.2;
  g.add(box(w - 2 * vd, T, 2 * (hz - vd), RED));
  for (const a of [0, Math.PI]) {
    g.add(onFace(range(w, { ring: a === 0 || !detail.low }), a, hz));
    // The pediment stands on a low attic over the middle bays.
    g.add(onFace(box(pw, 1.1, 1.4, RED, 0, T, -0.75), a, hz), onFace(box(pw + 0.5, 0.2, 1.7, WHITE, 0, T + 1.1, -0.75), a, hz));
    g.add(onFace(at(pediment(pw + 0.5, ph, 1.5, RED, WHITE), 0, T + 1.3 + Math.min(0.5, ph * 0.18), -1.5), a, hz));
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) g.add(onFace(range(hz - LZ, { ring: !detail.low }), s * Math.PI / 2, w / 2, e * (hz + LZ) / 2));
  g.add(at(gableRoof(pw - 0.4, 2 * hz - 3.2, ph - 0.1, TILE), 0, T + 1.3, 0));
  g.add(box(w - 1.6, 0.3, 2 * hz - 1.6, TILE, 0, T - 0.1, 0));
  return g;
}

export function buildKarnatakaHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), { L, G, U, ENT, T, vd, LZ, CW, CZ, EW, EZ, PW, PD } = HC;
  g.add(f);
  /* The two long ranges between the pavilions: rooms between a verandah on each front, under a
     low tiled roof. */
  const x0 = CW / 2, x1 = L / 2 - EW, len = x1 - x0, w = new THREE.Group();
  for (const s of [-1, 1]) {
    const cx = s * (x0 + x1) / 2;
    w.add(box(len, T, 2 * (LZ - vd), RED, cx, 0, 0), at(gableRoof(2 * LZ - 2.4, len + 3, 3.4, TILE, { axis: 'x' }), cx, T + 0.2, 0), box(len, 0.2, 2 * LZ - 1.8, TILE, cx, T, 0));
    for (const a of [0, Math.PI]) w.add(onFace(range(len, { ring: a === 0 || !detail.low }), a, LZ, a === 0 ? cx : -cx));
  }
  /* The pavilions: the middle one, and one at each end, whose outer wall is a verandah too. */
  w.add(pavilion(CW, CZ, PW + 1.2));
  for (const s of [-1, 1]) {
    w.add(at(pavilion(EW, EZ, 17), s * (L / 2 - EW / 2), 0, 0));
    w.add(onFace(range(2 * LZ, { ring: !detail.low }), s * Math.PI / 2, L / 2));
  }
  f.add(mergeByMaterial(w));

  /* The middle portico, on both fronts: a carriage porch of five arches, and on it six Ionic
     columns through the upper storey carrying the entablature and the great pediment. */
  for (const a of [0, Math.PI]) {
    const p = new THREE.Group(), cells = [-2, -1, 0, 1, 2].map((k) => [k * 4.6, 0, 3.0, 5.0, 'none']), cols = [];
    p.add(arcadeSkin(PW, G, cells, PD, RED, { trim: WHITE, pointed: false }));
    for (const s of [-1, 1]) p.add(at(arcadeSkin(PD, G, [[0, 0, 3.0, 5.0, 'none']], 0.9, RED, { trim: WHITE, pointed: false }), s * (PW / 2 - 0.9 + 0.01), 0, PD / 2).rotateY(s * Math.PI / 2));
    p.add(box(PW - 1.4, G - 0.05, PD - 1.2, DARK, 0, 0, PD / 2 - 0.62));
    p.add(box(PW + 0.7, 0.3, PD + 0.5, WHITE, 0, G, PD / 2 + 0.1));
    for (let k = 0; k < 6; k++) cols.push([-PW / 2 + 0.9 + k * (PW - 1.8) / 5, G + 0.3, PD - 0.8, 0.48, U - 0.3]);
    for (const s of [-1, 1]) cols.push([s * (PW / 2 - 0.9), G + 0.3, PD / 2 - 0.5, 0.48, U - 0.3, s * Math.PI / 2]);
    p.add(ionic(cols));
    p.add(box(PW - 0.2, 0.85, 0.12, jali(WHITE), 0, G + 0.3, PD - 0.8), box(PW - 0.2, 0.12, 0.26, WHITE, 0, G + 1.15, PD - 0.8));
    p.add(box(PW + 0.1, 0.55, PD + 0.1, WHITE, 0, G + U, PD / 2 - 0.2), box(PW - 0.1, 0.5, PD, RED, 0, G + U + 0.55, PD / 2 - 0.25), box(PW + 1.3, 0.45, PD + 0.8, WHITE, 0, G + U + 1.05, PD / 2 - 0.15));
    p.add(box(PW + 0.4, 1.3, PD - 0.2, RED, 0, T, PD / 2 - 0.3));
    f.add(onFace(mergeByMaterial(p), a, CZ));
  }
  addDetails(f, g);
  // The west front from across Dr Ambedkar Veedhi, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.11, 1.2], zoom: 0.53 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From Cubbon Park', pos: [14, 8, 88], target: [0.0, 10, 0.0], fov: 52 },
  { id: 'centre', name: 'Central portico', box: [-18, 0, -10, 18, 24, 26], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-128, 4.8, 88], target: [-10, 9.6, 21], fov: 38 },
  { id: 'wing', name: 'Arcaded wing', box: [-76, 0, -12, -20, 18, 14], az: -30, el: 10 },
];
