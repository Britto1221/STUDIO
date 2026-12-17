import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, cyl, at, group, rng, inst, unitBox, hipRoof, TIBETAN } from '../helpers.js';
import { tibetanPortico, steps } from '../parts/doorways.js';
import { mergeByMaterial } from '../parts/components.js';
import { mountainRing, heightField, rough, smooth } from '../parts/terrain.js';
import { quarters, hall, gyaltsen, ganjira, roofCorners } from '../parts/tibetan.js';
import { addDetails } from '../details/tawang-monastery.js';

const WHITE = mat('#efece4', 0.85);
const MAROON = TIBETAN.maroon;
const WINDOW = mat('#2a2220', 0.8);

const CW = 160, CD = 70;
// The spur: a crest line flat across the compound, falling 0.3 m per metre towards the valley (+x)
// and climbing towards the mountain (-x); across it, a flat top 40 m wide then slopes of about 45°
// down to the valley floor, level with the land round the site.
// Under the compound the ground sinks out of sight beneath the paving.
export function spurY(x, z) {
  if (Math.abs(x) < CW / 2 - 0.5 && Math.abs(z) < CD / 2 - 0.5) return 23;
  const crest = 23.6 - 0.3 * Math.max(0, x - CW / 2 - 6) + 0.38 * Math.max(0, -CW / 2 - 6 - x);
  const side = Math.max(0, Math.abs(z) - 40 - 8 * Math.sin(x * 0.02));
  return Math.max(-1.5, crest - side * (0.95 + 0.2 * Math.sin(x * 0.05)) + rough(x, z, 1.6, 0.5) * smooth(0, 10, side + Math.max(0, x - CW / 2)));
}
// Where a building w × d at (x, z) must stand so that none of its footprint floats: the ground at
// its lowest corner, less a little so it sits into the slope.
function spurBase(x, z, w, d) {
  return Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => spurY(x + a * w / 2, z + b * d / 2))) - 0.4;
}

