import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, photo, surface, mesh, box, cyl, at, onFace, FACES, inst, unitBox, planPrism, archWall } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { pediment } from '../parts/colonial.js';
import { steps } from '../parts/doorways.js';
import { arrowBastion, batteredGeo } from '../parts/forts.js';
import { addDetails } from '../details/fort-st-george.js';
import { detail } from '../detail.js';

// Fort St. George, Chennai, from plans of the fort as rebuilt in 1756–83 and photographs
// (Wikipedia, "Fort St. George, India" and "St. Mary's Church, Chennai"; the ASI's list of its
// protected buildings). The East India Company's first fort, finished on St George's Day 1644,
// grew into a half-octagon of low, thick, sloping ramparts 6 m high with arrowhead bastions at
// the angles, ravelins and a wet ditch on the three landward sides, and a straight front on the
// sea, where the Sea Gate opens under the flagstaff: a mast 46 m (150 ft) high, once teak, that
// flies the national flag. Inside: the Secretariat and Legislative Assembly, a long white
// three-storeyed building whose middle stands behind a row of polished black stone columns
// (survivors of the colonnade of 1732; twenty are modelled); south of it St Mary's (1678–80), 24 m by 15 m under a
// bomb-proof rounded roof, with its west tower and fluted spire; north of it the Exchange (1795,
// the Fort Museum); Clive's House, the long King's Barracks, the parade ground, and the ten-storey
// office block (Namakkal Kavignar Maligai) behind the Secretariat.
// The sea is to the east, which is +z here; north is +x. The sea front is about 500 m long.
export const WALL = photo(mat('#7f786b', 0.95), 'blocks'), WALL_DARK = photo(mat('#69635a', 0.95), 'blocks');
export const LIME = photo(mat('#f1ede3', 0.85), 'plaster'), TRIM = mat('#dcd6c8', 0.85), GREY = mat('#9c9a94', 0.9);
export const BLACK = mat('#17171a', 0.22, 0.15), TILE = surface(mat('#a2573f', 0.85), 'tiles'), LEAD = mat('#5d6064', 0.75, 0.1);
export const H = 6, THICK = 12;
// The angles of the rampart, from the south-east round by the west to the north-east; the last
// side is the sea front.
export const PTS = [[-250, 120], [-262, -40], [-170, -170], [0, -215], [170, -170], [262, -40], [250, 120]];
// The gates: San Thome (south), St George's and Wallajah (west), the North Gate and the Sea Gate.
export const GATES = [{ i: 0, t: 0.5 }, { i: 2, t: 0.5 }, { i: 3, t: 0.5 }, { i: 5, t: 0.5 }, { i: 6, t: 0.5 }];
export const bastionPlan = (i) => arrowBastion(PTS, i, { flank: 18, shoulder: 13, point: 36 });
// Where a gate stands and which way it faces (outward).
export function gatePose({ i, t }) {
  const [x0, z0] = PTS[i], [x1, z1] = PTS[(i + 1) % PTS.length], ry = Math.atan2(-(z1 - z0), x1 - x0);
  const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
  return { x, z, rot: ry + ((Math.sin(ry) * x + Math.cos(ry) * (z + 40)) > 0 ? 0 : Math.PI) };
}
// Where the buildings stand: [x, z] of each one's centre.
export const SITE = { sec: [0, 28], church: [-128, 40], museum: [118, 52], flag: [26, 120], cupola: [64, 86] };

