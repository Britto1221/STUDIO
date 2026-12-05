import * as THREE from 'three';
import { part } from '../anatomy.js';
import { mat, box } from '../helpers.js';
import { kakatiyaThorana } from '../parts/temples.js';
import { addDetails } from '../details/warangal-fort.js';

// The Kakatiyas' grey granite, and its darker weathered shade.
export const STONE = mat('#a39b8d', 0.9);
export const SHADE = mat('#7f786c', 0.93);

// The four gateways stand R from the centre of the lost Swayambhu temple, facing the cardinal
// directions; between them the temple's plinth, and the carvings gathered from its ruins.
export const R = 42;

// Warangal Fort: the four Kala Thoranam around the site of the Swayambhu Shiva temple, at the
// heart of the Kakatiya capital.
export function buildWarangalFort() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const t = kakatiyaThorana(STONE, SHADE);
    t.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
    t.rotation.y = a;
    f.add(t);
  }
  // The temple's plinth: stepped courses on a cruciform plan, the rest of it gone.
  f.add(part('jagati', box(34, 0.5, 34, SHADE, 0, 0, 0), box(30, 0.6, 30, STONE, 0, 0.5, 0), box(20, 0.6, 36, STONE, 0, 0.5, 0), box(36, 0.6, 20, STONE, 0, 0.5, 0)));
  f.add(part('jagati', box(16, 0.8, 16, STONE, 0, 1.1, -4), box(10, 0.6, 10, SHADE, 0, 1.9, -6)));
  addDetails(f, g);
  // From the south-east, the south gateway in front and the other three beyond the plinth.
  return { views: VIEWS, group: g, focus: f, view: [0.5, 0.2, 1], zoom: 0.42, target: [0, 5, 10] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'torana', name: 'Kakatiya torana', box: [39, 0, -6, 45, 12, 6], az: 90, el: 4, pad: 1.6 },
  { id: 'through', name: 'Through a torana', pos: [62, 1.8, 0], target: [0, 4, 0], fov: 46 },
  { id: 'ruins', name: 'Temple ruins', box: [-20, 0, -20, 20, 6, 20], az: 35, el: 24 },
  { id: 'four', name: 'The four gateways', box: [-44, 0, -44, 44, 11, 44], az: 35, el: 30 },
];
