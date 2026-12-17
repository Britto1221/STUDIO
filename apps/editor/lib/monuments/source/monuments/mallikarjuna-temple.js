import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, at, onFace } from '../helpers.js';
import { figureFrieze } from '../parts/sculpture.js';
import { gopuram, wallWithGaps, dravidaVimana } from '../parts/temples.js';
import { mountainRing } from '../parts/terrain.js';
import { addDetails } from '../details/mallikarjuna-temple.js';

const CREAM = ['#efe7d6', '#e2d3b7', '#d6c5a4', '#f4efe4'];
const WALL = mat('#b9a586', 0.9);

export function buildMallikarjuna() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // The Nallamala hills, forest over rock (js/parts/terrain.js).
  g.add(mountainRing({ inner: 430, outer: 720, h: 120, vary: 40, rock: ['#7c705a', '#6a6150'], cover: '#557040', steep: 0.7 }));

  g.add(box(220, 0.2, 220, M.path));
  // High enclosure walls carved with friezes, and a gopuram on each side
  const W = 100, D = 120;
  for (const s of [-1, 1]) f.add(wallWithGaps('x', W, 9, 3, WALL, [[0, s > 0 ? 21 : 17]], 0, s * D / 2), wallWithGaps('z', D, 9, 3, WALL, [[0, 17]], s * W / 2, 0));
  // The outer face of the walls is carved in long bands of relief: processions of elephants and
  // horses below, scenes of Shiva's devotees, dancers and musicians above, between the gopurams.
  const carve = new THREE.Group(), WC = mat('#a8946f', 0.9);
  for (const [a, dist, len, gw] of [[0, D / 2 + 1.5, W, 22], [Math.PI, D / 2 + 1.5, W, 18], [Math.PI / 2, W / 2 + 1.5, D, 18], [-Math.PI / 2, W / 2 + 1.5, D, 18]]) {
    const x0 = gw / 2 + 0.8, x1 = len / 2 - 1.8, seg = x1 - x0;
    for (const side of [-1, 1]) for (const [y, kinds] of [[1.2, ['elephant', 'horse', 'elephant', 'standing']], [4.6, ['standing', 'dancer', 'musician', 'seated']]]) {
      carve.add(onFace(at(figureFrieze(seg, 2.2, WC, { pitch: 2.1, kinds }), 0, y, 0), a, dist, side * (x0 + seg / 2)));
    }
  }
  f.add(carve);
  f.add(at(gopuram(22, 12, 34, 9, 5, CREAM), 0, 0, D / 2), at(gopuram(18, 10, 26, 7, 6, CREAM), 0, 0, -D / 2));
  for (const s of [-1, 1]) f.add(at(gopuram(18, 10, 26, 7, 7 + s, CREAM).rotateY(Math.PI / 2), s * W / 2, 0, 0));
  // The shrine of Mallikarjuna under its gilded vimana, and Bhramaramba's shrine behind
  for (const [z, w, sc] of [[0, 14, 1], [-30, 10, 0.75]]) {
    f.add(part('garbhagriha', box(w * 1.1, 8 * sc, w * 1.1, mat('#e9e0cc', 0.85), 0, 0, z), box(w * 1.15, 0.5, w * 1.15, M.gildDeep, 0, 8 * sc, z)));
    f.add(at(dravidaVimana(w, 4, 1.9 * (0.6 + 0.4 * sc), M.gild, M.gildDeep, { kalashM: M.gild, kalashScale: 0.7, taper: 0.5 }), 0, 8 * sc + 0.5, z));
  }
  f.add(part('mandapa', box(22, 6, 18, mat('#e9e0cc', 0.85), 0, 0, 20)));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.75, 0.38, 1.2] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'gopuram', name: 'East gopuram', box: [-12, 0, 52, 12, 36, 68], az: 20, el: 8 },
  { id: 'vimana', name: 'Golden vimana', box: [-10, 0, -10, 10, 26, 10], az: 40, el: 20 },
  { id: 'axis', name: 'Nandi, flagstaff and hall', box: [-12, 0, 8, 12, 16, 50], az: 60, el: 22 },
  { id: 'above', name: 'Fortified court', box: [-56, 0, -66, 56, 34, 67], az: 35, el: 40, pad: 0.8 },
];