// A row of plain columns, instanced: each [x, y, z, r, h] a base, a tapering shaft and a capital.
const SHAFT = new THREE.CylinderGeometry(0.43, 0.5, 1, 16).translate(0, 0.5, 0);
export function columns(list, shaftM, capM) {
  const g = new THREE.Group(), shafts = [], blocks = [], rings = [];
  for (const [x, y, z, r, h] of list) {
    blocks.push([x, y, z, 2.7 * r, 0.5 * r, 2.7 * r], [x, y + h - 0.5 * r, z, 2.9 * r, 0.5 * r, 2.9 * r]);
    rings.push([x, y + 0.5 * r, z, 2.4 * r, 0.4 * r, 2.4 * r], [x, y + h - 1.0 * r, z, 2.5 * r, 0.5 * r, 2.5 * r]);
    shafts.push([x, y + 0.9 * r, z, 2 * r, h - 1.9 * r, 2 * r]);
  }
  g.add(inst(SHAFT, shafts, shaftM), inst(unitBox(), blocks, capM), inst(new THREE.CylinderGeometry(0.5, 0.5, 1, 16).translate(0, 0.5, 0), rings, capM));
  return g;
}

// A hipped roof over a w × d rectangle, h to its ridge along the longer side, on a thin eaves slab.
export function hipped(w, d, h, m) {
  const long = w >= d, W = (long ? w : d) / 2, D = (long ? d : w) / 2, r = W - D;
  const a = [-W, 0, -D], b = [W, 0, -D], c = [W, 0, D], e = [-W, 0, D], p = [-r, h, 0], q = [r, h, 0], geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([e, c, q, e, q, p, b, a, p, b, p, q, c, b, q, a, e, p].flat(), 3));
  geo.computeVertexNormals();
  if (!long) geo.rotateY(Math.PI / 2);
  const g = new THREE.Group();
  g.add(mesh(geo, m), box(w, 0.16, d, m, 0, -0.16, 0));
  return g;
}

// A colonial block w × d of `floors` storeys, facing +z: an arcade on the ground floor (if
// `arcade`) and shuttered or plain windows above, bands between the storeys, a cornice, and a
// flat roof behind a parapet or a tiled hipped one (roof: 'hip'). The front is cut into real
// openings; so are the other faces of the chief buildings (skins: 4) on desktops.
export function block(w, d, floors, { m = LIME, fl = 4.6, arcade = true, roof = 'flat', pitch = 3.8, fill = 'room', skins = 1 } = {}) {
  const g = new THREE.Group(), h = floors * fl, sk = 0.5;
  const cells = (len) => {
    const n = Math.max(1, Math.round(len / pitch)), p = len / n, out = [];
    for (let k = 0; k < n; k++) for (let j = 0; j < floors; j++) {
      const open = j === 0 && arcade;
      out.push([-len / 2 + (k + 0.5) * p, j * fl + (open ? 0.5 : 1.1), open ? p - 1.3 : 1.4, open ? fl - 1.2 : fl - 2.0, open ? 'room' : fill]);
    }
    return out;
  };
  g.add(box(w - 2 * sk, h, d - 2 * sk, m));
  FACES.forEach((a, k) => {
    const len = k % 2 ? d - 2 * sk : w, dist = (k % 2 ? w : d) / 2 - sk;
    if (k < skins && !(detail.low && k)) { g.add(onFace(arcadeSkin(len, h, cells(len), sk, m, { trim: TRIM, pointed: false, ring: !detail.low && k === 0 }), a, dist)); return; }
    // The faces seen least: a plain wall with dark windows.
    const p = new THREE.Group();
    p.add(box(len, h, sk, m, 0, 0, sk / 2));
    for (const [cx, sill, cw, ch] of cells(len)) p.add(box(cw, ch, 0.06, M.recess, cx, sill, sk + 0.01));
    g.add(onFace(p, a, dist));
  });
  for (let j = 1; j < floors; j++) g.add(box(w + 0.3, 0.28, d + 0.3, TRIM, 0, j * fl - 0.14, 0));
  g.add(box(w + 0.7, 0.4, d + 0.7, TRIM, 0, h, 0));
  if (roof === 'hip') g.add(at(hipped(w + 1.6, d + 1.6, Math.min(w, d) * 0.22, TILE), 0, h + 0.56, 0));
  else g.add(box(w, 0.8, d, m, 0, h + 0.4, 0), box(w + 0.2, 0.14, d + 0.2, TRIM, 0, h + 1.2, 0));
  return mergeByMaterial(g);
}

