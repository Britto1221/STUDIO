import * as THREE from 'three';
import { M, mat, mesh, box, cyl, at, onFace, FACES, chamferPrism, finial, onionDome, sheet, inst, unitCyl, unitHemi, surface } from '../helpers.js';
import { iwan, arcadeSkin, cellRow } from '../parts/mughal.js';
import {
  jali, frieze, niche, archSlab, archRing, rosette, bracketGeo, placeAll, aroundCircle, alongFace,
  railingRing, merlons, lotusDome, petalRing, crescentFinial, mughalChhatri, mergeByMaterial,
} from '../parts/components.js';
import { trees, asiBoard, fountains, scatter, along } from '../parts/realism.js';
import { detail } from '../detail.js';
import { tag, tagged, join } from '../anatomy.js';

// Taj Mahal, finer detail (1632–1653). From photographs and descriptions (tajmahal.gov.in,
// Archnet, the Taj Mahal articles of Wikipedia and Britannica):
// - each face is centred on a pishtaq: a great pointed arch in a rectangular frame, cut deep into
//   the tomb and roofed by a half-dome, with a door and an arched window screen at the back, so the
//   eye passes from curve to curve; Quranic calligraphy in black marble runs round the frame, the
//   spandrels carry inlaid flowers, and slender pinnacles (guldastas) rise at its edges;
// - either side, and on the chamfered corners, two storeys of smaller arched alcoves, each with a
//   pierced screen;
// - a carved dado round the foot of the walls, leaf-shaped merlons along the parapets, and
//   guldastas at the corners;
// - the drum ringed by a blind arcade between inlaid lines; an inverted lotus at the top of the dome
//   and a gilded finial ending in a crescent;
// - four chhatris on the roof with eight columns, arches, an eave, ribbed domes and lotus caps;
// - minarets on octagonal bases, three balconies on brackets with pierced railings and a door onto
//   each, black inlay lines and moulded rings up the shaft, and a chhatri on top;
// - a blind arcade round the plinth and a moulded edge along its top.
// Dimensions follow js/monuments/taj-mahal.js: plinth top P, tomb half-width s with corners
// chamfered by c, walls H high.

const MB = M.marble, SH = M.marbleShade;
// The Quranic inscriptions in black marble set into the white (js/surface.js, 'calligraphy').
const CALLIG = surface(mat('#f3f0e9', 0.45), 'calligraphy');

// The crown of the tomb's walls: a chamfered parapet with merlons (replaces the plain band).
function parapet(s, c, P, H, d) {
  const off = 0.3, s2 = s + off, c2 = c + off * (2 - Math.SQRT2);
  d.add(at(chamferPrism(s2, c2, 1.2, SH), 0, P + H - 0.6, 0));
  const y = P + H + 0.6, faceLen = s - c - 10.8;
  for (const a of FACES) {
    for (const lat of [-(10.8 + faceLen / 2), 10.8 + faceLen / 2]) d.add(onFace(at(merlons(faceLen - 0.4, 0.62, 0.95, 0.3, MB, 0.35), 0, y, 0), a, s + 0.1, lat));
    const ca = a + Math.PI / 4, cd = (2 * s - c) / Math.SQRT2;
    d.add(onFace(at(merlons(c * Math.SQRT2 - 1.6, 0.62, 0.95, 0.3, MB, 0.35), 0, y, 0), ca, cd + 0.1));
  }
}

// A guldasta: a slender octagonal pinnacle of height h engaged at a corner, with a lotus-domed cap.
function guldasta(h, r, m = MB) {
  const g = new THREE.Group();
  g.add(cyl(r * 1.25, r * 1.3, h * 0.03, m, 0, 0, 0, 8), cyl(r * 0.92, r, h, m, 0, 0, 0, 8));
  for (const t of [0.25, 0.5, 0.75, 0.93]) g.add(cyl(r * 1.08, r * 1.08, h * 0.012, SH, 0, h * t, 0, 8));
  g.add(cyl(r * 1.3, r * 0.95, h * 0.025, m, 0, h, 0, 8));
  g.add(at(lotusDome(r * 1.05, m, { ribs: 8, petals: 8 }), 0, h * 1.025, 0));
  g.add(at(finial(r * 2.2), 0, h * 1.025 + r * 1.9, 0));
  return g;
}

