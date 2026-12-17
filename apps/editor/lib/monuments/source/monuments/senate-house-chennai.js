import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, photo, mesh, box, cyl, at, onFace, FACES, inst, unitBox, surface, onionDome, finial, latheStripes, ONION } from '../helpers.js';
import { mergeByMaterial, windowFrame, beltCourse, gableRoof, arcadeScreen } from '../parts/components.js';
import { GLASS, cutSlab, headRing, column, oculus } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/senate-house-chennai.js';
import { detail } from '../detail.js';

// Senate House, University of Madras (April 1874 – 1879, Robert Fellowes Chisholm), after
// photographs of its east and south fronts and the descriptions of S. Muthiah and the Victorian
// Web. No measured drawing is published; the sizes here are scaled from photographs against the
// doors and storeys. A single great hall, about 46 m long, 24 m across and 15 m to its eaves, under
// a steep roof of Mangalore tiles, with a square tower at each corner. Each tower's faces burst
// into fans of polychrome brick and stone over grouped lights, and each carries a painted onion
// dome over an open belvedere, with a domed turret at every corner. Down both long sides runs a
// deep porch: six stout stone columns with carved capitals carrying round arches of banded
// voussoirs, under a lean-to of tiles; above it the hall's round-headed clerestory lights. The
// ends, between the towers, have a triple-arched entrance, tall windows and a round window in the
// gable. Red brick throughout, banded in buff stone.
// The long east front, towards the Marina, faces +z. Shared with the detail file through SH.
export const SH = { L: 46, D: 24, H: 14.8, RH: 7.2, TW: 8, TH: 21, TP: 1.6, PL: 36.4, PD: 6, PH: 9.4, P: 0.9 };
export const BRICK = surface(mat('#9b4532', 0.85), 'brick'), STONE = mat('#dccfb2', 0.85), GRAN = photo(mat('#b8b0a0', 0.8), 'granite');
export const TILE = surface(mat('#7f4a39', 0.8), 'tiles'), SHADE = mat('#3b2620', 0.9), CREAM = mat('#eadfc4', 0.7);
const DOME_RED = mat('#b3412c', 0.7), DOME_TEAL = mat('#2f7f7a', 0.7), DOME_OCHRE = mat('#d49a2c', 0.7);

// Voussoirs round a semicircle centred on the origin: n wedges from radius r out to R, `depth`
// thick, in two stones turn about. With r = 0 it is a whole fan, the tympanum of a tower's arch.
export function voussoirs(r, R, n, depth, m1 = STONE, m2 = BRICK) {
  const g = new THREE.Group();
  for (let k = 0; k < n; k++) {
    const a0 = (Math.PI * k) / n, a1 = (Math.PI * (k + 1)) / n, sh = new THREE.Shape();
    sh.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
    sh.lineTo(Math.cos(a0) * R, Math.sin(a0) * R);
    sh.absarc(0, 0, R, a0, a1, false);
    sh.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
    if (r > 0.01) sh.absarc(0, 0, r, a1, a0, true);
    g.add(mesh(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 3 }), k % 2 ? m2 : m1));
  }
  return g;
}

// A round-headed light w × h in a ring of banded voussoirs, on a wall at z = 0.
function light(w, h, glass = GLASS) {
  const g = windowFrame(w, h, STONE, { shape: 'round', frame: 0.12, back: glass });
  g.add(at(voussoirs(w / 2 + 0.12, w / 2 + 0.5, 9, 0.07), 0, h - w / 2, 0));
  return g;
}

// A painted dome r in radius: cream, with gores of red and teal and an ochre band at its swell.
export function paintedDome(r) {
  const g = new THREE.Group(), pts = ONION.map(([a, b]) => [a * r, b * r]), teal = latheStripes(pts, 8, 0.3, DOME_TEAL);
  teal.rotation.y = Math.PI / 8;
  g.add(onionDome(r, CREAM), latheStripes(pts, 8, 0.34, DOME_RED), teal);
  g.add(cyl(r * 0.9, r * 0.9, r * 0.1, DOME_OCHRE, 0, -r * 0.04, 0, 24), at(finial(r * 0.95), 0, r * 1.8, 0));
  return g;
}