// The Secretariat and Assembly: 150 m long and three storeys high, its middle a storey higher
// under a pediment, standing behind twenty black columns two storeys tall on a low terrace.
function secretariat() {
  const g = new THREE.Group(), W = 150, D = 28, fl = 4.8, hh = 3 * fl, CW = 66, CD = 6.5, cols = [];
  for (const s of [-1, 1]) g.add(at(block(42, D, 3, { fl, fill: 'shutters', skins: 4 }), s * 54, 0, 0));
  g.add(at(block(CW, D + 4, 3, { fl, arcade: false, fill: 'shutters' }), 0, 0, 0), box(CW - 8, fl, D - 2, LIME, 0, hh + 1.2, 0), box(CW - 7.4, 0.4, D - 1.4, TRIM, 0, hh + fl + 1.2, 0));
  g.add(at(pediment(34, 4.2, 1.4, LIME, TRIM), 0, hh + fl + 1.6 + 0.5, D / 2 - 1 - 1.4), box(34, 0.5, 6, LIME, 0, hh + fl + 1.6, D / 2 - 4));
  for (let k = -4; k <= 4; k++) g.add(box(1.5, 2.6, 0.08, M.recess, k * 6.2, hh + 2.2, D / 2 - 1 + 0.02));
  // The terrace, the columns, their entablature and the parapet over it.
  const z0 = D / 2 + 2, y0 = 0.7, ch = 2 * fl - 0.9;
  g.add(box(CW, y0, CD, GREY, 0, 0, z0 + CD / 2), at(steps(40, y0, 4, GREY, 0.36), 0, 0, z0 + CD));
  for (let k = 0; k < 20; k++) cols.push([-CW / 2 + 1.6 + (k * (CW - 3.2)) / 19, y0, z0 + CD - 1.1, 0.46, ch]);
  g.add(columns(cols, BLACK, TRIM));
  g.add(box(CW, 0.9, CD, LIME, 0, y0 + ch, z0 + CD / 2 - 0.4), box(CW + 0.8, 0.35, CD + 0.5, TRIM, 0, y0 + ch + 0.9, z0 + CD / 2 - 0.3), box(CW, 0.9, 0.3, LIME, 0, y0 + ch + 1.25, z0 + CD - 0.6));
  return g;
}

