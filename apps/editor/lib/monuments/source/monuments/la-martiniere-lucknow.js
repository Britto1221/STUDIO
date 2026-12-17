import * as THREE from 'three';
import { M, mat, box, cyl, mesh, at, onFace, FACES, hemi, curvedBand, inst, unitBox, chhatri, ribbed } from '../helpers.js';
import { mergeByMaterial, windowFrame, lettering } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { grandStair } from '../parts/doorways.js';
import { addDetails } from '../details/la-martiniere-lucknow.js';
import { detail } from '../detail.js';

// La Martinière College, Lucknow: Constantia, the country house and tomb of Major-General Claude
// Martin, begun about 1795 and finished in 1802, two years after his death; a school since 1845.
// After photographs of the east front: a central block on a high terrace, rising in three
// diminishing storeys of arcaded stucco, each ringed by a parapet with statues; eight-sided
// towers stand at the corners of every stage, the lowest carrying great stucco lions, the next
// domed kiosks, and from the four highest spring two flying arches that cross over the roof and
// carry the flagstaff. A single-storey arcaded wing curves forward from each side to an
// eight-sided pavilion (added in the 1840s). In front a broad flight of steps descends from the
// terrace towards the lake, in which stands the Lat, a fluted column about 40 m high.
// No survey is published; the measures are taken from photographs against the Lat's height. The
// east front faces +z. Shared with the detail file through LM.
export const LM = { PL: 3.5, W1: 50, D1: 34, H1: 13, W2: 30, D2: 24, H2: 9, W3: 17, D3: 15, H3: 7.5, TZ: 33, R: 70, AZ: 60, T0: 0.459, T1: 1.361, NW: 16, WT: 8, WH: 8, WP: 1, LZ: 118 };
export const STUCCO = mat('#ead9aa', 0.86), WHITE = mat('#f4efe0', 0.82), SHADE = mat('#d3c08e', 0.9);

// One stage of the house, w × d and h high from y0: an arcaded skin on each face (rows of round
// arches, [sill, width, height, fill]), a cornice, and the low parapet wall round the roof.
function stage(g, w, d, y0, h, rows, pitch) {
  const sk = 0.7;
  g.add(box(w - 2 * sk, h, d - 2 * sk, STUCCO, 0, y0, 0));
  FACES.forEach((a, i) => {
    const len = i % 2 ? d - 2 * sk : w, n = Math.round(len / pitch), cells = rows.flatMap(([sill, aw, ah, fill]) => cellRow(n, len / n, sill, aw, ah).map((c) => [...c, i === 2 && fill === 'shutters' ? 'room' : fill]));
    g.add(onFace(at(arcadeSkin(len, h, cells, sk, STUCCO, { trim: WHITE, pointed: false, ring: !detail.low || i === 0 }), 0, y0, 0), a, (i % 2 ? w : d) / 2 - sk));
  });
  g.add(box(w + 1.1, 0.5, d + 1.1, WHITE, 0, y0 + h, 0), box(w + 0.3, 0.35, d + 0.3, WHITE, 0, y0 + h - 1.1, 0), box(w - 0.5, 1.1, d - 0.5, STUCCO, 0, y0 + h + 0.5, 0), box(w - 0.2, 0.2, d - 0.2, WHITE, 0, y0 + h + 1.6, 0));
}

// An eight-sided tower r in radius and h high on y = 0, a flat face to the front: a round-headed
// window in every face at each of `levels`, string courses, a cornice and a parapet.
export function octTower(r, h, levels, { ww = r * 0.34, wh = 3 } = {}) {
  const g = new THREE.Group(), ap = r * Math.cos(Math.PI / 8), oct = (rr, hh, m, y) => { const c = cyl(rr, rr, hh, m, 0, y, 0, 8); c.rotation.y = Math.PI / 8; return c; };
  g.add(oct(r, h, STUCCO, 0), oct(r + 0.45, 0.45, WHITE, h), oct(r - 0.15, 0.9, STUCCO, h + 0.45), oct(r, 0.18, WHITE, h + 1.35));
  for (const y of levels) {
    g.add(oct(r + 0.14, 0.3, WHITE, y - 0.7));
    for (let k = 0; k < 8; k++) g.add(onFace(at(windowFrame(ww, wh, WHITE, { shape: 'round', frame: Math.min(0.22, ww * 0.14) }), 0, y, 0), (k * Math.PI) / 4, ap + 0.01));
  }
  return g;
}

