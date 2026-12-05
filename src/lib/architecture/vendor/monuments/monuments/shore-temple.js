import * as THREE from 'three';
import { tag, tagged } from '../anatomy.js';
import { M, mat, mesh, box, at, rng, flat, kalash, inst, aroundRect, sheet, onFace } from '../helpers.js';
import { templeDoorway } from '../parts/doorways.js';
import { beach, surf, shoreEdge, boulders } from '../parts/terrain.js';
import { nandiGeometry } from '../parts/animals.js';
import { statueMaterial } from '../sdf.js';
import { mergeByMaterial } from '../parts/components.js';
import { kuta, shala } from '../parts/sculpture.js';
import { addDetails } from '../details/shore-temple.js';

const GRANITE = mat('#8f8577', 0.95);
const GRANITE_DARK = mat('#6d655a', 0.95);
const SAND = mat('#dcc9a3', 0.95);
const ROCK = mat('#6e6a64', 0.95, 0, { flatShading: true });

// A slender Pallava vimana: square tiers with corner pavilions and an octagonal cap.
function vimana(w, tiers, th, m, md) {
  const g = new THREE.Group(), hara = new THREE.Group();
  let y = 0;
  for (let i = 0; i < tiers; i++) {
    const tw = w * (1 - (0.55 * i) / tiers), k = tw * 0.16;
    g.add(box(tw, th * 0.7, tw, m, 0, y), box(tw + 0.5, th * 0.3, tw + 0.5, md, 0, y + th * 0.7));
    // Miniature shrines along the storey's edge: kutas on the corners, a shala in each side.
    if (i < tiers - 1) {
      for (const x of [-1, 1]) for (const z of [-1, 1]) hara.add(at(kuta(k, m), x * (tw / 2 - k / 2), y + th, z * (tw / 2 - k / 2)));
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) hara.add(onFace(at(shala(tw * 0.32, k, m), 0, y + th, 0), a, tw / 2 - k / 2));
    }
    y += th;
  }
  g.add(mergeByMaterial(hara));
  const r = w * 0.26;
  const cap = mesh(new THREE.SphereGeometry(r, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), flat(m), 0, y, 0);
  cap.rotation.y = Math.PI / 8;
  cap.scale.y = 1.2;
  g.add(cap, at(kalash(r * 0.7, m), 0, y + r * 1.2, 0));
  g.userData.top = y + r * 2;
  return g;
}

export function buildShoreTemple() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(17);
  g.add(f);
  // Beach, the Bay of Bengal, and the boulder breakwater between temple and sea
  g.add(box(220, 0.3, 160, SAND, 0, 0, 20), sheet(400, 275, M.sea, 0, 0.3, -192.5));
  // The strand: the sand runs out under the water along a wandering edge, wet where the waves
  // reach, with lines of surf beyond (js/parts/terrain.js).
  g.add(beach(400, -66, { level: 0.33, inland: 30, out: 64, cover: '#dccba4' }), surf(shoreEdge(400, -66)));
  const rocks = [];
  for (let i = 0; i < 22; i++) rocks.push([-50 + i * 4.8 + R() * 2, -38 + R() * 4, 1.5 + R() * 2.5, 0.2]);
  for (let i = 0; i < 14; i++) rocks.push([-150 + R() * 300, -62 - R() * 16, 1 + R() * 1.6, -0.5]); // wave-worn rocks in the surf
  g.add(boulders(rocks, { seed: 17, color: '#5d564d', heap: 1, squat: 0.7 }));
  // Compound wall lined with Nandi figures
  const W = 46, D = 54, nandis = [];
  f.add(tagged('prakara', ...[-1, 1].flatMap((s) => [box(W, 2.4, 1.4, GRANITE, 0, 0, s * D / 2), box(1.4, 2.4, D, GRANITE, s * W / 2, 0, 0)])));
  aroundRect(W, D, 2.8).forEach(([x, z, ry]) => nandis.push([x, 2.4, z, 0.28, 0.28, 0.28, ry]));
  f.add(tag(inst(nandiGeometry(false), nandis, statueMaterial(GRANITE_DARK)), 'nandibull'));
  // Two Shiva shrines (the larger facing the sea) and the small Vishnu shrine between them
  f.add(tag(box(26, 1.4, 40, GRANITE_DARK, 0, 0, 0), 'jagati'));
  f.add(tag(box(9, 6, 9, GRANITE, 0, 1.4, -10), 'garbhagriha'), at(tag(vimana(9, 5, 2.8, GRANITE, GRANITE_DARK), 'vimana', { keep: true }), 0, 7.4, -10));
  f.add(tag(box(6, 4.5, 6, GRANITE, 0, 1.4, 9), 'garbhagriha'), at(tag(vimana(6, 4, 2.2, GRANITE, GRANITE_DARK), 'vimana', { keep: true }), 0, 5.9, 9));
  f.add(tagged('garbhagriha', box(7, 3.6, 6, GRANITE, 0, 1.4, 0), box(7.6, 0.6, 6.6, GRANITE_DARK, 0, 5, 0)));
  // Their doorways: the larger shrine's to the sea, the smaller one's inland
  const big = onFace(at(templeDoorway(1.5, 3, { m: GRANITE }), 0, 1.4, 0), Math.PI, 4.5), small = onFace(at(templeDoorway(1.15, 2.4, { m: GRANITE, guardians: false }), 0, 1.4, 0), 0, 3);
  big.position.z -= 10;
  small.position.z += 9;
  f.add(big, small);
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.95, 0.35, 1.0] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'beach', name: 'From the beach', pos: [-12, 6, -44], target: [0, 11, -8], fov: 50 },
  { id: 'towers', name: 'Two towers', box: [-8, 1, -17, 8, 26, 12], az: 90, el: 6 },
  { id: 'main', name: 'Seaward shrine', box: [-6, 1, -17, 6, 26, -4], az: 205, el: 8 },
  { id: 'nandis', name: 'Wall of Nandis', pos: [-32, 5, 36], target: [0, 6, 0], fov: 44 },
];
