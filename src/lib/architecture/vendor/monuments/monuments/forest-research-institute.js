import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, surface, mesh, box, cyl, at, onFace, FACES, inst, unitBox } from '../helpers.js';
import { mergeByMaterial, windowFrame, gableRoof } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { column, classicalDoor, porch, pediment, oculus, drum, domeShell } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/forest-research-institute.js';
import { detail } from '../detail.js';

// The main building of the Forest Research Institute, Dehradun (1923–29), by C. G. Blomfield;
// opened by the Viceroy, Lord Irwin, on 7 November 1929. Modelled from photographs of its south
// front and from the published figures: a front nearly a thousand feet (about 300 m) long, a
// plinth of 2.5 hectares (so about 84 m deep), built in ranges round six courts. The heights are
// estimates from the storeys in the photographs.
// A Greco-Roman building of bare red brick with stone-coloured columns, bands and cornices under
// grey-green roofs: two storeys of round-arched cloisters along every front; in the middle a
// block a storey higher, with a portico of six tall columns under a pediment between two square
// towers that end in eight-sided lanterns and small domes; a pedimented bay half way along each
// wing; and at each end a pavilion standing forward, four giant columns under its pediment.
// The front faces +z, the wings' face at z = FZ; heights are from the ground, the plinth PL high.
// Shared with the detail file through FR.
export const FR = { W: 300, D: 84, R: 15, FZ: 42, PL: 1, G: 6, U: 5.6, T: 12.6, vd: 3, CW: 46, CF: 50, CB: 20, CT: 18.4, PW: 26, PD: 8, TW: 9.5, TX: 18.75, TZ: 46.05, TH: 23.5, EW: 30, EP: 7, ET: 14.6, MW: 15 };
export const BRICK = surface(mat('#9c4e37', 0.92), 'brick'), STONE = mat('#ddd0b6', 0.84), ROOF = mat('#6d7c6c', 0.85), DOME = mat('#7e9484', 0.7);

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

// One stretch of cloistered front, len long on y = 0, its face at z = 0 and the cloisters running
// vd back: round arches on both floors between brick piers, a low brick parapet in the upper
// arches, a stone band at the floor and a stone cornice under the eaves.
export function facade(len, ring = true) {
  const { G, U, vd } = FR, g = new THREE.Group(), n = Math.round(len / 4.15), p = len / n, low = [], up = [], rail = [], imp = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    low.push([x, 0, 2.7, 4.8, 'room']); up.push([x, 0, 2.7, 4.3, 'room']);
    rail.push([x, G + 0.02, -0.55, 2.7, 0.95, 0.3]);
  }
  for (let k = 0; k <= n; k++) for (const y of [3.3, G + 2.8]) imp.push([-len / 2 + k * p, y, 0.02, k % n ? 1.5 : 0.8, 0.24, 0.12]);
  g.add(at(arcadeSkin(len, G, low, vd, BRICK, { trim: STONE, pointed: false, ring }), 0, 0, -vd));
  g.add(at(arcadeSkin(len, U, up, vd, BRICK, { trim: STONE, pointed: false, ring }), 0, G, -vd));
  g.add(inst(unitBox(), rail, BRICK), inst(unitBox(), imp, STONE));
  g.add(box(len, 0.4, 0.4, STONE, 0, G - 0.2, 0.05), box(len, 0.55, 0.9, STONE, 0, G + U - 0.55, 0.25));
  return g;
}

