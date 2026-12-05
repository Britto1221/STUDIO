import * as THREE from 'three';
import { M, mat, photo, mesh, box, cyl, lathe, at, onFace, FACES, inst, unitBox, ribbed, finial, ONION } from '../helpers.js';
import { mergeByMaterial, gableRoof, railing, windowFrame, cuspedArchGeo } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { gothicDoor, gothicWindow, gothicTurret, oculus, faceWindows } from '../parts/colonial.js';
import { gothicPinnacle } from '../parts/sculpture.js';
import { addDetails } from '../details/bmc-building.js';
import { detail } from '../detail.js';

// The Municipal Corporation Building, Bombay (F. W. Stevens, 1884–93), after photographs from the
// square before Victoria Terminus: Venetian Gothic with Indo-Saracenic domes, in golden-buff Kurla
// stone with lighter dressings. The site is the fork of two roads, and the plan a V: a narrow
// gabled front at the point, facing the terminus, and two wings (about 200 and 235 ft) running
// back along the roads to end pavilions. Behind the front gable, on which the winged figure of
// "Urbs Prima in Indis" stands, the stair tower rises 255 ft (77.7 m) to the tip of its finial;
// its bulbous dome reaches 71.5 m, with a domed turret at each corner of the tower. Domed
// octagonal towers flank the front and mark the pavilions; the arches of the upper floors are
// cusped. The length of the wings and the height of the storeys are measured from photographs.
// The front faces +z at z = 0 and the wings run back at ANG either side of the axis; shared with
// the detail file through BM.
export const BM = { FW: 22, FD: 16, Y: [0, 7, 14, 21], TW: 11.5, TZ: -14, TH: 56, DOME: 71.5, TOP: 77.7, ANG: (28 * Math.PI) / 180, LW: { 1: 72, [-1]: 61 }, WD: 15, vd: 2.2, CR: 2.4, GB: 4.6 };
export const STONE = photo(mat('#d4b986', 0.85), 'sandstone'), TRIM = mat('#ecdcb8', 0.8), SLATE = mat('#6f6259', 0.85), BRONZE = mat('#4b3b2b', 0.5, 0.6);

// An eight-sided block r in radius (to its corners) from y, a face square to each axis; r2 at its top.
export const oct = (r, h, m, y = 0, r2 = r) => { const o = cyl(r2, r, h, m, 0, y, 0, 8); o.rotation.y = Math.PI / 8; return o; };
export const AP = Math.cos(Math.PI / 8);
// A gable w wide and h high standing on y = 0, t thick from z = 0.
export function gablet(w, h, t, m) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  return mesh(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }), m);
}
// Stevens' dome: bulbous, ribbed, on a moulded neck, r in radius; 1.85 r high. A finial goes on top.
export function bulb(r, m, ribs = 12) {
  const g = new THREE.Group();
  g.add(ribbed(lathe(ONION.map(([a, b]) => [a * r, b * r]), m, detail.low ? 24 : 36), ribs, 0.035), cyl(r * 0.9, r * 0.96, r * 0.1, m, 0, -r * 0.1, 0, 16));
  return g;
}
// The place and turn of wing s (1 east, -1 west): where its outer face starts at the front block,
// the direction it runs in and its outward normal.
export function wingFrame(s) {
  const { FW, ANG, LW, WD } = BM, d = [s * Math.sin(ANG), -Math.cos(ANG)], n = [s * Math.cos(ANG), Math.sin(ANG)], p0 = [s * FW / 2, -2], L = LW[s];
  return { L, d, n, p0, turn: s * (Math.PI / 2 - ANG), centre: [p0[0] + d[0] * L / 2 - n[0] * WD / 2, p0[1] + d[1] * L / 2 - n[1] * WD / 2] };
}

