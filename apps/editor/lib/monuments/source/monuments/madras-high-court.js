import * as THREE from 'three';
import { M, mat, photo, box, cyl, lathe, at, onFace, FACES, inst, unitBox, surface, onionDome, finial, minaret, chhatri, latheStripes, ONION, ribbed } from '../helpers.js';
import { mergeByMaterial, windowFrame, beltCourse, chhajja, chhajjaRing, railingRing, merlonGeo } from '../parts/components.js';
import { GLASS, cutSlab, headRing, headSlab } from '../parts/colonial.js';
import { addDetails } from '../details/madras-high-court.js';
import { detail } from '../detail.js';

// The Madras High Court, George Town, Chennai (October 1888 – 12 July 1892; designed by J. W.
// Brassington and carried out under Henry Irwin; built by Namberumal Chetty), after photographs
// and the accounts in Madras Musings and Wikipedia. A sprawling Indo-Saracenic pile of red brick
// dressed in granite: two-storeyed ranges of pointed arcades under deep stone eaves, laid out as
// long corridors that cross under domes, the roofline crowded with bulbous domes, minarets and
// kiosks. The main tower stood 142 ft (43.3 m) to the crown of its dome; in 1894 the lantern of
// the Madras light was set on it, 175 ft (53.3 m) up, and burned there until 1977. In the
// compound stands the light it replaced, a fluted granite Doric column of 1838–44, 125 ft (38 m)
// high. No measured plan is published: the plan here (a front range 150 m long with three wings
// behind it, the corridors crossing under the two block domes) is laid out from aerial
// photographs, and the lesser heights are scaled from the tower's.
// The main front faces +z at z = D / 2. Shared with the detail file through HC.
export const HC = { W: 150, D: 22, V: 2.8, G: 6.6, F: 6.2, T: 12.8, WX: 52, WW: 20, WL: 46, TW: 15, TZ: 6, S1: 22, DOME: 43.3, TOP: 53.3, PW: 14, PL: 28, PH: 17.5, GX: 27 };
export const BRICK = surface(mat('#9d3f2e', 0.85), 'brick'), STONE = mat('#d3c9b6', 0.85), GRAN = photo(mat('#aaa59b', 0.85), 'granite');
export const CREAM = mat('#e9e1cf', 0.7), ROOF = mat('#8f867a', 0.9), SHADE = mat('#3a2520', 0.9);
const DOME_RED = mat('#a8452f', 0.75), LIGHT = surface(mat('#f2efe6', 0.6), 'none');

// A dome of the court r in radius on y = 0: the bulbous shell, plastered pale, with thin red gores
// up it and a gilt finial.
export function courtDome(r, gores = 16) {
  const g = new THREE.Group();
  g.add(onionDome(r, CREAM));
  if (r >= 2 && !(detail.low && r < 4)) g.add(latheStripes(ONION.map(([a, b]) => [a * r, b * r]), gores, 0.16, DOME_RED));
  g.add(at(finial(r * 0.8), 0, r * 1.8, 0));
  return g;
}

// A slender eight-sided minaret of brick banded in stone, h high, under a small dome.
export const turret = (h, r) => minaret(h, r, BRICK, { balconies: 2, cap: 'dome', seg: 8, capM: CREAM });

