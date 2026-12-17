import * as THREE from 'three';
import { M, mat, photo, surface, mesh, box, cyl, at, onFace, inst, unitBox } from '../helpers.js';
import { mergeByMaterial, chhajja, jali } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { column, classicalDoor, pediment, oculus, drum, domeShell, lantern } from '../parts/colonial.js';
import { entablature } from '../parts/sculpture.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/allahabad-high-court.js';
import { detail } from '../detail.js';

// The High Court at Allahabad (Prayagraj), 1911–16, by Frank Lishman, Consulting Architect to the
// Government of the United Provinces. Modelled from photographs of its south front; no measured
// drawings were found, so the sizes are estimates taken from the bays and storeys in them.
// A long, symmetrical, two-storey front of cream sandstone, about 150 m, with an arcaded verandah
// on each floor (round arches, carved stone balustrades between the piers of the upper one) under
// a double roof of red Allahabad tiles: a lower slope over the verandahs and a second, raised on
// a clerestory, over the courts. In the middle a block a storey higher stands forward: a tall
// arched entrance between paired columns under a pediment, and behind it a dome on an eight-sided
// drum. A pedimented pavilion ends each wing and heads a range running back from it.
// The front faces +z, the wings' face at z = FZ; heights are from the ground, the plinth PL high.
// Shared with the detail file through AH.
export const AH = { W: 150, R: 18, FZ: 9, PL: 1.2, G: 6.2, U: 5.6, T: 13, vd: 2.6, CW: 26, CP: 7, CT: 17.4, EW: 17, EP: 3.5, ED: 46, DZ: 4 };
export const STONE = photo(mat('#dcc9a0', 0.86), 'sandstone'), LT = mat('#efe4c8', 0.8), TILE = surface(mat('#9c5238', 0.85), 'tiles');

// A hipped roof w long (along x) and d across on y = 0, its ridge h up and `hip` short of each
// end (0 for a gable end).
export function ridgeRoof(w, d, h, m, hip = d / 2) {
  const x = w / 2, z = d / 2, r = x - hip, v = [
    -x, 0, z, x, 0, z, r, h, 0, -x, 0, z, r, h, 0, -r, h, 0,
    x, 0, -z, -x, 0, -z, -r, h, 0, x, 0, -z, -r, h, 0, r, h, 0,
    x, 0, z, x, 0, -z, r, h, 0, -x, 0, -z, -x, 0, z, -r, h, 0,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(36), 2));
  geo.computeVertexNormals();
  return mesh(geo, m);
}

// The double tiled roof of a range len long and d deep, on y = 0: the lower slope, a clerestory
// showing a metre above it, and the upper roof over that.
export function doubleRoof(len, d, hip) {
  const g = new THREE.Group();
  g.add(ridgeRoof(len, d, 3.4, TILE, hip), box(len - 2 * hip - 1 + (hip ? 0 : 1) - 0.4, 3.5, d * 0.4, LT, 0, 0, 0));
  g.add(at(ridgeRoof(len - 2 * hip + (hip ? 0.6 : 0), d * 0.4 + 1.6, 1.9, TILE, hip ? d * 0.2 : 0), 0, 3.5, 0));
  return g;
}

// One stretch of the arcaded front, len long, its face at z = 0 and the verandahs running vd back
// from it, standing on y = 0 (the plinth's top): round arches below, round arches above with a
// pierced balustrade between the piers, a band at the floor, a cornice and the tiled eave.
export function facade(len, ring = true) {
  const { G, U, vd } = AH, g = new THREE.Group(), n = Math.round(len / 3.85), p = len / n, low = [], up = [], rail = [], pil = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    low.push([x, 0, 2.5, 4.9, 'room']); up.push([x, 0, 2.5, 4.4, 'room']);
    rail.push([x, G + 0.02, -0.5, 2.5, 1.0, 0.16]);
  }
  for (let k = 0; k <= n; k++) pil.push([-len / 2 + k * p, 0, 0.02, 0.62, G + U, 0.14]);
  g.add(at(arcadeSkin(len, G, low, vd, STONE, { trim: LT, pointed: false, ring }), 0, 0, -vd));
  g.add(at(arcadeSkin(len, U, up, vd, STONE, { trim: LT, pointed: false, ring }), 0, G, -vd));
  g.add(inst(unitBox(), rail, jali(LT)), inst(unitBox(), pil, LT));
  g.add(box(len, 0.4, 0.5, LT, 0, G - 0.2, 0.05), box(len, 0.5, 0.8, LT, 0, G + U - 0.5, 0.2));
  g.add(at(chhajja(len, 1.7, 0.75, 0.14, TILE), 0, G + U + 0.32, 0.3));
  return g;
}

