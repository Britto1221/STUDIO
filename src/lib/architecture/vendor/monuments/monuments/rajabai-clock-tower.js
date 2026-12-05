import * as THREE from 'three';
import { mat, photo, mesh, box, cyl, at, onFace, FACES, finial } from '../helpers.js';
import { mergeByMaterial, archRing, railing, gableRoof, windowFrame } from '../parts/components.js';
import { arcadeSkin, pierced } from '../parts/mughal.js';
import { gothicWindow, gothicTurret, towerClock } from '../parts/colonial.js';
import { gothicPinnacle } from '../parts/sculpture.js';
import { addDetails } from '../details/rajabai-clock-tower.js';
import { detail } from '../detail.js';

// The Rajabai Clock Tower and the University Library, Bombay (Sir George Gilbert Scott, 1869–78),
// in buff Kurla stone, after photographs from the Oval Maidan and the description in the Bombay
// Gazetteer that Wikipedia quotes: the tower stands over a carriage porch 26 ft (7.9 m) square and
// is square up to a gallery 68 ft (20.7 m) from the ground; there it turns octagonal and rises
// another 118 ft to 186 ft (56.7 m); the third stage, the lantern and its spire, is 94 ft to the
// top of the finial, 280 ft (85.3 m) in all. Four dials, 12½ ft across, face the cardinal points.
// The library behind it is a long two-storeyed range, 152 ft (46 m) by about 14 m, with open
// arcaded verandahs on both floors of its west front, an open spiral stair in an octagonal turret
// under a stone spire at each end of that front, the great reading room under a steep roof on the
// upper floor, and a traceried window in each gable end.
// The west front, towards the Oval, faces +z at z = FZ; the tower stands forward of it at z = TZ.
// Shared with the detail file through RT.
export const RT = { L: 46, D: 14, FZ: 7, G: 6.4, E: 15.6, RH: 7.4, vd: 2.6, TW: 8.6, TZ: 11.1, PH: 9, SQ: 20.7, OC: 56.7, R: 3.9, LT: 67, TOP: 85.3, SX: 21.3, SZ: 8.4, SR: 2.7 };
export const STONE = photo(mat('#d2b98c', 0.85), 'sandstone'), TRIM = mat('#e6d8b6', 0.8), SLATE = mat('#6b6660', 0.8);
const DARK = mat('#3b352f', 0.9);

// An eight-sided block r in radius (to its corners) from y, a face square to each axis.
export const oct = (r, h, m, y = 0, r2 = r) => { const o = cyl(r2, r, h, m, 0, y, 0, 8); o.rotation.y = Math.PI / 8; return o; };
export const AP = Math.cos(Math.PI / 8);
// A small gable w wide and h high standing on y = 0, t thick from z = 0.
export function gablet(w, h, t, m) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  return mesh(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }), m);
}