// One stretch of a range's outer wall, len long, facing +z with its face at z = 0 and its
// verandahs V deep behind it: pointed arches in stone rings below, a pair of smaller ones to each
// bay above, the stone eave on its brackets, and the parapet with its merlons.
export function facade(len, { ring = true, kiosks = false } = {}) {
  const { G, F, T, V } = HC, g = new THREE.Group(), n = Math.max(1, Math.round(len / 4.4)), p = len / n, t = 0.9;
  const low = [], up = [], br = [], mer = [], caps = [], r1 = headRing(2.6, 4.8, 'pointed', 0.3, 0.08, STONE), r2 = headRing(1.25, 3.2, 'pointed', 0.2, 0.08, STONE);
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    low.push([x, 0, 2.6, 4.8, 'pointed']);
    if (ring) g.add(at(r1.clone(), x, 0, 0));
    for (const s of [-0.95, 0.95]) {
      up.push([x + s, 1.3, 1.25, 3.2, 'pointed']);
      if (ring) g.add(at(r2.clone(), x + s, G + 1.3, 0));
    }
    // The little column between the pair, and the stone balustrade panel under them.
    caps.push([x, G + 1.3, 0.02, 0.4, 2.4, 0.14], [x, G + 0.35, 0.03, p - 1.2, 0.8, 0.1]);
  }
  for (let k = 0; k <= n; k++) caps.push([-len / 2 + k * p + (k === 0 ? 0.35 : k === n ? -0.35 : 0), 0, 0.05, 0.56, T - 0.5, 0.2]);
  g.add(at(cutSlab(len, G, low, t, BRICK), 0, 0, -t), at(cutSlab(len, F, up, t, BRICK), 0, G, -t));
  g.add(box(len - 0.2, T - 0.1, 0.1, SHADE, 0, 0, -V), box(len, 0.4, V - t, STONE, 0, G - 0.2, -t - (V - t) / 2));
  g.add(box(len, 0.45, 0.16, STONE, 0, G - 0.2, 0.08), box(len, 0.9, 0.12, STONE, 0, 0, 0.06));
  // The eave, its brackets, and the parapet.
  g.add(at(chhajja(len, 1.5, 0.5, 0.14, STONE), 0, T + 0.3, 0.02), box(len, 0.36, 0.2, STONE, 0, T - 0.5, 0.1));
  g.add(box(len, 1.0, 0.4, BRICK, 0, T + 0.3, -0.3), box(len, 0.14, 0.5, STONE, 0, T + 1.3, -0.3));
  for (let x = -len / 2 + 0.5; x < len / 2; x += 1.1) br.push([x, T - 0.5, 0.45, 0.22, 0.6, 0.9]);
  if (!detail.low) for (let x = -len / 2 + 0.5; x < len / 2 - 0.3; x += 0.9) mer.push([x, T + 1.44, -0.3, 1, 1, 1]);
  g.add(inst(unitBox(), caps, STONE), inst(unitBox(), br, STONE));
  if (mer.length) g.add(inst(merlonGeo(0.7, 0.75, 0.3), mer, STONE));
  // Domed kiosks on the parapet, at the ends of a long stretch and its middle.
  if (kiosks) for (const x of len > 24 ? [-len / 2 + 2.2, 0, len / 2 - 2.2] : [0]) g.add(at(chhatri(1.25, 3.6, STONE, CREAM), x, T + 1.3, -1.6));
  return g;
}

// A pointed light w × h in a stone surround.
const light = (w, h, back = GLASS) => windowFrame(w, h, STONE, { shape: 'pointed', frame: Math.min(0.26, w * 0.14), back });

// An end pavilion, PW wide and PL deep: three floors of lights, stone bands, the eave, a dome on
// an eight-sided drum and a minaret at each corner.
function pavilion() {
  const { PW, PL, PH, G, T } = HC, g = new THREE.Group();
  g.add(box(PW, PH, PL, BRICK), beltCourse(PW, PL, 0, 0.9, 0.12, STONE));
  for (const y of [G - 0.2, T - 0.4, PH - 0.5]) g.add(beltCourse(PW, PL, y, 0.45, 0.16, STONE));
  for (const a of FACES) {
    const side = Math.abs(Math.sin(a)) > 0.5, len = side ? PL : PW, dist = side ? PW / 2 : PL / 2, xs = side ? [-9, -4.5, 0, 4.5, 9] : [-3.6, 0, 3.6];
    for (const x of xs) g.add(onFace(at(light(1.7, 4.2), 0, 1.5, 0), a, dist, x), onFace(at(light(1.4, 3.8), 0, G + 1.3, 0), a, dist, x), onFace(at(light(1.1, 2.4), 0, T + 1.0, 0), a, dist, x));
    g.add(onFace(at(chhajja(len + 0.4, 1.5, 0.5, 0.14, STONE), 0, PH + 0.3, 0), a, dist + 0.02), onFace(box(len - 0.2, 1.0, 0.4, BRICK, 0, PH + 0.3, -0.3), a, dist), onFace(box(len, 0.14, 0.5, STONE, 0, PH + 1.3, -0.3), a, dist));
  }
  g.add(box(PW - 1, 0.3, PL - 1, ROOF, 0, PH + 0.3, 0), box(10.5, 1.3, 10.5, BRICK, 0, PH + 0.6, 0), box(11, 0.25, 11, STONE, 0, PH + 1.9, 0));
  const drum = cyl(4.5, 4.6, 3.0, BRICK, 0, PH + 2.15, 0, 8);
  drum.rotation.y = Math.PI / 8;
  g.add(drum, chhajjaRing(4.5, 5.4, PH + 5.4, 0.3, 0.12, STONE, 32), cyl(4.2, 4.2, 0.4, STONE, 0, PH + 5.15, 0, 24), at(courtDome(4.3), 0, PH + 5.5, 0));
  for (let k = 0; k < 8; k++) g.add(onFace(at(light(1.0, 2.1, SHADE), 0, PH + 2.5, 0), (k / 8) * Math.PI * 2, 4.2));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(turret(PH + 8.5, 1.05), sx * (PW / 2 - 0.2), 0, sz * (PL / 2 - 0.2)));
  return mergeByMaterial(g);
}