// The dome over the middle: a square base, the eight-sided drum with a window in each face, a
// cornice, the ribless stone dome a little stilted, and a small lantern with a finial.
function dome() {
  const g = new THREE.Group(), r = 5.5;
  g.add(box(14, 2.2, 14, STONE), box(14.6, 0.4, 14.6, LT, 0, 2.2, 0));
  g.add(at(drum(r + 0.3, 4.2, STONE, { sides: 8, flare: 0.1, trim: LT, win: { w: 1.5, h: 2.6, y: 0.7, frame: 0.22 }, cornice: [0.6, 0.5] }), 0, 2.6, 0));
  g.add(cyl(r + 0.1, r + 0.1, 0.5, STONE, 0, 7.3, 0, 40));
  const shell = domeShell(r, LT, { profile: 'stilted', seg: 44 });
  g.add(at(shell, 0, 7.8, 0), at(lantern(0.75, 1.5, STONE, { trim: LT }), 0, 7.8 + shell.userData.top - 0.06, 0));
  return mergeByMaterial(g);
}

// The middle block, its front at z = 0 on y = 0 (the plinth's top): the great arch of the entrance
// in a wall of two storeys of windows, a frontispiece of two pairs of columns carrying an
// entablature and a pediment, and the block's own cornice and parapet.
function centre() {
  const { CW, CT, PL, G } = AH, g = new THREE.Group(), h = CT - PL, sk = 1.4, cells = [[0, 0, 7, 12.4, 'none']];
  for (const x of [-10.2, 10.2]) cells.push([x, 1, 2.2, 3.9, 'room'], [x, G + 0.9, 2.2, 3.8, 'jali'], [x, 12.3, 1.5, 2.2, 'jali']);
  g.add(at(arcadeSkin(CW, h, cells, sk, STONE, { trim: LT, pointed: false }), 0, 0, -sk));
  // In the arch: the door under its own pediment, and a round window over it.
  g.add(at(classicalDoor(3.2, 5.6, { m: STONE, trim: LT, top: 'pediment', depth: 0.4 }), 0, 0, -sk + 0.02), at(oculus(1.3, { m: STONE, trim: LT }), 0, 9.6, -sk + 0.02));
  // The frontispiece.
  const hc = 12.6, ey = 1.5 + hc;
  for (const s of [-1, 1]) for (const x of [5.3, 7.1]) g.add(box(1.6, 1.5, 1.6, STONE, s * x, 0, 1.3), box(1.75, 0.2, 1.75, LT, s * x, 1.5, 1.3), at(column(0.6, hc - 0.2, LT), s * x, 1.7, 1.3));
  g.add(box(16.4, 0.5, 2.3, LT, 0, ey, 1.0), at(entablature(16.4, 1.8, LT, { depth: 0.9 }), 0, ey + 0.5, 1.75), box(16.4, 1.8, 1.9, STONE, 0, ey + 0.5, 0.8));
  g.add(at(pediment(17.6, 4.6, 2.4, STONE, LT), 0, ey + 2.5, 0.1), at(oculus(1.0, { m: STONE, trim: LT, depth: 0.2 }), 0, ey + 4.2, 2.38));
  // The block's cornice and parapet either side of it.
  for (const s of [-1, 1]) g.add(box(5.2, 0.6, 0.9, LT, s * 10.6, h - 0.6, 0.25), box(5, 1.3, 0.5, STONE, s * 10.6, h, -0.25), box(5.2, 0.25, 0.7, LT, s * 10.6, h + 1.3, -0.25));
  for (const s of [-1, 1]) g.add(box(0.9, h, 0.3, LT, s * (CW / 2 - 0.45), 0, 0.15), box(0.9, h, 0.3, LT, s * 8.55, 0, 0.15));
  return mergeByMaterial(g);
}

