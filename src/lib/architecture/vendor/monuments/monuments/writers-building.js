import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, surface } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { pediment, faceWindows } from '../parts/colonial.js';
import { entablature, corinthianCapital } from '../parts/sculpture.js';
import { addDetails } from '../details/writers-building.js';
import { detail } from '../detail.js';

// Writers' Building, Kolkata, after photographs of its south front across Lal Dighi. Thomas Lyon's
// plain barrack of 1777–80 for the East India Company's writers was refaced in 1879–1906 as a
// Greco-Roman front of red brick 150 m long and three storeys high: a rusticated ground storey of
// round arches, two floors of shuttered windows over it, and five pavilions standing forward, each
// a portico of giant Corinthian columns through the two upper floors on the ground storey as a
// podium. The middle one carries a pediment with Minerva over its apex; the other four an attic
// with one of William Woodington's statue groups of 1883 (Justice, Commerce, Science and
// Agriculture; they and Minerva are in the detail file). Behind the front block the later blocks
// of the secretariat stand in ranges round narrow courts.
// The south front faces +z, at z = FZ. Shared with the detail file through WB.
export const WB = { W: 150, D: 20, FZ: 10, G: 6, F1: 11.5, T: 17.2, E: 1.6, CW: 24, CP: 5, PW: 14.4, PP: 3.2, PX: [38, 67.8], BACK: 58 };
export const RED = surface(mat('#ad3a2b', 0.86), 'brick'), WHITE = mat('#f0eadc', 0.8), ROOF = mat('#8d8780', 0.9);

// A giant column r in radius and h tall on y = 0: a white base, a red shaft and a white Corinthian
// capital.
function giantColumn(r, h) {
  const g = new THREE.Group(), ch = r * 0.9 * 2.52;
  g.add(box(r * 2.6, r * 0.5, r * 2.6, WHITE), cyl(r * 1.18, r * 1.28, r * 0.3, WHITE, 0, r * 0.5, 0, 16));
  g.add(cyl(r * 0.86, r, h - r * 0.8 - ch, RED, 0, r * 0.8, 0, 20), at(corinthianCapital(r * 0.9, WHITE), 0, h - ch, 0));
  return g;
}

// The windows of one stretch of the front, len long, as cells for arcadeSkin: an arch of the ground
// storey to each bay (if `ground`) and a shuttered window on each floor over it.
function cells(len, { ground = true, pitch = 3.7, y0 = 0 } = {}) {
  const { G, F1 } = WB, n = Math.max(1, Math.round(len / pitch)), p = len / n, out = [];
  if (ground) out.push(...cellRow(n, p, 0, 2.3, 4.6).map((c) => [...c, 'room']));
  out.push(...cellRow(n, p, G + 1.0 - y0, 1.5, 3.7).map((c) => [...c, 'shutters']), ...cellRow(n, p, F1 + 0.8 - y0, 1.5, 3.3).map((c) => [...c, 'shutters']));
  return out;
}

// One stretch of wall between two pavilions, len long, its face at z = 0: the three storeys, the
// bands at the floors, the entablature and the parapet wall behind the balustrade.
export function stretch(len, fine = true) {
  const { G, F1, T, E } = WB, g = new THREE.Group();
  g.add(at(arcadeSkin(len, T - E, cells(len), 0.6, RED, { trim: WHITE, pointed: false, ring: fine }), 0, 0, -0.6));
  for (const y of [G - 0.35, F1 - 0.3]) g.add(box(len, 0.45, 0.22, WHITE, 0, y, 0.11));
  g.add(box(len, E, 0.5, RED, 0, T - E, -0.25), at(entablature(len, E, WHITE), 0, T - E, 0.02));
  return g;
}

