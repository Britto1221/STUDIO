import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, cyl, at, inst, unitBox, hipRoof, surface, sheet } from '../helpers.js';
import { arcadeSkin } from '../parts/mughal.js';
import { addDetails } from '../details/cellular-jail.js';

const BRICK = surface(mat('#a4573f', 0.9), 'terracotta');
const LIME = mat('#e9e3d6', 0.85);
const DARK = mat('#2b2523', 0.8);

// One three-storey wing: a row of cells, their small vents high in the outer wall, facing a
// corridor 1.8 m deep behind a brick arcade, one arch to each cell, with the cell's iron-grilled
// door at the back. The wings overlap where they meet the tower, so each is built a centimetre
// taller than the last to keep their tops out of one plane.
const GRILLE = mat('#24201e', 0.55, 0.4);
function wing(len, h) {
  const g = new THREE.Group(), vents = [], doors = [], arches = [], dd = 1.8;
  g.add(box(9 - dd, h, len, BRICK, dd / 2, 0, len / 2), box(9.6, 0.6, len, LIME, 0, h, len / 2));
  for (let fl = 0; fl < 3; fl++) for (let k = 0; k < Math.floor(len / 3); k++) {
    vents.push([4.55, 1.6 + fl * 4.2, 1.5 + k * 3, 0.1, 1, 0.6]);
    arches.push([-len / 2 + 1.5 + k * 3, 0.5 + fl * 4.2, 2.1, 3.2]);
    doors.push([-4.5 + dd - 0.03, 0.55 + fl * 4.2, 1.5 + k * 3, 0.06, 2.2, 0.9]);
  }
  const skin = arcadeSkin(len, h, arches, dd, BRICK, { trim: BRICK, ring: false, fill: 'none', pointed: false });
  skin.rotation.y = -Math.PI / 2;
  g.add(at(skin, -4.5 + dd, 0, len / 2));
  g.add(inst(unitBox(), vents, DARK), inst(unitBox(), doors, GRILLE));
  return g;
}

export function buildCellularJail() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(sheet(900, 900, M.sea, 0, 0.3, 0), box(320, 0.7, 300, mat('#6f8c4a', 0.95)));
  // Seven wings once radiated from the central tower like spokes; three survive in full
  const lens = [100, 100, 100, 14, 14, 14, 14];
  for (let k = 0; k < 7; k++) {
    const w = wing(lens[k], 13 + k * 0.01);
    w.rotation.y = (k / 7) * Math.PI * 2 + 0.4;
    w.position.set(Math.sin(w.rotation.y) * 9, 0, Math.cos(w.rotation.y) * 9);
    f.add(w);
  }
  // The central watchtower
  // The central watchtower: three stages of brick (22 m), well above the wings, then a lantern
  // of eight arched openings on piers, under a pyramid roof and the flagstaff.
  const TH = 22;
  f.add(part('tower', cyl(9, 9, TH, BRICK, 0, 0, 0, 8), cyl(9.6, 9.6, 0.6, LIME, 0, TH, 0, 8), cyl(6.6, 6.6, 0.5, LIME, 0, TH + 0.6, 0, 8)));
  for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2; f.add(part('tower', box(1.1, 4.4, 1.1, LIME, Math.sin(a) * 5.6, TH + 1.1, Math.cos(a) * 5.6).rotateY(a))); }
  f.add(cyl(3.6, 3.6, 4.4, M.recess, 0, TH + 1.1, 0, 8), cyl(6.8, 6.8, 0.7, LIME, 0, TH + 5.5, 0, 8), at(hipRoof(13, 13, 4, mat('#7c7a76', 0.8)), 0, TH + 6.2, 0));
  f.add(box(4, 1, 4, LIME, 0, TH + 10.2, 0), cyl(0.15, 0.15, 8, LIME, 0, TH + 11.2, 0, 6));
  addDetails(f, g);
  // Framed on the monument itself, closer than its grounds would set.
  return { views: VIEWS, group: g, focus: f, view: [0.6, 0.55, 1.15], zoom: 0.62 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the yard', pos: [40, 2.5, 60], target: [10, 14, -10], fov: 56 },
  { id: 'tower', name: 'Central watchtower', box: [-10, 0, -10, 10, 42, 10], az: 40, el: 10 },
  { id: 'wing', name: 'Cell wing', box: [9, 0, -62, 91, 13, -2], az: 60, el: 18 },
  { id: 'spokes', name: 'Radiating wings', box: [-23, 0, -67, 106, 42, 102], az: 35, el: 48, pad: 0.6 },
];
