import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, box, cyl, at, onFace, FACES, finial, chhatri } from '../helpers.js';
import { iwan, arcadeSkin, cellRow } from '../parts/mughal.js';
import { addDetails, STONE, bulbousDome } from '../details/safdarjung-tomb.js';

export function buildSafdarjung() {
  const Rd = STONE.red, Bf = STONE.buff, Mb = STONE.dome, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // Walled charbagh with water channels and corner pavilions
  g.add(box(170, 0.15, 170, M.grass));
  for (const [w, d] of [[4, 170], [170, 4]]) g.add(box(w + 4, 0.25, d + 4, M.path), box(w, 0.35, d, M.water));
  for (const s of [-1, 1]) g.add(box(172, 6, 2, Rd, 0, 0, s * 85), box(2, 6, 172, Rd, s * 85, 0, 0));
  for (const x of [-85, 85]) for (const z of [-85, 85]) g.add(box(10, 7, 10, Rd, x, 0, z), at(chhatri(3, 7, Rd, Mb), x, 7, z));
  g.add(box(30, 14, 12, Rd, 0, 0, 85), onFace(iwan(9, 11, { m: Rd, trim: Bf, shade: STONE.redLight, depth: 1.8, frame: 1.6, top: 1.8 }), 0, 91));
  // Arcaded plinth: arched cells 1.3 m deep, each with a door at its back
  const cd = 1.3;
  f.add(part('plinth', box(60 - 2 * cd, 8, 60 - 2 * cd, Rd), box(61, 0.6, 61, Bf, 0, 7.6)));
  for (const a of FACES) f.add(onFace(arcadeSkin(a === 0 || a === Math.PI ? 60 : 60 - 2 * cd, 7.6, cellRow(9, 6.2, 0.6, 3.8, 6), cd, Rd, { trim: Bf }), a, 30 - cd));
  // The tomb: buff-framed iwans, polygonal corner towers and the bulbous dome of buff marble
  const P = 8;
  f.add(box(28, 14, 28, Rd, 0, P), box(29, 0.8, 29, Bf, 0, P + 14));
  for (const a of FACES) f.add(onFace(at(iwan(8, 12.5, { m: Bf, trim: Mb, shade: STONE.redLight, depth: 1.8, frame: 2, top: 2.5 }), 0, P, 0), a, 14));
  for (const x of [-14, 14]) for (const z of [-14, 14]) f.add(cyl(2.4, 2.4, 18, Rd, x, P, z, 8), cyl(2.8, 2.8, 0.5, Bf, x, P + 14, z, 8), at(chhatri(2.2, 6, Bf, Mb), x, P + 18, z));
  f.add(cyl(9, 9, 4, Mb, 0, P + 14.8, 0, 40), at(bulbousDome(9.4, Mb), 0, P + 18.8, 0), at(finial(5), 0, P + 18.8 + 16.7, 0));
  addDetails(f, g);
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [0.7, 0.34, 1.25] };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'plinth', kind: 'plinth', name: 'Terrace', note: 'The platform the tomb stands on, its sides arcaded.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'Along the channel', pos: [0, 2.2, 84], target: [0, 20, 0], fov: 50 },
  { id: 'iwan', name: 'Entrance arch', box: [-8, 8, 13, 8, 25, 17], az: 15, el: 6 },
  { id: 'dome', name: 'Dome', box: [-14, 22, -14, 14, 47, 14], az: 35, el: 10 },
  { id: 'tower', name: 'Corner tower', box: [20, 0, 20, 31, 30, 31], az: 45, el: 6 },
];