// Thin stone bands round a brick block w × d, every `step` from y0 up to y1.
const banding = (g, w, d, y0, y1, step = 2.4) => { for (let y = y0; y < y1; y += step) g.add(beltCourse(w, d, y, 0.26, 0.05, STONE)); };

// A corner tower, TW square: windows low down, then on each face the great arch with its fan of
// voussoirs over three slim lights; a bracketed cornice, corner turrets, the open belvedere and
// the painted dome.
function tower() {
  const { TW: w, TH: h } = SH, g = new THREE.Group(), br = [];
  g.add(box(w, h, w, BRICK), beltCourse(w, w, 0, 1.0, 0.16, STONE), beltCourse(w, w, 6.6, 0.4, 0.14, STONE), beltCourse(w, w, 12.1, 0.4, 0.14, STONE));
  banding(g, w, w, 2.2, 6, 1.9); banding(g, w, w, 8.2, 12, 1.9); banding(g, w, w, 18.9, h - 0.6, 1.2);
  for (const a of FACES) {
    g.add(onFace(at(light(1.7, 3.6), 0, 1.9, 0), a, w / 2));
    for (const s of [-1.25, 1.25]) g.add(onFace(at(light(1.15, 2.9), 0, 8.0, 0), a, w / 2, s));
    // The great arch: a recess with three lights, and the fan over them.
    g.add(onFace(box(5.0, 3.5, 0.06, SHADE, 0, 12.9, 0.03), a, w / 2));
    for (const s of [-1.6, 0, 1.6]) g.add(onFace(at(windowFrame(1.0, 2.9, STONE, { shape: 'round', frame: 0.14, back: GLASS }), 0, 13.1, 0.06), a, w / 2, s));
    g.add(onFace(at(voussoirs(0, 2.5, 13, 0.1), 0, 16.4, 0.04), a, w / 2), onFace(at(voussoirs(2.5, 3.0, 17, 0.16, BRICK, STONE), 0, 16.4, 0.02), a, w / 2));
    g.add(onFace(box(6.2, 0.3, 0.2, STONE, 0, 16.1, 0.1), a, w / 2));
    for (const s of [-1, 1]) g.add(onFace(box(0.5, 3.6, 0.16, STONE, s * 2.75, 12.5, 0.08), a, w / 2));
    for (let k = -4; k <= 4; k++) br.push([Math.sin(a) * (w / 2 + 0.3) + Math.cos(a) * k * 0.9, h - 0.55, Math.cos(a) * (w / 2 + 0.3) - Math.sin(a) * k * 0.9, 0.3, 0.55, 0.6, a]);
  }
  g.add(box(w + 1.5, 0.35, w + 1.5, STONE, 0, h, 0), box(w + 0.5, 1.0, w + 0.5, BRICK, 0, h + 0.35, 0), box(w + 0.8, 0.2, w + 0.8, STONE, 0, h + 1.35, 0));
  g.add(inst(unitBox(), br, STONE));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (w / 2 - 0.2), z = sz * (w / 2 - 0.2);
    g.add(cyl(0.6, 0.66, 2.6, BRICK, x, h + 0.35, z, 8), cyl(0.78, 0.78, 0.22, STONE, x, h + 2.95, z, 8), at(onionDome(0.74, CREAM), x, h + 3.17, z), cyl(0.03, 0.05, 0.7, M.gold, x, h + 4.5, z, 6));
  }
  // The belvedere: an arch to each side, a stone eave, the drum and the dome.
  const bw = 5.4, by = h + 1.55, bh = 4.3;
  g.add(box(bw, bh, bw, BRICK, 0, by, 0), beltCourse(bw, bw, by + 2.2, 0.26, 0.06, STONE), box(bw + 1.3, 0.3, bw + 1.3, STONE, 0, by + bh, 0));
  for (const a of FACES) g.add(onFace(at(windowFrame(2.3, 3.5, STONE, { shape: 'round', frame: 0.24, back: SHADE }), 0, by + 0.3, 0), a, bw / 2), onFace(at(voussoirs(1.39, 1.85, 11, 0.08), 0, by + 0.3 + 3.5 - 1.15, 0), a, bw / 2));
  const drum = cyl(2.6, 2.7, 1.0, BRICK, 0, by + bh + 0.3, 0, 16);
  g.add(drum, cyl(2.75, 2.75, 0.22, STONE, 0, by + bh + 1.3, 0, 24), at(paintedDome(2.9), 0, by + bh + 1.6, 0));
  return mergeByMaterial(g);
}

