import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, surface, box, cyl, at, inst, unitBox, unitCyl } from '../helpers.js';
import { mergeByMaterial, columnTrim } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { classicalDoor, porch, drum, domeShell, lantern } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/iit-roorkee.js';
import { detail } from '../detail.js';

// The James Thomason Building, the main building of Thomason College, Roorkee (now IIT Roorkee),
// built about 1852–56 to the design of Lieutenant Price of the 1st Fusiliers, then on the Ganges
// Canal works. Modelled from photographs of its front across the main lawn; no measured drawings
// were found, so the sizes are estimates taken from the columns and bays in them.
// A long, white, symmetrical Renaissance front of plastered brick, about 156 m: in the middle a
// two-storey block behind a portico of six tall columns under a pediment, at the head of a broad
// flight of steps, and over it a dome on a round drum ringed by pilasters and windows ("the
// Dome"). Low wings run out each side behind colonnaded verandahs, to end pavilions that stand
// forward under their own four-columned porticoes and head the ranges running back from them.
// The front faces +z, the wings' colonnade at z = FZ; heights are from the ground, the plinth PL
// high. Shared with the detail file through IR.
export const IR = { W: 156, FZ: 8, PL: 1.4, WD: 16, WH: 8.6, vd: 3.2, CW: 34, CF: 12, CB: -20, CH: 14, PW: 22, PD: 7, EW: 21, EP: 6, EH: 10.8, ED: 40, DZ: -3 };
export const WHITE = surface(mat('#f0e9d8', 0.85), 'carved'), TRIM = mat('#fbf8f0', 0.78), ROOF = mat('#a9a497', 0.9);

// A stretch of colonnaded verandah len long on y = 0, its columns at z = 0 and the wall vd behind:
// round columns under an entablature, and in the wall a tall shuttered door behind each bay.
function colonnade(len) {
  const { WH, PL, vd } = IR, g = new THREE.Group(), h = WH - PL, n = Math.round(len / 3.4), p = len / n, hc = h - 1.5, cols = [];
  for (let k = 0; k <= n; k++) cols.push([-len / 2 + 0.5 + k * ((len - 1) / n), 0.25, -0.5, 0.78, hc - 0.25, 0.78]);
  g.add(inst(unitCyl(16), cols, TRIM), columnTrim(cols, TRIM));
  g.add(box(len, 0.25, vd + 0.3, TRIM, 0, 0, -vd / 2 + 0.15), box(len, 0.6, 1.0, TRIM, 0, hc, -0.5), box(len, 0.5, 0.9, WHITE, 0, hc + 0.6, -0.5), box(len + 0.3, 0.4, vd + 0.9, TRIM, 0, hc + 1.1, -vd / 2 + 0.45));
  g.add(at(arcadeSkin(len, hc, cellRow(n, p, 0.3, 1.6, 4.4).map((c) => [...c, 'shutters']), 0.4, WHITE, { trim: TRIM, pointed: false }), 0, 0, -vd - 0.4));
  return g;
}

// The Dome, on y = 0: a square base, the round drum with pilasters and round-headed windows, a
// cornice, the white dome and its lantern.
function dome() {
  const g = new THREE.Group(), r = 6.5;
  g.add(box(16.5, 1.6, 16.5, WHITE), box(17.1, 0.35, 17.1, TRIM, 0, 1.6, 0));
  g.add(at(drum(r, 4.6, WHITE, { trim: TRIM, windows: 12, win: { w: 1.3, h: 2.7, y: 1.05, frame: 0.2 }, pilasters: { y: 0.4, h: 4.2 }, base: [0.25, 0.4], cornice: [0.7, 0.55] }), 0, 1.95, 0));
  g.add(cyl(r - 0.1, r - 0.1, 0.7, WHITE, 0, 7.1, 0, 48));
  const shell = domeShell(r - 0.2, TRIM), ly = 7.8 + shell.userData.top;
  g.add(at(shell, 0, 7.8, 0), at(lantern(0.85, 1.5, WHITE, { trim: TRIM }), 0, ly - 0.1, 0), cyl(0.05, 0.07, 5, M.steel, 0, ly + 3.4, 0, 6));
  return mergeByMaterial(g);
}

// Two storeys of windows along a wall len long and h high (a skin `d` deep), leaving out `skip`.
function windows(len, h, d, skip = []) {
  const n = Math.max(1, Math.round(len / 4.2)), p = len / n;
  const cells = [...cellRow(n, p, 1.0, 1.7, 3.8, skip), ...cellRow(n, p, h * 0.5 + 1.0, 1.7, 3.4, skip)].map((c) => [...c, 'shutters']);
  return arcadeSkin(len, h, cells, d, WHITE, { trim: TRIM, pointed: false, ring: !detail.low });
}