// St Mary's: a nave and two aisles under one rounded bomb-proof roof, a chancel to the east, and
// the west tower of 1701 with the fluted spire of 1710. Its east end faces +z.
function church() {
  const g = new THREE.Group(), w = 15, l = 24, h = 7.5, roof = new THREE.Shape(), cells = [];
  g.add(box(w - 1, h, l - 1, LIME));
  for (let k = 0; k < 5; k++) cells.push([-9.6 + k * 4.8, 1.6, 1.5, 4.0, 'shutters']);
  for (const s of [-1, 1]) g.add(at(arcadeSkin(l, h, cells, 0.5, LIME, { trim: TRIM, pointed: false }), s * (w / 2 - 0.5), 0, 0).rotateY(s * Math.PI / 2));
  g.add(at(arcadeSkin(w, h, [[-4.6, 1.6, 1.4, 3.8, 'shutters'], [4.6, 1.6, 1.4, 3.8, 'shutters']], 0.5, LIME, { trim: TRIM, pointed: false }), 0, 0, l / 2 - 0.5));
  g.add(box(w, h, 0.5, LIME, 0, 0, -l / 2 + 0.25), box(w + 0.5, 0.35, l + 0.5, TRIM, 0, h, 0), box(w + 0.1, 0.9, l + 0.1, LIME, 0, h + 0.35, 0));
  roof.moveTo(-w / 2 + 0.4, 0);
  for (let k = 0; k <= 12; k++) roof.lineTo(-Math.cos((k / 12) * Math.PI) * (w / 2 - 0.4), Math.sin((k / 12) * Math.PI) * 2.6);
  g.add(mesh(new THREE.ExtrudeGeometry(roof, { depth: l - 0.8, bevelEnabled: false }), GREY, 0, h + 1.25, -l / 2 + 0.4));
  // The chancel, with its east window.
  g.add(box(8, h - 1, 5, LIME, 0, 0, l / 2 + 2.5), box(8.4, 0.3, 5.2, TRIM, 0, h - 1, l / 2 + 2.5), box(7.6, 0.7, 4.8, GREY, 0, h - 0.7, l / 2 + 2.5));
  g.add(at(arcadeSkin(8, h - 1, [[0, 1.8, 2.0, 4.2, 'jali']], 0.3, LIME, { trim: TRIM, pointed: false }), 0, 0, l / 2 + 5));
  // The tower: three stages, a balustrade, and the eight-sided fluted spire.
  const t = new THREE.Group(), tw = 5.2;
  t.add(box(tw - 0.8, 17, tw - 0.8, LIME));
  for (const a of FACES) t.add(onFace(arcadeSkin(tw, 17, [[0, a === Math.PI ? 0 : 1.6, 1.5, 3.6, a === Math.PI ? 'door' : 'room'], [0, 7.6, 1.3, 2.8, 'shutters'], [0, 12.6, 1.4, 3.2, 'room']], 0.4, LIME, { trim: TRIM, pointed: false }), a, tw / 2 - 0.4));
  for (const y of [6.2, 11.6]) t.add(box(tw + 0.4, 0.3, tw + 0.4, TRIM, 0, y, 0));
  t.add(box(tw + 0.7, 0.45, tw + 0.7, TRIM, 0, 17, 0), box(tw - 0.2, 0.9, tw - 0.2, LIME, 0, 17.45, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) t.add(box(0.6, 1.5, 0.6, LIME, x * (tw / 2 - 0.3), 17.45, z * (tw / 2 - 0.3)), at(mesh(new THREE.SphereGeometry(0.34, 10, 8), TRIM), x * (tw / 2 - 0.3), 19.2, z * (tw / 2 - 0.3)));
  const drum = cyl(1.7, 1.8, 2.2, LIME, 0, 18.35, 0, 8), spire = mesh(new THREE.CylinderGeometry(0.12, 1.75, 8.4, 8, 6), LEAD, 0, 20.9 + 4.2, 0);
  // Flutes: every other ring of the spire's edges is drawn in a little.
  const sp = spire.geometry.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i) + 4.2, k = Math.round(y / 1.4); if (k % 2 === 1 && k < 6) { sp.setX(i, sp.getX(i) * 0.9); sp.setZ(i, sp.getZ(i) * 0.9); } }
  spire.geometry.computeVertexNormals();
  t.add(drum, cyl(2.0, 2.0, 0.35, TRIM, 0, 20.55, 0, 8), spire, at(mesh(new THREE.SphereGeometry(0.3, 10, 8), M.gild), 0, 29.4, 0), box(0.1, 1.3, 0.1, M.gild, 0, 29.6, 0), box(0.7, 0.1, 0.1, M.gild, 0, 30.4, 0));
  g.add(at(t, 0, 0, -l / 2 - tw / 2 + 0.3));
  return mergeByMaterial(g);
}

// The ten-storey office block of 1975 behind the Secretariat: a plain concrete slab with bands
// of windows between projecting fins.
function officeBlock() {
  const g = new THREE.Group(), w = 64, d = 20, h = 38, CONC = mat('#d9d5ca', 0.9), bands = [], fins = [];
  g.add(box(w, h, d, CONC), box(w + 0.6, 0.6, d + 0.6, CONC, 0, h, 0), box(12, 4, 10, CONC, 0, h + 0.6, 0));
  for (let j = 0; j < 10; j++) for (const s of [-1, 1]) bands.push([0, 1.6 + j * 3.7, s * (d / 2 + 0.02), w - 3, 1.7, 0.06]);
  for (let k = 0; k <= 16; k++) for (const s of [-1, 1]) fins.push([-w / 2 + 1.5 + (k * (w - 3)) / 16, 0, s * (d / 2 + 0.25), 0.4, h, 0.5]);
  g.add(inst(unitBox(), bands, mat('#3d4a52', 0.4, 0.2)), inst(unitBox(), fins, CONC));
  return g;
}

