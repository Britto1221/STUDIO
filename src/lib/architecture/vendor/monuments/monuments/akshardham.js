import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, box, cyl, lathe, at, kalash, shikhara, nagaraProfile, ribbed, inst, unitCyl, unitHemi, aroundRect } from '../helpers.js';
import { templeDoorway } from '../parts/doorways.js';
import { arcadeSkin } from '../parts/mughal.js';
import { detail } from '../detail.js';
import { instances, elephantGeo, miniSpireGeo } from '../parts/sculpture.js';
import { addDetails } from '../details/akshardham.js';

export function buildAkshardham() {
  const P = M.pink, Ps = M.pinkShade, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(box(250, 0.2, 270, M.path), box(150, 0.3, 166, M.water, 0, 0, 0));
  // Two-storey parikrama colonnade around the complex
  // Two storeys of arches open towards the temple (each cell a gallery 4 m deep behind the arcade),
  // the solid outer wall behind them, the floor between the storeys and the roof, with a small
  // dome over every bay along the top.
  const pw = 230, pd = 250, domes = [];
  aroundRect(pw, pd, 10).forEach(([x, z]) => domes.push([x, 12.4, z, 4, 3.4, 4]));
  const range = (len) => {
    // On phones (js/detail.js), bays twice as wide with plain backs and no rings.
    const bay = detail.low ? 8 : 4, r = new THREE.Group(), n = Math.floor(len / bay), cells = [];
    for (let k = 0; k < n; k++) { const x = -len / 2 + (k + 0.5) * (len / n); cells.push([x, 0.4, 2.8, 4.8], [x, 6.4, 2.6, 4.4]); }
    r.add(part('cloister', box(len, 12, 2, M.red, 0, 0, -1), at(arcadeSkin(len, 12, cells, 4, M.red, { trim: M.redLight, fill: detail.low ? 'none' : 'room', ring: !detail.low }), 0, 0, 0), box(len, 0.4, 4, M.redLight, 0, 6, 2)));
    return r;
  };
  for (const s of [-1, 1]) {
    g.add(at(range(pw - 12), 0, 0, s * (pd / 2 - 3) - s * 3).rotateY(s > 0 ? Math.PI : 0));
    g.add(at(range(pd), s * (pw / 2 - 3) - s * 3, 0, 0).rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2));
  }
  g.add(inst(unitHemi(16), domes, M.redLight));
  // Gajendra Pith: the plinth with its frieze of elephants
  f.add(part('jagati', box(100, 5, 116, Ps)));
  const eles = [];
  aroundRect(100.8, 116.8, 2.6).forEach(([x, z, ry]) => eles.push([x, 0.8, z, 2.2, 2.4, 1.1, ry]));
  f.add(instances(elephantGeo(), eles.map(([x, y, z, sx, sy, sz, ry]) => [x, y, z, sx, sy, sz, ry + Math.PI]), M.stoneDark));
  f.add(part('jagati', box(88, 4, 102, P, 0, 5, 0)));
  // The steps stop 4 cm under the plinth top, so the top step and the plinth never share a face.
  for (let k = 0; k < 5; k++) f.add(box(24, 8.96 - k * 1.8, 3, P, 0, 0, 52.5 + k * 3));
  // The mandir: pillared body, a broad eave, nine domes and four corner spires
  f.add(part('mandapa', box(68, 16, 82, M.ranak, 0, 9, 0)));
  const pil = [];
  aroundRect(72, 86, 3).forEach(([x, z]) => { if (!(z > 40 && Math.abs(x) < 4.5)) pil.push([x, 9, z, 1.3, 15.5, 1.3]); });
  // The main doorway, between its guardians, where the pillars part
  f.add(at(templeDoorway(3, 6, { m: M.ranak, bands: 4, guardianH: 2.6 }), 0, 9, 41));
  f.add(inst(unitCyl(12), pil, P), box(76, 1.4, 90, Ps, 0, 24.5, 0), box(72, 1.6, 86, P, 0, 25.9, 0));
  const prof = [[1, 0], [1.02, 0.3], [0.9, 0.66], [0.6, 0.95], [0.25, 1.12], [0, 1.15]];
  const dome = (x, z, r) => {
    f.add(cyl(r * 1.08, r * 1.08, r * 0.35, P, x, 27.5, z, 32));
    f.add(at(ribbed(lathe(prof.map(([a, b]) => [a * r, b * r]), P, 48), 24, 0.05), x, 27.5 + r * 0.35, z));
    f.add(at(kalash(r * 0.28), x, 27.5 + r * 0.35 + r * 1.13, z));
  };
  dome(0, 0, 11);
  for (const [x, z] of [[-22, -26], [22, -26], [-22, 26], [22, 26], [0, -32], [0, 32], [-26, 0], [26, 0]]) dome(x, z, 5.2);
  for (const x of [-31, 31]) for (const z of [-38, 38]) f.add(at(shikhara(6, 11, P, nagaraProfile, 10), x, 27.5, z));
  // A ring of miniature shikharas round the edge of the roof, between the corner spires.
  const minis = aroundRect(68, 82, 3.4).filter(([x, z]) => Math.abs(Math.abs(x) - 31) + Math.abs(Math.abs(z) - 38) > 6.5 && !(Math.abs(x) > 30 && Math.abs(z) > 35)).map(([x, z, ry]) => [x, 27.5, z, 2, 2.4, 2, ry]);
  f.add(instances(miniSpireGeo(), minis, P));
  addDetails(f, g);
  return { parts: PART_NAMES, views: VIEWS, group: g, focus: f, view: [0.75, 0.38, 1.2] };
}

// The names these components go by here, with a note on each (js/anatomy-ui.js).
const PART_NAMES = [
  { key: 'mandapa', kind: 'mandapa', name: 'Mandir', note: 'The temple itself, of pink sandstone and white marble, built without steel.' },
  { key: 'jagati', kind: 'jagati', name: 'Gajendra Peeth', note: 'The plinth, carved round with 148 elephants.' },
  { key: 'cloister', kind: 'cloister', name: 'Colonnade', note: 'The two-storey red sandstone walk that rings the temple on three sides.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the forecourt', pos: [0, 7, 104], target: [0, 22, 0], fov: 50 },
  { id: 'domes', name: 'Domes and spires', box: [-36, 22, -42, 36, 47, 42], az: 35, el: 16 },
  { id: 'plinth', name: 'Elephant plinth', pos: [-62, 6, 76], target: [-10, 8, 54], fov: 40 },
  { id: 'cloister', name: 'Within the cloister', box: [-111, 0, -125, 111, 47, 125], az: 30, el: 38, pad: 0.6 },
];