// An end pavilion on y = 0, its front at z = 0: a wall of tall windows behind a portico of four
// columns under a pediment, with its cornice and parapet.
function pavilion() {
  const { EW, EH, PL } = IR, g = new THREE.Group(), h = EH - PL, ph = h - 1.5;
  const door = classicalDoor(2, 4.6, { m: WHITE, trim: TRIM, depth: 0.4, top: 'cornice' });
  g.add(at(porch(13, 4.6, ph, { m: WHITE, trim: TRIM, cols: 4, r: 0.52, top: 'pediment', door, side: false }), 0, 0, 0));
  for (const s of [-1, 1]) {
    g.add(at(classicalDoor(1.7, 4.2, { m: WHITE, trim: TRIM, fill: 'glass', depth: 0.3, top: 'pediment' }), s * 8.3, 1.0, 0.02));
    g.add(at(classicalDoor(1.5, 3.6, { m: WHITE, trim: TRIM, fill: 'glass', depth: 0.3, top: null }), s * 3.6, 1.0, 0.02));
    g.add(box(1.1, h, 0.3, TRIM, s * (EW / 2 - 0.55), 0, 0.15));
  }
  g.add(box(4, 0.5, 0.8, TRIM, -8.5, h - 0.5, 0.2), box(4, 0.5, 0.8, TRIM, 8.5, h - 0.5, 0.2));
  return g;
}