// An end pavilion, EW wide on y = 0, its front at z = 0: three arches on each floor between corner
// piers, a cornice and a pediment with a round window.
function pavilion() {
  const { EW, G, U, vd } = AH, g = new THREE.Group(), cells = [], rail = [];
  for (const x of [-4.4, 0, 4.4]) { cells.push([x, 0, 2.6, 4.9, 'room'], [x, G, 2.6, 4.4, 'room']); rail.push([x, G + 0.02, -0.5, 2.6, 1.0, 0.16]); }
  g.add(at(arcadeSkin(EW, G + U, cells, vd, STONE, { trim: LT, pointed: false }), 0, 0, -vd), inst(unitBox(), rail, jali(LT)));
  for (const s of [-1, 1]) g.add(box(1.5, G + U, 0.3, LT, s * (EW / 2 - 0.75), 0, 0.15));
  g.add(box(EW + 0.2, 0.4, 0.5, LT, 0, G - 0.2, 0.05), box(EW + 0.8, 0.7, 1.0, LT, 0, G + U - 0.2, 0.3));
  g.add(at(pediment(EW + 0.8, 3.6, 2.2, STONE, LT), 0, G + U + 1.0, -1.3), at(oculus(0.9, { m: STONE, trim: LT, depth: 0.2 }), 0, G + U + 2.4, 0.78));
  return g;
}

