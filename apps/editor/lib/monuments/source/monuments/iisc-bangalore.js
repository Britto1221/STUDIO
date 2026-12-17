import * as THREE from 'three';
import { mat, photo, surface, mesh, box, cyl, hemi, at, onFace, FACES, inst, unitBox } from '../helpers.js';
import { mergeByMaterial, jali, gableRoof } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { oculus, drum, domeShell } from '../parts/colonial.js';
import { addDetails } from '../details/iisc-bangalore.js';
import { detail } from '../detail.js';

// The main building of the Indian Institute of Science, Bengaluru (designed 1912–13 by C. F.
// Stevens & Co. of Bombay), after photographs of its south front and the Institute's own accounts
// ("The Main Building and Morris Travers"; Connect, "Neither Indian nor European"): a symmetrical
// two-storeyed range of silver-grey granite under red Mangalore-tiled roofs, with arcaded
// verandahs on both floors, a gabled pavilion standing forward at each end, and in the middle a
// square tower over the entrance arch, planned 150 ft (45.7 m) high: a plain shaft with tall
// lights and a round window, a balcony on brackets, an open belvedere of three arches a side, and
// a dome on an eight-sided drum between four small corner cupolas. Behind the tower the old
// library (now the Faculty Hall) runs back, and a wing runs back from each end pavilion.
// The front here is about 110 m long (measured off the map), 11 m to the eaves. It faces +z.
// Shared with the detail file through IS.
export const IS = { L: 110, G: 5.6, U: 5.2, T: 10.8, FZ: 8, vd: 2.8, PW: 13, PZ: 14, TW: 9.4, TZ: 8.4, TOP: 45.7 };
export const GR = photo(mat('#a3a39e', 0.88), 'granite'), LT = mat('#c4c3bd', 0.85), TILE = surface(mat('#a8553c', 0.85), 'tiles');
export const LEAD = mat('#8b8d8c', 0.7, 0.15);
const SHADE = mat('#34332f', 0.9);

// A hipped roof over a w × d rectangle, h to its ridge, which runs along the longer side; the
// eaves are a thin slab under it, so the roof can overhang its walls.
export function hipped(w, d, h, m) {
  const long = w >= d, W = (long ? w : d) / 2, D = (long ? d : w) / 2, r = W - D;
  const a = [-W, 0, -D], b = [W, 0, -D], c = [W, 0, D], e = [-W, 0, D], p = [-r, h, 0], q = [r, h, 0];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([e, c, q, e, q, p, b, a, p, b, p, q, c, b, q, a, e, p].flat(), 3));
  geo.computeVertexNormals();
  if (!long) geo.rotateY(Math.PI / 2);
  const g = new THREE.Group();
  g.add(mesh(geo, m), box(w, 0.16, d, m, 0, -0.16, 0));
  return g;
}

// One stretch of the front, len long, facing +z with its face at z = 0 and the verandahs running
// vd back from it: round arches on granite piers on both floors, the upper ones over a pierced
// parapet, a string course between and a moulded cornice under the eaves.
export function arcade(len, { ring = true } = {}) {
  const { G, U, T, vd } = IS, g = new THREE.Group(), n = Math.max(1, Math.round(len / 3.7)), p = len / n, low = [], up = [], piers = [], screens = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    low.push([x, 0.55, p - 1.3, 4.3, 'room']); up.push([x, 1.05, p - 1.5, 3.9, 'room']);
    screens.push([x, G + 0.24, 0.03, p - 1.5, 0.66, 0.05]);
  }
  for (let k = 0; k <= n; k++) piers.push([-len / 2 + k * p, 0.55, 0.07, 0.62, T - 0.95, 0.14]);
  g.add(at(arcadeSkin(len, G, low, vd, GR, { trim: LT, pointed: false, ring }), 0, 0, -vd));
  g.add(at(arcadeSkin(len, U, up, vd, GR, { trim: LT, pointed: false, ring }), 0, G, -vd));
  g.add(box(len, 0.3, 0.3, LT, 0, 0.3, 0.1), box(len, 0.32, 0.36, LT, 0, G - 0.16, 0.12), box(len, 0.3, 0.5, LT, 0, T - 0.4, 0.2));
  g.add(inst(unitBox(), screens, jali(LT)), inst(unitBox(), piers, GR));
  return g;
}