// A porch along a long side, its face at z = 0 and PD deep: round arches of banded voussoirs
// springing from six stone columns, a brick pier at each end, an arcaded parapet and the lean-to
// of tiles up to the hall's wall.
function porch() {
  const { PL, PD, PH } = SH, g = new THREE.Group(), sp = 5.0, aw = 5.1, pitch = 6.4, holes = [], rise = 1.5, tilt = Math.atan2(rise, PD);
  for (let k = 0; k < 5; k++) {
    const x = (k - 2) * pitch;
    holes.push([x, 0, aw, aw / 2, 'round']);
    g.add(at(voussoirs(aw / 2, aw / 2 + 0.75, 13, 0.08), x, sp, 0));
  }
  g.add(at(cutSlab(PL, PH - sp, holes, 1.0, BRICK), 0, sp, -1.0));
  for (let k = 0; k < 6; k++) {
    const x = (k - 2.5) * pitch;
    g.add(at(column(0.58, sp - 0.5, GRAN, { order: detail.low ? 'plain' : 'corinthian' }), x, 0, -0.5), box(1.5, 0.5, 1.3, STONE, x, sp - 0.5, -0.5));
  }
  for (const s of [-1, 1]) {
    const x = s * (PL / 2 - 0.8);
    g.add(box(1.6, sp, 1.4, BRICK, x, 0, -0.6), box(1.8, 0.5, 1.6, STONE, x, sp - 0.5, -0.6), box(1.7, 0.8, 1.5, STONE, x, 0, -0.6));
    // The return: one arch through the porch's end.
    const side = cutSlab(PD - 1.0, PH, [[0, 0, 3.2, 6.6, 'round']], 0.9, BRICK);
    side.rotation.y = s * Math.PI / 2;
    g.add(at(side, s * (PL / 2) - (s > 0 ? 0.9 : -0.9), 0, -1.0 - (PD - 1.0) / 2), at(headRing(3.2, 6.6, 'round', 0.3, 0.07, STONE), 0, 0, 0).rotateY(s * Math.PI / 2).translateZ(PL / 2).translateX(s * (1.0 + (PD - 1.0) / 2)));
  }
  g.add(box(PL + 0.1, 0.3, 0.14, STONE, 0, sp + aw / 2 + 0.95, 0.07), box(PL + 0.7, 0.36, 1.5, STONE, 0, PH, -0.5), at(arcadeScreen(PL, 1.1, 30, 0.7, 0.8, 0.3, STONE, { pointed: false }), 0, PH + 0.36, -0.3));
  // The lean-to roof, and the floor.
  const roof = box(PL - 0.6, 0.22, Math.hypot(PD, rise) - 0.3, TILE, 0, 0, 0);
  roof.rotation.x = tilt;
  g.add(at(roof, 0, PH + 0.2 + rise / 2, -PD / 2 - 0.2), box(PL, 0.3, PD, STONE, 0, -0.28, -PD / 2));
  return mergeByMaterial(g);
}

// One end of the hall, between the towers, facing +z at z = 0 and w wide: three arches on two
// columns to the doors, a great window of three lights, and a round window in the brick gable.
function endFront(w) {
  const { H, RH, D } = SH, g = new THREE.Group(), sp = 4.4, aw = 2.7;
  g.add(at(cutSlab(w, 3.0, [-1, 0, 1].map((k) => [k * 3.4, 0, aw, aw / 2, 'round']), 0.9, BRICK), 0, sp, 0.3));
  for (const k of [-1, 0, 1]) g.add(at(voussoirs(aw / 2, aw / 2 + 0.5, 11, 0.08), k * 3.4, sp, 1.2), at(windowFrame(2.0, 4.6, STONE, { shape: 'round', frame: 0.2, back: SHADE }), k * 3.4, 0.1, 0));
  for (const x of [-1.7, 1.7]) g.add(at(column(0.38, sp - 0.4, GRAN, { order: detail.low ? 'plain' : 'corinthian' }), x, 0, 0.75), box(1.0, 0.4, 1.0, STONE, x, sp - 0.4, 0.75));
  g.add(box(w, 0.4, 1.3, STONE, 0, sp + 3.0, 0.62));
  for (const x of [-2.6, 0, 2.6]) g.add(at(light(x ? 1.5 : 2.0, x ? 4.2 : 5.2), x, 8.3, 0));
  g.add(box(w, 0.35, 0.16, STONE, 0, H - 0.2, 0.08), at(oculus(1.5, { m: STONE, trim: STONE }), 0, H + 2.9, 0));
  // The gable: brick, coped in stone, a little above the tiles.
  const gab = gableRoof(D + 0.6, 0.8, RH + 0.5, BRICK);
  g.add(at(gab, 0, H, -0.4));
  return g;
}

