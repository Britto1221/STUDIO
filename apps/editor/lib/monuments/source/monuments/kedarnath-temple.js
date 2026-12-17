import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, mesh, box, cyl, at, group, rng, hipRoof, kalash, flag, photo } from '../helpers.js';
import { templeDoorway, templePorch, grandStair } from '../parts/doorways.js';
import { mergeByMaterial } from '../parts/components.js';
import { nandi } from '../parts/animals.js';
import { crossLegged, hold, attribute } from '../parts/figures.js';
import { mountainRing, braidedRiver, glacier, COUNTRY } from '../parts/terrain.js';
import { addDetails } from '../details/kedarnath-temple.js';
import { townHouses, houseRow } from '../parts/realism.js';

const STONE = photo(mat('#8e8a82', 0.9), 'blocks');
const STONE_DARK = photo(mat('#6f6b64', 0.9), 'blocks');
const SLOPE = mat('#6b7356', 0.95, 0, { flatShading: true });
const ROCK = mat('#7d7a74', 0.95, 0, { flatShading: true });

// The tower over the sanctum: near-straight sides, built of n horizontal courses of stone on the
// cross-shaped plan, each with a thin dark ledge at its head, narrowing to half the width at the
// top, then a ribbed amalaka and a gilt kalash. w wide, h high, its foot at y = 0.
function coursedTower(w, h, n, m, md) {
  const g = new THREE.Group(), ch = h / n, prof = (k) => 1 - 0.5 * k;
  for (let i = 0; i < n; i++) {
    const wt = w * prof(i / n), y = i * ch;
    g.add(box(wt * 0.84, ch, wt * 0.84, m, 0, y, 0), box(wt, ch * 0.82, wt * 0.62, m, 0, y, 0), box(wt * 0.62, ch * 0.82, wt, m, 0, y, 0));
    g.add(box(wt * 1.02, ch * 0.16, wt * 0.66, md, 0, y + ch * 0.82, 0), box(wt * 0.66, ch * 0.16, wt * 1.02, md, 0, y + ch * 0.82, 0), box(wt * 0.88, ch * 0.16, wt * 0.88, md, 0, y + ch * 0.82, 0));
  }
  const top = w * prof(1);
  g.add(box(top * 0.7, ch * 0.6, top * 0.7, md, 0, h, 0));
  const ar = top * 0.55, ay = h + ch * 0.6, am = mesh(new THREE.SphereGeometry(ar, 24, 8), m, 0, ay + ar * 0.4, 0);
  am.scale.y = 0.4;
  g.add(am, at(kalash(top * 0.5), 0, ay + ar * 0.8, 0));
  g.userData.top = ay + ar * 0.8 + top * 0.5 * 1.12;
  return g;
}

// Adi Shankaracharya at his samadhi (2021, by Arun Yogiraj), 12 ft of black chlorite schist, after
// photographs: seated cross-legged, bare-chested with three strands of rudraksha and armbands, his
// long hair falling behind his shoulders, the right hand raised before his chest in the gesture of
// teaching and holding the staff (danda) with its small flag, which leans across him to its foot on
// the lotus, the left hand on his knee, a palm-leaf book on his left thigh, and the end of his cloth
// falling over the lotus's edge (js/parts/figures.js). He sits on a great lotus bud carved in
// the same stone, its petals closed round it, set on a short square post in a pool.
const SCHIST = mat('#2c2c2f', 0.42);
export function shankaracharya() {
  const g = new THREE.Group(), S = SCHIST, k = 3.9;
  g.add(mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.06, 40), M.water, 0, -0.02, 0), box(1.3, 1.1, 1.3, S));
  const bud = new THREE.LatheGeometry([[0.4, 0], [1.0, 0.22], [1.55, 0.62], [1.78, 1.1], [1.62, 1.48], [1.2, 1.72], [0.6, 1.8], [0, 1.82]].map(([r, y]) => new THREE.Vector2(r, y)), 48);
  g.add(at(mesh(bud, S), 0, 1.1, 0));
  // The petals closed round the bud: two rows of broad leaves laid against it.
  for (const [n, r, y, len, tilt, sh] of [[10, 1.0, 1.25, 1.25, 0.72, 0], [10, 1.68, 2.05, 1.05, -0.55, 0.5]]) {
    for (let j = 0; j < n; j++) {
      const a = ((j + sh) / n) * Math.PI * 2, p = mesh(new THREE.SphereGeometry(0.5, 10, 6).translate(0, 0.5, 0), S);
      p.scale.set(1.05, len, 0.16);
      p.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
      p.rotation.set(tilt, a, 0, 'YXZ');
      g.add(p);
    }
  }
  const fig = crossLegged('shankara', { male: true, head: 'long', right: 'jnana', left: 'knee', drop: 0.25 }, S), s = new THREE.Group();
  s.add(fig.mesh);
  hold(s, fig, 'r', 'danda', S, { axis: [-0.35, 1, -0.12] });
  const book = attribute('palmleaf', S);
  book.position.set(0.24, 0.235, 0.12);
  book.rotation.y = Math.PI / 2 - 0.3;
  s.add(book);
  s.scale.setScalar(k);
  s.position.y = 2.9;
  return g.add(s);
}