// A gate porch on the front, 9 m wide and 6 deep: one tall pointed arch, a minaret at each front
// corner and a small dome over it.
function gatePorch() {
  const { T } = HC, g = new THREE.Group(), w = 9, d = 6, h = T + 0.8;
  g.add(at(cutSlab(w, h, [[0, 0, 4.6, 8.4, 'pointed']], 1.0, BRICK), 0, 0, d - 1.0), at(headRing(4.6, 8.4, 'pointed', 0.45, 0.1, STONE), 0, 0, d), box(w - 0.6, h - 0.2, 0.1, SHADE, 0, 0, 0.4));
  g.add(at(light(2.6, 5.2, SHADE), 0, 0.2, 0.46));
  for (const s of [-1, 1]) {
    const side = cutSlab(d - 1, h, [[0, 0, 2.6, 6.2, 'pointed']], 0.9, BRICK);
    side.rotation.y = s * Math.PI / 2;
    g.add(at(side, s * (w / 2) - s * 0.9, 0, (d - 1) / 2), at(turret(22, 0.95), s * (w / 2 - 0.2), 0, d - 0.2));
    g.add(onFace(at(chhajja(d, 1.2, 0.4, 0.14, STONE), 0, h + 0.3, 0), s * Math.PI / 2, w / 2 + 0.02, -s * d / 2));
  }
  g.add(box(w, 0.4, 0.14, STONE, 0, 9.4, d + 0.07), at(chhajja(w + 0.4, 1.4, 0.45, 0.14, STONE), 0, h + 0.3, d + 0.02), box(w, 1.0, d, BRICK, 0, h + 0.3, d / 2), box(w + 0.2, 0.14, d + 0.2, STONE, 0, h + 1.3, d / 2));
  g.add(cyl(2.5, 2.6, 1.4, BRICK, 0, h + 1.44, d / 2, 8), cyl(2.75, 2.75, 0.2, STONE, 0, h + 2.84, d / 2, 16), at(courtDome(2.5), 0, h + 3.04, d / 2));
  return mergeByMaterial(g);
}

// A block dome over the crossing of two corridors: an eight-sided drum with a light to each face,
// a stone eave, and the dome, r in radius.
function blockDome(r) {
  const g = new THREE.Group(), R = r + 0.5, dh = r * 0.75, drum = cyl(R, R + 0.1, dh, BRICK, 0, 1.6, 0, 8);
  drum.rotation.y = Math.PI / 8;
  g.add(box(2 * R + 1.6, 1.6, 2 * R + 1.6, BRICK), box(2 * R + 2, 0.22, 2 * R + 2, STONE, 0, 1.4, 0), drum, cyl(R + 0.05, R + 0.05, 0.3, STONE, 0, 1.6 + dh * 0.5, 0, 8).rotateY(Math.PI / 8));
  g.add(chhajjaRing(R - 0.1, R + 1.2, dh + 1.9, 0.4, 0.14, STONE, 40), cyl(r * 0.95, r * 0.95, 0.5, STONE, 0, dh + 1.6, 0, 32), at(courtDome(r, 24), 0, dh + 2.1, 0));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.add(onFace(at(light(1.3, dh - 1.2, SHADE), 0, 2.0, 0), a, R * Math.cos(Math.PI / 8) - 0.02));
    g.add(at(turret(dh + 2.6, 0.42), Math.sin(a + Math.PI / 8) * (R + 0.15), 1.6, Math.cos(a + Math.PI / 8) * (R + 0.15)));
  }
  return mergeByMaterial(g);
}

