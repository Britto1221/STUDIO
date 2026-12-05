import * as THREE from 'three';
import { M, mat, photo, surface, mesh, box, cyl, at, onFace, FACES, inst, unitBox, hipRoof, finial } from '../helpers.js';
import { mergeByMaterial, gableRoof, railing, windowFrame } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { gothicDoor, gothicWindow, oculus } from '../parts/colonial.js';
import { gothicPinnacle } from '../parts/sculpture.js';
import { addDetails } from '../details/bombay-high-court.js';
import { detail } from '../detail.js';

// Bombay High Court (Col. James A. Fuller, R.E., 1871–78), Gothic Revival in the Early English
// manner, after photographs of its west front from the Oval Maidan and the published measures:
// 562 ft (171 m) long and 187 ft (57 m) across its middle, walls of rough dark blue basalt with
// dressings of white Porbandar stone, the eaves of the centre 90 ft (27.4 m) up and the great
// central tower, under a steep truncated roof, 178 ft (54.4 m). Two octagonal stair towers stand
// west of the central tower, their stone spires carrying the statues of Justice and Mercy. Long
// wings of three arcaded storeys (open verandahs of pointed arches on every floor, front and
// back) run out to gabled end pavilions with corner turrets, all under steep tiled roofs.
// The west front faces +z; the wings' face is at z = FZ, the centre's at CZ, the pavilions' at PZ.
// Shared with the detail file through HC.
export const HC = { W: 171, FZ: 8.5, DW: 17, Y: [0, 7.4, 14.4, 21], EC: 27.4, CW: 38, CZ: 14.5, CB: -20, PW: 20, PZ: 11.5, PB: -14.5, TW: 15, TZ: 2, TH: 40, TOP: 54.4, OX: 10, OR: 2.9, OH: 34, vd: 2.4 };
export const BASALT = photo(mat('#69707a', 0.9), 'blocks'), LT = mat('#dcd5c2', 0.8), TILE = surface(mat('#84594a', 0.85), 'tiles'), IRON = mat('#33373a', 0.6, 0.4);

// An eight-sided block r in radius (to its corners) from y, a face square to each axis; r2 at its top.
export const oct = (r, h, m, y = 0, r2 = r) => { const o = cyl(r2, r, h, m, 0, y, 0, 8); o.rotation.y = Math.PI / 8; return o; };
export const AP = Math.cos(Math.PI / 8);
// A gable w wide and h high standing on y = 0, t thick from z = 0.
export function gablet(w, h, t, m) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  return mesh(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }), m);
}

// A stretch of the arcaded front, len long, its face at z = 0 and its verandahs running vd back:
// one broad pointed arch to a bay on the ground floor, a pair of narrower ones over a parapet on
// each floor above, a white string course at every floor and a buttress between the bays.
// plain: the same bays as dark windows in a solid wall (the east side, on phones).
export function storeys(len, ys, { pitch = 4.4, ring = true, plain = false } = {}) {
  const g = new THREE.Group(), n = Math.max(1, Math.round(len / pitch)), p = len / n, piers = [], top = ys[ys.length - 1];
  if (plain) {
    const wins = [];
    for (let i = 0; i + 1 < ys.length; i++) for (let k = 0; k < n; k++) wins.push([-len / 2 + (k + 0.5) * p, ys[i] + (i ? 1 : 0), 0.03, p * 0.55, ys[i + 1] - ys[i] - (i ? 2.6 : 1.9), 0.06]);
    for (const y of ys.slice(1)) g.add(box(len, 0.5, 0.2, LT, 0, y - 0.3, 0.1));
    return g.add(box(len, top, HC.vd, BASALT, 0, 0, -HC.vd / 2), inst(unitBox(), wins, M.recess));
  }
  for (let i = 0; i + 1 < ys.length; i++) {
    const h = ys[i + 1] - ys[i], cells = [];
    for (let k = 0; k < n; k++) {
      const x = -len / 2 + (k + 0.5) * p;
      if (i === 0) cells.push([x, 0, p * 0.6, h - 1.7, 'room']);
      else for (const s of [-1, 1]) cells.push([x + s * p * 0.2, 1.0, p * 0.28, h - 2.4, 'room']);
    }
    g.add(at(arcadeSkin(len, h, cells, HC.vd, BASALT, { trim: LT, fill: 'room', ring }), 0, ys[i], -HC.vd), box(len, 0.5, 0.2, LT, 0, ys[i + 1] - 0.3, 0.1));
  }
  for (let k = 0; k <= n; k++) piers.push([-len / 2 + k * p, 0, 0.15, 0.62, top - 0.3, 0.3]);
  g.add(inst(unitBox(), piers, BASALT));
  return g;
}

// A slender octagonal turret under a stone cap, as at the pavilions' and the tower's corners.
function turret(r, h, cap) {
  const g = new THREE.Group();
  g.add(oct(r, h, BASALT), oct(r + 0.18, 0.4, LT, h), oct(r + 0.05, cap, LT, h + 0.4, 0.08));
  for (const y of HC.Y.slice(1)) if (y < h - 2) g.add(oct(r + 0.1, 0.35, LT, y - 0.3));
  return g;
}

