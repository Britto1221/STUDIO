import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, box, at, archWall, hemi, finial, sheet } from '../helpers.js';
import { addGatewayDetails, addDetails } from '../details/gateway-of-india.js';

export function buildGateway() {
  const m = M.basalt, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // The central hall is four thin faces round an open floor, so the arches show through to the
  // far side; a low pavement replaces the old sill. The side pavilions keep their 1.5 m podium.
  const p = 0.35, b = 1.5, t = 1.7;
  f.add(part('hall', box(18, p, 22, M.concrete)));
  for (const s of [-1, 1]) f.add(box(16, b, 22, M.concrete, s * 17, 0, 0));
  for (const sz of [-1, 1]) f.add(at(archWall(18, 20, t, 8.5, 16, false, m), 0, p, sz * (7 - t / 2)));
  for (const sx of [-1, 1]) f.add(at(archWall(14 - 2 * t, 19.2, t, 5.2, 11, false, m), sx * (9 - t / 2), p, 0).rotateY(Math.PI / 2));
  f.add(box(19, 2.6, 15, m, 0, b + 18));
  f.add(box(19.8, 0.78, 15.8, M.plaster, 0, b + 20.6));
  // The central dome is low, hidden behind the parapets from the street: a shallow cap on the roof.
  const dome = at(hemi(5, m), 0, b + 21.4, 0);
  dome.scale.y = 0.5;
  f.add(dome, at(finial(1.6), 0, b + 23.9, 0));
  for (const s of [-1, 1]) {
    // Each side hall is three thin arched faces, left open where it meets the central hall, so the
    // central hall's side arch leads through into it.
    const pt = 1;
    for (const sz of [-1, 1]) f.add(at(archWall(9, 11, pt, 4.2, 8.5, true, m), s * 13.5, b, sz * (4.5 - pt / 2)));
    f.add(at(archWall(9 - 2 * pt, 11, pt, 4.2, 8.5, true, m), s * (18 - pt / 2), b, 0).rotateY(Math.PI / 2));
    f.add(part('hall', box(9.8, 1, 9.8, M.plaster, s * 13.5, b + 11)));
  }
  // The turrets, lattice, eaves, attic arcade, parapets and arch mouldings: see
  // js/details/gateway-of-india.js.
  addGatewayDetails(f, { p, b });
  g.add(box(70, 0.25, 30, M.path, 0, 0, -12));
  g.add(sheet(600, 300, M.sea, 0, 0.1, 160));
  addDetails(f, g);
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [-0.9, 0.32, 1.25] };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'dome', kind: 'dome', name: 'Domes', note: 'The central dome, about 15 m across, with four turrets round it.' },
  { key: 'hall', kind: 'hall', name: 'Halls', note: 'One either side of the arch, each made to hold some 600 people.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the waterfront', pos: [0, 1.7, 70], target: [0, 13, 0] },
  { id: 'arch', name: 'Central arch', box: [-9, 0, -9, 9, 22, 9], az: 0, el: 3 },
  { id: 'roof', name: 'Dome and turrets', box: [-12, 19, -10, 12, 30, 10], az: -30, el: 14 },
  { id: 'side', name: 'Side hall', box: [-19, 0, -9, -9, 20, 9], az: -50, el: 8 },
];
