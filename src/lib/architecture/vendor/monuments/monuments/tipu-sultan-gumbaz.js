import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, at, rng, onionDome, finial, guldasta, inst, unitCyl, aroundRect } from '../helpers.js';
import { trees as plantTrees } from '../parts/realism.js';
import { addDetails } from '../details/tipu-sultan-gumbaz.js';

const WHITE = mat('#efebe2', 0.8);
const GRANITE = mat('#3e3b39', 0.7);

export function buildTipuGumbaz() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(103);
  g.add(f);
  g.add(box(180, 0.15, 180, M.grass), box(8, 0.25, 80, M.path, 0, 0, 45));
  // The avenue: neem, in two rows
  const trees = [];
  for (let k = 0; k < 10; k++) for (const s of [-1, 1]) trees.push([s * 10, 20 + k * 7, 8 + R() * 2]);
  g.add(plantTrees(trees, { kind: 'neem', seed: 103 }));
  // Plinth, the colonnade of dark granite pillars, the white tomb and its onion dome
  f.add(part('plinth', box(34, 2, 34, WHITE), box(30.8, 0.8, 30.8, WHITE, 0, 12)));
  const cols = [];
  aroundRect(28, 28, 3.1).forEach(([x, z]) => cols.push([x, 2, z, 1, 10, 1]));
  f.add(part('plinth', inst(unitCyl(10), cols, GRANITE), box(20, 10, 20, WHITE, 0, 2)));
  for (const x of [-14, 14]) for (const z of [-14, 14]) f.add(at(guldasta(6, 0.7, WHITE), x, 12.8, z));
  f.add(at(onionDome(9, WHITE), 0, 12.8, 0), at(finial(4), 0, 12.8 + 16, 0));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.6, 0.3, 1.25] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the garden', pos: [0, 3, 48], target: [0, 16, 0], fov: 50 },
  { id: 'dome', name: 'Dome', box: [-11, 12, -11, 11, 32, 11], az: 35, el: 10 },
  { id: 'arcade', name: 'Black stone colonnade', box: [-18, 0, 10, 18, 14, 19], az: -25, el: 14 },
  { id: 'corner', name: 'Corner view', box: [-19, 0, -19, 19, 32, 19], az: 45, el: 12 },
];