// A stretch of the street fronts, len long, its face at z = 0 and its verandahs running vd back:
// a broad pointed arch to each bay of the ground floor, a pair of cusped lights over a parapet on
// the two floors above, string courses between and a slim buttress to each pier.
export function storeys(len, { pitch = 4.3, ring = true } = {}) {
  const { Y, vd } = BM, g = new THREE.Group(), n = Math.max(1, Math.round(len / pitch)), p = len / n, piers = [], cusps = [], aw = p * 0.29;
  for (let i = 0; i < 3; i++) {
    const h = Y[i + 1] - Y[i], cells = [];
    for (let k = 0; k < n; k++) {
      const x = -len / 2 + (k + 0.5) * p;
      if (i === 0) cells.push([x, 0, p * 0.6, h - 1.6, 'room']);
      else for (const s of [-1, 1]) { cells.push([x + s * p * 0.2, 1.0, aw, h - 2.2, 'room']); cusps.push([x + s * p * 0.2, Y[i] + h - 1.2 - 0.7 * aw, -0.45, 1, 1, 1]); }
    }
    g.add(at(arcadeSkin(len, h, cells, vd, STONE, { trim: TRIM, fill: 'room', ring }), 0, Y[i], -vd), box(len, 0.5, 0.2, TRIM, 0, Y[i + 1] - 0.3, 0.1));
  }
  for (let k = 0; k <= n; k++) piers.push([-len / 2 + k * p, 0, 0.14, 0.55, Y[3] - 0.3, 0.28]);
  g.add(inst(unitBox(), piers, STONE));
  if (!detail.low) g.add(inst(cuspedArchGeo(aw, aw * 0.6, 0.14), cusps, TRIM));
  return g;
}

// An octagonal tower r in radius and h to its eaves, under an open kiosk and a bulbous dome: at
// the corners of the front, the pavilions and the great tower.
export function domedTower(r, h, { slits = true } = {}) {
  const g = new THREE.Group(), a8 = r * AP, kh = r * 1.5, slit = windowFrame(r * 0.28, r * 1.1, TRIM, { frame: 0.1 });
  g.add(oct(r, h, STONE), oct(r + 0.25, 0.4, TRIM, h), cyl(r * 0.5, r * 0.5, kh, M.recess, 0, h + 0.4, 0, 8), oct(r + 0.35, 0.35, TRIM, h + 0.4 + kh), oct(r * 0.92, 0.5, STONE, h + 0.75 + kh));
  for (const y of BM.Y.slice(1)) if (y < h - 2) g.add(oct(r + 0.12, 0.4, TRIM, y - 0.3));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, b = a + Math.PI / 8;
    g.add(cyl(r * 0.1, r * 0.12, kh, TRIM, Math.sin(b) * r * 0.9, h + 0.4, Math.cos(b) * r * 0.9, 8));
    if (slits) for (let y = 2.2; y < h - r * 1.4; y += 7) g.add(onFace(at(slit.clone(), 0, y + (k % 2) * 1.6, 0), a, a8));
  }
  g.add(at(bulb(r * 0.92, TRIM), 0, h + 1.25 + kh, 0), at(finial(r * 0.9, BRONZE), 0, h + 1.25 + kh + r * 0.92 * 1.83, 0));
  return g;
}

// The stair tower, TW square on y = 0: three stages above the roofs, a domed turret at each
// corner, the eight-sided drum, the great dome and its finial.
function tower() {
  const { TW, TH, DOME, TOP, Y } = BM, g = new THREE.Group(), hw = TW / 2, ya = Y[3] + 9, yb = ya + 12.5;
  g.add(box(TW, TH, TW, STONE), box(TW + 1.7, 0.6, TW + 1.7, TRIM, 0, TH, 0));
  const w1 = windowFrame(1.1, 3.6, TRIM, { frame: 0.15 }), w2 = gothicWindow(1.9, 9, { m: STONE, trim: TRIM, depth: 0.25 }), w3 = gothicWindow(2.5, 9.4, { m: STONE, trim: TRIM, depth: 0.3 });
  for (const a of FACES) {
    for (const x of [-2.2, 2.2]) g.add(onFace(at(w1.clone(), 0, Y[3] + 3.6, 0), a, hw, x), onFace(at(w2.clone(), 0, ya + 1.6, 0), a, hw, x), onFace(at(w3.clone(), 0, yb + 1.9, 0), a, hw, x * 1.05));
    for (const y of [ya, yb]) g.add(onFace(box(TW - 2.4, 0.5, 0.22, TRIM, 0, y - 0.25, 0.11), a, hw));
    // The balcony of the highest stage, and the parapet round the foot of the drum.
    g.add(onFace(box(TW - 3.4, 0.35, 1.2, TRIM, 0, yb + 1.2, 0.6), a, hw), onFace(at(railing(TW - 3.6, 1.0, 0.16, TRIM, 1.3), 0, yb + 1.55, 0), a, hw + 1.1));
    g.add(onFace(at(railing(TW - 2.8, 1.1, 0.2, TRIM, 1.4), 0, TH + 0.6, 0), a, hw + 0.6));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(domedTower(1.6, TH + 1.6), sx * hw, 0, sz * hw));
  const dr = 5.0, dy = TH + 0.6, r = 5.35, by = DOME - 1.85 * r, win = windowFrame(1.3, 2.7, TRIM, { frame: 0.16 });
  g.add(oct(dr, by - dy - 0.4, STONE, dy), oct(dr + 0.4, 0.4, TRIM, by - 0.4));
  for (let k = 0; k < 8; k++) g.add(onFace(at(win.clone(), 0, dy + 1.0, 0), (k / 8) * Math.PI * 2, dr * AP));
  g.add(at(bulb(r, TRIM, 16), 0, by, 0), at(finial(TOP - DOME + 0.5, BRONZE), 0, DOME - 0.5, 0));
  return mergeByMaterial(g);
}

