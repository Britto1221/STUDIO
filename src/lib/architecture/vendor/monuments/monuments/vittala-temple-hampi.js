import * as THREE from 'three';
import { part } from '../anatomy.js';
import { mat, mesh, box, at, rng, pidaRoof, surface } from '../helpers.js';
import { heightField, fbm, smooth, tors, boulders, COUNTRY } from '../parts/terrain.js';
import { elephant } from '../parts/animals.js';
import { trabeateGate, wallWithGaps } from '../parts/temples.js';
import { templeDoorway, grandStair, steps } from '../parts/doorways.js';
import { mergeByMaterial } from '../parts/components.js';
import { clusterPillar, yaliPillar, carvedWheelGeo } from '../parts/sculpture.js';
import { addDetails } from '../details/vittala-temple-hampi.js';
import { detail } from '../detail.js';

const GRANITE = mat('#a58d6e', 0.9);
const GRANITE_DARK = mat('#7d6a53', 0.9);
const BRICK = surface(mat('#a86b4b', 0.9), 'brick');
const BOULDER = mat('#9c7b5c', 0.95, 0, { flatShading: true });

// A pillared hall w × d on a plinth 2.6 high, its pillars h tall and `step` apart. clear: the pillars
// left out at the middle of the back row, before a doorway. The pillars are carved: each a square
// shaft ringed by colonnettes (the "musical pillars"); with `yali`, those of the outer rows are
// yali pillars, a rearing beast on an elephant with its rider carved against the shaft, facing out
// of the hall; with `figures`, the inner pillars carry small dancers on their carved blocks.
function pillaredHall(w, d, h, step, clear = 0, { yali = false, figures = false } = {}) {
  const g = new THREE.Group(), p = new THREE.Group();
  g.add(box(w, 2.6, d, GRANITE_DARK));
  const xs = [], zs = [];
  for (let x = -w / 2 + 1.5; x <= w / 2 - 1.4; x += step) xs.push(x);
  for (let z = -d / 2 + 1.5; z <= d / 2 - 1.4; z += step) zs.push(z);
  // On phones (js/detail.js) the yali stands on its plain block and carries the simpler rider, and the
  // pillars' carved blocks have no dancers and four colonnettes each.
  const plain = clusterPillar(h, GRANITE, { figures: figures && !detail.low, low: detail.low }), carved = yali ? yaliPillar(h, GRANITE, { rich: !detail.low }) : null;
  xs.forEach((x, i) => zs.forEach((z, j) => {
    if (Math.abs(x) < clear && z < -d / 2 + 3) return;
    const edgeX = i === 0 || i === xs.length - 1, edgeZ = j === 0 || j === zs.length - 1;
    const o = (carved && (edgeX || edgeZ) ? carved : plain).clone();
    o.position.set(x, 2.6, z);
    // Face out of the hall: across the nearer edge (front and back rows win at the corners).
    o.rotation.y = edgeZ ? (j === 0 ? Math.PI : 0) : edgeX ? (i === 0 ? -Math.PI / 2 : Math.PI / 2) : 0;
    p.add(o);
  }));
  g.add(mergeByMaterial(p));
  g.add(box(w + 1.6, 0.9, d + 1.6, GRANITE_DARK, 0, 2.6 + h), box(w, 0.8, d, GRANITE, 0, 3.5 + h));
  return g;
}
export function buildVittala() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(21);
  g.add(f);
  // Hampi's boulder-strewn landscape
  // The temple stands on level ground among hills of bare granite piled with boulders; the
  // Tungabhadra runs behind it (z about -165), where the ground stays low.
  const country = (x, z) => { const r = Math.hypot(x, z), t = smooth(95, 230, r) * (1 - smooth(-235, -205, z) * (1 - smooth(-125, -95, z))); return t * (tors(x, z, { cell: 80, h: 22, seed: 3 }) + 5 * fbm(x, z, { scale: 0.012, octaves: 3 }) + 3) - 0.4; };
  g.add(heightField(1100, 1100, detail.low ? 80 : 150, country, { ...COUNTRY.boulder, dense: [0, 0, 1.4] }));
  const heaps = [];
  for (let i = 0; i < (detail.low ? 40 : 110); i++) {
    const a = R() * Math.PI * 2, d = 100 + R() * 260, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (z > -215 && z < -115) continue;
    heaps.push([x, z, 2 + R() * 7, country(x, z)]);
  }
  g.add(boulders(heaps, { seed: 21, color: '#a58868' }));
  g.add(box(110, 0.25, 160, mat('#b9a17c', 0.95)));
  for (const s of [-1, 1]) f.add(part('prakara', wallWithGaps('x', 104, 4.5, 2.5, GRANITE, s > 0 ? [[0, 17]] : [], 0, s * 76), box(2.5, 4.5, 150, GRANITE, s * 52, 0, 0)));
  // The east gate, a passage through its granite base under the ruined brick gopuram
  f.add(at(trabeateGate(18, 9, 12, 4, 6, { m: GRANITE, trim: GRANITE_DARK, guardians: true }), 0, 0, 76));
  f.add(part('gopuram', box(15, 4, 10, BRICK, 0, 9, 76), box(12, 3.5, 8, BRICK, -0.6, 13, 76), box(7, 2.4, 6, BRICK, 1.2, 16.5, 76)));
  // The shrine and its pillared halls
  f.add(at(pillaredHall(34, 28, 6, 3.2, 3.8, { yali: true }), 0, 0, -6));
  f.add(part('garbhagriha', box(16, 9, 15.94, GRANITE, 0, 0, -28.03), at(pidaRoof(15, 6, 4, 0.9, GRANITE, GRANITE_DARK), 0, 9, -28)));
  f.add(at(templeDoorway(1.8, 3.6, { m: GRANITE, open: 0.9 }), 0, 2.6, -20));
  f.add(at(pillaredHall(20, 20, 5, 3.4, 0, { yali: true, figures: true }), -30, 0, 28), at(pillaredHall(18, 18, 5, 3.4), 30, 0, -40));
  // A flight up the east face of each hall to its floor, 2.6 m up: the maha-mandapa's between
  // elephants on pedestals, their trunks curled down beside the foot of the stair as balustrades.
  f.add(at(grandStair(2.6, 6, GRANITE_DARK, GRANITE, { cheek: 0.7, foot: 'elephant', guardScale: 0.5, coarse: detail.low }), 0, 0, -6 + 14));
  f.add(at(grandStair(2.6, 5, GRANITE_DARK, GRANITE, { cheek: 0.6 }), -30, 0, 28 + 10), at(grandStair(2.6, 5, GRANITE_DARK, GRANITE, { cheek: 0.6 }), 30, 0, -40 + 9));
  // The stone chariot (Garuda shrine) with its wheels, drawn by two elephants
  const ch = new THREE.Group();
  ch.add(part('ratha', box(6, 3.6, 9, GRANITE), box(6.6, 0.6, 9.6, GRANITE_DARK, 0, 3.6)));
  for (const x of [-3, 3]) for (const z of [-2.8, 2.8]) {
    const w = mesh(carvedWheelGeo(1.45, { low: detail.low }), GRANITE_DARK, x, 1.5, z);
    w.rotation.y = Math.sign(x) * Math.PI / 2;
    ch.add(w);
  }
  ch.add(part('ratha', box(4.6, 4.2, 6, GRANITE, 0, 4.2), at(pidaRoof(5.2, 2.6, 3, 0.6, GRANITE, GRANITE_DARK), 0, 8.4, 0)));
  for (const x of [-1.8, 1.8]) ch.add(at(elephant(GRANITE, 0.75, { coarse: detail.low }), x, 0, 7));
  // Steps up the back of the chariot to the door of its shrine.
  ch.add(at(steps(2.2, 3.6, 8, GRANITE_DARK, 0.42), 0, 0, -4.5).rotateY(Math.PI));
  f.add(at(ch, 0, 0, 30));
  addDetails(f, g);
  // Framed on the monument itself, closer than its grounds would set.
  return { views: VIEWS, parts: NAMES, group: g, focus: f, view: [0.95, 0.45, 1.1], zoom: 0.6 };
}

// This monument's own names for its components (js/anatomy-ui.js): the Anatomy view lists these
// first, under the name and with the note given here, then the rest under their general terms.
const NAMES = [
  { key: 'ratha', kind: 'ratha', name: 'Stone chariot', note: 'A shrine to Garuda built in the form of a chariot.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'chariot', name: 'Stone chariot', part: 'ratha', az: 40, el: 8, pad: 1.8 },
  { id: 'hall', name: 'Great hall', box: [-19, 0, -20, 19, 12, 12], az: 30, el: 12 },
  { id: 'axis', name: 'Along the axis', pos: [0, 4, 64], target: [0, 6, -10], fov: 44 },
  { id: 'gopuram', name: 'East gopuram', part: 'gateway', az: 160, el: 12 },
];