// A pavilion w wide and h high on y = 0, its front at z = 0: three arched bays on each floor, and
// either (giant) four tall columns before them carrying an entablature and a pediment, with a
// window bay either side, or stone pilasters and a pediment over the whole.
function pavilion(w, h, giant) {
  const { G, U } = FR, g = new THREE.Group(), cells = [], sk = 1.2;
  for (const x of [-4.6, 0, 4.6]) cells.push([x, 0, 2.8, 4.8, 'room'], [x, G, 2.8, 4.3, 'room']);
  if (giant) for (const x of [-11.7, 11.7]) cells.push([x, 1.1, 2, 3.6, 'room'], [x, G + 0.9, 2, 3.4, 'room']);
  g.add(at(arcadeSkin(w, h, cells, sk, BRICK, { trim: STONE, pointed: false }), 0, 0, -sk));
  g.add(box(w, 0.4, 0.3, STONE, 0, G - 0.2, 0.02));
  for (const s of [-1, 1]) g.add(box(1.1, h, 0.3, STONE, s * (w / 2 - 0.55), 0, 0.15));
  if (giant) {
    const hc = h - 1.9, pw = 19.6;
    for (const x of [-6.9, -2.3, 2.3, 6.9]) g.add(at(column(0.72, hc, STONE), x, 0, 1.5));
    for (const s of [-1, 1]) g.add(box(1.5, hc, 0.4, STONE, s * 9.2, 0, 0.2));
    g.add(box(pw, 0.7, 2.6, STONE, 0, hc, 1.1), box(pw - 0.2, 0.7, 2.4, BRICK, 0, hc + 0.7, 1.1), box(pw + 0.8, 0.5, 3.0, STONE, 0, hc + 1.4, 1.2));
    g.add(at(pediment(pw + 0.8, 4.3, 2.8, BRICK, STONE), 0, h + 0.25, -0.2), at(oculus(1.0, { m: BRICK, trim: STONE, depth: 0.2 }), 0, h + 1.9, 2.48));
    for (const s of [-1, 1]) g.add(box(5.2, 0.5, 0.8, STONE, s * 12.6, h - 0.5, 0.2));
  } else {
    g.add(box(w + 0.6, 0.55, 0.9, STONE, 0, h - 0.55, 0.25), at(pediment(w + 0.6, 3.2, 1.8, BRICK, STONE), 0, h + 0.2, -1.0), at(oculus(0.8, { m: BRICK, trim: STONE, depth: 0.2 }), 0, h + 1.4, 0.68));
  }
  return g;
}

// A tower of the middle block, TW square and TH high on y = 0: a window on each floor of its
// front, a top stage clear of the roofs with a window in each face, a stone cornice, the
// eight-sided lantern and its small dome.
function tower() {
  const { TW, TH, G, T, CT, PL } = FR, g = new THREE.Group(), r = 3.5, top = CT - PL + 0.9;
  g.add(box(TW, TH, TW, BRICK));
  for (const y of [1.2, G + 1, T - PL + 0.9]) g.add(at(windowFrame(1.8, 3.4, STONE, { shape: 'round', frame: 0.24 }), 0, y, TW / 2 + 0.02));
  for (const a of FACES) {
    g.add(onFace(at(windowFrame(1.9, 3.0, STONE, { shape: 'round', frame: 0.26 }), 0, top, 0), a, TW / 2 + 0.02));
    for (const s of [-1, 1]) g.add(onFace(box(1.0, TH - top + 0.9, 0.22, STONE, s * (TW / 2 - 0.5), top - 0.9, 0.11), a, TW / 2));
    g.add(onFace(box(TW + 0.3, 0.4, 0.3, STONE, 0, top - 1.3, 0.1), a, TW / 2));
  }
  g.add(box(TW + 1.2, 0.6, TW + 1.2, STONE, 0, TH, 0), box(TW - 0.6, 1.0, TW - 0.6, BRICK, 0, TH + 0.6, 0), box(TW - 0.2, 0.2, TW - 0.2, STONE, 0, TH + 1.6, 0));
  const ly = TH + 1.8;
  g.add(at(drum(r, 4.2, BRICK, { sides: 8, trim: STONE, win: { w: 1.2, h: 2.8, y: 0.7, frame: 0.2 }, base: [0.15, 0.3], cornice: [0.6, 0.45] }), 0, ly, 0));
  g.add(at(domeShell(r, DOME, { seg: 32 }), 0, ly + 4.65, 0));
  g.add(cyl(0.3, 0.45, 0.5, STONE, 0, ly + 4.6 + r, 0, 10), cyl(0, 0.22, 1.6, STONE, 0, ly + 5.1 + r, 0, 8));
  return mergeByMaterial(g);
}