export function buildSenateHouseChennai() {
  const g = new THREE.Group(), f = at(new THREE.Group(), 0, SH.P, 0), { L, D, H, RH, TW, TP, PL, PD, P } = SH;
  g.add(f);
  const hx = L / 2, hz = D / 2, b = new THREE.Group(), tx = hx + TW / 2 - 1.2, tz = hz - TW / 2 + TP;
  g.add(box(L + 2 * TW - 1.8, P, D + 2 * PD + 0.6, STONE, 0, 0, 0));
  // The hall: its walls banded in stone, a bracketed cornice, and the steep tiled roof.
  b.add(part('hall', box(L, H, D, BRICK), beltCourse(L, D, 0, 1.0, 0.14, STONE), beltCourse(L, D, H - 0.5, 0.5, 0.3, STONE), box(L + 1.2, 0.22, D + 1.6, STONE, 0, H, 0)));
  banding(b, L, D, 10.4, H - 1, 1.4);
  b.add(part('hall', at(gableRoof(D + 1.4, L - 0.6, RH, TILE, { axis: 'x' }), 0, H + 0.22, 0), box(L - 0.4, 0.35, 0.5, STONE, 0, H + RH + 0.1, 0)));
  const br = [], cl = L - 2 * (TW - 1.2);
  for (const s of [-1, 1]) {
    // Clerestory lights over the porch roof, and the doors behind its arches.
    for (let k = -3; k <= 3; k++) b.add(at(light(1.8, 2.7), k * 5.2, 11.5, 0).rotateY(s > 0 ? 0 : Math.PI).translateZ(hz));
    for (let k = -2; k <= 2; k++) b.add(at(windowFrame(2.6, 6.2, STONE, { shape: 'round', frame: 0.26, back: SHADE }), k * 6.4, 0.1, 0).rotateY(s > 0 ? 0 : Math.PI).translateZ(hz));
    for (let x = -cl / 2 + 0.6; x < cl / 2; x += 1.0) br.push([x, H - 0.95, s * (hz + 0.5), 0.3, 0.5, 0.6]);
    f.add(onFace(porch(), s > 0 ? 0 : Math.PI, hz + PD));
    b.add(onFace(endFront(D - 2 * (TW - TP) + 0.1), s * Math.PI / 2, hx));
    for (const sz of [-1, 1]) f.add(at(tower(), s * tx, 0, sz * tz));
    f.add(onFace(at(steps(PL - 4, P, 5, STONE, 0.4), 0, -P, 0), s > 0 ? 0 : Math.PI, hz + PD), onFace(at(steps(9, P, 5, STONE, 0.4), 0, -P, 0), s * Math.PI / 2, hx + TW - 0.9));
  }
  b.add(inst(unitBox(), br, STONE));
  f.add(mergeByMaterial(b));
  addDetails(f, g);
  // The home view: the long east front and its porch from the Marina side, the south end in view.
  return { views: VIEWS, group: g, focus: f, view: [0.52, 0.1, 1], zoom: 0.72, target: [0, 14, 0] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the Marina', pos: [10, 3.5, 65], target: [0.0, 16, 0.0], fov: 52 },
  { id: 'towers', name: 'Corner towers', box: [-31, 10, -18, 31, 37, 18], az: 30, el: 12 },
  { id: 'porch', name: 'Arcaded porch', box: [-20, 0, -22, 20, 14, -12], az: 170, el: 8 },
  { id: 'side', name: 'Long side', box: [-31, 1, -18, 31, 37, 18], az: 90, el: 6 },
];