// The pishtaq on one face: a niche 14 m wide and 24 m to the crown, in a 21 × 32 m frame `depth`
// deep, with door, window screen, calligraphy, inlaid spandrels, guldastas and merlons.
function pishtaq(depth) {
  const g = new THREE.Group();
  g.add(niche(14, 24, true, depth, MB, { frame: 3.5, top: 8, back: SH, inner: false }));
  // Arches within the arch: on the back wall, below the half-dome, a tall blind arch framing the
  // door and the screened window above it, each in its own ring.
  g.add(at(archRing(11.4, 14.1, true, 0.22, 0.08, SH), 0, 0, 0.06));
  g.add(at(archSlab(5.2, 8.6, true, M.recess, 0.06), 0, 0, 0.06), at(archRing(5.2, 8.6, true, 0.32, 0.1, MB), 0, 0, 0.08));
  g.add(at(archSlab(4.4, 4.0, true, M.recess, 0.06), 0, 9.8, 0.06), at(archSlab(4.4, 4.0, true, jali(MB), 0.06), 0, 9.8, 0.12));
  g.add(at(archRing(4.4, 4.0, true, 0.26, 0.12, MB), 0, 9.8, 0.1));
  g.add(box(6.0, 0.45, 0.18, MB, 0, 9.15, 0.1));
  // The calligraphy frame round the arch: a band of black lettering inlaid in the white, about a
  // metre wide, up both sides and across the top, with a fine bead inside it. (At the Taj the
  // letters grow taller toward the top so they read the same size from the ground.)
  const z = depth;
  g.add(tagged('calligraphy', ...[[1.0, 27.2, -8.55, 0], [1.0, 27.2, 8.55, 0], [18.1, 1.1, 0, 26.1]].map(([w, h, x, y]) => box(w, h, 0.07, CALLIG, x, y, z))));
  for (const [w, h, x, y] of [[0.12, 25.4, -7.75, 0], [0.12, 25.4, 7.75, 0], [15.62, 0.12, 0, 25.4]]) g.add(box(w, h, 0.05, MB, x, y, z));
  // Carved flowers in the spandrels, white on white.
  for (const x of [-5.6, 5.6]) {
    g.add(at(rosette(0.95, SH, 8), x, 23.2, z + 0.02));
    for (const dx of [-1.25, 1.25]) g.add(at(rosette(0.42, SH, 6), x + dx, 22.4, z + 0.02));
  }
  // A carved band along the top of the frame, and merlons above it.
  g.add(box(19.6, 1.3, 0.06, frieze(SH), 0, 29.4, z));
  g.add(join(at(merlons(20.4, 0.75, 1.05, 0.4, MB, 0.3), 0, 32, depth / 2), 'parapet'));
  // Guldastas at both edges of the frame.
  for (const x of [-10.5, 10.5]) g.add(at(tag(guldasta(36.5, 0.55), 'guldasta'), x, 0, depth - 0.35));
  return g;
}

// Two storeys of alcoves: niches with a pierced screen, at (dist, lat) on the face at `a`.
function alcoves(a, dist, lat, aw, P, d) {
  for (const y of [1.5, 15.5]) {
    const n = niche(aw, 11, true, 0.9, MB, { frame: 0.5, top: 1.3, back: SH, inner: false });
    n.add(at(archSlab(aw * 0.98, 10.9, true, jali(MB), 0.05), 0, 0, 0.08));
    n.add(at(archRing(aw * 0.62, 8.4, true, 0.14, 0.05, MB), 0, 0, 0.13));
    d.add(onFace(at(tag(n, 'alcove'), 0, P + y, 0), a, dist, lat));
  }
}

