import * as THREE from 'three';
import { M, mat, mesh, box, cyl, lathe, at, onFace, FACES, inst, unitBox, archWall, chhatri, finial } from '../helpers.js';
import { mergeByMaterial, jali, windowFrame, archSlab } from '../parts/components.js';
import { column, drum, domeShell, lantern } from '../parts/colonial.js';
import { addDetails } from '../details/secretariat-new-delhi.js';
import { detail } from '../detail.js';

// North Block and South Block, the Secretariat of New Delhi (Herbert Baker, 1912–27), after
// photographs from Vijay Chowk and the Great Court, the air views, and the accounts on Wikipedia
// ("Secretariat Building, New Delhi") and Google Arts & Culture ("New Delhi's Imperial Core": the
// two blocks stand on a plinth about 30 ft above the plain and together cover 1,200 ft by
// 1,300 ft). Two mirror-image blocks of four floors face each other across the Great Court on
// Raisina Hill: a red sandstone ground storey under three of cream Dholpur stone, ranges round
// inner courts, wings stepping out towards the avenue and ending in colonnaded balconies, a
// recessed great arch in the middle of each court front under a tall dome on a colonnaded drum
// with four chhatris, and a slender tower. The avenue climbs to the court from Vijay Chowk in a
// ramp between red retaining walls, and runs on west to the gates of Rashtrapati Bhavan.
// Heights are read off photographs (the cornice about 22 m above the court, the dome's lantern
// about 64 m); the blocks are drawn 300 m long. East, Vijay Chowk, is +z; North Block is +x.
// Everything on the hill stands in a group raised H. Shared with the detail file through SEC.
export const SEC = { H: 9, ZL: 150, XI: 62, RD: 24, XO: 172, ND: 22, WX: 36, WZ: 46, BASE: 7, TOP: 22, PX: 69, AV: 16 };
export const RED = M.red, CREAM = M.cream, BUFF = M.buff, ROOF = mat('#b3a78f', 0.95);

// Windows on a plain wall, instanced: spots are [x, y, z, turn], the middle of each sill on the
// wall's face; each is a dark opening w × h between jambs, on a sill and under a hood (bare
// openings on phones).
export function windows(spots, w, h, trim = CREAM) {
  const dark = [], frame = [];
  for (const [x, y, z, ry = 0] of spots) {
    const sx = Math.sin(ry), cz = Math.cos(ry);
    dark.push([x, y, z, w, h, 0.06, ry]);
    if (detail.low) continue;
    frame.push([x + sx * 0.08, y - 0.2, z + cz * 0.08, w + 0.5, 0.2, 0.3, ry], [x + sx * 0.14, y + h, z + cz * 0.14, w + 0.8, 0.22, 0.45, ry]);
    for (const e of [-1, 1]) frame.push([x + cz * e * (w / 2 + 0.11) + sx * 0.03, y, z - sx * e * (w / 2 + 0.11) + cz * 0.03, 0.22, h, 0.14, ry]);
  }
  const g = new THREE.Group().add(inst(unitBox(), dark, M.recess));
  if (frame.length) g.add(inst(unitBox(), frame, trim));
  return g;
}

// One mass of a block, w × d about (x, z): the red ground storey, a cream string course, the three
// cream floors with their parapet, and the cornice.
function mass(g, x, z, w, d, top = SEC.TOP) {
  const { BASE } = SEC;
  g.add(box(w + 0.5, BASE, d + 0.5, RED, x, 0, z), box(w + 0.9, 0.45, d + 0.9, CREAM, x, BASE, z), box(w, top + 1.2 - BASE, d, CREAM, x, BASE, z));
  g.add(box(w + 1.6, 0.35, d + 1.6, CREAM, x, top - 0.35, z), box(w + 2.8, 0.4, d + 2.8, BUFF, x, top, z), box(w - 1, 0.1, d - 1, ROOF, x, top + 1.2, z));
}

