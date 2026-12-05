import * as THREE from 'three';
import { tag, tagged } from '../anatomy.js';
import { M, mesh, box, cyl, at, onFace, FACES, kalash, bell, shikhara, pidaRoof, aroundRect } from '../helpers.js';
import { pranala, templeDoorway, steps, grandStair } from '../parts/doorways.js';
import { mergeByMaterial } from '../parts/components.js';
import { figureRow } from '../parts/sculpture.js';
import { addDetails } from '../details/kandariya-mahadeva.js';
import { khajurahoPillar } from '../parts/pillars.js';
import { sukanasa } from '../parts/temples.js';

export function buildKandariya() {
  const S = M.khaj, Sd = M.khajShade, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(box(90, 0.2, 110, M.grass));
  f.add(tag(box(32, 3, 64, Sd), 'jagati'));
  // The steep flight up the front of the jagati: fifteen rises between side walls.
  f.add(at(grandStair(3, 8, Sd, S, { n: 15, landing: 0, cheek: 0.8 }), 0, 0, 32));
  // Moulded base and sculpted wall, with projecting balconies on the halls
  f.add(tag(box(24, 2, 42, S, 0, 3, -4), 'adhishthana'), tag(box(22, 6, 40, S, 0, 5, -4), 'jangha'));
  // The spout (pranala) draining the sanctum, out through the north face of the base onto the
  // jagati.
  f.add(at(pranala(2, S, { drop: 1.5 }), -12, 4.5, -16).rotateY(-Math.PI / 2));
  for (const [z, d] of [[0, 9], [12.25, 7.5]]) f.add(tagged('balcony', box(29, 3.6, d, S, 0, 6, z), box(30.5, 0.6, d + 1.5, Sd, 0, 9.6, z)));
  const figs = [];
  // The sculpted figures run round the walls, leaving the doorway clear.
  for (const y of [5.4, 7.4]) aroundRect(22.4, 40.4, 1.2).forEach(([x, z, ry]) => { if (!(z > 20 && Math.abs(x) < 2.6)) figs.push([x, y, z - 4, 0.7, 1.5, 0.35, ry]); });
  f.add(figureRow(figs, Sd, { poses: ['standing', 'dancer', 'standing', 'musician'] }), box(23, 0.46, 41, Sd, 0, 11, -4));
  // Roofs rising in steps from the entrance porch to the main tower. Khajuraho's amalakas and
  // kalashas are carved sandstone, not gilded.
  [[22, 9, 4, 3], [12, 13, 5, 4], [1, 17, 6, 5]].forEach(([z, w0, n, br]) => {
    const r = pidaRoof(w0, w0 * 0.42, n, 0.85, S, Sd);
    f.add(at(r, 0, 11.5, z), at(bell(br * 0.7, S), 0, 11.5 + r.userData.top, z), at(kalash(br * 0.45, S), 0, 11.5 + r.userData.top + br * 0.72, z));
  });
  // The entrance porch: open between four pillars, with a garland arch (torana) across its front,
  // the doorway into the hall at its back, and steps down to the platform.
  const porch = new THREE.Group();
  porch.add(box(11, 1.98, 9, Sd, 0, 3, 20.5), box(10, 0.4, 9, S, 0, 11.1, 20.5));
  for (const x of [-4.3, 4.3]) for (const z of [16.6, 24.4]) {
    porch.add(at(khajurahoPillar(5.6, S, { d: 0.95 }), x, 5, z)); // the pot-and-foliage pillar of the Chandela halls
  }
  for (const z of [16.6, 24.4]) porch.add(box(9.5, 0.5, 0.6, Sd, 0, 10.6, z));
  for (const x of [-4.3, 4.3]) porch.add(box(0.6, 0.5, 8.4, Sd, x, 10.6, 20.5));
  const arch = mesh(new THREE.TorusGeometry(3.9, 0.15, 6, 28, Math.PI), S, 0, 7.4, 24.4);
  arch.scale.y = 0.72;
  porch.add(arch);
  for (let k = 1; k < 8; k++) {
    const a = (k / 8) * Math.PI;
    porch.add(at(mesh(new THREE.SphereGeometry(0.2, 8, 5), S), Math.cos(a) * 3.6, 7.4 + Math.sin(a) * 3.6 * 0.72, 24.4));
  }
  porch.add(at(templeDoorway(1.6, 3.2, { m: S }), 0, 5, 16), at(steps(8, 2, 5, Sd), 0, 3, 25));
  f.add(tag(mergeByMaterial(porch), 'ardhamandapa', { keep: true }));
  // Main shikhara wrapped in tiers of smaller spires, like a range of peaks
  const tz = -15, ty = 11.5, prof = (t) => 1 - 0.7 * Math.pow(t, 1.3);
  // The main spire rises 31 m from the ground to its kalash, carved in stone like the amalaka.
  f.add(at(shikhara(15, 17.5, S, prof, 20, S, 0.5), 0, ty, tz));
  // The sukanasa: the gabled front of the spire over the vestibule, looking out above the hall roofs.
  f.add(at(sukanasa(6.5, 7.5, S, Sd), 0, ty + 4.5, tz + 11.6));
  // On each face the half-spires (urushringas) climb towards the main spire in tiers, each higher
  // and set further in than the one below it.
  for (const a of FACES) for (const [w, h, d, y] of [[9, 13.5, 6.5, 0], [6.5, 11, 5.4, 5]]) {
    const u = onFace(at(tag(shikhara(w, h, S, prof, 12, S), 'urushringa'), 0, ty + y, 0), a, d);
    u.position.z += tz;
    f.add(u);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8, u = onFace(at(tag(shikhara(6, 8.5, S, prof, 8, S), 'urushringa'), 0, ty, 0), a, 9.5);
    u.position.z += tz;
    f.add(u);
  }
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, u = onFace(at(tag(shikhara(3.6, 5, S, prof, 6, S), 'urushringa'), 0, ty, 0), a, 11.8);
    u.position.z += tz;
    f.add(u);
  }
  addDetails(f, g);
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [1.1, 0.32, 0.85] };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'shikhara', kind: 'shikhara', name: 'Main spire', note: 'About 31 m high, with 84 smaller spires clustered up it like the peaks round Mount Kailasa.' },
  { key: 'ardhamandapa', kind: 'ardhamandapa', name: 'Entrance porch', note: 'The first and lowest of the halls, reached by the steps on the east.' },
  { key: 'jagati', kind: 'jagati', name: 'Platform', note: 'The high terrace the temple shares with the Devi Jagadambi temple.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the steps', pos: [12, 1.8, 54], target: [0, 13, 0], fov: 50 },
  { id: 'side', name: 'Rising roofs', box: [-12, 3, -26, 12, 34, 28], az: 90, el: 4 },
  { id: 'frieze', name: 'Sculpture bands', box: [8, 4, -12, 15, 12, 8], az: 70, el: 4 },
  { id: 'spire', name: 'Spire and spirelets', box: [-9, 11, -24, 9, 34, -6], az: 130, el: 10 },
];