// The main tower, TW square at its foot: the great entrance arch, a floor of lights, an eave and
// four corner minarets; the eight-sided stage with its balcony; the drum and the dome, DOME high;
// and on its crown the gallery, lantern and cupola of the Madras light, TOP high.
function mainTower() {
  const { TW: w, S1, G, T, DOME, TOP } = HC, g = new THREE.Group(), oy = S1 + 1.3, oh = 8.6, R = 5.9;
  g.add(box(w, S1, w, BRICK), beltCourse(w, w, 0, 0.9, 0.12, STONE));
  for (const y of [G - 0.2, T - 0.4, 17.2, S1 - 0.5]) g.add(beltCourse(w, w, y, 0.45, 0.16, STONE));
  g.add(at(headSlab(6.2, 10.6, 'pointed', SHADE, 0.06), 0, 0, w / 2), at(headRing(6.2, 10.6, 'pointed', 0.55, 0.22, STONE), 0, 0, w / 2), at(light(3.0, 5.6, M.recess), 0, 0.2, w / 2 + 0.07));
  for (const a of FACES) {
    for (const s of [-3.4, 0, 3.4]) g.add(onFace(at(light(1.5, 3.4), 0, T + 0.6, 0), a, w / 2, s), onFace(at(light(1.2, 2.6), 0, 18.2, 0), a, w / 2, s));
    if (a !== 0) for (const s of [-3.4, 3.4]) g.add(onFace(at(light(1.6, 4.0), 0, 1.6, 0), a, w / 2, s), onFace(at(light(1.4, 3.6), 0, G + 1.2, 0), a, w / 2, s));
    g.add(onFace(at(chhajja(w + 0.4, 1.7, 0.55, 0.16, STONE), 0, S1 + 0.3, 0), a, w / 2 + 0.02), onFace(box(w - 0.2, 1.0, 0.4, BRICK, 0, S1 + 0.3, -0.3), a, w / 2), onFace(box(w, 0.14, 0.5, STONE, 0, S1 + 1.3, -0.3), a, w / 2));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(turret(S1 + 9.5, 1.15), sx * (w / 2 - 0.2), 0, sz * (w / 2 - 0.2)));
  // The eight-sided stage: a tall light to each face, stone bands, the balcony on its eave.
  const oct = cyl(R, R + 0.15, oh, BRICK, 0, oy, 0, 8), fr = R * Math.cos(Math.PI / 8);
  oct.rotation.y = Math.PI / 8;
  g.add(box(w - 1, 0.3, w - 1, ROOF, 0, S1 + 0.3, 0), oct);
  for (const y of [oy + 1.2, oy + oh - 1.4]) g.add(cyl(R + 0.12, R + 0.12, 0.35, STONE, 0, y, 0, 8).rotateY(Math.PI / 8));
  for (let k = 0; k < 8; k++) g.add(onFace(at(light(1.8, 4.6, SHADE), 0, oy + 1.9, 0), (k / 8) * Math.PI * 2, fr - 0.02));
  const by = oy + oh;
  g.add(chhajjaRing(R - 0.2, R + 1.5, by + 0.3, 0.45, 0.16, STONE, 40), cyl(R + 0.9, R + 0.2, 0.3, STONE, 0, by, 0, 32), at(railingRing(R + 0.75, 1.0, STONE), 0, by + 0.3, 0));
  // The drum and the dome.
  const r = 4.55, dy = DOME - r * 1.85;
  g.add(cyl(r * 0.98, r, dy - by, BRICK, 0, by, 0, 24), cyl(r + 0.1, r + 0.1, 0.3, STONE, 0, by + (dy - by) * 0.55, 0, 24), cyl(r + 0.2, r + 0.2, 0.3, STONE, 0, dy - 0.3, 0, 24));
  for (let k = 0; k < 8; k++) g.add(onFace(at(light(0.8, 1.5, SHADE), 0, by + 1.5, 0), (k / 8 + 1 / 16) * Math.PI * 2, r - 0.04));
  const dome = courtDome(r, 24);
  dome.remove(dome.children[dome.children.length - 1]);
  g.add(at(dome, 0, dy, 0));
  // The light: a pedestal through the dome's crown, the gallery with its rail, the glazed
  // lantern with its bars, and a ribbed cupola with a vent and a vane.
  const ly = DOME - 0.9, bars = [];
  g.add(cyl(1.5, 2.0, 2.6, LIGHT, 0, ly, 0, 16), cyl(2.5, 2.2, 0.3, LIGHT, 0, ly + 2.6, 0, 20), at(railingRing(2.4, 0.95, LIGHT, LIGHT), 0, ly + 2.9, 0));
  g.add(cyl(1.45, 1.45, 3.4, GLASS, 0, ly + 2.9, 0, 12), cyl(1.6, 1.6, 0.3, LIGHT, 0, ly + 6.3, 0, 16));
  for (let k = 0; k < 12; k++) bars.push([Math.sin((k / 12) * Math.PI * 2) * 1.47, ly + 2.9, Math.cos((k / 12) * Math.PI * 2) * 1.47, 0.09, 3.4, 0.09, (k / 12) * Math.PI * 2]);
  g.add(inst(unitBox(), bars, LIGHT));
  g.add(at(ribbed(lathe([[1.75, 0], [1.6, 0.5], [1.15, 1.15], [0.5, 1.6], [0.3, 1.75], [0.3, 2.1], [0.42, 2.2], [0, 2.5]], LIGHT, 24), 12, 0.04), 0, ly + 6.6, 0));
  g.add(cyl(0.04, 0.05, TOP - ly - 9.1, M.stoneDark, 0, ly + 9.1, 0, 6));
  return mergeByMaterial(g);
}