// A colonnaded balcony, w wide, facing +z from a wall at z = 0: the red storey carried forward,
// six columns between two piers over a pierced balustrade, an entablature, an attic and two chhatris.
function loggia(w) {
  const { BASE, TOP } = SEC, g = new THREE.Group(), d = 4.2, ch = TOP - BASE - 3.6, doors = [];
  g.add(box(w, BASE, d, RED, 0, 0, d / 2), box(w + 0.5, 0.5, d + 0.25, CREAM, 0, BASE, d / 2), box(w - 5, 1.1, 0.14, jali(RED), 0, BASE + 0.5, d - 0.5));
  for (const e of [-1, 1]) g.add(box(2.8, TOP - BASE - 0.5, d, CREAM, e * (w / 2 - 1.4), BASE + 0.5, d / 2), at(chhatri(2, 6, CREAM), e * (w / 2 - 2.6), TOP + 3.3, d / 2 - 0.4));
  for (let k = 0; k < 6; k++) { const x = -(w / 2 - 4.4) + (k * (w - 8.8)) / 5; g.add(at(column(0.64, ch, CREAM), x, BASE + 0.5, d - 1)); if (k < 5) doors.push([x + (w - 8.8) / 10, BASE + 0.6, 0.02, 0], [x + (w - 8.8) / 10, BASE + 6.6, 0.02, 0]); }
  g.add(box(w - 5.5, 2.6, 1.7, CREAM, 0, BASE + 0.5 + ch, d - 1), box(w, 0.5, d, CREAM, 0, TOP - 0.5, d / 2), box(w + 2.6, 0.4, d + 1.4, BUFF, 0, TOP, d / 2 + 0.7));
  g.add(box(w - 0.4, 2.6, d + 2, CREAM, 0, TOP + 0.4, d / 2 - 1), box(w, 0.3, d + 2.4, BUFF, 0, TOP + 3, d / 2 - 1));
  return new THREE.Group().add(mergeByMaterial(g), windows(doors, 1.5, 3.4));
}

// The great arch in the middle of a court front, facing +z from a wall at z = 0: a round arch
// 19 m high in a frame 3.5 m deep, dark within, between pairs of columns on red pedestals.
function portal(h) {
  const { BASE } = SEC, g = new THREE.Group(), w = 28, d = 3.5;
  g.add(at(archWall(w, h, d, 11, 19, false, CREAM), 0, 0, d / 2), at(archSlab(11, 19, false, M.recess, 0.05), 0, 0, 0.02));
  g.add(at(windowFrame(3.2, 6.5, CREAM, { shape: 'round', frame: 0.35 }), 0, 0.5, 0.1), box(11.4, 0.5, 0.4, CREAM, 0, 13.4, 0.25));
  for (const e of [-1, 1]) {
    g.add(box(8.6, BASE, 0.25, RED, e * 9.75, 0, d + 0.12), box(8.9, 0.45, 0.5, CREAM, e * 9.75, BASE, d + 0.2));
    for (const x of [7.4, 11.6]) g.add(box(2.2, BASE + 0.45, 2.2, RED, e * x, 0, d + 1.3), at(column(0.78, h - BASE - 3.2, CREAM), e * x, BASE + 0.45, d + 1.3));
    g.add(box(7.4, 2.4, 2.6, CREAM, e * 9.5, h - 2.75, d + 1.2), box(8, 0.4, 3.2, BUFF, e * 9.5, h - 0.35, d + 1.3));
  }
  g.add(box(10.6, 0.06, d + 1.5, BUFF, 0, 0, (d + 1.5) / 2));
  return mergeByMaterial(g);
}

// A dome of the Secretariat, on y = 0 at the roof: a square base with a chhatri at each corner,
// the drum in a ring of paired columns with a window between each pair, an attic with a red band,
// the cream dome and its lantern. About 33 m to the lantern's finial as built here; block()
// sets it a little larger.
function dome() {
  const g = new THREE.Group();
  g.add(box(27, 4, 27, CREAM), box(28.6, 0.45, 28.6, BUFF, 0, 4, 0), cyl(11.6, 11.6, 1, CREAM, 0, 4.45, 0, 48));
  for (const x of [-10.6, 10.6]) for (const z of [-10.6, 10.6]) g.add(at(chhatri(2.5, 7.4, CREAM), x, 4.45, z));
  g.add(at(drum(8.7, 10, CREAM, { windows: 16, win: { w: 1.5, h: 4.6, y: 1.15, frame: 0.2, phase: 0.5 }, columns: { n: 16, R: 10.3, r: 0.4, h: 7.2, pair: 0.15 } }), 0, 5.45, 0));
  g.add(cyl(11, 11, 1.1, CREAM, 0, 12.65, 0, 48), cyl(11.7, 11.7, 0.35, BUFF, 0, 13.75, 0, 48));
  g.add(cyl(9.05, 9.05, 0.6, RED, 0, 14.6, 0, 48), cyl(9.3, 9.3, 0.35, BUFF, 0, 15.45, 0, 48));
  // The shell, and the lantern on it: a ring of small piers under a cap and a gilt finial.
  const shell = domeShell(8.7, CREAM, { profile: 'stilted' });
  g.add(at(shell, 0, 15.8, 0), at(lantern(1.5, 2.4, CREAM, { piers: true, finial: 2.4 }), 0, 15.8 + shell.userData.top - 0.3, 0));
  return g;
}