// The tower, standing on y = 0 about its own axis: the open carriage porch, the square stage with
// its lancets and corner buttresses, the gallery, the octagon in three storeys with the clock in
// the highest, the upper gallery, the lantern, the spire and its finial.
function tower() {
  const { TW, PH, SQ, OC, R, LT, TOP } = RT, g = new THREE.Group(), hw = TW / 2, a8 = R * AP;
  // The porch: an arch through each side, the vault dark above.
  for (const a of FACES) g.add(onFace(pierced(TW, PH, [[0, 0, 4.7, 7.5]], 1.3, STONE), a, hw - 1.3), onFace(archRing(4.7, 7.5, true, 0.32, 0.1, TRIM), a, hw));
  g.add(box(TW - 2.5, 0.4, TW - 2.5, DARK, 0, PH - 0.5, 0), box(TW, SQ - PH, TW, STONE, 0, PH, 0));
  // Corner buttresses, each carrying an octagonal turret past the gallery.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (hw - 0.25), z = sz * (hw - 0.25);
    g.add(box(1.7, 12, 1.7, STONE, x, 0, z), box(1.5, 5, 1.5, STONE, x, 12, z), box(1.9, 0.35, 1.9, TRIM, x, 12, z), at(gothicTurret(0.8, 9.5, STONE, TRIM, 5.2), x, 17, z));
  }
  const lancet = gothicWindow(1.25, 4.2, { m: STONE, trim: TRIM, depth: 0.2 }), slim = windowFrame(1.0, 4.0, TRIM, { frame: 0.14 });
  for (const a of FACES) {
    for (const s of [-1.15, 1.15]) g.add(onFace(at(lancet.clone(), 0, 9.9, 0), a, hw, s));
    for (const s of [-1.6, 0, 1.6]) g.add(onFace(at(slim.clone(), 0, 15.6, 0), a, hw, s));
    for (const y of [PH - 0.2, 14.7, SQ - 0.45]) g.add(onFace(box(TW - 1.2, 0.4, 0.16, TRIM, 0, y, 0.08), a, hw));
    g.add(onFace(at(railing(TW - 1.4, 1.1, 0.2, TRIM, 1.3), 0, SQ + 0.4, 0), a, hw + 0.45));
  }
  g.add(box(TW + 1.2, 0.4, TW + 1.2, TRIM, 0, SQ, 0));
  // The octagon: two storeys of tall lights, then the clock stage and the upper gallery.
  const y1 = 33, y2 = 44, yc = OC - 1.4;
  g.add(oct(R, OC - SQ, STONE, SQ));
  for (const y of [y1, y2, yc]) g.add(oct(R + (y === yc ? 0.55 : 0.2), y === yc ? 0.5 : 0.4, TRIM, y - 0.2));
  const w1 = gothicWindow(1.5, 8.6, { m: STONE, trim: TRIM, depth: 0.2 }), w2 = windowFrame(1.7, 8.4, TRIM, { frame: 0.18 }), w3 = windowFrame(1.0, 6.2, TRIM, { frame: 0.14 });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.add(onFace(at(w1.clone(), 0, SQ + 2.2, 0), a, a8), onFace(at(w2.clone(), 0, y1 + 1.2, 0), a, a8));
    if (k % 2) g.add(onFace(at(w3.clone(), 0, y2 + 1.6, 0), a, a8));
    else g.add(onFace(at(towerClock(3.8), 0, y2 + 4.6, 0), a, a8 + 0.03), onFace(at(gablet(2.9, 2.6, 0.25, TRIM), 0, y2 + 7.6, 0), a, a8));
    // Colonnettes up the angles, and a pinnacle over each on the upper gallery.
    const b = a + Math.PI / 8;
    g.add(cyl(0.22, 0.22, OC - SQ, TRIM, Math.sin(b) * R, SQ, Math.cos(b) * R, 6), at(gothicPinnacle(4.6, TRIM), Math.sin(b) * (R + 0.35), yc + 0.3, Math.cos(b) * (R + 0.35)));
    g.add(onFace(at(railing(2 * (a8 + 0.4) * Math.tan(Math.PI / 8), 1.0, 0.16, TRIM, 1.2), 0, yc + 0.3, 0), a, a8 + 0.4));
  }
  // The lantern, open on eight sides between buttress pinnacles, and the spire.
  const r3 = 2.7, a3 = r3 * AP, w4 = windowFrame(1.05, 6.6, TRIM, { frame: 0.15 });
  g.add(oct(r3, LT - OC, STONE, OC), oct(r3 + 0.3, 0.45, TRIM, LT - 0.1), oct(r3 + 0.15, 0.35, TRIM, OC + 1.2));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, b = a + Math.PI / 8;
    g.add(onFace(at(w4.clone(), 0, OC + 2.1, 0), a, a3), onFace(at(gablet(1.9, 1.9, 0.2, TRIM), 0, LT + 0.35, 0), a, a3 - 0.1));
    g.add(at(gothicPinnacle(3.4, TRIM), Math.sin(b) * (r3 + 0.1), LT + 0.35, Math.cos(b) * (r3 + 0.1)));
  }
  const sy = LT + 0.35, sh = TOP - 2.9 - sy;
  g.add(oct(r3 - 0.15, sh, STONE, sy, 0.12), oct(0.5, 0.3, TRIM, sy + sh * 0.5), at(finial(3.0, TRIM), 0, TOP - 3.0, 0));
  if (!detail.low) for (let k = 0; k < 8; k++) {
    // Ribs up the spire's arrises.
    const b = (k / 8) * Math.PI * 2 + Math.PI / 8, rb = r3 - 0.1, rib = cyl(0.07, 0.12, Math.hypot(sh, rb), TRIM, 0, 0, 0, 5);
    rib.position.set(Math.sin(b) * rb / 2, sy + sh / 2, Math.cos(b) * rb / 2);
    rib.rotation.set(-Math.atan2(rb, sh), b, 0, 'YXZ');
    g.add(rib);
  }
  return mergeByMaterial(g);
}

