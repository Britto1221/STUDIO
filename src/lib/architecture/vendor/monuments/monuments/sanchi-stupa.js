import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mesh, box, cyl, ring, onFace, FACES, instBoxes, torana } from '../helpers.js';
import { addDetails } from '../details/sanchi-stupa.js';

export function buildSanchi() {
  const S = M.sanchi, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(cyl(44, 44, 0.2, M.grass, 0, 0, 0, 64), cyl(25.5, 25.5, 0.3, M.path, 0, 0, 0, 64));
  // Medhi (drum) with its walkway railing, then the hemispherical anda
  f.add(part('drum', cyl(18.3, 18.6, 4.3, S, 0, 0, 0, 64), ring(18.2, 1.1, S, 4.3, 64)));
  const dome = mesh(new THREE.SphereGeometry(16.5, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), S, 0, 4.3, 0);
  dome.scale.y = 0.75;
  f.add(dome);
  const top = 4.3 + 16.5 * 0.75 - 0.3;
  for (const x of [-2, -0.67, 0.67, 2]) for (const z of [-2, 2]) {
    f.add(box(0.3, 1.6, 0.3, S, x, top, z));
    // The corner posts belong to both pairs of sides: add each once.
    if (Math.abs(x) < 2) f.add(box(0.3, 1.6, 0.3, S, z, top, x));
  }
  for (const y of [0.5, 1.2]) for (const s of [-2, 2]) f.add(box(4.3, 0.25, 0.3, S, 0, top + y, s), box(0.3, 0.25, 4.3, S, s, top + y, 0));
  f.add(cyl(0.15, 0.15, 4.6, S, 0, top, 0, 8));
  [[1.8, 2.0], [1.4, 3.1], [1.0, 4.2]].forEach(([r, y]) => f.add(cyl(r, r, 0.25, S, 0, top + y, 0, 24)));
  // Ground railing (vedika) and the four gateways
  const posts = [];
  for (let k = 0; k < 120; k++) { const a = (k / 120) * Math.PI * 2; posts.push([Math.cos(a) * 22, 0, Math.sin(a) * 22, 0.5, 3, 0.5]); }
  f.add(instBoxes(posts, S));
  for (const y of [0.9, 1.7, 2.5]) f.add(ring(22, 0.35, S, y, 120));
  f.add(ring(22, 0.45, S, 3, 120));
  for (const a of FACES) f.add(onFace(torana(S), a, 23.4));
  addDetails(f, g);
  // Framed close and from low, looking through the north gateway at the dome.
  return { views: VIEWS, parts: NAMES, group: g, focus: f, view: [0.12, 0.2, 1], zoom: 0.72 };
}

// This monument's own names for its components (js/anatomy-ui.js): the Anatomy view lists these
// first, under the name and with the note given here, then the rest under their general terms.
const NAMES = [
  { key: 'drum', kind: 'drum', name: 'Medhi', note: 'The raised drum round the dome, with a walkway for circling the stupa.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the path', pos: [5.4, 2.5, 50], target: [0.0, 8.8, -3.0], fov: 52 },
  { id: 'torana', name: 'Northern gateway', box: [-6, 0, 20, 6, 14, 27], az: 15, el: 4, pad: 1.3 },
  { id: 'crown', name: 'Railing and parasols', box: [-8, 12, -8, 8, 21, 8], az: 30, el: 10, pad: 1.4 },
  { id: 'above', name: 'Stupa and four gateways', box: [-25, 0, -31, 25, 21, 25], az: 30, el: 38, pad: 0.8 },
];