export function buildForestResearchInstitute() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, R, FZ, PL, G, T, vd, CW, CF, CB, CT, PW, PD, TW, TX, TZ, TH, EW, EP, ET, MW } = FR;
  g.add(f);
  const hx = W / 2, hz = D / 2, ex = hx - EW / 2, wl = (hx - EW - CW / 2 - MW) / 2, d = new THREE.Group(), h = T - PL;

  /* The plinth, and the brick ranges behind the cloisters: front and back, the two ends, and the
     five cross ranges that part the six courts. */
  d.add(box(W + 1.5, PL, D + 1.5, STONE), box(W - 2 * EW + 0.04, h, R - vd, BRICK, 0, PL, FZ - vd - (R - vd) / 2), box(W - 2 * vd, h, R - vd, BRICK, 0, PL, -(FZ - vd - (R - vd) / 2)));
  for (const x of [-80, -40, 0, 40, 80]) d.add(box(12, h, D - 2 * R + 0.04, BRICK, x, PL, 0));
  for (const s of [-1, 1]) {
    d.add(box(EW - vd, h, D - R - vd + 0.04, BRICK, s * (ex - vd / 2), PL, -(R - vd) / 2));
    // The cloisters: two stretches of each wing either side of its pedimented bay, and the end.
    const x0 = CW / 2 + wl / 2, xm = CW / 2 + wl + MW / 2, x1 = xm + MW / 2 + wl / 2;
    d.add(at(facade(wl), s * x0, PL, FZ), at(facade(wl), s * x1, PL, FZ));
    d.add(box(MW, h + 1, R - 1.2 + 1.4, BRICK, s * xm, PL, FZ + 1.4 - 1.2 - (R + 0.2) / 2), at(pavilion(MW, h + 1, false), s * xm, PL, FZ + 1.4));
    d.add(onFace(at(facade(D - R, !detail.low), 0, PL, 0), s * Math.PI / 2, hx, s * R / 2));
    // The end pavilion, a storey higher than the cloisters and forward of them.
    d.add(part('pavilion', box(EW, ET - PL, R + EP - 1.2, BRICK, s * ex, PL, FZ + EP - 1.2 - (R + EP - 1.2) / 2), box(EW + 1.5, PL, EP + 1, STONE, s * ex, 0, FZ + EP / 2)));
    d.add(at(pavilion(EW, ET - PL, true), s * ex, PL, FZ + EP));
    d.add(part('pavilion', box(EW + 0.8, 0.5, R + EP - 1, STONE, s * ex, ET - 0.5, FZ + EP - 1.3 - (R + EP - 1.2) / 2)));
  }
  d.add(onFace(at(facade(W - 2 * vd, !detail.low), 0, PL, 0), Math.PI, hz));

  /* The middle block: three storeys behind the portico, between the two towers. */
  const py = PL + 0.8, cd = CF - CB, cz = (CF + CB) / 2;
  d.add(box(CW, CT - PL, cd, BRICK, 0, PL, cz), box(CW + 1, 0.6, cd + 1, STONE, 0, CT - 0.6, cz), box(CW - 0.4, 1.1, cd - 0.4, BRICK, 0, CT, cz), box(CW, 0.2, cd, STONE, 0, CT + 1.1, cz));
  const door = classicalDoor(3, 6.2, { m: BRICK, trim: STONE, depth: 0.5, top: 'pediment' });
  d.add(box(PW + 1.2, py, PD + 0.6, STONE, 0, 0, CF + PD / 2), at(porch(PW, PD, 14.4, { m: BRICK, trim: STONE, cols: 6, r: 0.86, top: 'pediment', door }), 0, py, CF));
  for (const x of [-10.4, -5.2, 0, 5.2, 10.4]) {
    if (x) d.add(at(classicalDoor(2, 4.6, { m: BRICK, trim: STONE, depth: 0.35, top: 'cornice' }), x, py, CF + 0.02));
    d.add(at(classicalDoor(1.7, 3.4, { m: BRICK, trim: STONE, fill: 'glass', depth: 0.3, top: null }), x, py + 8.2, CF + 0.02));
  }
  f.add(at(steps(PW - 1, py, 10, STONE, 0.42), 0, 0, CF + PD + 0.3));
  for (const s of [-1, 1]) d.add(box(1.5, py + 0.5, 4.8, STONE, s * (PW / 2 - 0.2), 0, CF + PD + 2.4));
  for (const s of [-1, 1]) f.add(at(tower(), s * TX, PL, TZ));

  /* Dark windows where there are no cloisters: the court sides of every range, the sides of the
     middle block and of the end pavilions. */
  const wins = [], sills = [];
  const win = (x, y, z, ax, wh = 2.6) => { wins.push(ax ? [x, y, z, 0.1, wh, 1.4] : [x, y, z, 1.4, wh, 0.1]); sills.push(ax ? [x, y - 0.2, z, 0.3, 0.2, 1.8] : [x, y - 0.2, z, 1.8, 0.2, 0.3]); };
  for (const y of [PL + 1.6, PL + G + 1.4]) {
    for (let k = 0; k < 13; k++) {
      const z = -24.6 + k * 4.1;
      for (const x of [-80, -40, 0, 40, 80]) for (const s of [-1, 1]) if (x || z < 19) win(x + s * 6.03, y, z, 1);
      for (const s of [-1, 1]) win(s * (hx - EW - 0.03), y, z, 1);
    }
    for (const [x0, n] of [[-120, 8], [-74, 6], [-34, 6], [6, 6], [46, 6], [86, 8]]) for (let k = 0; k < n; k++) {
      const x = x0 + 3.5 + k * 4.2;
      win(x, y, -(hz - R - 0.03), 0);
      if (Math.abs(x) > CW / 2 + 1) win(x, y, hz - R - 0.03, 0);
    }
    for (const s of [-1, 1]) { for (const z of [31, 35.5, 40, 44.5]) win(s * (hx + 0.03), y, z, 1); win(s * (hx - EW - 0.03), y, FZ + 3, 1); }
  }
  for (const s of [-1, 1]) for (const z of [24, 29, 34, 39]) win(s * (CW / 2 + 0.03), T + 2, z, 1, 2.2);
  for (const x of [-18, -12, -6, 0, 6, 12, 18]) for (const y of [PL + 1.6, PL + G + 1.4, T + 2]) win(x, y, CB - 0.03, 0, y > T ? 2.2 : 2.6);
  d.add(inst(unitBox(), wins, M.recess), inst(unitBox(), sills, STONE));
  f.add(mergeByMaterial(d));

  /* The grey-green roofs: a ridge along each range, hipped at the ends and over the pavilions. */
  const roofs = new THREE.Group(), ry = T + 0.02, zr = FZ - R / 2;
  for (const s of [-1, 1]) {
    roofs.add(at(ridgeRoof(hx - EW - CW / 2 + 4, R + 2.6, 4.2, ROOF, 0), s * (hx - EW + CW / 2) / 2, ry, zr));
    roofs.add(at(gableRoof(MW + 1.4, R / 2 + 3, 3.3, ROOF), s * (CW / 2 + wl + MW / 2), T + 1.15, FZ + 1.6 - (R / 2 + 3) / 2));
    roofs.add(at(ridgeRoof(D - R + 3, EW + 2.4, 5, ROOF), s * ex, ry, -R / 2 - 0.2).rotateY(Math.PI / 2));
    roofs.add(at(ridgeRoof(EW + 1.6, R + EP + 0.6, 4.6, ROOF), s * ex, ET, FZ + EP - 1.3 - (R + EP - 1.2) / 2));
  }
  roofs.add(at(ridgeRoof(W - 2 * EW + 4, R + 2.6, 4.2, ROOF, 0), 0, ry, -zr));
  for (const x of [-80, -40, 0, 40, 80]) roofs.add(at(ridgeRoof(D - 2 * R + 6, 13.6, 3.4, ROOF, 0), x, ry, 0).rotateY(Math.PI / 2));
  roofs.add(at(ridgeRoof(CW - 1.5, cd - 1.5, 3.6, ROOF), 0, CT + 1.3, cz));
  f.add(mergeByMaterial(roofs));
  void TW; void TH; void G;

  addDetails(f, g);
  // The home view: the south front across the great lawn, a little to one side, the hills behind.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.09, 1.2], zoom: 0.5 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the lawns', pos: [18, 2.6, 185], target: [0.0, 16, 29], fov: 52 },
  { id: 'portico', name: 'Portico and domes', box: [-26, 0, 38, 26, 37, 62], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-187, 7.4, 193], target: [-15, 15, 87], fov: 38 },
  { id: 'court', name: 'Courtyards', box: [-151, 0, -44, 151, 37, 102], az: 30, el: 38, pad: 0.75 },
];
