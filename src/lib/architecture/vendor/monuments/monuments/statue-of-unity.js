import * as THREE from 'three';
import { heightField, ridged, fbm, smooth } from '../parts/terrain.js';
import { detail } from '../detail.js';
import { M, mat, mesh, box, at, ellipsoid, smoothLathe, sheet, inst, unitBox } from '../helpers.js';
import { patelBody, patelSurface } from '../parts/figures.js';
import { onSkin } from '../sdf.js';
import { surface } from '../surface.js';
import { addDetails } from '../details/statue-of-unity.js';

// Sardar Patel, walking forward a step in dhoti, kurta, bandi and a shawl over the shoulders, arms
// at his sides. The body, head and hands are one cast skin (js/parts/figures.js); the bandi's
// buttons and the windows of the viewing gallery are added here, laid on the skin (onSkin). The
// bronze, weathered to a dull olive-gold, is cast in plates (the 'plates' surface). All in the
// statue's own units (175.4 to the crown), scaled to 182 m at the end.
const SLIT = mat('#2a221c', 0.6, 0.3);
// The statue's bronze, its cladding cast in plates.
const PLATED = surface(mat('#7b6a48', 0.62, 0.45), 'plates');
export function patel(B) {
  const s = new THREE.Group(), F = patelSurface();
  s.add(patelBody(B));
  // The bandi's buttons down its placket (js/parts/figures.js), and the windows of the viewing
  // gallery, a row of slits across the chest from one edge of the shawl's opening to the other.
  for (const [x, y, z] of onSkin(F, [140.5, 134, 127.5, 121, 114.5, 108, 101.5, 95].map((y) => [0, y, 20]), 0.3)) s.add(ellipsoid(0.7, 0.7, 0.45, B, x, y, z));
  for (const x of [-7.4, -5.5, -3.6, -1.7, 1.7, 3.6, 5.5, 7.4]) { const [, , z] = onSkin(F, [[x, 128.4, 20]], 0)[0]; s.add(box(1.3, 1.9, 1.2, SLIT, x, 127.5, z - 0.5)); }
  // The head and the fists are part of the cast skin (js/parts/figures.js): the 1949 portrait, clean-shaven.
  s.scale.setScalar(182 / 175.4);
  return s;
}

