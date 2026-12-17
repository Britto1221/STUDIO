import * as THREE from 'three';
import { mat, box, at, inst, unitBox, unitHemi } from '../helpers.js';
import { heightField, rough, smooth, fbm, ridged } from '../parts/terrain.js';
import { nagaraTemple } from '../parts/temples.js';
import { addDetails } from '../details/shikharji.js';
import { detail } from '../detail.js';

const WHITE = mat('#f2eee6', 0.7);
const SHADE = mat('#d8d1c2', 0.85);

// Parasnath Hill, after aerial photographs: a steep mountain wooded to its crest, rising far above
// the Jharkhand plain. Its ridge climbs eastwards to a sharp summit, a crag of bare rock on which
// Parshvanath's white temple stands, a walled stair zig-zagging up the ridge to it; along the crest
// behind, a chain of lesser knolls each carries a tonk, a small white shrine to one of the
// Tirthankaras who attained liberation here; and the Jal Mandir stands on a terrace in a wooded
// hollow of the south flank. The mountain is modelled about a quarter of its real height above the
// plain (1,365 m above the sea): 240 m to the summit, with slopes as steep as the real ones.
const RIDGE = 150, TOP = 240, X0 = -340, X1 = 150, WIDE = 330;
// The crest: its height where the ridge is at x, and how far it wanders in z.
const crestY = (x) => RIDGE * smooth(X0, -160, x) + (TOP - RIDGE) * smooth(40, X1, x), crestZ = (x) => 14 * Math.sin(x * 0.014);
// The summits, [x, z, height]: nineteen knolls along the crest and, last, Parshvanath's crag.
export const SUMMIT = 19;
export const PEAKS = Array.from({ length: 20 }, (_, i) => {
  if (i === SUMMIT) return [X1, crestZ(X1), TOP + 4];
  const x = -205 + i * 17.2;
  return [x, crestZ(x) + 5 * Math.sin(i * 2.1), crestY(x) + 4 + 3 * Math.sin(i * 1.7)];
});
// Each summit has a level top just big enough for what stands on it (FLAT m across) and falls in
// rock from there; the Jal Mandir's terrace is levelled out of the south flank.
const FLAT = (i) => (i === SUMMIT ? 11 : 4.8), JAL = [-40, 78, 15, 17];
function flank(x, z) {
  const xc = Math.min(X1, Math.max(X0, x)), d = Math.hypot(x - xc, z - crestZ(xc)), s = Math.min(1, d / WIDE);
  // Spurs and gullies down the flanks, deepest half way; the crest keeps its line.
  const mid = smooth(0.05, 0.3, s) * (1 - smooth(0.8, 1, s));
  return crestY(xc) * Math.pow(1 - s, 1.35) * (1 - 0.3 * mid * (1 - ridged(x, z, { scale: 0.006, octaves: 4 }))) + rough(x, z, 2.5, 0.5) * (1 - s) + 3 * mid * fbm(x, z, { scale: 0.03, octaves: 3 });
}
// The level of the Jal Mandir's terrace.
export const JAL_Y = flank(JAL[0], JAL[1]) + 2;
export const JAL_AT = [JAL[0], JAL[1]];
export function ridgeY(x, z) {
  let y = flank(x, z);
  PEAKS.forEach(([px, pz, ph], i) => { const d = Math.hypot(x - px, z - pz), r = FLAT(i); y = Math.max(y, ph - (i === SUMMIT ? 30 : 12) * Math.pow(Math.max(0, d - r) / (i === SUMMIT ? 15 : 10), 1.4)); });
  const pad = Math.max(Math.abs(x - JAL[0]) - JAL[2], Math.abs(z - JAL[1]) - JAL[3]);
  return y + (JAL_Y - y) * (1 - smooth(0, 12, pad));
}
// The walled stair up the ridge to the summit, and the path from the Jal Mandir to the crest:
// [x, z] along each, for the treads here and so that no tree is planted on them.
export const WAYS = [
  Array.from({ length: 170 }, (_, k) => { const x = 28 + k * 0.7; return [x, crestZ(x) + 9 * Math.sin(k * 0.13) * (1 - smooth(140, 169, k))]; }),
  Array.from({ length: 90 }, (_, k) => [JAL[0] + 14 + k * 0.45 + 6 * Math.sin(k * 0.2), JAL[1] - 19 - k * 0.72]),
];

