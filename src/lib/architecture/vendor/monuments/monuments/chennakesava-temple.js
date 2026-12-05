import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, box, group, at, pidaRoof, inst, unitCyl, aroundRect, starPrism, stellateTower } from '../helpers.js';
import { trabeateGate } from '../parts/temples.js';
import { pranala, templeDoorway, steps } from '../parts/doorways.js';
import { mergeByMaterial } from '../parts/components.js';
import { addDetails } from '../details/chennakesava-temple.js';
import { hoysalaPillar, pillarsAt } from '../parts/pillars.js';

// The platform's height, shared with the detail file.
export const B = 1.0;

export function buildChennakesava() {
  const m = M.soap, md = M.soapDark, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(box(110, 0.2, 120, M.grass), box(70, 0.25, 80, M.path));
  // Cloister of 64 cells around the courtyard, entered through a gateway
  for (const [w, d, x, z] of [[66, 5, 0, -37.5], [5, 80, -32.5, 0], [5, 80, 32.5, 0], [24, 5, -21, 37.5], [24, 5, 21, 37.5]]) f.add(part('cloister', box(w, 4.5, d, m, x, 0, z)));
  const posts = [];
  aroundRect(58, 72, 3).forEach(([x, z]) => { if (!(z > 30 && Math.abs(x) < 9)) posts.push([x, 0, z, 0.6, 4, 0.6]); });
  f.add(pillarsAt((h, d) => hoysalaPillar(h, m, { d }), posts.map(([x, y, z, , h]) => [x, y, z, 0.85, h])), at(trabeateGate(18, 7, 6, 3.6, 5, { m, trim: md, guardians: true }), 0, 0, 37.5), at(pidaRoof(18, 8, 3, 0.9, m, md), 0, 7, 37.5));
  // A platform about a metre high carrying three star-shaped shrines round a pillared hall; the
  // hall has the flat roof and deep eave of the Hoysala halls.
  const shrines = [[0, -10], [-11, 0], [11, 0]];
  f.add(part('mandapa', box(28, B, 26, md, 0, 0, 4), box(16, 6, 16, m, 0, B, 6), box(19, 0.4, 19, md, 0, B + 5.6, 6), box(17.4, 0.4, 17.4, md, 0, B + 6, 6), box(16, 0.7, 16, m, 0, B + 6.4, 6)));
  // The hall's doorway, and steps up the platform to it
  f.add(mergeByMaterial(group(at(templeDoorway(1.8, 3.3, { m, bands: 4 }), 0, B, 14), at(steps(6, B, 4, md), 0, 0, 17))));
  for (const [x, z] of shrines) {
    f.add(part('garbhagriha', at(starPrism(16, 9, 7.6, B, md), x, 0, z), at(starPrism(16, 6, 5, 7, m), x, B, z)));
    for (const y of [0.5, 1.6, 2.7]) f.add(at(starPrism(16, 6.25, 5.2, 0.6, md), x, B + y, z));
    // The towers keep their sixteen-pointed star plan; their large stone finials are lost, and
    // a restoration gave them small ones.
    f.add(at(stellateTower(5.6, 9, m, md, 7, { finial: 0.5, finialM: md }), x, B + 7, z));
  }
  // The spout (pranala) draining the main shrine, out through its back onto the platform.
  f.add(at(pranala(2.2, m, { drop: 0.5 }), 0, B + 0.5, -15.4).rotateY(Math.PI));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.85, 0.55, 1.15] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'gate', name: 'Entrance gopuram', box: [-10, 0, 28, 10, 20, 48], az: 20, el: 10 },
  { id: 'hall', name: 'Star-shaped hall', box: [-21, 0, -20, 21, 21, 18], az: 30, el: 14 },
  { id: 'towers', name: 'Three towers', box: [-21, 6, -20, 21, 21, 10], az: 150, el: 16 },
  { id: 'court', name: 'Cloistered court', box: [-35, 0, -40, 35, 20, 41], az: -30, el: 40, pad: 0.6 },
];