// The front at the point of the V: the porch under its gable, the council chamber's windows, the
// great gable with the city's arms in a roundel, and the octagonal domed towers either side.
function front() {
  const { FW, FD, Y, vd, CR, GB } = BM, g = new THREE.Group(), top = Y[3], pz = 1.2, fl = FW / 2 - CR * AP - GB + 0.4;
  g.add(box(FW, top, FD, STONE, 0, 0, -FD / 2 - vd), box(FW + 0.6, 0.45, FD, TRIM, 0, top, -FD / 2 - vd), box(2 * GB, top, pz + vd, STONE, 0, 0, (pz - vd) / 2));
  g.add(at(gothicDoor(3.2, 5.4, { m: STONE, trim: TRIM, stepsDown: 0.5 }), 0, 0.5, pz), box(7, 0.5, 3.4, TRIM, 0, 0, pz + 1.7));
  for (const x of [-2.9, 0, 2.9]) g.add(at(gothicWindow(1.7, 4.6, { m: STONE, trim: TRIM }), x, Y[1] + 1.3, pz));
  g.add(at(gothicWindow(4.6, 6.2, { m: STONE, trim: TRIM, depth: 0.3, frame: 0.5 }), 0, Y[2] + 0.9, pz), box(2 * GB - 0.6, 0.35, 1.4, TRIM, 0, Y[1] + 0.6, pz + 0.7), at(railing(2 * GB - 0.8, 1.0, 0.16, TRIM, 1.3), 0, Y[1] + 0.95, pz + 1.3));
  for (const y of [Y[1], Y[2], top]) g.add(box(2 * GB, 0.5, 0.2, TRIM, 0, y - 0.3, pz + 0.1));
  // The gable, its coping and the roundel; a slim turret at each of its feet.
  const gh = 10.5, gw = 2 * GB + 0.4;
  g.add(at(gablet(gw, gh, 1.2, STONE), 0, top + 0.2, pz - 1.2), at(oculus(1.5, { m: STONE, trim: TRIM, frame: 0.45 }), 0, top + 3.6, pz), at(gableRoof(gw - 0.4, 9.6, gh - 0.6, SLATE), 0, top + 0.2, pz - 6));
  for (const s of [-1, 1]) {
    const c = box(Math.hypot(gw / 2, gh) + 0.3, 0.4, 1.5, TRIM, 0, 0, 0);
    c.position.set(s * gw / 4, top + 0.2 + gh / 2 + 0.15, pz - 0.6); c.rotation.z = -s * Math.atan2(gh, gw / 2);
    g.add(c, at(gothicTurret(0.7, top + 2.5, STONE, TRIM, 4), s * (GB + 0.2), 0, pz), onFace(storeys(fl, { pitch: fl }), 0, 0, s * (GB + fl / 2 - 0.2)));
    g.add(at(domedTower(CR, top + 5.5), s * FW / 2, 0, 0));
  }
  g.add(box(1.5, 1.0, 1.3, TRIM, 0, top + gh - 0.2, pz - 0.6));
  return g;
}