// A pavilion w wide standing `out` forward of the front (its back at z = 0): the podium with its
// arches, `cols` giant columns before the recessed wall of the two upper floors, the entablature
// returned along its sides, and on top either the pediment or an attic.
export function pavilion(w, out, cols, top) {
  const { G, T, E } = WB, g = new THREE.Group(), r = 0.72, hc = T - E - G, zc = out - r * 1.5, span = w - r * 3;
  g.add(box(w, G, out - 0.8, RED, 0, 0, (out - 0.8) / 2), box(w + 0.3, 0.4, out + 0.15, WHITE, 0, G - 0.4, out / 2 + 0.06));
  g.add(at(arcadeSkin(w, G - 0.42, cellRow(cols - 1, span / (cols - 1), 0, 2.6, 4.7).map((c) => [...c, 'room']), 0.8, RED, { trim: WHITE, pointed: false }), 0, 0, out - 0.8));
  g.add(at(arcadeSkin(w, hc, cells(span, { ground: false, pitch: span / (cols - 1), y0: G }), 0.6, RED, { trim: WHITE, pointed: false }), 0, G, -0.6));
  for (let k = 0; k < cols; k++) {
    const x = -span / 2 + (k * span) / (cols - 1);
    g.add(at(giantColumn(r, hc), x, G, zc));
    if (k === 0 || k === cols - 1) g.add(box(r * 2, hc, 0.3, WHITE, x, G, 0.15));
  }
  g.add(box(w, E, out - 0.04, RED, 0, T - E, (out - 0.04) / 2), at(entablature(w, E, WHITE), 0, T - E, out - 0.02));
  for (const s of [-1, 1]) g.add(at(entablature(out, E, WHITE), s * (w / 2 - 0.02), T - E, out / 2).rotateY(s * Math.PI / 2));
  if (top === 'pediment') {
    g.add(at(pediment(w + 1.4, 4.6, 2.6, RED, WHITE), 0, T + 0.5, out - 2.2), box(w - 0.2, 0.46, out - 0.2, WHITE, 0, T, out / 2));
    g.add(box(w - 2, 2.4, 6, RED, 0, T, -1), box(w - 1.6, 0.3, 6.4, WHITE, 0, T + 2.4, -1));
  } else {
    g.add(box(w, 2.2, out + 1.2, RED, 0, T, out / 2 - 0.62), box(w + 0.4, 0.3, out + 1.6, WHITE, 0, T + 2.2, out / 2 - 0.62));
    g.add(box(5.4, 1.1, 2.4, RED, 0, T + 2.5, out / 2 - 0.2), box(5.8, 0.25, 2.8, WHITE, 0, T + 3.6, out / 2 - 0.2));
  }
  return g;
}

export function buildWritersBuilding() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, FZ, G, F1, T, CW, CP, PW, PP, PX, BACK } = WB;
  g.add(f);
  const b = new THREE.Group(), hx = W / 2;
  /* The front block, its parapet and flat roof. */
  b.add(box(W - 1.2, T, D - 1.2, RED, 0, 0, 0), box(W - 0.6, 0.9, D - 0.6, RED, 0, T, 0), box(W - 1.6, 0.12, D - 1.6, ROOF, 0, T + 0.9, 0));
  // The stretches of wall between the pavilions, the pavilions, and the two ends.
  const edges = [CW / 2, PX[0] - PW / 2, PX[0] + PW / 2, PX[1] - PW / 2];
  for (const s of [-1, 1]) {
    for (const k of [0, 2]) b.add(onFace(stretch(edges[k + 1] - edges[k]), 0, FZ, s * (edges[k] + edges[k + 1]) / 2));
    for (const x of PX) b.add(at(pavilion(PW, PP, 4, 'attic'), s * x, 0, FZ));
    b.add(onFace(stretch(D, !detail.low), s * Math.PI / 2, hx));
  }
  b.add(at(pavilion(CW, CP, 6, 'pediment'), 0, 0, FZ));
  /* The later blocks behind: five wings running back to a rear range, three storeys of windows
     under white bands, round four narrow courts. */
  const wins = [], back = -D / 2 - BACK, wing = (w, d, x, z) => {
    b.add(box(w, T - 0.6, d, RED, x, 0, z), box(w + 0.4, 0.4, d + 0.4, WHITE, x, T - 0.6, z), box(w - 0.6, 0.6, d - 0.6, RED, x, T - 0.2, z), box(w - 1.4, 0.12, d - 1.4, ROOF, x, T + 0.4, z));
    for (const y of [G - 0.3, F1 - 0.3]) b.add(box(w + 0.24, 0.4, d + 0.24, WHITE, x, y, z));
    faceWindows(w, d, [[1.2, 3.2], [G + 1, 3.2], [F1 + 0.9, 3.2]], { x, z, faces: w > d ? ['front', 'back'] : ['left', 'right'], pitch: 3.7, margin: 2, ww: 1.4, list: wins });
  };
  for (const x of [-66, -33, 0, 33, 66]) wing(16, BACK - 16.1, x, -D / 2 - (BACK - 16) / 2 + 0.02);
  wing(W - 2, 16, 0, back + 8);
  // Windows along the back of the front block, seen across the courts.
  for (const y of [1.2, G + 1, F1 + 0.9]) for (let x = -hx + 2.6; x < hx - 1; x += 3.7) if (Math.abs(((x + 82.5) % 33) - 16.5) < 7.5) wins.push([x, y, -D / 2 + 0.57, 1.4, 3.2, 0.06]);
  b.add(inst(unitBox(), wins, M.recess));
  f.add(mergeByMaterial(b));

  addDetails(f, g);
  // The home view: the south front from over Lal Dighi, a little to the west of its axis.
  return { views: VIEWS, group: g, focus: f, view: [-0.34, 0.09, 1], zoom: 0.5 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'Across Lal Dighi', pos: [15, 2.5, 84], target: [0.0, 12, -26], fov: 52 },
  { id: 'portico', name: 'Central portico', box: [-15, 0, 6, 15, 29, 17], az: 15, el: 6 },
  { id: 'along', name: 'Along the front', pos: [-94, 5.8, 62], target: [-7.6, 12, 7.6], fov: 38 },
  { id: 'blocks', name: 'Rear blocks', box: [-76, 0, -68, 76, 29, 16], az: -150, el: 40 },
];