// An open spiral stair in its octagonal turret, r in radius: three storeys of slender shafts round
// the newel, the stair's parapet winding up between them, and a stone spire.
function stairTurret() {
  const { G, E, SR: r } = RT, g = new THREE.Group(), a8 = r * AP, fw = 2 * a8 * Math.tan(Math.PI / 8), tiers = [[0, G], [G, E], [E, E + 3.6]];
  g.add(cyl(1.25, 1.25, E + 3.6, DARK, 0, 0, 0, 12));
  for (const [y0, y1] of tiers) {
    const h = y1 - y0, last = y0 === E, rise = h / 8, tilt = Math.atan2(rise, fw);
    g.add(oct(r + 0.15, 0.4, TRIM, y0 - (y0 ? 0.2 : 0)), oct(r - 0.3, 0.25, STONE, y0 + (y0 ? 0.2 : 0.4)));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, b = a + Math.PI / 8;
      g.add(cyl(0.2, 0.24, h, STONE, Math.sin(b) * (r - 0.2), y0, Math.cos(b) * (r - 0.2), 8));
      if (last) { g.add(onFace(at(gablet(fw, 1.5, 0.2, TRIM), 0, y1 + 0.2, 0), a, a8 - 0.1)); continue; }
      const p = onFace(box(fw / Math.cos(tilt), 1.0, 0.18, STONE, 0, y0 + 0.6 + (k + 0.5) * rise - 0.5, 0), a, a8 - 0.25);
      p.rotation.set(0, a, tilt, 'YXZ');
      g.add(p);
    }
  }
  const y = E + 3.6;
  g.add(oct(r + 0.25, 0.4, TRIM, y - 0.2), oct(r, 9.5, STONE, y + 0.2, 0.1), at(finial(1.8, TRIM), 0, y + 9.5, 0));
  return mergeByMaterial(g);
}