export function buildAllahabadHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, R, FZ, PL, G, U, T, vd, CW, CP, CT, EW, EP, ED, DZ } = AH;
  g.add(f);
  const ex = W / 2 - EW / 2, ez0 = FZ + EP - ED, wl = ex - EW / 2 - CW / 2, wx = (ex - EW / 2 + CW / 2) / 2, d = new THREE.Group();

  /* The plinth and the masses behind the arcades: the front range, the range behind each end
     pavilion and the one behind the middle block. */
  d.add(box(W + 1.2, PL, R + 1.2, STONE), box(W - 2, T - PL, R - vd, STONE, 0, PL, -vd / 2));
  d.add(box(CW, CT - PL, R + CP - 1.4, STONE, 0, PL, (CP - 1.4) / 2), box(CW + 1.2, PL, CP + 1, STONE, 0, 0, FZ + CP / 2));
  d.add(box(22, T - PL, 40, STONE, 0, PL, -FZ - 20), box(23.2, PL, 41, STONE, 0, 0, -FZ - 20));
  for (const s of [-1, 1]) d.add(box(EW - 2 * vd, T - PL, ED - vd, STONE, s * ex, PL, ez0 + (ED - vd) / 2), box(EW + 1.2, PL, ED + 1.2, STONE, s * ex, 0, ez0 + ED / 2));

  /* The arcades: the two wings of the front, the end pavilions, and down the outer side of each
     end range. */
  for (const s of [-1, 1]) {
    d.add(at(facade(wl), s * wx, PL, FZ), at(pavilion(), s * ex, PL, FZ + EP));
    d.add(onFace(at(facade(ED - 0.04, !detail.low), 0, PL, 0), s * Math.PI / 2, W / 2, -s * (ez0 + ED / 2)));
    // The inner side of the end range and the sides of the middle range: plain walls and windows.
    d.add(box(vd, T - PL, ED - R - EP, STONE, s * (ex - EW / 2 + vd / 2), PL, ez0 + (ED - R - EP) / 2));
  }
  d.add(at(centre(), 0, PL, FZ + CP));
  const wins = [], frames = [];
  const win = (x, y, z, ax) => { wins.push(ax ? [x, y, z, 0.1, 2.6, 1.3] : [x, y, z, 1.3, 2.6, 0.1]); frames.push(ax ? [x, y - 0.2, z, 0.06, 3.1, 1.7] : [x, y - 0.2, z, 1.7, 3.1, 0.06]); };
  for (const y of [PL + 1.6, PL + G + 1.4]) {
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { const z = -FZ - 3 - k * 4.1; win(s * 11.02, y, z, 1); win(s * (ex - EW / 2 - 0.02), y, z, 1); }
    for (let k = 0; k < 9; k++) for (const s of [-1, 1]) win(s * (15 + k * 4.3), y, -FZ - 0.02, 0);
    for (let k = 0; k < 5; k++) win(-8.6 + k * 4.3, y, -FZ - 40.02, 0);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) win(s * (ex - 5.4 + k * 3.6), y, ez0 - 0.02, 0);
    for (const s of [-1, 1]) for (const z of [FZ + 2.5, FZ + 5]) win(s * (CW / 2 + 0.02), y, z, 1);
  }
  d.add(inst(unitBox(), wins, M.recess), inst(unitBox(), frames, LT));
  // Cornices of the plain walls.
  d.add(box(23, 0.5, 40.6, LT, 0, T - 0.5, -FZ - 20.2), box(W - 1.2, 0.5, 0.5, LT, 0, T - 0.5, -FZ + 0.02));
  for (const s of [-1, 1]) d.add(box(EW + 0.6, 0.5, 0.5, LT, s * ex, T - 0.5, ez0 - 0.02), box(0.5, 0.5, ED - R - EP, LT, s * (ex - EW / 2 - 0.02), T - 0.5, ez0 + (ED - R - EP) / 2));
  f.add(mergeByMaterial(d));

  /* The double tiled roofs: along the front range between the middle block and the ends, down each
     end range (hipped behind, a gable against the pediment) and down the middle range. */
  const roofs = new THREE.Group(), ry = T + 0.3;
  for (const s of [-1, 1]) {
    roofs.add(at(doubleRoof(wl + 6, R + 2.2, 0), s * wx, ry, 0));
    roofs.add(at(doubleRoof(ED + 0.4, EW + 2.4, (EW + 2.4) / 2), s * ex, ry + 0.2, ez0 + ED / 2 - 0.6).rotateY(Math.PI / 2));
  }
  roofs.add(at(doubleRoof(41, 24, 12), 0, ry, -FZ - 19.5).rotateY(Math.PI / 2));
  f.add(mergeByMaterial(roofs));
  // The middle block's flat roof, its side cornices, and the dome.
  const top = new THREE.Group();
  top.add(box(CW - 1, 0.3, R + CP - 2, mat('#b9b09a', 0.9), 0, CT - 0.1, (CP - 1.4) / 2));
  for (const s of [-1, 1]) top.add(box(0.8, 0.6, R + CP - 1.2, LT, s * (CW / 2 + 0.05), CT - 0.6, (CP - 1.4) / 2 - 0.2), box(0.5, 1.3, R + CP - 1.6, STONE, s * (CW / 2 - 0.25), CT, (CP - 1.4) / 2 - 0.3));
  top.add(box(CW, 1.3, 0.5, STONE, 0, CT, -FZ + 0.3), box(CW + 0.6, 0.6, 0.6, LT, 0, CT - 0.6, -FZ - 0.05));
  f.add(mergeByMaterial(top), at(dome(), 0, CT + 0.2, DZ));
  // The steps up to the entrance.
  f.add(at(steps(17, PL, 7, LT, 0.4), 0, 0, FZ + CP + 0.5));
  void U;

  addDetails(f, g);
  // The home view: the south front over the lawn, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.32, 0.09, 1.2], zoom: 0.6 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the forecourt', pos: [12, 2.5, 91], target: [0.0, 15, -5.5], fov: 52 },
  { id: 'centre', name: 'Pediment and dome', box: [-12, 0, -6, 12, 35, 22], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-94, 7.0, 84], target: [-7.6, 14, 29], fov: 38 },
  { id: 'wing', name: 'Arcaded wing', box: [-76, 0, -34, -40, 20, 20], az: -45, el: 14 },
];