// One of the two octagonal stair towers: lancets winding up its faces, a belfry stage above the
// eaves, and the spire of Porbandar stone on which the statue stands.
function octTower() {
  const { OR: r, OH: h, Y, EC } = HC, g = new THREE.Group(), a8 = r * AP, slit = windowFrame(0.75, 3.2, LT, { frame: 0.12 }), bel = windowFrame(1.2, 3.9, LT, { frame: 0.16 });
  g.add(oct(r, h, BASALT), oct(r + 0.4, 0.5, LT, h), oct(r + 0.1, 7.6, LT, h + 0.5, 0.5), cyl(0.5, 0.6, 0.7, LT, 0, h + 8.1, 0, 8));
  for (const y of [...Y.slice(1), EC, h - 5.4]) g.add(oct(r + 0.14, 0.4, LT, y - 0.3));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.add(onFace(at(bel.clone(), 0, h - 4.6, 0), a, a8));
    if (Math.cos(a) > -0.1) [0, ...Y.slice(1), EC - 6.2].forEach((y, i) => g.add(onFace(at(slit.clone(), 0, y + 1.6 + ((k + i) % 2) * 0.8, 0), a, a8)));
    const b = a + Math.PI / 8;
    g.add(at(gothicPinnacle(2.6, LT), Math.sin(b) * (r + 0.1), h + 0.5, Math.cos(b) * (r + 0.1)));
  }
  return mergeByMaterial(g);
}

// The middle of the west front between the stair towers: the judges' entrance under its gable,
// three floors of traceried lights, the balcony of the library, and the great gable.
function frontispiece() {
  const { Y, EC, OX, OR } = HC, g = new THREE.Group(), w = 2 * (OX - OR) + 0.6;
  g.add(box(w, EC, 2.4, BASALT, 0, 0, -1.2), at(gothicDoor(3.8, 5.6, { m: BASALT, trim: LT, stepsDown: 0.4 }), 0, 0.4, 0), box(8, 0.4, 3, LT, 0, 0, 1.5));
  for (const x of [-5.2, 5.2]) g.add(at(gothicWindow(1.3, 4, { m: BASALT, trim: LT }), x, 1.6, 0));
  for (let i = 1; i < 4; i++) {
    const h = (i < 3 ? Y[i + 1] : EC) - Y[i];
    for (const x of [-4.5, 0, 4.5]) g.add(at(gothicWindow(x ? 2 : 2.8, h - (x ? 2 : 1.5), { m: BASALT, trim: LT }), x, Y[i] + 1.1, 0));
    g.add(box(w, 0.5, 0.2, LT, 0, Y[i] - 0.3, 0.1));
  }
  g.add(box(w - 1, 0.4, 1.7, LT, 0, Y[3] - 0.4, 0.85), at(railing(w - 1.2, 1.1, 0.18, LT, 1.5), 0, Y[3], 1.55));
  g.add(box(w, 0.5, 0.3, LT, 0, EC - 0.25, 0.15), at(gablet(w, 9, 1.0, BASALT), 0, EC + 0.25, -1.0), at(oculus(1.9, { m: BASALT, trim: LT, frame: 0.5 }), 0, EC + 3.6, 0));
  for (const s of [-1, 1]) { const c = box(Math.hypot(w / 2, 9) + 0.3, 0.4, 1.3, LT, 0, 0, 0); c.position.set(s * w / 4, EC + 0.25 + 4.5 + 0.15, -0.5); c.rotation.z = -s * Math.atan2(9, w / 2); g.add(c); }
  g.add(at(gothicPinnacle(3, LT), 0, EC + 9.2, -0.5));
  return mergeByMaterial(g);
}

// The central tower, TW square on y = 0: lancets above the roofs, corner turrets, a parapet, the
// steep truncated roof with its iron cresting and finial.
function tower() {
  const { TW, TH, TOP, EC } = HC, g = new THREE.Group(), hw = TW / 2, win = gothicWindow(1.9, 7.6, { m: BASALT, trim: LT, depth: 0.25 }), ry = TH + 0.5, rt = 5;
  g.add(box(TW, TH, TW, BASALT), box(TW + 0.9, 0.5, TW + 0.9, LT, 0, TH, 0), box(TW + 0.4, 0.4, TW + 0.4, LT, 0, EC + 2.2, 0));
  for (const a of FACES) {
    for (const x of [-4, 0, 4]) g.add(onFace(at(win.clone(), 0, EC + 3.6, 0), a, hw, x));
    g.add(onFace(at(railing(TW - 2.4, 1.2, 0.2, LT, 1.6), 0, ry, 0), a, hw + 0.2));
    g.add(onFace(at(railing(rt, 0.9, 0.08, IRON, 0.8), 0, TOP - 2.9, 0), a, rt / 2));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(turret(1.35, TH + 2.6, 4.2), sx * hw, 0, sz * hw));
  const roof = cyl(rt / Math.SQRT2, (TW - 0.8) / Math.SQRT2, TOP - 2.9 - ry, TILE, 0, ry, 0, 4);
  roof.rotation.y = Math.PI / 4;
  g.add(roof, box(rt + 0.2, 0.15, rt + 0.2, IRON, 0, TOP - 3.0, 0), at(finial(2.9, IRON), 0, TOP - 2.9, 0));
  return mergeByMaterial(g);
}