export function buildKedarnath() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(9);
  g.add(f);
  // The glacial valley: Mandakini river, meadow and the Kedarnath massif behind
  g.add(box(240, 0.2, 240, SLOPE), braidedRiver(Array.from({ length: 40 }, (_, k) => [70 + 9 * Math.sin(k * 0.33), -270 + k * 20]), { width: 30, y: 0.24 }));
  // The Chorabari glacier at the head of the valley, where the Mandakini rises from its snout.
  g.add(glacier(Array.from({ length: 14 }, (_, k) => [70 + 14 * Math.sin(k * 0.4), -480 + k * 16]), { width: 80, y: 0.5 }));
  // The Kedar peaks: a ring of rock walls under snow (js/parts/terrain.js).
  g.add(mountainRing({ inner: 420, outer: 760, h: 250, vary: 70, snow: 165, ...COUNTRY.himalaya, sharp: 1, aspect: 1.2 }));

  // The pilgrim town along the approach (js/parts/realism.js): lodges, dharamshalas and shops
  // packed close on both sides of the stone path that runs south from the Nandi, facing it, two
  // and three storeys under pitched roofs of painted sheet iron, a few newer ones with flat roofs;
  // behind them two more rows along lanes, on the meadow short of the Mandakini.
  const lodges = [], flats = [], E = Math.PI / 2;
  for (const s of [-1, 1]) {
    for (const [x, ry, d] of [[19, -s * E, [9, 11]], [33, s * E, [9, 11]], [47, -s * E, [8, 10]]]) {
      for (const p of houseRow(R, 'z', s * x, 33, 116, ry, { w: [6, 9.5], d, n: [2, 3] })) (R() < 0.2 ? flats : lodges).push(p);
    }
  }
  const paint = ['#c9b9a0', '#d8cdb8', '#b8ad9a', '#e6dccb', '#a9b6bf', '#d9c3a3'];
  g.add(townHouses(lodges, { seed: 9, roof: 'pitched', paint }), townHouses(flats, { seed: 10, paint }));
  // The stone-paved path itself, from the Nandi to the edge of the town.
  g.add(box(16, 0.06, 86, mat('#8a8780', 0.9), 0, 0.1, 73));
  // Temple: grey stone sanctum with its curved tower, and the hall in front under a sloping roof
  f.add(part('jagati', box(22, 2, 34, STONE_DARK, 0, 0, 0)));
  f.add(part('garbhagriha', box(12, 9, 12, STONE, 0, 2, -9), box(12.8, 0.6, 12.8, STONE_DARK, 0, 11, -9)));
  const t = coursedTower(11, 13, 9, STONE, STONE_DARK);
  f.add(at(t, 0, 11.6, -9), at(flag(4, M.saffron), 0, 11.6 + t.userData.top - 0.6, -9));
  f.add(part('mandapa', box(14, 8, 14, STONE, 0, 2, 5), at(hipRoof(16, 16, 5, STONE_DARK), 0, 10, 5), at(kalash(1.4), 0, 15, 5)));
  // The hall's doorway in a stone porch, facing the Nandi
  f.add(mergeByMaterial(group(at(templeDoorway(2, 4, { m: STONE }), 0, 2, 12), at(templePorch(7.6, 3.2, 6.4, STONE, STONE_DARK), 0, 2, 12))));
  // A broad grey stair of ten rises from the meadow to the porch, and the Nandi at its foot.
  const st = grandStair(2, 12, STONE_DARK, STONE, { n: 10, tread: 0.42, landing: 0, cheek: 0.45 });
  f.add(at(st, 0, 0, 17));
  const nz = 17 + st.userData.run + 4.5;
  f.add(part('nandi', box(4, 1, 6, STONE_DARK, 0, 0, nz), at(nandi(mat('#3b3936', 0.7), 0.7), 0, 1, nz).rotateY(Math.PI)));
  // Bhim Shila: the boulder that shielded the temple in 2013
  const boulder = mesh(new THREE.IcosahedronGeometry(5, 1), ROCK, 0, 3.6, -24);
  boulder.scale.set(1.5, 0.75, 1);
  f.add(boulder);
  // Behind the temple, the samadhi of Adi Shankaracharya: a round sunken court with a low parapet
  // and his statue (shankaracharya(), below). On the ridge to the south-east, the small open shrine
  // of Bhairavanath, guardian of the valley, on its own rise. Both stand outside the home view's frame.
  g.add(cyl(7, 7.4, 0.5, STONE_DARK, 0, 0, -42, 32), cyl(5.6, 5.6, 0.12, STONE, 0, 0.5, -42, 32));
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    if (Math.abs(Math.sin(a / 2)) < 0.15) continue;
    const pc = box(2.6, 0.9, 0.5, STONE, Math.sin(a) * 6.4, 0.5, -42 + Math.cos(a) * 6.4);
    pc.rotation.y = a;
    g.add(pc);
  }
  g.add(at(shankaracharya(), 0, 0.62, -42));
  const bh = new THREE.Group(), mound = mesh(new THREE.SphereGeometry(9, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), SLOPE);
  mound.scale.y = 0.4;
  bh.add(mound, box(7, 0.5, 7, STONE_DARK, 0, 3.4, 0), box(4, 2.6, 4, STONE, 0, 3.9, 0), at(hipRoof(5, 5, 1.8, STONE_DARK), 0, 6.5, 0), at(kalash(0.6), 0, 8.2, 0));
  bh.add(at(templeDoorway(0.9, 1.8, { m: STONE, guardians: false, hood: false }), 0, 3.9, 2));
  for (const [x, z] of [[-3, 3], [3, 3], [3, -3]]) bh.add(at(flag(4, M.saffron), x, 3.9, z));
  g.add(at(bh, 34, 0, -30).rotateY(-0.9));
  addDetails(f, g);
  // Clear mountain air: the peaks stay sharp behind the temple.
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [0.6, 0.3, 1.25], fog: 14 };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'garbhagriha', kind: 'garbhagriha', name: 'Sanctum', note: 'It holds a rough rock, worshipped as the lingam.' },
  { key: 'mandapa', kind: 'mandapa', name: 'Assembly hall', note: 'Of great grey stone slabs, in front of the sanctum.' },
  { key: 'portico', kind: 'portico', name: 'Entrance porch', note: 'Facing south, with Nandi before it.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the path', pos: [5, 1.8, 40], target: [0, 12, 0], fov: 50 },
  { id: 'porch', name: 'Entrance porch', part: 'portico', az: 20, el: 6, pad: 1.6 },
  { id: 'spire', name: 'Spire', box: [-7, 10, -16, 7, 32, -2], az: 140, el: 8 },
  { id: 'side', name: 'Side elevation', box: [-8, 0, -17, 8, 34, 16], az: 90, el: 6 },
];
