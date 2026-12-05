import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, at, hipRoof, inst, unitCyl, aroundRect, kalash, surface } from '../helpers.js';
import { gopuram, wallWithGaps, dwajasthambha, templeTank } from '../parts/temples.js';
import { columnTrim } from '../parts/components.js';
import { addDetails } from '../details/padmanabhaswamy-temple.js';

const STONE = ['#d9d2c2', '#bdb4a2', '#e6dece', '#a99f8c'];
// Sheet copper on the roofs, seamed and weathering green in places (js/surface.js, 'copper').
const COPPER = surface(mat('#b0773f', 0.45, 0.4), 'copper'), GILT_SHEET = surface(mat('#d9a93a', 0.32, 0.8), 'giltsheet');
const LIME = mat('#efe9dd', 0.85);

export function buildPadmanabhaswamy() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // Padma Theertham tank before the east gate
  g.add(at(templeTank(56, 46, M.granite, { h: 1.6, n: 4, tread: 0.9 }), 0, 0, 92));
  f.add(box(100, 0.3, 130, M.path));
  for (const s of [-1, 1]) f.add(part('prakara', wallWithGaps('x', 100, 7, 2.5, LIME, s > 0 ? [[0, 27]] : [], 0, s * 64), box(2.5, 7, 130, LIME, s * 50, 0, 0)));
  // Seven-tier eastern gopuram, in unpainted stone
  f.add(at(gopuram(28, 15, 31, 7, 3, STONE), 0, 0, 64));
  // The pillared corridor (sheeveli pura) round the inner shrine
  const cols = [];
  aroundRect(74, 96, 2.6).forEach(([x, z]) => cols.push([x, 1.2, z, 0.9, 5, 0.9]));
  f.add(part('cloister', box(80, 1.2, 102, M.granite), inst(unitCyl(8), cols, M.granite), columnTrim(cols, M.granite, { capM: M.graniteDark })));
  for (const s of [-1, 1]) f.add(box(80, 0.8, 6, M.graniteDark, 0, 6.2, s * 48), box(6, 0.8, 102, M.graniteDark, s * 37, 6.2, 0));
  // Sanctum under tiered Kerala roofs, sheet copper below and gilded copper above, and the gold flagstaff in front
  f.add(part('garbhagriha', box(34, 7, 46, LIME, 0, 1.2, -10), at(hipRoof(38, 50, 8, COPPER), 0, 8.2, -10)));
  f.add(part('garbhagriha', box(16, 4, 26, LIME, 0, 12, -12), at(hipRoof(19, 29, 6, GILT_SHEET), 0, 16, -12)));
  for (const z of [-20, -12, -4]) f.add(at(kalash(1.6), 0, 21.6, z));
  // The tall gold-tipped dwajasthambha on the axis between the gopuram and the sanctum.
  const mast = dwajasthambha(0, 26, 25);
  mast.position.y = 1.2;
  f.add(mast);
  addDetails(f, g);
  return { views: VIEWS, parts: NAMES, group: g, focus: f, view: [0.6, 0.4, 1.25] };
}

// This monument's own names for its components (js/anatomy-ui.js): the Anatomy view lists these
// first, under the name and with the note given here, then the rest under their general terms.
const NAMES = [
  { key: 'tank', kind: 'tank', name: 'Padma Theertham', note: 'The tank before the east gate.', view: { el: 48, pad: 1.3 } },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'tank', name: 'Across Padma Theertham', pos: [20, 2, 128], target: [0, 16, 64], fov: 50 },
  { id: 'gopuram', name: 'East gopuram', part: 'gopuram', az: 25, el: 8 },
  { id: 'roofs', name: 'Kerala roofs', box: [-20, 0, -36, 20, 24, 28], az: -35, el: 30 },
  { id: 'court', name: 'Cloistered court', box: [-51, 0, -65, 51, 32, 72], az: 150, el: 40 },
];