// An end pavilion, PW wide, centred on x = 0: arcades to the front, the back and its outer side
// (s = 1 for the south end), gables front and back, four corner turrets and a steep roof.
function pavilion(s) {
  const { PW, PZ, PB, Y, vd } = HC, g = new THREE.Group(), top = Y[3], d = PZ - PB, zc = (PZ + PB) / 2, ring = !detail.low;
  g.add(box(PW - 2 * vd, top, d - 2 * vd, BASALT, 0, 0, zc), box(vd, top, d, BASALT, -s * (PW / 2 - vd / 2), 0, zc), box(PW + 0.7, 0.4, d + 0.7, LT, 0, top, zc));
  g.add(onFace(storeys(PW, Y, { pitch: 4 }), 0, PZ), onFace(storeys(PW, Y, { pitch: 4, ring, plain: !ring }), Math.PI, -PB), onFace(storeys(d, Y, { ring }), s * Math.PI / 2, PW / 2, s * -zc));
  for (const [z, a] of [[PZ, 0], [PB, Math.PI]]) {
    g.add(onFace(at(gablet(PW + 0.3, 9.6, 0.9, BASALT), 0, top + 0.4, -0.9), a, Math.abs(z)), onFace(at(gothicWindow(3, 5.2, { m: BASALT, trim: LT }), 0, top + 1.2, 0), a, Math.abs(z)));
    g.add(onFace(at(gothicPinnacle(2.6, LT), 0, top + 10, -0.45), a, Math.abs(z)));
    for (const sx of [-1, 1]) g.add(at(turret(1.3, top + 4.2, 5), sx * PW / 2, 0, z));
  }
  g.add(at(gableRoof(PW, d - 1.7, 9, TILE), 0, top + 0.4, zc));
  return g;
}

export function buildBombayHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), b = new THREE.Group(), { W, FZ, DW, Y, EC, CW, CZ, CB, PW, TZ, OX, OR, vd } = HC;
  g.add(f);
  const top = Y[3], ys4 = [...Y, EC], hc = CW / 2, wl = W / 2 - PW - hc, wx = hc + wl / 2, ring = !detail.low;
  /* The wings: three storeys of verandahs front and back, under a steep tiled roof. */
  for (const s of [-1, 1]) {
    b.add(box(wl, top, DW - 2 * vd, BASALT, s * wx, 0, 0), box(wl, 0.4, DW + 0.7, LT, s * wx, top, 0), at(gableRoof(DW + 0.5, wl, 7.6, TILE, { axis: 'x' }), s * wx, top + 0.4, 0));
    b.add(onFace(storeys(wl, Y), 0, FZ, s * wx), onFace(storeys(wl, Y, { ring, plain: !ring }), Math.PI, FZ, -s * wx));
    b.add(at(pavilion(s), s * (W / 2 - PW / 2), 0, 0));
  }
  /* The centre: a storey higher and forward of the wings, the stair towers and the frontispiece
     before it, the great tower rising through its roof. */
  const cd = CZ - CB, cz = (CZ + CB) / 2, fl = hc - OX - OR + 0.3;
  b.add(box(CW - 2 * vd, EC, cd - 2 * vd, BASALT, 0, 0, cz), box(CW + 0.8, 0.5, cd + 0.8, LT, 0, EC, cz), at(hipRoof(CW + 0.5, cd + 0.5, 10, TILE), 0, EC + 0.5, cz));
  b.add(onFace(storeys(CW, ys4, { ring, plain: !ring }), Math.PI, -CB));
  for (const s of [-1, 1]) {
    b.add(onFace(storeys(fl, ys4, { pitch: 3.1 }), 0, CZ, s * (hc - fl / 2)), box(vd, EC, 2 * FZ + 0.4, BASALT, s * (hc - vd / 2), 0, 0));
    b.add(onFace(storeys(CZ - FZ, ys4, { pitch: 3 }), s * Math.PI / 2, hc, -s * (CZ + FZ) / 2), onFace(storeys(-FZ - CB, ys4, { pitch: 3.8, ring }), s * Math.PI / 2, hc, -s * (CB - FZ) / 2));
    f.add(at(octTower(), s * OX, 0, CZ));
  }
  f.add(mergeByMaterial(b), at(frontispiece(), 0, 0, CZ), at(tower(), 0, 0, TZ));
  addDetails(f, g);
  // The home view: the west front from the Oval Maidan, a little to one side of the central tower.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.1, 1], zoom: 0.64 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the Oval', pos: [19, 3.8, 105], target: [0.0, 23, -1.0], fov: 52 },
  { id: 'centre', name: 'Central tower', box: [-20, 0, -20, 20, 54, 18], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-108, 11, 70], target: [-8.7, 22, 14], fov: 38 },
  { id: 'arcade', name: 'Arcaded wing', box: [-66, 0, -10, -18, 30, 10], az: -30, el: 22 },
];