// The tower: a plain cream shaft 7.6 m square with string courses, a belfry with an arch in each
// face, and a small dome on an eight-sided drum. About 53 m from the court.
function tower() {
  const g = new THREE.Group(), slits = [];
  g.add(box(7.6, 38, 7.6, CREAM), box(9, 0.5, 9, BUFF, 0, 38, 0), box(6.8, 6.5, 6.8, CREAM, 0, 38.5, 0), box(8, 0.45, 8, BUFF, 0, 45, 0));
  for (const y of [24.5, 31]) g.add(box(8, 0.4, 8, CREAM, 0, y, 0));
  for (const a of FACES) {
    g.add(onFace(at(windowFrame(2.6, 4.8, CREAM, { shape: 'round', frame: 0.3 }), 0, 39.4, 0), a, 3.42));
    for (const y of [26, 32.4]) slits.push([Math.sin(a) * 3.8, y, Math.cos(a) * 3.8, a]);
  }
  const drum = cyl(3.1, 3.3, 2, CREAM, 0, 45.45, 0, 8);
  drum.rotation.y = Math.PI / 8;
  g.add(drum, cyl(3.5, 3.5, 0.3, BUFF, 0, 47.45, 0, 24), at(lathe([[3.1, 0], [3.0, 0.8], [2.4, 2.0], [1.3, 2.9], [0.3, 3.3], [0, 3.35]], CREAM, 28), 0, 47.75, 0), at(finial(2.6, M.gild), 0, 51, 0));
  return new THREE.Group().add(mergeByMaterial(g), windows(slits, 0.9, 3.4));
}

// One block, on the side s of the avenue (+1 North Block, -1 South Block), standing on the court.
function block(s) {
  const g = new THREE.Group(), { ZL, XI, RD, XO, ND, WX, WZ, BASE, TOP, PX } = SEC, IN = -s * Math.PI / 2, OUT = s * Math.PI / 2;
  const m = (x0, x1, z0, z1, top) => mass(g, (s * (x0 + x1)) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, top);
  // The court range and the outer range, the three cross ranges between them, the two wings
  // towards the avenue and the taller middle pavilion under the dome.
  m(XI, XI + RD, -ZL, ZL); m(XO - ND, XO, -ZL, ZL);
  for (const z of [-ZL + 11, 0, ZL - 11]) m(XI + RD - 0.5, XO - ND + 0.5, z - 11, z + 11);
  for (const e of [-1, 1]) m(WX, XI + 0.5, e * (ZL - WZ / 2) - WZ / 2, e * (ZL - WZ / 2) + WZ / 2);
  m(PX - 17, PX + 17, -17, 17, TOP + 3);
  // Rows of windows: four floors on every outward face, and on the long sides of the inner courts.
  const rows = [], row = (a, fx, fz, len) => { for (let k = 0, n = Math.round(len / 4.3); k < n; k++) { const l = -len / 2 + (k + 0.5) * (len / n); rows.push([s * fx + Math.cos(a) * l, fz - Math.sin(a) * l, a]); } };
  for (const e of [-1, 1]) {
    row(IN, XI, e * (17 + (ZL - WZ - 17) / 2), ZL - WZ - 17 - 2);
    row(e > 0 ? Math.PI : 0, (WX + XI) / 2, e * (ZL - WZ), XI - WX - 2);
    row(e > 0 ? 0 : Math.PI, (XI + XO - ND) / 2, e * ZL, XO - ND - XI - 2);
    if (!detail.low) {
      row(OUT, XI + RD, e * (11 + (ZL - 33) / 2), ZL - 35); row(IN, XO - ND, e * (11 + (ZL - 33) / 2), ZL - 35);
      row(e > 0 ? 0 : Math.PI, (XI + RD + XO - ND) / 2, e * 11, XO - ND - XI - RD - 4); row(e > 0 ? Math.PI : 0, (XI + RD + XO - ND) / 2, e * (ZL - 22), XO - ND - XI - RD - 4);
    }
  }
  row(OUT, XO, 0, 2 * ZL - 4);
  const lvl = (y, d) => rows.map(([x, z, a]) => [x + Math.sin(a) * d, y, z + Math.cos(a) * d, a]);
  g.add(windows(lvl(2, 0.25), 1.5, 3, RED), windows([...lvl(8.8, 0), ...lvl(13.7, 0)], 1.6, 3.2), windows(lvl(18.4, 0), 1.5, 2.1));
  // Colonnaded balconies: on the end of each wing towards the avenue, and at both ends of the
  // east and west fronts.
  for (const e of [-1, 1]) {
    g.add(onFace(loggia(30), IN, -WX, s * e * (ZL - WZ / 2)));
    for (const x of [(WX + XI) / 2, XO - ND / 2]) g.add(at(loggia(20), s * x, 0, e * ZL).rotateY(e > 0 ? 0 : Math.PI));
  }
  // The great arch, the dome over the middle pavilion, and the tower beside the east wing.
  const mid = new THREE.Group();
  const dm = at(dome(), s * PX, TOP + 4.2, 0);
  dm.scale.setScalar(1.18);
  mid.add(onFace(portal(TOP + 3), IN, -(PX - 17)), dm);
  g.add(mid, at(tower(), s * (XI + 9), 0, ZL - WZ - 14));
  return g;
}