export function addTajDetails(f, { P, s, c, H }) {
  const d = new THREE.Group(), top = P + H;
  const pg = new THREE.Group();
  parapet(s, c, P, H, pg);
  d.add(tag(pg, 'parapet'));
  const cd = (2 * s - c) / Math.SQRT2;
  for (const a of FACES) {
    d.add(onFace(at(tag(pishtaq(2.6), 'pishtaq'), 0, P, 0), a, s));
    for (const lat of [-15.3, 15.3]) alcoves(a, s, lat, 4.6, P, d);
    alcoves(a + Math.PI / 4, cd, 0, 5.2, P, d);
    // The carved dado along the foot of the walls.
    for (const lat of [-14.85, 14.85]) d.add(onFace(box(8.1, 1.3, 0.08, frieze(SH), 0, P + 0.05, 0), a, s + 0.04, lat));
    d.add(onFace(box(c * Math.SQRT2 - 0.4, 1.3, 0.08, frieze(SH), 0, P + 0.05, 0), a + Math.PI / 4, cd + 0.04));
    // Guldastas where each face meets a chamfer.
    for (const lat of [-(s - c), s - c]) d.add(onFace(at(tag(guldasta(H + 3.6, 0.5), 'guldasta'), 0, P, 0), a, s - 0.15, lat));
  }
  // The drum: a blind arcade between two moulded rings.
  for (const [x, y, z, ry] of aroundCircle(13.95, 24, top + 1.0)) {
    const o = archSlab(2.5, 4.4, true, SH, 0.12);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    d.add(join(o, 'drum'));
  }
  for (const y of [top + 0.55, top + 5.75]) d.add(join(cyl(14.1, 14.1, 0.18, MB, 0, y, 0, 64), 'drum'));
  // The dome: a moulded ring at its foot and an inverted lotus at its crown.
  const dy = top + 7, R = 14.5;
  d.add(join(at(mesh(new THREE.TorusGeometry(R * 0.86 + 0.1, 0.28, 8, 72), MB), 0, dy + 0.25, 0).rotateX(Math.PI / 2), 'dome'));
  d.add(tagged('lotus', at(petalRing(3.25, 20, 3.4, 1.35, Math.PI - 0.82, MB, 0.25), 0, dy + R * 1.585, 0), cyl(1.0, 1.6, 0.9, MB, 0, dy + R * 1.79, 0, 24)));
  // Kiosks at the corners of the drum.
  for (const x of [-16, 16]) for (const z of [-16, 16]) d.add(at(tag(mughalChhatri(4.2, 10, MB), 'chhatri'), x, top, z));
  // The plinth: a blind arcade along each side and a moulded edge along its top.
  for (const a of FACES) {
    d.add(join(placeAll(archSlab(2.5, 3.9, true, SH, 0.1).geometry, alongFace(a, 47.5, 92, 22, 2.3), SH), 'plinth'));
    d.add(join(onFace(box(95.3, 0.4, 0.12, frieze(MB), 0, 7.05, 0), a, 47.5), 'plinth'));
  }
  d.add(at(tag(crescentFinial(10.5), 'finial'), 0, dy + R * 1.83, 0));
  f.add(mergeByMaterial(d));
  // Minarets at the corners of the plinth.
  // Each minaret leans slightly outwards, away from the tomb (about 0.5°: built so, it is said, to
  // fall clear of the dome in an earthquake), tilted about its foot.
  for (const x of [-42, 42]) for (const z of [-42, 42]) {
    const m = at(tag(tajMinaret(Math.atan2(x, z)), 'minaret'), x, P, z), lean = THREE.MathUtils.degToRad(0.5), r = Math.SQRT1_2;
    m.rotateOnWorldAxis(new THREE.Vector3(z / 42 * r, 0, -x / 42 * r), lean);
    f.add(m);
  }
}

// A minaret on the plinth, standing on y = 0, its door side facing `out`.
export function tajMinaret(out) {
  const t = new THREE.Group();
  t.add(box(7.6, 1.1, 7.6, SH), cyl(3.5, 3.7, 1.1, MB, 0, 1.1, 0, 8));
  // [bottom radius, top radius, from, to]
  const secs = [[2.6, 2.46, 2.2, 13.5], [2.4, 2.3, 13.5, 23.5], [2.24, 2.14, 23.5, 31.8]];
  for (const [r0, r1, y0, y1] of secs) {
    const h = y1 - y0;
    t.add(cyl(r1, r0, h, MB, 0, y0, 0, 48));
    // Moulded rings (the ridges up the tower) at a third and two thirds of each section.
    for (const k of [1 / 3, 2 / 3]) {
      const r = r0 + (r1 - r0) * k + 0.06;
      t.add(cyl(r, r, 0.2, SH, 0, y0 + h * k - 0.1, 0, 48));
    }
  }
  // Balconies: stepped corbelling, brackets, a floor and a pierced railing, and a door onto each.
  for (const [r, y] of [[2.46, 13.5], [2.3, 23.5], [2.14, 31.8]]) {
    const R = r + 1.05, b = new THREE.Group();
    for (let k = 0; k < 3; k++) b.add(cyl(r + 0.25 + k * 0.25, r + 0.1 + k * 0.25, 0.22, MB, 0, y - 0.95 + k * 0.22, 0, 48));
    b.add(placeAll(bracketGeo(1.2, R - r - 0.08, 0.24), aroundCircle(r, 16, y), MB));
    b.add(cyl(R, R, 0.25, MB, 0, y, 0, 48));
    b.add(at(railingRing(R - 0.1, 1.0, MB), 0, y + 0.25, 0));
    t.add(tag(b, 'balcony'));
    t.add(onFace(at(archSlab(0.95, 2.0, true, M.recess, 0.1), 0, y + 0.25, 0), out, r - 0.06));
    t.add(onFace(at(archRing(0.95, 2.0, true, 0.1, 0.08, MB), 0, y + 0.25, 0), out, r - 0.02));
  }
  t.add(at(mughalChhatri(2.55, 8.6, MB), 0, 32.05, 0));
  return mergeByMaterial(t);
}

