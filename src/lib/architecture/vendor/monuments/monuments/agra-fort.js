import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, surface, box, cyl, at, onFace, archPanel, chhatri, hemi, finial, inst, unitBox, unitCyl, aroundRect, sheet, curvedBand } from '../helpers.js';
import { fortGate } from '../parts/forts.js';
import { columnTrim, banglaRoof } from '../parts/components.js';
import { addDetails } from '../details/agra-fort.js';
import { shahjahaniColumn, pillarsAt } from '../parts/pillars.js';
import { placeAll, cuspedArchGeo } from '../parts/components.js';

// The Khas Mahal's two golden pavilions (the Bangla-i-Darshan and the Bangla-i-Jahanara) are roofed
// in gilded copper sheet, curved both ways, their corners drooping (js/parts/components.js).
const GILT_SHEET = surface(mat('#d9a93a', 0.32, 0.8), 'giltsheet');

export function buildAgraFort() {
  const Rd = M.red, Rl = M.redLight, Mb = M.marble, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(sheet(700, 260, M.river, 0, 0.3, -150), box(320, 0.2, 200, M.path, 0, 0, 60));
  // Crescent of red sandstone walls along the river, with round bastions
  // The wall is one curved band, running a little past each end to meet the river wall.
  // It stops either side of the Amar Singh Gate (at k = 43.2), both ends inside the gatehouse.
  const R = 125, walls = [[], []], merlons = [];
  for (let k = -1; k <= 61; k++) {
    const t = (k / 60) * Math.PI, c = Math.cos(t), s = Math.sin(t);
    if (k <= 42) walls[0].push([c * R, s * R, c, s]);
    if (k >= 44) walls[1].push([c * R, s * R, c, s]);
    if (k >= 0 && k <= 60 && (k < 42 || k > 45)) merlons.push([c * R * 1.025, 20, s * R * 1.025, 1.4, 1.6, 1, -(t + Math.PI / 2)]);
  }
  f.add(curvedBand(walls[0], -3, 3, 0, 20, Rd), curvedBand(walls[1], -3, 3, 0, 20, Rd), inst(unitBox(), merlons, Rd));
  for (let k = 1; k < 6; k++) {
    const t = (k / 6) * Math.PI, x = Math.cos(t) * (R + 2), z = Math.sin(t) * (R + 2);
    f.add(part('bastion', cyl(7, 8, 22, Rd, x, 0, z, 20), cyl(7.4, 7.4, 0.7, Rl, x, 21.32, z, 20), at(chhatri(3.4, 8, Rd, Mb), x, 22, z)));
  }
  f.add(part('rampart', box(2 * R, 12, 6, Rd, 0, 0, 0)));
  // Amar Singh Gate in the south-west
  const ta = Math.PI * 0.72, gate = new THREE.Group();
  gate.add(fortGate(26, 24, 16, 6, 10, { m: Rd, trim: Mb, iwan: { w: 10, h: 19, depth: 3 }, crest: false }), box(26.6, 1, 16.6, Rl, 0, 24));
  for (const x of [-15, 15]) gate.add(part('gateway', cyl(4.6, 5, 28, Rd, x, 0, 4, 8), at(chhatri(3.4, 8, Rd, Mb), x, 28, 4)));
  gate.position.set(Math.cos(ta) * (R + 4), 0, Math.sin(ta) * (R + 4));
  gate.rotation.y = Math.PI / 2 - ta;
  f.add(gate);
  // White marble palaces on the river front: Khas Mahal and the octagonal Musamman Burj
  f.add(part('terrace', box(90, 1, 20, Mb, -10, 12, 8)));
  for (const [x, w, roofM] of [[-34, 14, GILT_SHEET], [-10, 22, Mb], [14, 14, GILT_SHEET]]) {
    f.add(part('mahal', box(w, 7, 10, Mb, x, 13, 6), onFace(at(archPanel(3, 5, true, M.recess, 0.2), 0, 13.4, 0), 0, 11, x)));
    f.add(at(banglaRoof(w + 1.6, 11.6, 4, roofM, { droop: 0.22 }), x, 20.05, 0.2));
  }
  f.add(part('tower', cyl(7, 7, 12, Mb, 44, 12, 6, 8), at(hemi(6, Mb, 16), 44, 24, 6), at(finial(4), 44, 30, 6)));
  // Diwan-i-Am, the hall of public audience, in the inner court
  const cols = [];
  aroundRect(50, 24, 4).forEach(([x, z]) => cols.push([x, 1, z + 60, 1.4, 8, 1.4]));
  f.add(part('durbar', box(54, 1, 28, Rd, 0, 0, 60), pillarsAt((h, d) => shahjahaniColumn(h, M.lime, { d }), cols), box(54, 1.6, 28, M.lime, 0, 9, 60)));
  // A cusped arch from each column to the next, along the hall's four sides.
  const arches = [];
  for (let x = -23; x <= 23.01; x += 4) arches.push([x, 9, 72, 0], [x, 9, 48, 0]);
  for (let z = 50; z <= 70.01; z += 4) arches.push([-25, 9, z, Math.PI / 2], [25, 9, z, Math.PI / 2]);
  f.add(placeAll(cuspedArchGeo(2.8, 1.7, 0.4), arches, M.lime));
  addDetails(f, g);
  // Framed on the monument itself, closer than its grounds would set.
  return { views: VIEWS, parts: NAMES, group: g, focus: f, view: [0.4, 0.42, 1.2], zoom: 0.6 };
}

// This monument's own names for its components (js/anatomy-ui.js): the Anatomy view lists these
// first, under the name and with the note given here, then the rest under their general terms.
const NAMES = [
  { key: 'gateway', kind: 'gateway', name: 'Amar Singh Gate', note: 'The gate on the south-west, by which visitors enter today.' },
  { key: 'mahal', kind: 'mahal', name: 'Khas Mahal and its pavilions', note: 'The white marble private palace on the river front, between two pavilions with curved roofs.' },
  { key: 'tower', kind: 'tower', name: 'Musamman Burj', note: 'The octagonal marble tower on the river front, looking towards the Taj Mahal.' },
  { key: 'durbar', kind: 'durbar', name: 'Diwan-i-Am', note: 'The hall of public audience, where the emperor heard petitions.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'gate', name: 'Amar Singh Gate', part: 'gateway', el: 10 },
  { id: 'river', name: 'Riverfront palaces', box: [-55, 10, -4, 52, 36, 20], az: 180, el: 6 },
  { id: 'burj', name: 'Musamman Burj', part: 'tower', az: 150, el: 8 },
  { id: 'diwan', name: 'Diwan-i-Am', part: 'durbar', az: 0, el: 22 },
  { id: 'whole', name: 'Whole fort', az: 20, el: 40 },
];