export function buildIitRoorkee() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, FZ, PL, WD, WH, vd, CW, CF, CB, CH, PW, PD, EW, EP, EH, ED, DZ } = IR;
  g.add(f);
  const ex = W / 2 - EW / 2, ez0 = FZ + EP - ED, wl = ex - EW / 2 - CW / 2, wx = (ex - EW / 2 + CW / 2) / 2, d = new THREE.Group(), sk = 0.5;

  /* The wings: a plinth, the rooms behind the verandah, the colonnade, a flat roof and a parapet. */
  for (const s of [-1, 1]) {
    d.add(box(wl + 2, PL, WD + 1, WHITE, s * wx, 0, 0), box(wl + 2, WH - PL, WD - vd - 0.8, WHITE, s * wx, PL, -(vd + 0.8) / 2));
    d.add(at(colonnade(wl), s * wx, PL, FZ));
    d.add(box(wl + 2, 0.3, WD - 0.4, ROOF, s * wx, WH - 0.1, 0), box(wl, 0.9, 0.4, WHITE, s * wx, WH, FZ - 0.4), box(wl, 0.2, 0.6, TRIM, s * wx, WH + 0.9, FZ - 0.4));
    d.add(box(wl, 0.5, 0.5, TRIM, s * wx, WH - 0.5, -WD / 2 - 0.02), box(wl, 0.9, 0.4, WHITE, s * wx, WH, -WD / 2 + 0.3));
  }
  // Windows along the back of the wings.
  const wins = [], frames = [];
  for (const s of [-1, 1]) for (let k = 0; k < 10; k++) { const x = s * (CW / 2 + 2.4 + k * 4.2); wins.push([x, PL + 1.2, -WD / 2 - 0.02, 1.4, 4, 0.1]); frames.push([x, PL + 1.0, -WD / 2 - 0.02, 1.8, 4.5, 0.06]); }

  /* The middle block: two storeys of shuttered windows on a plinth, a cornice level with the
     portico's, a parapet and a flat roof. */
  const cd = CF - CB, cz = (CF + CB) / 2, ch = CH - PL - 1.6;
  d.add(box(CW + 1, PL, cd + 1, WHITE, 0, 0, cz), box(CW - 2 * sk, CH - PL, cd - 2 * sk, WHITE, 0, PL, cz));
  d.add(at(windows(CW, ch, sk, [[-PW / 2 - 0.5, PW / 2 + 0.5]]), 0, PL, CF - sk), at(windows(CW, ch, sk), 0, PL, CB + sk).rotateY(Math.PI));
  for (const s of [-1, 1]) d.add(at(windows(cd - 2 * sk, ch, sk), s * (CW / 2 - sk), PL, cz).rotateY(s * Math.PI / 2));
  d.add(box(CW + 0.3, 0.6, cd + 0.3, TRIM, 0, CH - 1.6, cz), box(CW, 0.5, cd, WHITE, 0, CH - 1.0, cz), box(CW + 1.2, 0.5, cd + 1.2, TRIM, 0, CH - 0.5, cz));
  d.add(box(CW - 0.2, 1.2, cd - 0.2, WHITE, 0, CH, cz), box(CW + 0.2, 0.22, cd + 0.2, TRIM, 0, CH + 1.2, cz), box(CW - 1.4, 0.3, cd - 1.4, ROOF, 0, CH + 1.25, cz));
  for (const s of [-1, 1]) for (const z of [CF, CB]) d.add(box(1.2, CH - PL - 1.6, 1.2, TRIM, s * (CW / 2 - 0.5), PL, z - Math.sign(z) * 0.5));
  // The portico on its podium: six columns, the entablature and the pediment; three doors behind.
  const py = PL + 0.6, door = classicalDoor(2.6, 5.4, { m: WHITE, trim: TRIM, depth: 0.45, top: 'pediment' });
  d.add(part('portico', box(PW + 1, py, PD + 0.6, WHITE, 0, 0, CF + PD / 2), at(porch(PW, PD, 10.4, { m: WHITE, trim: TRIM, cols: 6, r: 0.74, top: 'pediment', door }), 0, py, CF)));
  for (const x of [-6.6, 6.6]) d.add(at(classicalDoor(2, 4.6, { m: WHITE, trim: TRIM, depth: 0.35, top: 'cornice' }), x, py, CF + 0.02), at(classicalDoor(1.6, 3, { m: WHITE, trim: TRIM, fill: 'glass', depth: 0.3, top: null }), x, py + 6.4, CF + 0.02));
  d.add(at(classicalDoor(1.8, 3, { m: WHITE, trim: TRIM, fill: 'glass', depth: 0.3, top: null }), 0, py + 7.2, CF + 0.02));
  f.add(at(steps(PW - 1.5, py, 11, TRIM, 0.42), 0, 0, CF + PD + 0.3));
  for (const s of [-1, 1]) d.add(part('portico', box(1.6, py + 0.5, 5.4, WHITE, s * (PW / 2 + 0.05), 0, CF + PD + 2.7), box(1.9, 0.25, 5.7, TRIM, s * (PW / 2 + 0.05), py + 0.5, CF + PD + 2.7)));

  /* The end pavilions and the ranges behind them. */
  for (const s of [-1, 1]) {
    const ez = ez0 + ED / 2;
    d.add(box(EW + 1, PL, ED + 1, WHITE, s * ex, 0, ez), box(EW, EH - PL, ED - 0.04, WHITE, s * ex, PL, ez - 0.02));
    d.add(at(pavilion(), s * ex, PL, FZ + EP));
    d.add(box(EW + 0.9, 0.5, ED + 0.9, TRIM, s * ex, EH - 0.5, ez), box(EW - 0.2, 1.0, ED - 0.2, WHITE, s * ex, EH, ez), box(EW + 0.2, 0.2, ED + 0.2, TRIM, s * ex, EH + 1.0, ez), box(EW - 1.4, 0.3, ED - 1.4, ROOF, s * ex, EH + 1.02, ez));
    for (let k = 0; k < 9; k++) {
      const z = FZ + EP - 3 - k * 4.2;
      for (const o of [-1, 1]) if (o === s || z < -WD / 2 - 2) { wins.push([s * ex + o * (EW / 2 + 0.02), PL + 1.2, z, 0.1, 4.6, 1.5]); frames.push([s * ex + o * (EW / 2 + 0.02), PL + 1.0, z, 0.06, 5.1, 1.9]); }
    }
    for (const x of [-6, 0, 6]) { wins.push([s * ex + x, PL + 1.2, ez0 - 0.02, 1.5, 4.6, 0.1]); frames.push([s * ex + x, PL + 1.0, ez0 - 0.02, 1.9, 5.1, 0.06]); }
  }
  d.add(inst(unitBox(), wins, M.recess), inst(unitBox(), frames, TRIM));
  f.add(mergeByMaterial(d), at(dome(), 0, CH + 1.2, DZ));

  addDetails(f, g);
  // The home view: the front across the main lawn, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.1, 1.2], zoom: 0.6 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the lawn', pos: [18, 2.7, 104], target: [0.5, 16, -0.5], fov: 52 },
  { id: 'portico', name: 'Portico and dome', box: [-14, 0, -12, 14, 38, 26], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-97, 7.6, 72], target: [-7.4, 15, 20], fov: 38 },
  { id: 'wing', name: 'Arcaded wing', box: [-60, 0, 0, -15, 14, 8], az: -30, el: 10 },
];
