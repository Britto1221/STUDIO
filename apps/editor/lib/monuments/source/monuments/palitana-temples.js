import * as THREE from 'three';
import { M, mat, photo, box, cyl, at, rng, inst, unitBox, unitHemi } from '../helpers.js';
import { heightField, fbm, ridged, smooth } from '../parts/terrain.js';
import { detail } from '../detail.js';
import { nagaraTemple, trabeateGate } from '../parts/temples.js';
import { miniSpireGeo } from '../parts/sculpture.js';
import { addDetails } from '../details/palitana-temples.js';

const MARBLE = mat('#f1ede4', 0.6);
const SHADE = mat('#d6cebd', 0.8);
// From aerial photographs: the great temples are of buff stone weathered grey, the enclosure walls
// of coursed grey-buff rubble; only the cells, the small shrines and the terraces are lime-white.
const STONE = photo(mat('#b8ab92', 0.85), 'sandstone'), STONE_SHADE = photo(mat('#9f9480', 0.9), 'sandstone');
export const WALL = photo(mat('#a99d86', 0.9), 'rubble');

// The tuks' walls do not run in curves: each is a ring of straight stretches that turns where the
// rock turns, within the level top of its summit (an ellipse r by 0.7 r about cx). Each corner is
// [bearing in degrees, its distance as a share of that ellipse]; the stretch across 80 to 100
// degrees (south, +z) is straight, and on the higher tuk holds the gate.
const RING = [[0, 0.97], [28, 0.9], [55, 0.97], [80, 0.93], [100, 0.93], [125, 0.97], [152, 0.9], [180, 0.97], [208, 0.92], [235, 0.98], [262, 0.9], [290, 0.97], [318, 0.9], [340, 0.98]];
export const TUKS = [{ cx: -40, r: 40, gate: true }, { cx: 45, r: 34, gate: false }].map((t) => ({ ...t, pts: RING.map(([deg, k]) => [t.cx + t.r * k * Math.cos((deg * Math.PI) / 180), t.r * 0.7 * k * Math.sin((deg * Math.PI) / 180)]) }));
// The stretches of a tuk's wall: [x0, z0, x1, z1, length, turn about y, inward normal x, z], and
// whether it is the gate's.
export function stretches(t) {
  return t.pts.map(([x0, z0], k) => {
    const [x1, z1] = t.pts[(k + 1) % t.pts.length], len = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    let nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
    if (nx * (t.cx - mx) + nz * -mz < 0) { nx = -nx; nz = -nz; }
    return { x0, z0, x1, z1, mx, mz, len, ry: -Math.atan2(z1 - z0, x1 - x0), nx, nz, gate: t.gate && k === 3 };
  });
}
// A tank cut into a shelf below the higher tuk, as the kunds beside the walls are.
const KUND = [4, 39, 8, 5, 24];

// Shatrunjaya hill: two summits crowded with more than 800 shrines inside fortified enclosures (tuks),
// joined by a saddle. Each summit is level at H only as far as its tuk's wall; from the wall the
// ground breaks away in a rocky scarp and then runs down in long hollow slopes, further along the
// spurs and shorter in the gullies between them, to a foot that sinks under the plain, so there is
// no seam. The walls' foundations go down into the scarp (buildPalitana), so nothing stands on a
// shelf. shatrunjaya(x, z) is the ground's height, read by the stair here and the trees in
// js/details/palitana-temples.js.
const H = 44, HILLS = [[-40, 1], [45, 0.85]];
export function shatrunjaya(x, z) {
  let y = 0;
  for (const [hx, s] of HILLS) {
    const dx = x - hx, dz = z / 0.7, d = Math.hypot(dx, dz), rt = 41 * s;
    // The foot's distance changes with the bearing from the summit: spurs and re-entrants.
    const a = Math.atan2(dz, dx), spur = fbm(hx + 90 * Math.cos(a), 90 * Math.sin(a), { scale: 0.016, octaves: 3 });
    const rb = (150 + 55 * spur) * s, t = d <= rt ? 1 : d >= rb ? 0 : (rb - d) / (rb - rt), u = 1 - t;
    // A scarp of about 6 m under the wall, then a slope that eases towards the foot.
    y = Math.max(y, H * Math.pow(t, 1.55) * (1 - 0.14 * smooth(0, 0.07, u)));
  }
  // The saddle between the summits, about 30 m up.
  y = Math.max(y, 30 * smooth(-40, -18, x) * (1 - smooth(18, 45, x)) * Math.exp(-((z / 0.7 / 34) ** 2)));
  // Rough on the flanks only, the summits level for the tuks: gullies cut between rounded spurs,
  // deepest half way down, and smaller knobs and hollows over them.
  const flank = smooth(0.5, 6, y) * (1 - smooth(H - 5, H - 0.3, y));
  y -= flank * 7 * (1 - ridged(x, z, { scale: 0.011, octaves: 3 })) * smooth(2, 14, y);
  y += flank * 2.6 * fbm(x, z, { scale: 0.035, octaves: 4 });
  // The kund's shelf.
  const pad = Math.max(Math.abs(x - KUND[0]) - KUND[2], Math.abs(z - KUND[1]) - KUND[3]);
  y += (KUND[4] - y) * (1 - smooth(0, 7, pad));
  return y - 0.4 * (1 - smooth(0, 3, y));
}