export function buildFortStGeorge() {
  const g = new THREE.Group(), f = new THREE.Group(), n = PTS.length, wall = [];
  g.add(f);
  /* The ramparts: thick walls with sloping faces, split at the gates; an arrowhead bastion at
     every angle; a gate tunnel through the wall at each of the five gates. */
  PTS.forEach(([x0, z0], i) => {
    const [x1, z1] = PTS[(i + 1) % n], len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
    const gate = GATES.find((q) => q.i === i), parts = gate ? [[0, gate.t - 8 / len], [gate.t + 8 / len, 1]] : [[0, 1]];
    for (const [t0, t1] of parts) wall.push([x0 + (x1 - x0) * (t0 + t1) / 2, 0, z0 + (z1 - z0) * (t0 + t1) / 2, len * (t1 - t0), H, THICK, ry]);
  });
  f.add(inst(batteredGeo(0.62), wall, WALL));
  for (let i = 0; i < n; i++) f.add(part('bastion', planPrism(bastionPlan(i), 0, H + 0.5, WALL_DARK)));
  for (const q of GATES) {
    const { x, z, rot } = gatePose(q), gh = at(archWall(16.2, H + 1.4, THICK - 1.5, 4.6, 5.0, false, WALL), x, 0, z);
    gh.rotation.y = rot;
    f.add(gh);
  }
  // The flagstaff's battery: a platform standing a little forward of the sea front.
  f.add(part('bastion', box(34, H + 0.8, 16, WALL_DARK, SITE.flag[0], 0, SITE.flag[1] + 2)));

  /* The buildings within. */
  f.add(at(secretariat(), ...[SITE.sec[0], 0, SITE.sec[1]]), at(church(), SITE.church[0], 0, SITE.church[1]));
  f.add(at(officeBlock(), -10, 0, -62));
  // The Exchange (the Fort Museum), Clive's House, the King's Barracks, the arsenal and the
  // smaller ranges of quarters along the streets.
  f.add(at(block(40, 18, 2, { fl: 5.2, skins: 4 }), SITE.museum[0], 0, SITE.museum[1]));
  f.add(at(block(38, 24, 3, { fl: 4.6, arcade: false }), -150, 0, -34), at(block(110, 20, 2, { fl: 5, roof: 'hip' }), 128, 0, -52).rotateY(0.42));
  f.add(at(block(54, 16, 2, { roof: 'hip' }), -92, 0, -112).rotateY(-0.5), at(block(46, 16, 2, { roof: 'hip' }), 78, 0, -130).rotateY(0.26));
  f.add(at(block(30, 14, 2, { roof: 'hip' }), -196, 0, 60).rotateY(Math.PI / 2), at(block(34, 14, 2, {}), 196, 0, 76).rotateY(-Math.PI / 2), at(block(36, 14, 1, { roof: 'hip', arcade: false }), -206, 0, -14).rotateY(Math.PI / 2), at(block(30, 16, 2, { roof: 'hip' }), 200, 0, -8).rotateY(-Math.PI / 2));
  addDetails(f, g);
  // From over the sea to the east: the sea front and its flagstaff, the Secretariat behind.
  return { views: VIEWS, group: g, focus: f, view: [0.36, 0.17, 1], zoom: 0.23, target: [0, 14, 40] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'front', name: 'Secretariat front', box: [-40, 0, 30, 40, 30, 56], az: 15, el: 8 },
  { id: 'flag', name: 'Flagstaff', box: [10, 0, 105, 45, 54, 135], az: 25, el: 6 },
  { id: 'bastion', name: 'Star bastion', box: [-280, 0, 95, -225, 10, 150], az: -40, el: 26 },
  { id: 'plan', name: 'Star-fort plan', box: [-297, 0, -251, 297, 54, 146], az: 0, el: 62, pad: 0.85 },
];