// A flying arch of the crown: a half ellipse `a` in half-span rising `b`, 1 m square in section,
// standing over the origin along x.
function flyingArch(a, b) {
  const sh = new THREE.Shape(), N = 28, t = 0.9;
  for (let k = 0; k <= N; k++) { const u = (k / N) * Math.PI; sh[k ? 'lineTo' : 'moveTo'](Math.cos(u) * a, Math.sin(u) * b); }
  for (let k = N; k >= 0; k--) { const u = (k / N) * Math.PI; sh.lineTo(Math.cos(u) * (a - t), Math.sin(u) * (b - t)); }
  sh.closePath();
  return mesh(new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5), WHITE);
}

// The Lat: an arcaded base of two stages, a tall fluted column on a round plinth, a moulded
// capital, and a small domed lantern. About 40 m high, standing on y = 0.
export function lat() {
  const g = new THREE.Group();
  g.add(box(13, 1.2, 13, SHADE), box(9.4, 6, 9.4, STUCCO, 0, 1.2, 0), box(11.6, 0.5, 11.6, WHITE, 0, 7.2, 0), box(7.4, 3.6, 7.4, STUCCO, 0, 7.7, 0), box(8.4, 0.45, 8.4, WHITE, 0, 11.3, 0));
  for (const a of FACES) {
    g.add(onFace(at(arcadeSkin(10.8, 6, [[0, 0.1, 4.2, 5, 'room']], 0.7, STUCCO, { trim: WHITE, pointed: false }), 0, 1.2, 0), a, 4.7));
    g.add(onFace(at(windowFrame(1.8, 2.6, WHITE, { shape: 'round' }), 0, 8.2, 0), a, 3.71));
  }
  g.add(cyl(3, 3.3, 1.4, STUCCO, 0, 11.75, 0, 24), cyl(2.75, 2.95, 0.5, WHITE, 0, 13.15, 0, 24));
  g.add(ribbed(cyl(1.95, 2.5, 20.5, STUCCO, 0, 13.65, 0, 40), 20, 0.045));
  g.add(cyl(2.9, 2.05, 1.1, WHITE, 0, 34.15, 0, 24), box(6, 0.5, 6, WHITE, 0, 35.25, 0));
  const lan = cyl(1.5, 1.5, 2.4, STUCCO, 0, 35.75, 0, 8);
  g.add(lan, cyl(1.9, 1.9, 0.3, WHITE, 0, 38.15, 0, 16), at(hemi(1.6, WHITE, 20), 0, 38.45, 0), cyl(0.06, 0.1, 1.6, WHITE, 0, 40, 0, 6));
  for (let k = 0; k < 8; k++) g.add(onFace(box(0.6, 1.5, 0.06, M.recess, 0, 36.2, 0), (k * Math.PI) / 4 + Math.PI / 8, 1.4));
  return mergeByMaterial(g);
}

// The points of a wing's curve: [x, z, nx, nz] at each of its NW + 1 piers, sx = ±1 the side.
export function wingPts(sx) {
  const { R, AZ, T0, T1, NW } = LM, pts = [];
  for (let k = 0; k <= NW; k++) { const t = T0 + ((T1 - T0) * k) / NW; pts.push([sx * R * Math.sin(t), AZ - R * Math.cos(t), sx * Math.sin(t), -Math.cos(t)]); }
  return pts;
}

