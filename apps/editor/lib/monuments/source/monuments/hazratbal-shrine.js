import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, mesh, box, cyl, at, rng, onFace, FACES, onionDome, finial, minaret } from '../helpers.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { addDetails } from '../details/hazratbal-shrine.js';

const HILL = mat('#5d6b4a', 0.95, 0, { flatShading: true });
const CHINAR = mat('#c8642c', 0.9, 0, { flatShading: true });

export function buildHazratbal() {
  const Mb = M.marble, g = new THREE.Group(), f = new THREE.Group(), R = rng(13);
  g.add(f);
  // Dal Lake in front, the lawns, and the Zabarwan hills across the water
  g.add(box(600, 0.4, 300, M.lake, 0, 0, 200), box(220, 0.3, 110, M.grass, 0, 0, -10));
  for (let i = 0; i < 5; i++) {
    const h = 70 + R() * 50, x = -260 + i * 130 + R() * 40;
    g.add(mesh(new THREE.ConeGeometry(h * 1.6, h, 8).translate(0, h / 2, 0), HILL, x * 1.4, 0, 600 + R() * 60));
  }
  for (let i = 0; i < 9; i++) {
    const x = (R() < 0.5 ? -1 : 1) * (45 + R() * 50), z = -50 + R() * 70;
    f.add(cyl(0.8, 1.1, 6, M.wood, x, 0, z, 8), at(mesh(new THREE.IcosahedronGeometry(6 + R() * 2, 1), CHINAR), x, 10, z));
  }
  f.add(box(60, 1.2, 50, M.marbleShade, 0, 0, 0));
  const b = 1.2;
  // The shrine: arcaded marble hall, a single great dome and one minaret
  // Arched windows 1.2 m deep all round, screened in marble lattice; the door in the middle of the front.
  const cd = 1.2;
  f.add(part('hall', box(40 - 2 * cd, 12, 30 - 2 * cd, Mb, 0, b, 0), box(41, 0.8, 31, M.marbleShade, 0, b + 12, 0)));
  for (const a of FACES) {
    const wide = a === 0 || a === Math.PI;
    const cells = cellRow(7, wide ? 5.2 : 3.8, 1.5, 3.4, 7).map((c) => [...c, a === 0 && c[0] === 0 ? 'door' : 'jali']);
    f.add(onFace(at(arcadeSkin(wide ? 40 : 30 - 2 * cd, 12, cells, cd, Mb, { trim: M.marbleShade }), 0, b, 0), a, (wide ? 15 : 20) - cd));
  }
  f.add(part('hall', cyl(10, 10, 4, Mb, 0, b + 12.8, 0, 40), cyl(10.6, 10.6, 0.6, M.marbleShade, 0, b + 16.4, 0, 40)));
  f.add(at(onionDome(10.5, Mb), 0, b + 16.8, 0), at(finial(5), 0, b + 16.8 + 18.7, 0));
  f.add(at(minaret(34, 2, Mb, { balconies: 3, cap: 'onion' }), 24, b, 12));
  addDetails(f, g);
  // Framed on the monument itself, closer than its grounds would set.
  return { views: VIEWS, group: g, focus: f, view: [0.6, 0.3, 1.25], zoom: 0.62 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'lake', name: 'From Dal Lake', pos: [40, 3, 90], target: [0, 18, 0], fov: 50 },
  { id: 'dome', name: 'Marble dome', box: [-13, 16, -13, 13, 40, 13], az: 30, el: 8 },
  { id: 'minaret', name: 'Minaret', box: [18, 0, 6, 30, 38, 18], az: 40, el: 6 },
  { id: 'above', name: 'Shrine on the shore', box: [-98, 0, -57, 102, 40, 17], az: 30, el: 30, pad: 0.8 },
];