// The library: the core behind the verandahs, the two arcaded floors of the west front either
// side of the tower, the gable ends with their great windows, the east side and the roof.
function library() {
  const { L, D, FZ, G, E, RH, vd, TW } = RT, g = new THREE.Group(), hx = L / 2, x0 = TW / 2 + 0.9, x1 = hx - 4.2, len = x1 - x0, n = 5, p = len / n;
  g.add(box(L, E, D - vd, STONE, 0, 0, -vd / 2), box(L + 0.5, 0.5, D + 0.5, TRIM, 0, E, 0), box(L + 0.6, 0.5, D + 0.6, STONE, 0, -0.5, 0));
  const low = [], up = [];
  for (let k = 0; k < n; k++) { const x = -len / 2 + (k + 0.5) * p; low.push([x, 0, 2.5, 5.2, 'room']); up.push([x - 0.72, 1.0, 1.15, 6.6, 'room'], [x + 0.72, 1.0, 1.15, 6.6, 'room']); }
  for (const s of [-1, 1]) {
    const xm = s * (x0 + x1) / 2;
    g.add(at(arcadeSkin(len, G, low, vd, STONE, { trim: TRIM, fill: 'room' }), xm, 0, FZ - vd), at(arcadeSkin(len, E - G, up, vd, STONE, { trim: TRIM, fill: 'room' }), xm, G, FZ - vd));
    g.add(box(hx - x1, E, vd, STONE, s * (hx + x1) / 2, 0, FZ - vd / 2));
    // The gable end: the wall carried up as a gable, a great traceried window and two lights below.
    g.add(at(gableRoof(D + 0.2, 0.9, RH + 0.9, STONE, { axis: 'x' }), s * (hx - 0.45), E + 0.5, 0));
    g.add(onFace(at(gothicWindow(4.4, 10.5, { m: STONE, trim: TRIM, depth: 0.25, frame: 0.5 }), 0, G + 1.2, 0), s * Math.PI / 2, hx));
    for (const z of [-3, 3]) g.add(onFace(at(gothicWindow(1.5, 3.8, { m: STONE, trim: TRIM, depth: 0.2 }), 0, 1.4, 0), s * Math.PI / 2, hx, z));
    g.add(at(gothicPinnacle(3.2, TRIM), s * (hx - 0.45), E + RH + 1.3, 0));
  }
  g.add(box(2 * x0, E, vd, STONE, 0, 0, FZ - vd / 2));
  for (const y of [G - 0.25, E - 0.5]) g.add(box(L, 0.45, 0.16, TRIM, 0, y, FZ + 0.08), box(L, 0.45, 0.16, TRIM, 0, y, -D / 2 - 0.08));
  // The east side: the reading room's windows over those of the ground floor.
  const e1 = gothicWindow(1.9, 6.6, { m: STONE, trim: TRIM, depth: 0.2 }), e0 = gothicWindow(1.6, 3.8, { m: STONE, trim: TRIM, depth: 0.2 });
  for (let k = 0; k < 10; k++) { const x = -hx + 2.3 + k * (L - 4.6) / 9; g.add(onFace(at(e1.clone(), 0, G + 1.2, 0), Math.PI, D / 2, x), onFace(at(e0.clone(), 0, 1.4, 0), Math.PI, D / 2, x)); }
  g.add(at(gableRoof(D + 0.5, L - 1.8, RH, SLATE, { axis: 'x' }), 0, E + 0.5, 0));
  return mergeByMaterial(g);
}

export function buildRajabaiClockTower() {
  const g = new THREE.Group(), f = new THREE.Group(), { D, FZ, TZ, SX, SZ } = RT;
  g.add(f);
  f.add(library(), at(tower(), 0, 0, TZ));
  for (const s of [-1, 1]) f.add(at(stairTurret(), s * SX, 0, SZ));
  // The stair hall behind the library on the tower's axis, and the door at the back of the porch.
  f.add(box(12, 19.5, 5, STONE, 0, 0, -D / 2 - 2.4), at(gableRoof(12.4, 5.2, 5, SLATE), 0, 19.5, -D / 2 - 2.4), at(windowFrame(3.2, 6.4, TRIM, { frame: 0.3 }), 0, 0.2, FZ + 0.02));
  f.add(onFace(at(gothicWindow(3.2, 9, { m: STONE, trim: TRIM, depth: 0.25, frame: 0.4 }), 0, 8, 0), Math.PI, D / 2 + 4.9));
  addDetails(f, g);
  // The home view: the tower and the library's west front from the Oval Maidan, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.5, 0.06, 1], zoom: 0.92 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the Oval', pos: [24, 6.0, 126], target: [0.0, 36, 2.0], fov: 52 },
  { id: 'clock', name: 'Clock stage', box: [-6, 44, -6, 6, 66, 6], az: 25, el: 2 },
  { id: 'crown', name: 'Crown', box: [-6, 60, -6, 6, 85, 6], az: 30, el: 4 },
  { id: 'library', name: 'Library wings', box: [-24, 0, -12, 24, 30, 16], az: 20, el: 10 },
];