// The pedestal, 58 m: a broad hall (the museum) to 22, a stage to 42, and the top tier to 55.6,
// faced with grey stone in vertical fins, under a round lotus plinth at the statue's feet; steps up
// the front. Then Sadhu Bet, the rocky island in the Narmada it stands on, a causeway to the bank,
// the hills of the Satpura and Vindhya round the reservoir, and the Sardar Sarovar Dam.
const STONE = mat('#8e8a83', 0.9), STONE_DARK = mat('#6f6b65', 0.9), ROCK = mat('#5f574d', 0.95, 0, { flatShading: true });
export function buildStatue() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  f.add(box(82, 22, 82, M.concrete), box(62, 20, 62, M.concrete, 0, 22), box(46, 13.6, 46, M.marbleShade, 0, 42));
  const fins = [];
  for (const [w, y, h, step] of [[82, 0, 21.6, 8], [62, 22, 19.6, 8]]) for (let k = -w / 2 + step / 2; k < w / 2; k += step) {
    for (const sd of [-1, 1]) fins.push([k, y, sd * (w / 2 + 0.5), 1.2, h, 1], [sd * (w / 2 + 0.5), y, k, 1, h, 1.2]);
  }
  f.add(inst(unitBox(), fins, STONE));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.add(box(10.4, 21, 10.4, STONE_DARK, sx * 37, 0, sz * 37));
  f.add(smoothLathe([[25.6, 55.6], [24.8, 56.6], [22.4, 57.3], [20.4, 58.0], [0.1, 58.0]], M.marbleShade, 64));
  for (let st = 0; st < 8; st++) f.add(box(30, 1.1, 2, M.marbleShade, 0, st * 1.1, 49 - st * 1.0));
  f.add(at(patel(PLATED), 0, 58, 0));
  // Sadhu Bet: the island's rock round the lawn, falling to the river; the causeway to the bank.
  g.add(box(160, 0.3, 160, M.grass));
  const isl = new THREE.LatheGeometry([[150, -4], [138, 0.5], [118, 0.2], [100, 0.1]].map(([r, y]) => new THREE.Vector2(r, y)), 48), ip = isl.attributes.position;
  for (let k = 0; k < ip.count; k++) { const x = ip.getX(k), z = ip.getZ(k), y = ip.getY(k), w = 1 + 0.12 * Math.sin(Math.atan2(z, x) * 5 + 1); ip.setXYZ(k, x * w, y + (y > 0 ? 1.4 * Math.sin(x * 0.3) * Math.cos(z * 0.27) : 0), z * w); }
  isl.computeVertexNormals();
  g.add(mesh(isl, ROCK));
  g.add(box(18, 2, 420, M.concrete, 0, 0, 290));
  for (let z = 100; z <= 480; z += 40) g.add(box(10, 6, 4, M.concrete, 0, -6, z));
  g.add(sheet(7000, 7000, M.river, 0, 0.08, 0));
  // The Satpura and Vindhya hills round the gorge (js/parts/terrain.js): rocky, scrub-covered
  // ridges rising from the river's banks, the Narmada running between them past the island to the
  // dam upstream (-z), their feet sinking under the water.
  g.add(heightField(6000, 6000, detail.low ? 130 : 190, (x, z) => {
    // The river valley: open round the island and along the Narmada's course, upstream to the dam
    // and down past the causeway; the hills close in on either side.
    const bend = 140 * Math.sin(z * 0.0009), across = Math.abs(x - bend), r = Math.hypot(x, z);
    const open = Math.max(smooth(380, 260, r) , smooth(330, 220, across) * (z < 900 ? 1 : 0.3));
    const hills = (90 + 150 * smooth(500, 2400, across)) * (0.55 + 0.6 * ridged(x, z, { scale: 0.0011, octaves: 4 })) + 18 * fbm(x, z, { scale: 0.006, octaves: 3 });
    return hills * (1 - open) * smooth(250, 700, Math.max(across, r * 0.8)) - 12;
  }, { rock: ['#6f6553', '#7c7160', '#655c4c'], cover: '#5d6a4a', steep: 0.82, band: 28 }));  // The Sardar Sarovar Dam, 3.2 km upstream (drawn nearer, at 1.9 km, so it shows through the
  // haze): a concrete gravity dam 150 m high across the valley behind the statue.
  const dz = -1900, dam = new THREE.Group();
  // The face towards the statue is the downstream one: a sloping concrete face stepping out to the
  // foot, its middle third the spillway, where piers carry the radial gates between them and the
  // overflow runs white down the face into a stilling basin; the river below runs on to the statue.
  const CONC = mat('#bdb6aa', 0.85), H = 150, L = 1300;
  const prof = new THREE.Shape([[0, 0], [70, 0], [16, H], [-6, H], [-6, 0]].map(([z, y]) => new THREE.Vector2(z, y)));
  const body = new THREE.ExtrudeGeometry(prof, { depth: L, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(L / 2, 0, 0);
  dam.add(at(mesh(body, CONC), 0, 0, dz));
  dam.add(box(L, 4, 24, M.concrete, 0, H, dz + 4));
  // The face's distance out at height y; the spillway's piers stand out from the crest, the radial
  // gates between them, and the overflow runs down the face as a white sheet.
  const face = (y) => 16 + 54 * (1 - y / H), piers = [], gates = [];
  for (let x = -270; x <= 270; x += 18) piers.push([x, H - 30, dz + face(H - 30) / 2 + 8, 5, 33.9, face(H - 30) + 6]);
  for (let x = -261; x < 270; x += 18) gates.push([x, H - 24, dz + face(H - 24) + 3, 12.4, 18, 1.2]);
  dam.add(inst(unitBox(), piers, CONC), inst(unitBox(), gates, mat('#4f5a63', 0.5, 0.4)));
  const fall = new THREE.Shape([[face(H - 26) + 0.6, H - 26], [face(0) + 0.6, 0], [face(0) + 5, 0], [face(H - 26) + 1.6, H - 26]].map(([z, y]) => new THREE.Vector2(z, y)));
  dam.add(at(mesh(new THREE.ExtrudeGeometry(fall, { depth: 540, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(270, 0, 0), mat('#f2f5f6', 0.3)), 0, 0, dz));
  dam.add(box(600, 3, 60, M.concrete, 0, 0, dz + 100));
  g.add(dam);
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, fog: 11 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'feet', name: 'From the feet', pos: [24, 58, 130], target: [0, 150, 0], fov: 62 },
  { id: 'face', name: 'Head and shoulders', box: [-24, 195, -14, 24, 238, 14], az: 15, el: 0 },
  { id: 'profile', name: 'Profile', box: [-33, 58, -21, 33, 238, 19], az: 90, el: 4 },
  { id: 'base', name: 'Base and gallery', box: [-42, 0, -42, 42, 70, 42], az: 30, el: 10 },
];