export function buildSecretariatNewDelhi() {
  const g = new THREE.Group(), f = new THREE.Group(), t = new THREE.Group(), { H, ZL, XI, XO, AV } = SEC;
  g.add(f); f.add(t);
  t.position.y = H;
  const walls = new THREE.Group(), EX = XO + 12, Z0 = -ZL - 12, Z1 = ZL + 12, ZR = ZL - 34, WALL = M.redLight;
  /* Raisina Hill under the blocks: a plinth 9 m above the plain behind red retaining walls, cut
     in the middle of its east side by the avenue's ramp. */
  const slab = (x0, x1, z0, z1) => walls.add(box(x1 - x0, H - 0.1, z1 - z0, WALL, (x0 + x1) / 2, 0, (z0 + z1) / 2), box(x1 - x0, 0.1, z1 - z0, M.path, (x0 + x1) / 2, H - 0.1, (z0 + z1) / 2));
  slab(AV, EX, Z0, Z1); slab(-EX, -AV, Z0, Z1); slab(-AV, AV, Z0, ZR);
  // The ramp: a wedge from the court down to Vijay Chowk, the road on it between kerbs.
  const RL = 150, sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(RL, 0), new THREE.Vector2(0, H - 0.05)]);
  walls.add(mesh(new THREE.ExtrudeGeometry(sh, { depth: 2 * AV, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(AV, 0, ZR), WALL));
  const road = box(2 * AV - 6, 0.12, Math.hypot(RL, H), M.asphalt, 0, 0, 0);
  road.rotation.x = Math.atan(H / RL); road.position.set(0, H / 2 + 0.02, ZR + RL / 2);
  walls.add(road);
  f.add(mergeByMaterial(walls));
  t.add(block(1), block(-1));

  addDetails(f, g);
  // The home view: from over Vijay Chowk, looking up the ramp between the two blocks.
  return { views: VIEWS, group: g, focus: f, view: [0.2, 0.17, 1.2], zoom: 0.46 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'north', name: 'North Block', box: [40, 0, -70, 184, 72, 70], az: -30, el: 12 },
  { id: 'dome', name: 'Dome and chhatris', box: [50, 36, -20, 88, 74, 20], az: -35, el: 10 },
  { id: 'axis', name: 'Up Raisina Hill', pos: [0, 6, 330], target: [0, 30, 0], fov: 46 },
  { id: 'site', name: 'The two blocks', box: [-184, 0, -162, 184, 72, 266], az: 20, el: 34, pad: 0.8 },
];