// The Taj Mahal's garden: the rows of cypress either side of the long water channel, its line of
// fountains, shade trees in the four quarters, and the ASI board at the forecourt.
// The mosque (west) and its twin the jawab (east), which face the tomb across the terrace: a red
// sandstone hall 56 × 20 with a great iwan between two arched bays on each side, outlined in white
// marble, octagonal towers at its corners under kiosks, and three white marble domes, the middle
// one largest. Its front faces +z.
function mosque() {
  const g = new THREE.Group(), R = M.red, W = M.marble, L = 56, D = 20, H = 15, dp = 1.4;
  g.add(box(L, H, D - dp, R, 0, 0, -dp / 2), box(L + 0.6, 0.6, D + 0.6, W, 0, H));
  g.add(onFace(arcadeSkin(L - 16, H, cellRow(4, 9, 0, 5, 9.5, [[-6, 6]]).flatMap(([x, s0, w, h]) => [[x, s0, w, h], [x, 10.3, w * 0.6, 3.6, 'jali']]), dp, R, { trim: W, fill: 'room' }), 0, D / 2 - dp, 0));
  g.add(onFace(at(iwan(9, 13, { m: R, trim: W, shade: M.redLight, depth: 2.4, frame: 1.4, top: 1.6, fill: 'room' }), 0, 0, 0), 0, D / 2));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(2.2, 2.4, H + 3, R, sx * (L / 2 - 1.5), 0, sz * (D / 2 - 1.5), 8), at(mughalChhatri(2, 6, R, { domeM: W, arches: !detail.low, crescent: !detail.low }), sx * (L / 2 - 1.5), H + 3, sz * (D / 2 - 1.5)));
  g.add(onFace(at(merlons(L - 8, 0.8, 1, 0.3, R, 0.35), 0, H + 0.6, 0), 0, D / 2 - 0.3));
  for (const [x, r] of [[-16, 4.6], [0, 6.4], [16, 4.6]]) {
    g.add(cyl(r * 0.92, r * 0.92, r * 0.5, W, x, H + 0.6, -1, 32), at(onionDome(r, W), x, H + 0.6 + r * 0.5, -1), at(finial(r * 0.75), x, H + 0.6 + r * 0.5 + r * 1.8, -1));
  }
  return mergeByMaterial(g);
}

// The great gate (Darwaza-i-Rauza) at the south end of the garden, facing the tomb across it: red
// sandstone outlined in white marble, a deep iwan through its middle, smaller iwans either side on
// two storeys, octagonal towers at its corners under kiosks, and a row of eleven small domed kiosks
// along the top of each front. Its north face (+z towards the tomb is -z here) looks up the garden.
function greatGate() {
  const g = new THREE.Group(), R = M.red, W = M.marble, w = 41, h = 23, d = 30, kp = [], kd = [];
  g.add(box(w, h, d - 2.4, R, 0, 0, 0));
  for (const a of [0, Math.PI]) {
    g.add(onFace(iwan(10, 17, { m: R, trim: W, shade: M.redLight, depth: 2.4, frame: 1.6, top: 2.2, fill: 'room' }), a, (d - 2.4) / 2));
    for (const lat of [-12.5, 12.5]) for (const y of [0.8, 10.2]) g.add(onFace(at(niche(4.4, 7.2, true, 0.9, R, { frame: 0.6, top: 0.6, back: M.redLight }), 0, y, 0), a, (d - 2.4) / 2, lat));
    for (let k = 0; k < 11; k++) { const z = Math.cos(a) * ((d - 2.4) / 2 - 1), x = -15 + k * 3; kp.push([x, h + 0.8, z, 1.6, 1.6, 1.6]); kd.push([x, h + 2.4, z, 1.9, 1.5, 1.9]); }
  }
  g.add(inst(unitCyl(8), kp, W), inst(unitHemi(10), kd, W));
  g.add(box(w + 0.6, 0.8, d - 1.8, W, 0, h));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(2.4, 2.6, h + 3, R, sx * (w / 2), 0, sz * (d / 2 - 2.4), 8), at(mughalChhatri(2.4, 6.5, R, { domeM: W, arches: !detail.low, crescent: !detail.low }), sx * (w / 2), h + 3, sz * (d / 2 - 2.4)));
  return mergeByMaterial(g);
}