// A wing, L long about x = 0 with its street face at z = WD / 2 and its far end at x = e L / 2:
// the arcaded front, a gabled bay half way along, the end pavilion between two domed towers, the
// plain court side and the roof.
function wing(L, e) {
  const { WD, Y, vd } = BM, g = new THREE.Group(), top = Y[3], hz = WD / 2, pw = 11, fl = L - pw;
  g.add(box(L, top, WD - vd, STONE, 0, 0, -vd / 2), box(L + 0.5, 0.45, WD + 0.5, TRIM, 0, top, 0), at(gableRoof(WD - 1.2, L - 1.4, 5.6, SLATE, { axis: 'x' }), 0, top + 0.45, 0));
  g.add(onFace(storeys(fl), 0, hz, -e * pw / 2));
  // The end pavilion, standing a little forward, and the end of the wing.
  const px = e * (L / 2 - pw / 2);
  g.add(box(pw, top, 1 + vd, STONE, px, 0, hz + (1 - vd) / 2), box(vd, top, WD, STONE, e * (L / 2 - vd / 2), 0, 0));
  for (let i = 0; i < 3; i++) g.add(at(gothicWindow(i ? 3.4 : 2.8, i ? 4.8 : 4.4, { m: STONE, trim: TRIM, depth: 0.25 }), px, Y[i] + 1.3, hz + 1), box(pw, 0.5, 0.2, TRIM, px, Y[i + 1] - 0.3, hz + 1.1));
  g.add(at(gablet(pw - 2.4, 7.4, 1.0, STONE), px, top + 0.45, hz), at(oculus(1.1, { m: STONE, trim: TRIM, frame: 0.35 }), px, top + 2.8, hz + 1), at(gothicPinnacle(2.4, TRIM), px, top + 7.8, hz + 0.5));
  for (const s of [-1, 1]) g.add(at(domedTower(1.7, top + 3.2), px + s * pw / 2, 0, hz + 0.6));
  g.add(onFace(storeys(WD - 3.4, { ring: !detail.low }), e * Math.PI / 2, L / 2), at(domedTower(1.7, top + 3.2), e * L / 2, 0, -hz + 0.6));
  // The gabled bay half way along the street front.
  const mx = -e * pw / 2;
  g.add(at(gablet(8.8, 6.6, 0.9, STONE), mx, top + 0.45, hz - 0.9), at(gothicWindow(2.2, 3.4, { m: STONE, trim: TRIM }), mx, top + 1.0, hz), at(gothicPinnacle(2.2, TRIM), mx, top + 7, hz - 0.45));
  // The court side: plain windows on three floors.
  g.add(inst(unitBox(), faceWindows(L, WD, Y.slice(0, 3).map((y) => [y + 1.6, 3.6]), { faces: ['back'], pitch: 4.3, margin: 3 }), M.recess));
  return g;
}

export function buildBmcBuilding() {
  const g = new THREE.Group(), f = new THREE.Group(), b = new THREE.Group(), { TZ } = BM;
  g.add(f);
  b.add(front());
  for (const s of [-1, 1]) {
    const w = wingFrame(s), o = wing(w.L, s);
    o.rotation.y = w.turn;
    b.add(at(o, w.centre[0], 0, w.centre[1]));
  }
  f.add(mergeByMaterial(b), at(tower(), 0, 0, TZ));
  addDetails(f, g);
  // The home view: the gabled front and the domed tower from the square before the terminus.
  return { views: VIEWS, group: g, focus: f, view: [0.42, 0.1, 1], zoom: 0.66 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the street', pos: [14, 5.5, 70], target: [2.5, 33, -28], fov: 52 },
  { id: 'tower', name: 'Central tower', box: [-10, 20, -10, 10, 78, 10], az: 25, el: 6 },
  { id: 'entrance', name: 'Entrance bay', box: [-8, 0, -2, 8, 30, 6], az: 15, el: 6 },
  { id: 'wing', name: 'Along the wing', box: [0, 0, -74, 47, 30, 5], az: 60, el: 12 },
];