export function buildShikharji() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(box(1500, 0.2, 1200, mat('#3f6034', 0.95), -60, 0, 0));
  // The forest is drawn on the ground itself, as crowns seen from above (canopy); only a scatter
  // of trees stands out of it near the temples (js/details/shikharji.js).
  g.add(heightField(1200, 900, detail.low ? 150 : 270, (x, z) => ridgeY(x, z) - 0.3, { cx: -60, dense: [40, 20, 1.5], rock: ['#7d7462', '#8b8170', '#6c6557'], cover: '#36572d', steep: 0.6, band: 5, canopy: 1 }));
  // A tonk on each knoll: a square shrine under a dome, footprints of the Tirthankara inside.
  const bodies = [], domes = [], plinths = [];
  // No two tonks alike: each its own size, the height of its walls and the rise of its dome vary.
  PEAKS.forEach(([x, z, h], i) => {
    if (i === SUMMIT) return;
    const s = 0.8 + 0.45 * ((i * 0.618) % 1), wall = 3.4 * (0.8 + 0.4 * ((i * 0.381 + 0.5) % 1)), rise = 2.8 * (0.75 + 0.6 * ((i * 0.737 + 0.2) % 1)), b = 3.6 * s;
    plinths.push([x, h - 3.6, z, 6 * s, 4, 6 * s]); // its foundation goes down into the knoll
    bodies.push([x, h + 0.4, z, b, wall, b]);
    domes.push([x, h + 0.4 + wall, z, b, rise * s, b]);
  });
  f.add(inst(unitBox(), plinths, SHADE), inst(unitBox(), bodies, WHITE), inst(unitHemi(16), domes, WHITE));
  // The tonks' bodies and domes, for their mouldings, doors and finials (js/details/shikharji.js).
  f.userData.tonks = { bodies, domes };
  // Parshvanath's temple on the summit crag: a tall spire over the sanctum and a domed hall before
  // it, on a terrace whose retaining walls go down into the rock.
  const [px, pz, ph] = PEAKS[SUMMIT];
  f.add(box(15, 9, 20, SHADE, px, ph - 8.6, pz), at(nagaraTemple({ w: 8, h: 16, m: WHITE, shade: SHADE, plinth: 0.8, urus: 4, halls: [[9, 5, 0, 'dome']] }), px, ph + 0.4, pz - 4).rotateY(-Math.PI / 2));
  // The Jal Mandir on its terrace: the same, lower and broader.
  const [jx, jz] = JAL_AT, jy = JAL_Y;
  f.add(box(26, 7, 30, SHADE, jx, jy - 6.6, jz), at(nagaraTemple({ w: 8, h: 13, m: WHITE, shade: SHADE, plinth: 1, urus: 4, halls: [[11, 5.5, 0, 'dome']] }), jx, jy + 0.4, jz - 6));
  // The ways, in short treads each set into the slope from below its lowest corner; the summit
  // stair is wider and runs between low walls.
  const steps = [], kerbs = [];
  WAYS.forEach((way, w) => way.forEach(([x, z], k) => {
    const [nx, nz] = way[Math.min(way.length - 1, k + 1)], [qx, qz] = way[Math.max(0, k - 1)], ry = Math.atan2(nx - qx, nz - qz), wd = w ? 2.2 : 3.2;
    const c = Math.cos(ry), sn = Math.sin(ry), ys = [[-wd / 2, -0.5], [wd / 2, -0.5], [-wd / 2, 0.5], [wd / 2, 0.5]].map(([u, v]) => ridgeY(x + u * c + v * sn, z - u * sn + v * c));
    const lo = Math.min(...ys) - 0.6, top = Math.max(...ys) + 0.25;
    steps.push([x, lo, z, wd, top - lo, 1.0, ry]);
    if (!w) for (const sd of [-1, 1]) kerbs.push([x + sd * (wd / 2 + 0.15) * c, lo, z - sd * (wd / 2 + 0.15) * sn, 0.3, top - lo + 0.9, 1.0, ry]);
  }));
  g.add(inst(unitBox(), steps, SHADE), inst(unitBox(), kerbs, WHITE));
  addDetails(f, g);
  // The home view: the summit and its stair from the south-west, the crest and its tonks behind.
  return { views: VIEWS, group: g, focus: f, view: [-0.5, 0.3, 1.2], zoom: 0.8, fog: 12 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'summit', name: 'Parasnath tonk', box: [140, 240, -2, 160, 275, 18], az: 30, el: 6 },
  { id: 'lower', name: 'Lower temple', box: [-50, 88, 72, -30, 108, 96], az: -25, el: 8 },
  { id: 'hill', name: 'Parasnath Hill', box: [-207, 83, -21, 158, 275, 95], az: -30, el: 8, pad: 0.8 },
  { id: 'above', name: 'Ridge of tonks', box: [-207, 83, -21, 158, 275, 95], az: -20, el: 30, pad: 0.8 },
];