export function addDetails(f, g, { G0 = 60, GL = 300, GW = 300 } = {}) {
  const G1 = G0 + GL, gc = G0 + GL / 2;
  g.add(at(tag(greatGate(), 'gate'), 0, 0, G1 + 15));
  // The garden's red sandstone walls, with a pavilion in the middle of the east and west sides.
  for (const s of [-1, 1]) {
    g.add(box(2, 6, GL, M.red, s * (GW / 2 + 1), 0, gc), box(2.6, 0.5, GL, M.marble, s * (GW / 2 + 1), 6, gc));
    const pv = new THREE.Group();
    pv.add(box(24, 10, 14, M.red), box(24.6, 0.6, 14.6, M.marble, 0, 10, 0), at(iwan(7, 8, { m: M.red, trim: M.marble, shade: M.redLight, depth: 1.4, frame: 1, top: 1 }), 0, 0, 7 - 1.4));
    for (const x of [-9, 9]) pv.add(at(mughalChhatri(1.8, 5, M.red, { domeM: M.marble }), x, 10.6, 0));
    g.add(at(pv, s * (GW / 2 + 7), 0, gc).rotateY(-s * Math.PI / 2));
  }
  // The south wall runs out from either side of the great gate (41 m wide) to the corners.
  for (const s of [-1, 1]) g.add(box(GW / 2 - 21, 6, 2, M.red, s * (GW / 4 + 10.5), 0, G1 + 1), box(GW / 2 - 21, 0.5, 2.6, M.marble, s * (GW / 4 + 10.5), 6, G1 + 1));
  // The red sandstone terrace runs on either side of the tomb's platform to the mosque and the
  // jawab; the Yamuna flows behind, below a sandy bank.
  for (const s of [-1, 1]) {
    g.add(box(108, 1.5, 118, M.red, s * 113, 0, 0));
    // The mosque stands to the west (-x), its answer, the jawab, to the east.
    g.add(at(tag(mosque(), s < 0 ? 'mosque' : 'jawab'), s * 128, 1.5, 0).rotateY(-s * Math.PI / 2));
  }
  g.add(sheet(1400, 60, mat('#c8b48c', 0.95), 0, 0.05, -90), sheet(1400, 300, M.lake, 0, 0.1, -270));
  g.add(fountains(along(24, [0, G0 + 4], [0, G1 - 4]).filter(([, z]) => Math.abs(z - gc) > 18), { y: 0.35, h: 1.6 }));
  // Cypresses line the long channel; the sixteen beds are planted with fruit and shade trees.
  for (const x of [-9, 9]) g.add(trees(along(30, [x, G0 + 2], [x, G1 - 2]).filter(([, z]) => Math.abs(z - gc) > 19), { kind: 'cypress', seed: x > 0 ? 3 : 4, h: 9 }));
  const beds = scatter(64, [-GW / 2 + 6, GW / 2 - 6, G0 + 6, G1 - 6], { seed: 5, gap: 16, avoid: [[-14, 14, 0, 999], [-999, 999, gc - 14, gc + 14]] })
    .filter(([x, z]) => Math.abs(Math.abs(x) - GW / 4) > 6 && Math.abs(Math.abs(z - gc) - GL / 4) > 6);
  g.add(trees(beds.filter((_, i) => i % 2), { kind: 'mango', seed: 5 }), trees(beds.filter((_, i) => !(i % 2)), { kind: 'neem', seed: 6 }));
  g.add(asiBoard('Taj Mahal', 14, G1 - 8, 0, { line2: 'WORLD HERITAGE SITE' }));
}
