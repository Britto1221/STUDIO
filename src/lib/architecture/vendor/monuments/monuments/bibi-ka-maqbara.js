import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, cyl, at, onFace, FACES, onionDome, finial, chhatri, minaret, chamferPrism } from '../helpers.js';
import { iwan } from '../parts/mughal.js';
import { addDetails } from '../details/bibi-ka-maqbara.js';

const PLASTER = mat('#ebe4d6', 0.8);

export function buildBibiKaMaqbara() {
  const Mb = M.marble, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // Garden with the long water channel leading from the gateway
  g.add(box(180, 0.15, 260, M.grass, 0, 0, 50), box(6, 0.4, 110, M.water, 0, 0, 95), box(10, 0.3, 112, M.path, 0, 0, 95));
  g.add(box(36, 14, 10, PLASTER, 0, 0, 155), onFace(iwan(10, 11, { m: PLASTER, trim: Mb, shade: M.marbleShade, depth: 1.8, frame: 1.8, top: 2 }), 0, 160));
  // Raised platform with a minaret at each corner, as at the Taj Mahal
  f.add(part('plinth', box(72, 5, 72, PLASTER), box(73, 0.6, 73, M.marbleShade, 0, 4.4)));
  for (const x of [-33, 33]) for (const z of [-33, 33]) f.add(at(minaret(30, 1.8, PLASTER, { capM: Mb }), x, 5, z));
  // Chamfered tomb with tall iwans, a marble dome and corner kiosks
  const P = 5, s = 16, c = 5.5, H = 18;
  f.add(part('chamber', at(chamferPrism(s, c, H, PLASTER), 0, P, 0), box(2 * s + 0.6, 1.4, 2 * s + 0.6, M.marbleShade, 0, P + H - 0.8)));
  for (const a of FACES) f.add(onFace(at(iwan(9, 15, { m: PLASTER, trim: Mb, shade: M.marbleShade, depth: 2.2, frame: 2, top: 5, crest: true }), 0, P, 0), a, s));
  for (const x of [-s + 2.5, s - 2.5]) for (const z of [-s + 2.5, s - 2.5]) f.add(at(chhatri(2.4, 7, PLASTER, Mb), x, P + H, z));
  f.add(part('chamber', cyl(8.4, 8.4, 4.4, Mb, 0, P + H, 0, 40), at(onionDome(8.8, Mb), 0, P + H + 4.4, 0), at(finial(5), 0, P + H + 4.4 + 15.6, 0)));
  addDetails(f, g);
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [0.6, 0.32, 1.25] };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'chamber', kind: 'chamber', name: 'Tomb', note: 'Marble below and fine plaster above, on the model of the Taj Mahal.' },
  { key: 'dome', kind: 'dome', name: 'Dome', note: 'Of marble, over the tomb chamber.' },
  { key: 'minaret', kind: 'minaret', name: 'Minarets', note: 'Four, at the corners of the terrace.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'Along the water channel', pos: [0, 2.5, 92], target: [0, 20, 0], fov: 50 },
  { id: 'iwan', name: 'Entrance arch', box: [-8, 5, 14, 8, 27, 19], az: 15, el: 6 },
  { id: 'dome', name: 'Dome and chhatris', box: [-18, 22, -18, 18, 47, 18], az: 35, el: 10 },
  { id: 'minaret', name: 'Corner minaret', box: [-37, 5, -37, -29, 38, -29], az: -135, el: 8 },
];
