import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, at, rng, inst, unitBox, onFace, onionDome, finial, hemi, minaret, guldasta } from '../helpers.js';
import { iwan, arcadeSkin } from '../parts/mughal.js';
import { addDetails } from '../details/bara-imambara.js';

const LIME = mat('#e6d8b8', 0.85);
const LIME_DARK = mat('#cbb994', 0.85);

// A two-storey Awadhi range: two tiers of arched cells 1.2 m deep along its front (open arcades
// below, screened windows above) and a parapet of guldasta turrets. gap: [from, to] along x left
// clear of cells and of the string course, for an iwan.
function range(w, h, d, gap = null) {
  const g = new THREE.Group(), cd = 1.2;
  g.add(box(w, h, d - cd, LIME, 0, 0, -cd / 2), box(w + 0.6, 0.8, d + 0.6, LIME_DARK, 0, h));
  const spans = gap ? [[-w / 2 - 0.3, gap[0]], [gap[1], w / 2 + 0.3]] : [[-w / 2 - 0.3, w / 2 + 0.3]];
  for (const [a, b] of spans) g.add(box(b - a, 0.8, d + 0.6, LIME_DARK, (a + b) / 2, h * 0.5));
  const n = Math.floor(w / 6.4), cells = [];
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + (k + 0.5) * (w / n);
    if (gap && x > gap[0] - 2 && x < gap[1] + 2) continue;
    cells.push([x, 0.6, 4.4, h * 0.4, 'room'], [x, h * 0.55, 3.4, h * 0.3, 'jali']);
  }
  g.add(at(arcadeSkin(w, h, cells, cd, LIME, { trim: LIME_DARK }), 0, 0, d / 2 - cd));
  for (let x = -w / 2; x <= w / 2 + 0.01; x += w / n) g.add(at(guldasta(3.4, 0.45, LIME), x, h + 0.8, d / 2 - 0.4));
  return g;
}

// The walls of a maze over the rectangle from (x0, z0), w × d, in cells of size c, carved by a
// random depth-first walk; cells inside any of the `skip` rectangles [x0, x1, z0, z1] are left out
// (and walled off). Returns walls as [x, z, w, d], 0.5 thick.
function mazeWalls(x0, z0, w, d, c, R, skip) {
  const nx = Math.floor(w / c), nz = Math.floor(d / c), id = (i, j) => j * nx + i;
  const out = (i, j) => skip.some(([a, b, e, f]) => x0 + (i + 0.5) * c > a && x0 + (i + 0.5) * c < b && z0 + (j + 0.5) * c > e && z0 + (j + 0.5) * c < f);
  const seen = new Set(), open = new Set(), stack = [[0, 0]];
  seen.add(id(0, 0));
  while (stack.length) {
    const [i, j] = stack[stack.length - 1];
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [i + a, j + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < nx && b < nz && !seen.has(id(a, b)) && !out(a, b));
    if (!nb.length) { stack.pop(); continue; }
    const [a, b] = nb[Math.floor(R() * nb.length)];
    open.add(`${Math.min(id(i, j), id(a, b))}-${Math.max(id(i, j), id(a, b))}`);
    seen.add(id(a, b));
    stack.push([a, b]);
  }
  const walls = [], t = 0.5;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (out(i, j)) continue;
    if (i + 1 < nx && !open.has(`${id(i, j)}-${id(i + 1, j)}`)) walls.push([x0 + (i + 1) * c, z0 + (j + 0.5) * c, t, c + t]);
    if (j + 1 < nz && !open.has(`${id(i, j)}-${id(i, j + 1)}`)) walls.push([x0 + (i + 0.5) * c, z0 + (j + 1) * c, c + t, t]);
  }
  return walls;
}

export function buildBaraImambara() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(box(240, 0.15, 230, M.grass, 0, 0, 30), box(14, 0.2, 120, M.path, 0, 0, 50));
  // The imambara: the great vaulted hall, with the Bhool Bhulaiya maze in the roof above it
  f.add(part('hall', box(90, 1.2, 34, LIME_DARK, 0, 0, -10), at(range(82, 17, 26), 0, 1.2, -10)));
  for (const x of [-41, 41]) for (const z of [-23, 3]) f.add(at(guldasta(24, 1.6, LIME), x, 1.2, z));
  for (const x of [-22, 0, 22]) f.add(part('hall', box(12, 4, 10, LIME, x, 19, -12), at(hemi(4, LIME, 20), x, 23, -12), at(finial(2.4), x, 27, -12)));
  // The Bhool Bhulaiya on the roof: a labyrinth of narrow passages between walls a man's height,
  // laid out (here, generated) round the three roof pavilions.
  f.add(inst(unitBox(), mazeWalls(-39, -21.5, 78, 23, 2.6, rng(29), [[-29, -15, -18, -6], [-7, 7, -18, -6], [15, 29, -18, -6]]).map(([x, z, w, d]) => [x, 19, z, w, 2.4, d]), LIME));
  // Gateway into the forecourt
  f.add(at(range(40, 15, 10, [-6, 6]), 0, 0, 62));
  f.add(onFace(iwan(9, 12, { m: LIME, trim: LIME_DARK, shade: LIME_DARK, depth: 1.6, frame: 1.4, top: 1.6 }), 0, 67));
  // The Asfi Mosque: three domes between two minarets
  const m = new THREE.Group();
  m.add(part('mosque', box(40, 3, 22, LIME_DARK), at(range(36, 13, 16), 0, 3, 0)));
  [[-11, 4.2], [0, 5.6], [11, 4.2]].forEach(([x, r]) => m.add(at(onionDome(r, LIME), x, 16.8, -1), at(finial(r * 0.8), x, 16.8 + r * 1.78, -1)));
  for (const x of [-20, 20]) m.add(at(minaret(32, 1.6, LIME, { cap: 'onion' }), x, 3, 8));
  m.rotation.y = Math.PI / 2;
  m.position.set(-78, 0, 24);
  f.add(m);
  addDetails(f, g);
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [0.6, 0.35, 1.25] };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'hall', kind: 'hall', name: 'Central hall', note: 'About 50 m long under one vault with no beam or pillar; the Bhulbhulaiya labyrinth runs in its walls above.' },
  { key: 'mosque', kind: 'mosque', name: 'Asafi Mosque', note: 'On the west of the court, up a wide flight of steps.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the second court', box: [-46, 0, -28, 46, 33, 30], az: 0, el: 6 },
  { id: 'hall', name: 'The great hall', box: [-46, 0, -28, 46, 33, 8], az: 15, el: 10 },
  { id: 'mosque', name: 'Asafi mosque', box: [-90, 0, 2, -64, 37, 48], az: 60, el: 12 },
  { id: 'above', name: 'Courts and gateways', box: [-89, 0, -25, 43, 33, 69], az: 35, el: 34, pad: 0.8 },
];