export function buildPalitana() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(71);
  g.add(f);
  g.add(box(700, 0.2, 560, mat('#a39566', 0.95)));
  g.add(heightField(560, 380, detail.low ? 130 : 230, shatrunjaya, { cx: -5, rock: ['#7d7552', '#8a8160', '#6f6a4f'], cover: '#a39566', steep: 0.84, band: 5 }));
  // The pilgrim stair: about 3,800 steps in life, here a switchback of some 250 treads in seven legs
  // across the face of the higher summit, with a landing at every turn, up to the gate of the
  // Adinath tuk. Each tread is set into the slope under it, from below its lowest corner to above its
  // highest, so the hillside never crosses a step's top, and no tread is lower than the one before.
  const ground = (x, z) => Math.max(0, shatrunjaya(x, z));
  const CX = -40, TOP = H + 0.4, TW = 3.2, TD = 0.6, treads = [];
  const nodes = [[CX + 14, 96], ...[0, 1, 2, 3, 4, 5, 6].map((i) => [CX + (i % 2 ? -9 : 9), 84 - i * 7.4]), [CX, 29.2]];
  let top = 0;
  const put = (x, z, w, d, ry) => {
    const c = Math.cos(ry), sn = Math.sin(ry), corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].map(([u, v]) => [x + u * c + v * sn, z - u * sn + v * c]);
    const lo = Math.min(...corners.map(([px, pz]) => ground(px, pz))) - 0.4;
    top = Math.min(TOP, Math.max(top, 0.26, ...corners.map(([px, pz]) => ground(px, pz) + 0.3)));
    treads.push([x, lo, z, w, top - lo, d, ry]);
  };
  for (let k = 1; k < nodes.length; k++) {
    const [x0, z0] = nodes[k - 1], [x1, z1] = nodes[k], len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0), n = Math.floor(len / TD);
    for (let i = 1; i < n; i++) put(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, TW, TD + 0.02, ry);
    put(x1, z1, TW + 0.6, TW + 0.6, ry);
  }
  g.add(inst(unitBox(), treads, SHADE));
  const bodies = [], spires = [], cells = [], domes = [], doors = [], GZ = TUKS[0].pts[3][1];
  // The great temples, of weathered stone: [x, z, width, height, hall]. Adinath's, the largest, on
  // the higher summit behind the gate; lesser ones round it and in the other tuk.
  const GREAT = [[-40, -5, 9, 17, [[11, 6, 4]]], [-59, -3, 5, 10, [[6, 3.6, 0, 'dome']]], [-23, 6, 5.5, 11, [[6.5, 3.8, 0, 'dome']]], [-27, -13, 4.5, 9, [[5.5, 3.4, 0, 'dome']]], [-53, 11, 4.5, 9, [[5.5, 3.4, 3]]],
    [45, -3, 7, 14, [[9, 5, 3]]], [29, 5, 4.8, 9.5, [[6, 3.5, 0, 'dome']]], [61, 5, 5, 10, [[6, 3.6, 0, 'dome']]], [56, -11, 4.4, 8.6, [[5.4, 3.2, 3]]], [33, -11, 4.4, 8.6, [[5.4, 3.2, 0, 'dome']]]];
  // The foremost are modelled in full; the rest (more of them on phones) are blocked out: a
  // sanctum under a spire and a hall under a dome, in the same stone.
  const full = new Set((detail.low ? [0, 5] : [0, 5, 2, 7, 1, 6]).map((k) => GREAT[k])), gb = [], gs = [], gd = [];
  for (const t of GREAT) {
    const [x, z, w, h, halls] = t;
    if (full.has(t)) { f.add(at(nagaraTemple({ w, h, m: STONE, shade: STONE_SHADE, plinth: w > 6 ? 1.2 : 0.7, urus: detail.low ? 0 : w > 6 ? 8 : 4, halls }), x, H + 0.4, z)); continue; }
    const hw = halls[0][0], hh = halls[0][1];
    gb.push([x, H + 0.4, z, w * 1.25, 0.7, w * 1.25, 0], [x, H + 1.1, z, w, w * 0.6, w, 0], [x, H + 0.4, z + w / 2 + hw / 2, hw * 1.1, 0.7, hw * 1.1, 0], [x, H + 1.1, z + w / 2 + hw / 2, hw, hh, hw, 0]);
    gs.push([x, H + 1.1 + w * 0.6, z, w * 0.96, h - w * 0.6 - 1.1, w * 0.96, 0]);
    gd.push([x, H + 1.1 + hh, z + w / 2 + hw / 2, hw * 0.92, hw * 0.4, hw * 0.92]);
  }
  f.add(inst(unitBox(), gb, STONE), inst(miniSpireGeo(), gs, STONE), inst(unitHemi(12), gd, STONE_SHADE));
  for (const t of TUKS) {
    const { cx, r } = t;
    // Small white shrines crowd the courts between the great temples, clear of them and of the cells.
    for (let i = 0, put = 0; i < 400 && put < (detail.low ? 26 : 56); i++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * r * 0.74, x = cx + Math.cos(a) * d, z = Math.sin(a) * d * 0.7, w = 2 + R() * 2.4;
      if (GREAT.some(([gx, gz, gw, , hl]) => Math.abs(x - gx) < gw * 0.9 + w && z > gz - gw - w && z < gz + gw + (hl[0][0] || 0) * 1.3 + w)) continue;
      if (t.gate && Math.abs(x - cx) < 5 && z > 8) continue; // the way in from the gate
      put++;
      bodies.push([x, H + 0.4, z, w, w * 0.8, w, R() * 0.4]);
      const tall = R() < 0.12 ? 1.8 + R() : 1;
      spires.push([x, H + 0.4 + w * 0.8, z, w * 0.8, w * (0.7 + R() * 1.1) * tall, w * 0.8, R() * 0.4]);
    }
    for (const e of stretches(t)) {
      // The wall, founded 7 m down in the scarp so that the rock buries its foot; the gate's
      // stretch is left to the gatehouse, with a stub of wall either side.
      const wall = (len, x, z) => { const o = box(len, 10.2, 1.4, WALL, x, H - 7, z); o.rotation.y = e.ry; f.add(o); };
      if (e.gate) { for (const sd of [-1, 1]) wall((e.len - 10) / 2 + 0.7, e.mx + sd * (5 + (e.len - 10) / 4), e.mz); continue; }
      wall(e.len + 1.4, e.mx, e.mz);
      // Against its inner face, a range of cells for the lesser images: lime-white, a small dome
      // over each, its door dark towards the court.
      const n = Math.max(1, Math.floor((e.len - 3) / 2.7)), cl = n * 2.7, ox = e.mx + e.nx * 2.4, oz = e.mz + e.nz * 2.4, ux = (e.x1 - e.x0) / e.len, uz = (e.z1 - e.z0) / e.len;
      cells.push([ox, H - 0.4, oz, cl, 3.6, 3.4, e.ry]);
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5 - n / 2) * 2.7, x = ox + ux * u, z = oz + uz * u;
        domes.push([x, H + 3.2, z, 2.1, 1.7, 2.1]);
        doors.push([x + e.nx * 1.72, H + 0.5, z + e.nz * 1.72, 0.9, 1.7, 0.05, e.ry]);
      }
    }
    // The gatehouse of the higher tuk, where the stair arrives.
    if (t.gate) f.add(at(trabeateGate(10, 4.6, 2.2, 3.2, 3.4, { m: STONE, trim: STONE_SHADE }), cx, H + 0.4, GZ));
    // The paved, lime-washed floor of the tuk, 0.4 m above the hilltop and wholly within the wall.
    const slab = cyl(r * 0.89, r * 0.89, 0.6, MARBLE, cx, H - 0.2, 0, 48);
    slab.scale.z = 0.7;
    f.add(slab);
  }
  f.add(inst(unitBox(), bodies, MARBLE), inst(miniSpireGeo(), spires, MARBLE));
  f.add(inst(unitBox(), cells, MARBLE), inst(unitHemi(detail.low ? 8 : 12), domes, MARBLE), inst(unitBox(), doors, M.recess));
  // The shrines' bodies, for their plinths, cornices and doors (js/details/palitana-temples.js).
  f.userData.shrines = bodies;
  // The kund: green water in a stone-kerbed tank on its shelf.
  g.add(box(KUND[2] * 2 + 1.6, 1.4, KUND[3] * 2 + 1.6, WALL, KUND[0], KUND[4] - 1, KUND[1]), box(KUND[2] * 2, 0.3, KUND[3] * 2, M.river, KUND[0], KUND[4] + 0.2, KUND[1]));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.55, 0.45, 1.2] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'adinath', name: 'Adinath temple', box: [-48, 44, -12, -32, 76, 28], az: 30, el: 10 },
  { id: 'ridge', name: 'Along the ridge', box: [-80, 31, -26, 81, 78, 27], az: 60, el: 10, pad: 0.8 },
  { id: 'spires', name: 'Field of spires', box: [-80, 44, -26, 81, 78, 27], az: 20, el: 24, pad: 0.7 },
  { id: 'above', name: 'Summit of Shatrunjaya', box: [-80, 31, -26, 81, 78, 27], az: 30, el: 40, pad: 0.8 },
];