// A plain wall face len long with a window on each floor of every bay: the backs and sides.
export function windowed(len, pitch = 3.7) {
  const { G, U } = IS, n = Math.max(1, Math.round(len / pitch)), p = len / n, cells = [];
  for (let k = 0; k < n; k++) for (const y of [1.4, G + 1.2]) cells.push([-len / 2 + (k + 0.5) * p, y, 1.5, 3.1, 'room']);
  return arcadeSkin(len, G + U, cells, 0.5, GR, { trim: LT, pointed: false, ring: !detail.low });
}

// The tower, TW square on y = 0, its centre on the origin: see the note at the top.
function tower() {
  const { TW, T, TOP } = IS, g = new THREE.Group(), w = TW, y1 = T + 0.8, y2 = 24.6, y3 = 33.2, s2 = 8.6, s3 = 7.8;
  // The entrance storeys: the great arch in front, a smaller one in each side of the porch.
  g.add(box(w - 2.4, y1, w - 2.4, GR));
  g.add(onFace(arcadeSkin(w, y1, [[0, 0, 4.2, 7.4, 'door'], [-2.9, 8.3, 1.0, 2.2, 'room'], [0, 8.3, 1.0, 2.2, 'room'], [2.9, 8.3, 1.0, 2.2, 'room']], 1.2, GR, { trim: LT, pointed: false }), 0, w / 2 - 1.2));
  for (const s of [-1, 1]) g.add(onFace(arcadeSkin(w, y1, [[-s * 2.2, 0, 2.6, 5.6, 'room'], [-s * 2.2, 7.4, 1.0, 2.4, 'room']], 1.2, GR, { trim: LT, pointed: false }), s * Math.PI / 2, w / 2 - 1.2));
  g.add(box(w, y1, 1.2, GR, 0, 0, -(w / 2 - 0.6)));
  g.add(box(w + 0.5, 0.45, w + 0.5, LT, 0, y1, 0));
  // The shaft: a tall light between two slits on each face, and a round window over them.
  g.add(box(s2 - 1.2, y2 - y1, s2 - 1.2, GR, 0, y1, 0));
  const strips = [];
  for (const a of FACES) {
    g.add(onFace(at(arcadeSkin(s2, y2 - y1, [[0, 1.6, 1.5, 6.0, 'room'], [-2.5, 2.4, 0.8, 3.4, 'room'], [2.5, 2.4, 0.8, 3.4, 'room']], 0.6, GR, { trim: LT, pointed: false }), 0, y1, 0), a, s2 / 2 - 0.6));
    g.add(onFace(at(oculus(1.05, { m: GR, trim: LT, depth: 0.22 }), 0, y1 + 9.9, 0), a, s2 / 2));
    for (const s of [-1, 1]) g.add(onFace(box(0.9, y2 - y1 - 0.5, 0.16, GR, s * (s2 / 2 - 0.45), y1 + 0.45, 0.08), a, s2 / 2));
    // The balcony's brackets.
    for (let k = -3; k <= 3; k++) strips.push([Math.sin(a) * (s2 / 2 + 0.3) + Math.cos(a) * k * 1.25, y2 - 0.7, Math.cos(a) * (s2 / 2 + 0.3) - Math.sin(a) * k * 1.25, 0.35, 0.7, 0.7, a]);
  }
  g.add(inst(unitBox(), strips, LT));
  // The balcony and its parapet, and the belvedere: three open arches a side.
  g.add(box(s2 + 1.7, 0.4, s2 + 1.7, LT, 0, y2, 0), box(s3 - 1.6, y3 - y2, s3 - 1.6, GR, 0, y2, 0));
  for (const a of FACES) {
    g.add(onFace(box(s2 + 1.5, 0.95, 0.14, jali(LT), 0, y2 + 0.4, -0.1), a, s2 / 2 + 0.75), onFace(box(s2 + 1.7, 0.14, 0.3, LT, 0, y2 + 1.35, -0.1), a, s2 / 2 + 0.75));
    g.add(onFace(at(arcadeSkin(s3, y3 - y2, [-2.35, 0, 2.35].map((x) => [x, 0.42, 1.55, 5.9, 'room']), 0.8, GR, { trim: LT, pointed: false }), 0, y2, 0), a, s3 / 2 - 0.8));
  }
  // Cornice and blocking course, the four corner cupolas, and the dome on its drum.
  g.add(box(s3 + 0.5, 0.4, s3 + 0.5, LT, 0, y3, 0), box(s3 + 1.3, 0.35, s3 + 1.3, LT, 0, y3 + 0.4, 0), box(s3, 0.9, s3, GR, 0, y3 + 0.75, 0));
  const yr = y3 + 1.65, slits = [], dome = (r) => domeShell(r, LEAD, { profile: 'tall', seg: 24 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const cx = x * (s3 / 2 - 1.05), cz = z * (s3 / 2 - 1.05);
    g.add(cyl(0.9, 0.9, 2.0, GR, cx, yr, cz, 8).rotateY(Math.PI / 8), cyl(1.12, 1.12, 0.2, LT, cx, yr + 2.0, cz, 16), at(dome(0.95), cx, yr + 2.2, cz), cyl(0, 0.12, 0.7, LEAD, cx, yr + 3.4, cz, 6));
    for (const a of FACES) slits.push([cx + Math.sin(a) * 0.84, yr + 0.45, cz + Math.cos(a) * 0.84, 0.4, 1.15, 0.06, a]);
  }
  g.add(inst(unitBox(), slits, SHADE));
  g.add(at(drum(2.85, 3.4, GR, { sides: 8, flare: 0.1, trim: LT, win: { w: 0.9, h: 2.2, y: 0.6, frame: 0.16 } }), 0, yr, 0), cyl(3.25, 3.25, 0.35, LT, 0, yr + 3.4, 0, 32));
  const dy = yr + 3.75, dr = 2.95, top = dy + dr * 1.32;
  g.add(at(dome(dr), 0, dy, 0), cyl(0.5, 0.62, 1.1, LEAD, 0, top - 0.1, 0, 12), cyl(0.75, 0.75, 0.15, LEAD, 0, top + 1.0, 0, 12), cyl(0, 0.3, TOP - top - 1.15, LEAD, 0, top + 1.15, 0, 8));
  return mergeByMaterial(g);
}

export function buildIiscBangalore() {
  const g = new THREE.Group(), f = new THREE.Group(), { L, G, U, T, FZ, vd, PW, PZ, TW, TZ } = IS;
  g.add(f);
  const b = new THREE.Group(), hx = L / 2, x0 = TW / 2, x1 = hx - PW, len = x1 - x0;
  /* The front range either side of the tower: rooms behind the two verandahs, windows to the
     back, a hipped roof with deep eaves. */
  for (const s of [-1, 1]) {
    const cx = s * (x0 + x1) / 2;
    b.add(box(len, T, 2 * FZ - vd - 0.5, GR, cx, 0, -(vd - 0.5) / 2), onFace(arcade(len), 0, FZ, cx));
    b.add(at(windowed(len), cx, 0, -FZ + 0.5).rotateY(Math.PI));
    b.add(at(hipped(len + 8, 2 * FZ + 2.2, 4.4, TILE), cx, T + 0.16, 0));
  }
  b.add(box(TW, T, 2 * FZ - 1, GR, 0, 0, -0.5));
  /* The end pavilions: three bays wide under a gable with a round window, standing PZ - FZ
     forward, each the head of a wing that runs back 44 m. */
  const wl = 44, zc = PZ - wl / 2, gh = 4.6;
  for (const s of [-1, 1]) {
    const e = new THREE.Group(), sh = new THREE.Shape(), in_ = -s * (PW / 2 - 0.5), screens = [];
    e.add(box(PW - 1, T, wl - 1.4, GR, 0, 0, zc - 0.2), at(gableRoof(PW + 1.8, wl - 0.2, gh, TILE), 0, T + 0.02, zc - 0.5));
    e.add(at(arcadeSkin(PW, G, [-4, 0, 4].map((x) => [x, 0.55, 2.3, 4.3, 'room']), 0.9, GR, { trim: LT, pointed: false }), 0, 0, PZ - 0.9));
    e.add(at(arcadeSkin(PW, U, [-4, 0, 4].map((x) => [x, 1.05, 2.0, 3.8, 'room']), 0.9, GR, { trim: LT, pointed: false }), 0, G, PZ - 0.9));
    for (const x of [-4, 0, 4]) screens.push([x, G + 0.24, PZ + 0.03, 2.0, 0.66, 0.05]);
    e.add(inst(unitBox(), screens, jali(LT)));
    // The gable wall, standing a little above the roof behind it, with a round window.
    sh.moveTo(-PW / 2, 0); sh.lineTo(PW / 2, 0); sh.lineTo(PW / 2, 0.5); sh.lineTo(0, gh + 0.9); sh.lineTo(-PW / 2, 0.5); sh.closePath();
    e.add(mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: false }), GR, 0, T, PZ - 0.8), at(oculus(0.9, { m: GR, trim: LT }), 0, T + 2.3, PZ));
    e.add(box(PW + 0.3, 0.32, 0.36, LT, 0, G - 0.16, PZ + 0.12), box(PW + 0.4, 0.35, 0.5, LT, 0, T - 0.2, PZ + 0.2), box(PW + 0.3, 0.3, 0.3, LT, 0, 0.3, PZ + 0.1));
    for (const q of [-1, 1]) e.add(box(1.1, T - 0.2, 0.2, GR, q * (PW / 2 - 0.55), 0, PZ + 0.1));
    // Its outer side, the inner side where it stands clear of the front range, and the back.
    e.add(at(windowed(wl - 0.2), -in_, 0, zc).rotateY(s * Math.PI / 2), at(windowed(PW, 4.2), 0, 0, PZ - wl + 0.5).rotateY(Math.PI));
    e.add(at(windowed(PZ - FZ - 0.3, 3), in_, 0, (PZ + FZ) / 2 - 0.15).rotateY(-s * Math.PI / 2), at(windowed(wl - PZ - FZ - 0.4, 3.6), in_, 0, (PZ - wl - FZ) / 2).rotateY(-s * Math.PI / 2));
    b.add(at(e, s * (hx - PW / 2), 0, 0));
  }
  /* The old library behind the tower: a tall hall of one storey's windows over another. */
  b.add(box(15, T + 1, 31, GR, 0, 0, -FZ - 15), at(hipped(17.2, 33.2, 4.8, TILE), 0, T + 1.16, -FZ - 15));
  for (const s of [-1, 1]) b.add(at(windowed(30, 3.75), s * 7.5, 0, -FZ - 15.5).rotateY(s * Math.PI / 2));
  b.add(at(windowed(15, 3.75), 0, 0, -FZ - 30.5).rotateY(Math.PI));
  f.add(mergeByMaterial(b), at(tower(), 0, 0, TZ));
  addDetails(f, g);
  // The south front and its tower from the garden, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.1, 1.2], zoom: 0.52 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the avenue', pos: [12, 3.2, 117], target: [0.0, 19, 12], fov: 52 },
  { id: 'tower', name: 'Central tower', box: [-8, 10, 0, 8, 46, 16], az: 20, el: 6 },
  { id: 'along', name: 'Along the front', pos: [-69, 9.2, 97], target: [-5.6, 18, 53], fov: 38 },
  { id: 'wing', name: 'Arcaded wing', box: [-56, 0, -32, -38, 18, 16], az: -60, el: 12 },
];