export function buildLaMartiniereLucknow() {
  const g = new THREE.Group(), f = new THREE.Group(), s = new THREE.Group();
  g.add(f);
  const { PL, W1, D1, H1, W2, D2, H2, W3, D3, H3, TZ, R, AZ, T0, T1, NW, WT, WH, WP } = LM, y1 = PL, y2 = PL + H1 + 0.5, y3 = y2 + H2 + 0.5, y4 = y3 + H3 + 0.5;

  /* The terrace: a podium under the house running forward to a parapet, a round bastion at each
     front corner, and the broad flight down to the lawn. */
  s.add(box(W1 + 12, PL, TZ + D1 / 2 + 3, SHADE, 0, 0, (TZ - D1 / 2 - 3) / 2), box(W1 + 12.5, 0.3, TZ + D1 / 2 + 3.5, WHITE, 0, PL - 0.28, (TZ - D1 / 2 - 3) / 2));
  for (const sx of [-1, 1]) s.add(cyl(8, 8.3, PL, SHADE, sx * (W1 / 2 + 6), 0, TZ, 32), cyl(8.25, 8.25, 0.3, WHITE, sx * (W1 / 2 + 6), PL - 0.27, TZ, 32), cyl(7.7, 7.7, 0.9, STUCCO, sx * (W1 / 2 + 6), PL, TZ, 32));
  f.add(at(grandStair(PL, 24, WHITE, SHADE, { n: 18, tread: 0.5, landing: 0, cheek: 0.9 }), 0, 0, TZ));

  /* The three stages of the house, and the towers at their corners. */
  stage(s, W1, D1, y1, H1, [[0.4, 2.1, 5.2, 'shutters'], [7.3, 1.9, 4.2, 'shutters']], 3.6);
  stage(s, W2, D2, y2, H2, [[1.2, 2.0, 5.6, 'shutters']], 3.4);
  stage(s, W3, D3, y3, H3, [[1.0, 1.8, 4.8, 'jali']], 3.4);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    s.add(at(octTower(5, H1 + 2.6, [1.6, 8.2], { wh: 3.4 }), sx * W1 / 2, y1, sz * D1 / 2));
    s.add(at(octTower(2.4, H2 + 2.4, [1.6, 6], { wh: 2.6 }), sx * W2 / 2, y2, sz * D2 / 2), at(chhatri(2.5, 5.6, WHITE), sx * W2 / 2, y2 + H2 + 3.75, sz * D2 / 2));
    s.add(at(octTower(1.7, H3 + 4.2, [1.4, 5.6, 9], { wh: 2.2, ww: 0.75 }), sx * W3 / 2, y3, sz * D3 / 2), at(hemi(1.5, WHITE, 16), sx * W3 / 2, y3 + H3 + 5.55, sz * D3 / 2));
  }
  /* The crown: two flying arches between the opposite towers of the top stage, crossing over the
     roof; at the crossing a block, a small dome and the flagstaff. */
  const half = Math.hypot(W3, D3) / 2, ang = Math.atan2(D3, W3), cy = y3 + H3 + 3.2, rise = 8.2;
  for (const e of [-1, 1]) { const a = flyingArch(half, rise); a.rotation.y = e * ang; s.add(at(a, 0, cy, 0)); }
  s.add(cyl(1.7, 1.7, 0.5, WHITE, 0, cy + rise - 0.2, 0, 8), cyl(1.25, 1.25, 1.5, STUCCO, 0, cy + rise + 0.3, 0, 8), cyl(1.6, 1.6, 0.25, WHITE, 0, cy + rise + 1.8, 0, 16), at(hemi(1.3, WHITE, 20), 0, cy + rise + 2.05, 0), cyl(0.07, 0.11, 6.5, WHITE, 0, cy + rise + 3.3, 0, 6));
  void y4;

  /* The frontispiece: a bay standing forward on the axis of the first stage, three tall arches
     below and three above, under an attic with the name of the house. */
  const fw = 15, fd = 3.2, fh = H1 + 2.2;
  s.add(box(fw - 1.4, fh, fd, STUCCO, 0, y1, D1 / 2 + fd / 2 - 0.7));
  s.add(at(arcadeSkin(fw, fh, [...cellRow(3, 4.4, 0, 2.8, 5.8).map((c) => [...c, 'door']), ...cellRow(3, 4.4, 7.3, 2.4, 4.6).map((c) => [...c, 'shutters'])], 0.7, STUCCO, { trim: WHITE, pointed: false }), 0, y1, D1 / 2 + fd - 0.7));
  s.add(box(fw + 1, 0.5, fd + 1, WHITE, 0, y1 + fh, D1 / 2 + fd / 2), box(fw - 2, 1.9, 1, STUCCO, 0, y1 + fh + 0.5, D1 / 2 + fd - 0.7), box(fw - 1.4, 0.3, 1.4, WHITE, 0, y1 + fh + 2.4, D1 / 2 + fd - 0.7));
  s.add(at(lettering('CONSTANTIA', 0.95, 0.08, mat('#6f6248', 0.8)), 0, y1 + fh + 0.95, D1 / 2 + fd - 0.19));
  const pil = [];
  for (const x of [-fw / 2 + 0.5, -2.2, 2.2, fw / 2 - 0.5]) pil.push([x, y1, D1 / 2 + fd + 0.1, 0.8, fh - 0.2, 0.22]);
  s.add(inst(unitBox(), pil, WHITE));

  /* The wings: each a curved range one storey high, NW arches towards the forecourt, ending in
     an eight-sided pavilion of two storeys under a dome. */
  const backs = [], da = (T1 - T0) / NW, ri = R - WT / 2 + 0.7, top = WP + WH;
  for (const sx of [-1, 1]) {
    const pts = wingPts(sx);
    s.add(curvedBand(pts, -WT / 2 + 0.7, WT / 2, 0, top, STUCCO), curvedBand(pts, -WT / 2 - 0.5, WT / 2 + 0.4, 0, WP, SHADE));
    s.add(curvedBand(pts, -WT / 2 - 0.35, WT / 2 + 0.35, top, top + 0.45, WHITE), curvedBand(pts, -WT / 2 + 0.3, WT / 2 - 0.3, top + 0.45, top + 1.4, STUCCO), curvedBand(pts, -WT / 2 + 0.15, WT / 2 - 0.15, top + 1.4, top + 1.6, WHITE));
    for (let k = 0; k < NW; k++) {
      const t = T0 + (k + 0.5) * da, c = Math.cos(da / 2), nx = -sx * Math.sin(t), nz = Math.cos(t), px = sx * ri * c * Math.sin(t), pz = AZ - ri * c * Math.cos(t);
      const bay = arcadeSkin(2 * ri * Math.sin(da / 2) + 0.02, WH, [[0, 0.1, 2.7, 6.3, k % 4 === 1 ? 'door' : 'room']], 0.7, STUCCO, { trim: WHITE, pointed: false, ring: !detail.low });
      bay.rotation.y = Math.atan2(nx, nz);
      s.add(at(bay, px, WP, pz));
      const ro = R + WT / 2 + 0.02;
      backs.push([sx * ro * Math.sin(t), WP + 2.2, AZ - ro * Math.cos(t), 1.5, 3.4, 0.08, Math.atan2(-nx, -nz)]);
    }
    const te = T1 + 0.085, ex = sx * R * Math.sin(te), ez = AZ - R * Math.cos(te);
    s.add(at(octTower(5.6, 12.5, [1.8, 7.6], { wh: 3.4 }), ex, WP, ez), cyl(6.2, 6.4, WP, SHADE, ex, 0, ez, 8).rotateY(Math.PI / 8), cyl(3.9, 3.9, 1.2, STUCCO, ex, WP + 13.85, ez, 16), at(hemi(3.7, WHITE, 28), ex, WP + 15.05, ez), cyl(0.3, 0.45, 1.4, WHITE, ex, WP + 18.7, ez, 8));
  }
  s.add(inst(unitBox(), backs, M.recess));
  f.add(mergeByMaterial(s));

  addDetails(f, g);
  // From the lawn before the lake, to one side of the Lat: the whole front and both wings.
  return { views: VIEWS, group: g, focus: f, view: [0.62, 0.1, 1.0], zoom: 0.5 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the lake side', pos: [13, 3.9, 184], target: [0.0, 23, 51], fov: 52 },
  { id: 'centre', name: 'Central tower', box: [-20, 0, -18, 20, 55, 22], az: 20, el: 6 },
  { id: 'steps', name: 'Terrace and steps', box: [-28, 0, 14, 28, 20, 44], az: 25, el: 10 },
  { id: 'site', name: 'Constantia and its wings', box: [-75, 0, -22, 75, 55, 124], az: 30, el: 30, pad: 0.8 },
];