export function buildMadrasHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, V, T, WX, WW, WL, TW, TZ, PW, PL, PH, GX } = HC;
  g.add(f);
  const hx = W / 2, hz = D / 2, b = new THREE.Group(), walls = new THREE.Group(), fine = !detail.low;
  /* The ranges: the front range and the three wings behind it, each a core behind its verandahs
     under a flat terrace. */
  const core = (w, d, x, z) => b.add(box(w, T, d, BRICK, x, 0, z), box(w + 2 * V - 1.2, 0.3, d + 2 * V - 1.2, ROOF, x, T + 0.3, z));
  core(W - 2 * V, D - 2 * V, 0, 0);
  for (const x of [-WX, 0, WX]) core(WW - 2 * V, WL, x, -hz - WL / 2 + V);
  // The front, between the tower, the gate porches and the end pavilions.
  const px = hx - PW / 2, segs = [[TW / 2, GX - 4.5], [GX + 4.5, px - PW / 2]];
  for (const s of [-1, 1]) {
    for (const [x0, x1] of segs) walls.add(onFace(facade(x1 - x0, { kiosks: true }), 0, hz, s * (x0 + x1) / 2));
    // The back of the front range between the wings, and the wings' sides.
    walls.add(onFace(facade(WX - WW, { ring: fine }), Math.PI, hz, -s * WX / 2));
    for (const x of [-WX, 0, WX]) walls.add(onFace(facade(WL, { ring: fine, kiosks: fine }), s * Math.PI / 2, s * x + WW / 2, s * (hz + WL / 2)));
    f.add(at(pavilion(), s * px, 0, 1), at(gatePorch(), s * GX, 0, hz));
  }
  f.add(walls);
  // The wings' ends: a gabled front of three lights between two minarets, and a dome behind it.
  for (const x of [-WX, 0, WX]) {
    const e = at(new THREE.Group(), x, 0, -hz - WL);
    e.add(box(WW, T + 3, 5, BRICK, 0, 0, 0), beltCourse(WW, 5, 0, 0.9, 0.12, STONE), beltCourse(WW, 5, HC.G - 0.2, 0.45, 0.16, STONE), beltCourse(WW, 5, T - 0.4, 0.45, 0.16, STONE), box(WW + 0.6, 0.3, 5.6, STONE, 0, T + 3, 0));
    for (const s of [-5.5, 0, 5.5]) e.add(onFace(at(light(1.8, 4.2), 0, 1.5, 0), Math.PI, 2.5, s), onFace(at(light(1.5, 3.8), 0, HC.G + 1.3, 0), Math.PI, 2.5, s));
    for (const s of [-1, 1]) e.add(at(turret(T + 9, 0.95), s * (WW / 2 - 0.2), 0, -2.3));
    e.add(cyl(3.2, 3.3, 1.6, BRICK, 0, T + 3.3, 0, 8), cyl(3.5, 3.5, 0.22, STONE, 0, T + 4.9, 0, 16), at(courtDome(3.2), 0, T + 5.1, 0));
    f.add(mergeByMaterial(e));
  }
  f.add(mergeByMaterial(b));
  // The block domes over the crossings (the western the larger), and the main tower.
  f.add(at(blockDome(6.2), -WX, T + 0.3, 0), at(blockDome(5.0), WX, T + 0.3, 0), at(blockDome(3.6), 0, T + 0.3, -hz - WL / 2));
  f.add(at(mainTower(), 0, 0, hz + TZ - TW / 2));
  addDetails(f, g);
  // The home view: the main front with the lighthouse tower and the domes, from the south-east
  // corner of the compound.
  return { views: VIEWS, group: g, focus: f, view: [0.42, 0.11, 1], zoom: 0.56, target: [10, 17, 4] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the street', pos: [26, 3.6, 109], target: [11, 22, -11], fov: 52 },
  { id: 'lighthouse', name: 'Lighthouse tower', box: [-14, 0, -6, 10, 52, 24], az: 20, el: 6 },
  { id: 'domes', name: 'Domes', box: [-77, 14, -30, 60, 40, 20], az: 30, el: 16 },
  { id: 'along', name: 'Along the front', pos: [-98, 10, 92], target: [2.2, 21, 29], fov: 38 },
];