export function buildTawang() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(5);
  g.add(f);
  // The spur it stands on: a ridge running down from the mountain (-x) towards the valley (+x),
  // flattened on top for the monastery, its sides falling steeply away. Snow peaks beyond.
  g.add(heightField(900, 700, 180, spurY, { rock: ['#6f7a55', '#66704f', '#757e5c'], cover: '#6f7a55', steep: 0.7, band: 8 }));
  // Himalayan ridges round the valley, rock to snow (js/parts/terrain.js).
  g.add(mountainRing({ inner: 470, outer: 820, h: 230, vary: 70, snow: 190, rock: ['#7e8084', '#8a8c8f', '#74767a'], cover: '#5f7349', steep: 0.82 }));

  const T = 24;
  // The compound runs along the ridge top, about 160 × 70 m, entered from the downhill end.
  f.add(box(CW, 0.6, CD, M.path, 0, T - 0.6, 0));
  for (const s of [-1, 1]) f.add(box(CW, 3, 1.5, WHITE, 0, T, s * CD / 2));
  f.add(box(1.5, 3, CD, WHITE, -CW / 2, T, 0));
  for (const s of [-1, 1]) f.add(box(1.5, 3, CD / 2 - 5, WHITE, CW / 2, T, s * (CD / 4 + 2.5)));
  // The three-storey Dukhang (assembly hall), a timber window bay in the middle of its top floor,
  // its upper storey, and the gilded roof with a finial at its peak and bells at its corners; victory
  // banners at the front corners of the terrace (js/parts/tibetan.js).
  f.add(at(hall(30, 15, 24, { floors: 3, door: 0, doorW: 4.2, bay: 4 }), 0, T, -16));
  f.add(at(hall(16, 5, 12, { floors: 1, cap: 0.8, y0: 1.4 }), 0, T + 15, -18));
  f.add(at(hipRoof(19, 15, 5, M.gild), 0, T + 20, -18), at(ganjira(3.4), 0, T + 24.6, -18), at(roofCorners(19, 15), 0, T + 20, -18));
  for (const x of [-13, 13]) f.add(at(gyaltsen(3.2), x, T + 15, -5));
  // The landing before the hall, steps up to it, and the pillared portico over its door
  f.add(box(18, 2, 7, WHITE, 0, T, -0.5), box(18.4, 0.6, 7.4, MAROON, 0, T + 2, -0.5));
  f.add(mergeByMaterial(group(at(tibetanPortico(7, 3.2, 4.6, [2.2, 3.4]), 0, T + 2.6, -4), at(steps(5, 2.6, 6, WHITE), 0, T, 3.2))));
  // Monks' quarters in rows along the compound's long sides, then stepping down the spur outside it
  // on the downhill end and down the slope below the north wall, each standing on the ground.
  const blocks = [];
  for (let x = -CW / 2 + 8; x < CW / 2 - 6; x += 10 + R() * 3) for (const s of [-1, 1]) {
    if (s < 0 && Math.abs(x) < 20) continue;
    blocks.push([x, T, s * (CD / 2 - 5), 7 + R() * 3, 5 + R() * 4, 7 + R() * 2, 0]);
  }
  for (let x = CW / 2 + 12; x < CW / 2 + 70; x += 11 + R() * 3) for (const z of [-17, 17]) {
    const sx = 7 + R() * 3, sz = 6 + R() * 2;
    blocks.push([x, spurBase(x, z, sx, sz), z, sx, 5 + R() * 3, sz, 0]);
  }
  for (let x = -CW / 2 + 10; x < CW / 2; x += 12 + R() * 4) for (const z of [-CD / 2 - 10, -CD / 2 - 21]) {
    const sx = 8 + R() * 3, sz = 6;
    blocks.push([x, spurBase(x, z, sx, sz), z, sx, 5 + R() * 3, sz, 0]);
  }
  // The Kakaling: the gate house on the spur below the compound, the way in.
  const kx = CW / 2 + 85;
  f.add(part('gateway', at(hall(10, 7, 9, { floors: 2, door: 0, doorW: 3.4 }), kx, spurBase(kx, 0, 10, 9), 0).rotateY(Math.PI / 2), box(0.2, 4, 3.4, WINDOW, kx + 4.6, spurBase(kx, 0, 10, 9), 0)));
  f.add(inst(unitBox(), blocks, WHITE));
  f.add(inst(unitBox(), blocks.map(([x, y, z, sx, sy, sz, ry]) => [x, y + sy, z, sx + 0.2, 0.7, sz + 0.2, ry]), MAROON));
  // Windows, doors, beam ends and roofs for the houses (js/parts/tibetan.js).
  f.add(quarters(blocks, { cap: 0.7 }));
  // Prayer-flag lines strung from the courtyard poles
  for (const x of [-20, 20]) {
    f.add(cyl(0.12, 0.12, 10, WINDOW, x, T, 20, 6));
    for (let k = 0; k < 8; k++) f.add(box(0.8, 0.6, 0.05, [M.flagRed, M.saffron, M.flagGreen, M.navy, M.flagWhite][k % 5], x - Math.sign(x) * (1 + k * 1.6), T + 9.4 - k * 0.6, 20));
  }
  addDetails(f, g);
  // The home view matches the best-known photograph: the monastery on its spur.
  return { views: VIEWS, group: g, focus: f, view: [0.6, 0.25, 1], zoom: 0.45, fog: 10 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the road', box: [-81, -2, -59, 170, 52, 36], az: 40, el: 8, pad: 0.7 },
  { id: 'dukhang', name: 'Assembly hall', box: [-18, 22, -30, 18, 52, 0], az: 25, el: 10 },
  { id: 'houses', name: 'Monks\' quarters', box: [-77, 1, -59, 147, 36, 36], az: -30, el: 16, pad: 0.7 },
  { id: 'above', name: 'Monastery town', box: [-81, -2, -59, 170, 52, 36], az: 35, el: 34, pad: 0.8 },
];
