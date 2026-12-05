import * as THREE from 'three';
import { auto, tag, tagged } from '../anatomy.js';
import { M, mat, mesh, box, cyl, at, onFace, FACES, rng, flat, steppedPlan, planPrism, planBand, shikhara, pidaRoof, bell, kalash, flag, onionDome, nagaraProfile, PAINT, unitBox, unitCyl, inst, bulbPoints, V, hipRoof, doubleSided, photo, surface } from '../helpers.js';
import { frieze, mergeByMaterial, mouldings, templeNiche, pilasters, idol, placeAll, chhajja, railing, cuspedArchGeo, petalRing, rosette, windowFrame, jali } from './components.js';
import { templeDoorway, templePorch, steps, grandStair, doorFrame, doorLeaves, guardian } from './doorways.js';
import { lion, elephant, horse, nandi } from './animals.js';
import { detail } from '../detail.js';
import { figureGeo, kutaGeo, kuduGeo, instances, figureFrieze, miniSpireGeo, kuta, shala, figure, haraRow } from './sculpture.js';
const D_BRASS = mat('#b8913f', 0.35, 0.8);
const DARK_STONE = mat('#4a4541', 0.9);

// The shared temple builders, with real entrances: a Nagara temple's front porch, doorway and
// side doors, a mandapa's doors, and a passage through the base of a gopuram. Moved here from
// helpers.js, since they use the doorway parts in js/parts/doorways.js.

// A door opening for a wall `wallH` high: about half the wall, at most 4.4 m, half as wide as tall.
function doorSize(wallH) {
  const h = Math.min(4.4, Math.max(1.6, wallH * 0.55));
  return { w: h * 0.5, h };
}

// The Maratha-era Bhumija spire (Mahakaleshwar, Trimbakeshwar): on each face a central band climbs to the top, and the quarters
// between the bands are filled with rows of miniature spires, one row to each storey, diminishing
// upward. The spire is base w, height h, its foot at y = 0; prof is its taper.
export function bhumijaRows(w, h, prof, rows = 9) {
  const list = [];
  for (let i = 0; i < rows; i++) {
    const t = (i + 0.3) / rows, ww = w * prof(t), y = t * h, s = ww * 0.13;
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) for (const lat of [-0.37, 0.37]) {
      const c = Math.cos(a), sn = Math.sin(a), d = ww * 0.42 + s * 0.3, l = lat * ww;
      list.push([sn * d + c * l, y, c * d - sn * l, s, s * 1.5, s, a]);
    }
  }
  return list;
}
// Returned as [x, y, z, sx, sy, sz, ry] for instances(miniSpireGeo(), …), about the spire's axis.

// A North Indian (Nagara) temple along the z axis: the sanctum and its curved spire at z = 0,
// with halls (mandapas) stepping out towards +z. halls: [[width, wallHeight, roofTiers, 'pida' | 'dome']].
// The plinth is `apron` wider than the sanctum, so a broad hall can stand on it with room for side doors.
// friezeSpacing widens the spacing of the carved figures in the friezes (2 for phones: half as many).
// The front hall opens through a porch and a stepped doorway at the head of the stairs; the first
// hall has doors on both sides; a temple with no hall has its doorway in the sanctum.
// halls: [width, height, roof tiers, 'pida' or 'dome', storeys]. A hall of more than one storey is
// built by storeyedHall: floors of pillared galleries with cusped arches and balconies.
// base: the plinth follows the plan, apron / 2 out from the sanctum and each hall, in `tiers` tiers
// each standing further out, its outer corners cut back in two steps of `cut`, with carved bands;
// null for a single rectangular block. stair: options for the grandStair up the front (about 0.2 m
// to a step, side walls; foot, mid, top for its guardians); null for plain steps.
// sanctumStoreys: storeys of the sanctum's wall under the spire. Each one above the ground storey
// (w * 0.42 high) has a balcony ledge with railings, a niche with an image on each face and an eave.
// userData.sy is the height of the spire's foot. spireBands: the spire is cut into this many
// storeys by a moulded band at each (a Maha Meru spire's floors); 0 for none. nicheFigure(h, m):
// the image in the sanctum's outer niches (a guardian by default; a seated tirthankara on a Jain
// temple).
export function nagaraTemple({
  w = 12, h = 22, m, shade = m, spireM = m, plinth = 2, urus = 4, uruScale = 0.5,
  halls = [[14, 8, 4]], prof = nagaraProfile, flagM = M.saffron, hallM = m, crown = null, apron = 8, friezeSpacing = 1,
  base = { tiers: 2, cut: 0.8 }, stair = {}, sanctumStoreys = 1, spireBands = 0, nicheFigure = null, finialM = M.gold,
} = {}) {
  const g = new THREE.Group();
  const sw = w * 1.15;
  const wh = w * 0.7 + (sanctumStoreys - 1) * w * 0.42;
  g.add(tag(box(sw, wh, sw, m, 0, plinth, 0), 'garbhagriha'));
  const sy = plinth + wh;
  const spire = shikhara(w, h, spireM, prof, 16, finialM);
  g.add(at(spire, 0, sy, 0), at(crown || flag(Math.max(3, w * 0.45), flagM), 0, sy + spire.userData.top - 0.5, 0));
  // Bands round the spire at each storey, following its cross-shaped plan.
  for (let k = 1; k < spireBands; k++) {
    const t = k / spireBands, wt = w * prof(t), y = sy + t * h, bh = Math.max(0.3, h * 0.014);
    g.add(box(wt * 0.9, bh, wt * 0.9, spireM, 0, y, 0), box(wt * 1.05, bh, wt * 0.66, spireM, 0, y, 0), box(wt * 0.66, bh, wt * 1.05, spireM, 0, y, 0));
  }
  const ring = (n, dist, scale, hs) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (n === 4 ? 0 : Math.PI / n);
      g.add(onFace(at(tag(shikhara(w * scale, h * hs, spireM, prof, 10, finialM), 'urushringa'), 0, sy, 0), a, dist));
    }
  };
  if (urus >= 4) ring(4, w * 0.5, uruScale, 0.62);
  if (urus >= 8) ring(4, w * 0.72, uruScale * 0.62, 0.38);
  let z = sw / 2;
  const placed = [];
  for (const [hw, hh, tiers, kind = 'pida', storeys = 1] of halls) {
    z += hw / 2;
    placed.push({ hw, hh, zc: z, tiers, storeys, F: Math.max(4, hh * 0.65) });
    if (storeys > 1) { z += hw / 2; continue; }
    g.add(tagged('mandapa', box(hw, hh, hw, hallM, 0, plinth, z), box(hw + 0.8, 0.6, hw + 0.8, shade, 0, plinth + hh, z)));
    const ry = plinth + hh + 0.6;
    if (kind === 'dome') {
      g.add(cyl(hw * 0.36, hw * 0.36, hw * 0.12, hallM, 0, ry, z, 24), at(onionDome(hw * 0.36, spireM), 0, ry + hw * 0.12, z), at(kalash(hw * 0.12, finialM), 0, ry + hw * 0.12 + hw * 0.65, z));
    } else {
      const r = pidaRoof(hw * 0.95, hw * 0.4, tiers, Math.max(0.6, hw * 0.06), hallM, shade);
      g.add(at(r, 0, ry, z), at(bell(hw * 0.18, hallM), 0, ry + r.userData.top, z), at(kalash(hw * 0.12, finialM), 0, ry + r.userData.top + hw * 0.18, z));
    }
    z += hw / 2;
  }
  const a = apron / 2;
  if (base) {
    // The plan: the sanctum's block (barely clear of its back wall), then each hall's; the front
    // hall's runs on 6 to the head of the stair.
    const T = base.tiers ?? 2, step = Math.min(1.2, Math.max(0.3, plinth * 0.35)), th = plinth / T;
    const profile = [[-sw / 2 - Math.min(a, 1.5), sw / 2 + a], ...placed.map(({ hw, zc }) => [zc - hw / 2, hw / 2 + a]), [z + 6]];
    const plan = (grow) => steppedPlan(profile, { grow, cut: base.cut ?? 0.8 });
    const jagati = new THREE.Group();
    for (let k = 0; k < T; k++) {
      const grow = (T - 1 - k) * step;
      jagati.add(planPrism(plan(grow), k * th, th, shade));
      if (th >= 0.6) jagati.add(planBand(plan(grow), k * th + th * 0.3, th * 0.35, 0.05, frieze(shade)));
    }
    g.add(tag(jagati, 'jagati'));
  } else g.add(tag(box(sw + apron, plinth, z + sw / 2 + 6, shade, 0, 0, (z - sw / 2) / 2 + 3), 'jagati'));

  const e = new THREE.Group(), half = base && placed.length ? placed[0].hw / 2 + a : (sw + apron) / 2;
  let frontDoor = 0;
  let stairW = 6;
  if (placed.length) {
    // The main entrance: a porch in front of the front hall, with the doorway at its back.
    const last = placed[placed.length - 1], { hw } = last, hh = last.storeys > 1 ? last.F : last.hh, ds = doorSize(hh);
    const door = templeDoorway(ds.w, ds.h, { m: hallM });
    if (last.storeys === 1) e.add(at(door, 0, plinth, z));
    if (hw >= 9) {
      const pw = Math.min(hw - 1, Math.max(7.6, door.userData.outerW + 2.4));
      e.add(at(templePorch(pw, 4.2, Math.min(hh - 0.3, door.userData.outerH + 0.9), hallM, shade, finialM), 0, plinth, z));
      stairW = Math.max(6, pw * 0.75);
    }
    // Side doors into the first hall, with steps down from the plinth, where there is room.
    const first = placed[0], room = half - first.hw / 2;
    if (room >= 1.4) {
      const sd = doorSize(first.hh * 0.85);
      for (const s of [-1, 1]) if (first.storeys > 1) {
        const st = steps(4, plinth, Math.max(2, Math.ceil(plinth / 0.42)), shade);
        st.position.set(s * half, 0, first.zc);
        st.rotation.y = (s * Math.PI) / 2;
        e.add(st);
      } else {
        const side = templeDoorway(sd.w, sd.h, { m: hallM, guardians: false, depth: Math.min(1.1, room - 0.3) });
        side.position.set(s * first.hw / 2, plinth, first.zc);
        side.rotation.y = (s * Math.PI) / 2;
        e.add(side);
        const st = steps(side.userData.outerW + 0.6, plinth, Math.max(2, Math.ceil(plinth / 0.42)), shade);
        st.position.set(s * half, 0, first.zc);
        st.rotation.y = (s * Math.PI) / 2;
        e.add(st);
      }
    }
  } else {
    // A small shrine with no hall: the doorway is in the sanctum itself.
    const ds = doorSize(w * 0.7), door = templeDoorway(ds.w, ds.h, { m, guardians: w >= 7, hood: true, shakha: w >= 7 });
    e.add(at(door, 0, plinth, sw / 2));
    frontDoor = door.userData.outerW;
  }
  if (stair?.width) stairW = stair.width;
  if (stair) e.add(at(grandStair(plinth, stairW, shade, m, { cheek: Math.min(0.9, 0.25 + plinth * 0.25), ...stair }), 0, 0, z + 6));
  else e.add(at(steps(stairW, plinth, Math.max(3, Math.ceil(plinth / 0.42)), shade, 0.45), 0, 0, z + 6));
  g.add(mergeByMaterial(e));
  g.add(sanctumDetail(w, h, sw, plinth, prof, m, shade, spireM, friezeSpacing, sanctumStoreys, frontDoor, nicheFigure));
  // A band of carved figures along each side of every hall, parted round the side doors.
  // Halls of more than one storey, with doors on the faces that open: the front of the front hall and
  // the sides of the first, where it has side steps.
  placed.forEach(({ hw, zc, tiers, storeys, F }, i) => {
    if (storeys === 1) return;
    const doors = [...(i === placed.length - 1 ? [0] : []), ...(i === 0 && half - hw / 2 >= 1.4 ? [Math.PI / 2, -Math.PI / 2] : [])];
    const others = [[0, 0, sw / 2], ...placed.filter((_, k) => k !== i).map((p) => [0, p.zc, p.hw / 2])];
    g.add(at(storeyedHall(hw, Math.max(3, tiers), hallM, shade, { floors: storeys, F, doors, others, z0: zc }), 0, plinth, zc));
  });
  placed.forEach(({ hw, hh, zc, storeys }, i) => {
    if (storeys > 1) return;
    const fh = Math.min(1.2, hh * 0.16), gapW = i === 0 && half - hw / 2 >= 1.4 ? Math.max(3, doorSize(hh * 0.85).w * 2.4) : 0;
    for (const s of [-1, 1]) for (const [z0, z1] of gapW ? [[zc - hw / 2 + 0.3, zc - gapW / 2], [zc + gapW / 2, zc + hw / 2 - 0.3]] : [[zc - hw / 2 + 0.3, zc + hw / 2 - 0.3]]) {
      if (z1 - z0 < 1.5) continue;
      const fr = figureFrieze(z1 - z0, fh, hallM, { pitch: fh * 0.75 * friezeSpacing, kinds: ['standing', 'dancer'] });
      fr.position.set(s * hw / 2, plinth + hh * 0.62, (z0 + z1) / 2);
      fr.rotation.y = (s * Math.PI) / 2;
      g.add(fr);
      // On desktops (js/detail.js), a second register lower on the wall: musicians and attendants.
      if (!detail.low && hh * 0.62 - hh * 0.2 > fh * 1.6) {
        const lo = figureFrieze(z1 - z0, fh * 0.85, hallM, { pitch: fh * 0.7 * friezeSpacing, kinds: ['musician', 'standing', 'dancer'] });
        lo.position.set(s * hw / 2, plinth + hh * 0.2, (z0 + z1) / 2);
        lo.rotation.y = (s * Math.PI) / 2;
        g.add(lo);
      }
    }
  });
  g.userData.length = z;
  g.userData.sy = sy;
  return g;
}

// The finer detail of a Nagara sanctum (its front face hidden by the first hall, or, on a shrine
// with no hall, holding the doorway): the mouldings of its base (khura, kumbha and kalasha, stepping
// in as they rise), a band across the wall and a cornice under the spire; a niche on each outer face
// with an image in it, and smaller empty niches either side on a large temple; and the ribbed
// amalaka stones (bhumi-amalakas) on the corners of the spire, one at each of its storeys.
// doorW: the width of the doorway in the front face of a shrine with no hall, where the base
// mouldings stop either side of it (0 when a hall covers the front).
function sanctumDetail(w, h, sw, plinth, prof, m, shade, spireM, friezeSpacing = 1, storeys = 1, doorW = 0, nicheFigure = null) {
  const d = new THREE.Group(), g0 = w * 0.7, fu = w * 0.42, wh = g0 + (storeys - 1) * fu, u = Math.max(0.12, w * 0.018);
  // A small shrine (under 7 m) on a phone (js/detail.js), often one of many in a court: a plain
  // image in each niche rather than a sculpted guardian, and coarser amalakas, so a group of them
  // stays light. Desktops get the full carving.
  const small = w < 7 && detail.low;
  const base = [[0, 2 * u, 2 * u, shade], [2 * u, 1.5 * u, 1.4 * u], [3.5 * u, u, 0.9 * u, shade]], upper = [[g0 * 0.8, u, 0.7 * u], [wh - 1.6 * u - 0.02, 1.6 * u, 2 * u, shade]];
  if (!doorW) d.add(at(mouldings(sw, sw, [...base, ...upper], m), 0, plinth, 0));
  else {
    // Round three sides and either side of the doorway; the courses meet at the front corners.
    d.add(at(mouldings(sw, sw, upper, m), 0, plinth, 0));
    const side = (sw - doorW) / 2;
    for (const [y, ch, p, cm = m] of base) {
      d.add(box(sw + 2 * p, ch, p, cm, 0, plinth + y, -sw / 2 - p / 2));
      for (const s of [-1, 1]) {
        d.add(box(p, ch, sw, cm, s * (sw / 2 + p / 2), plinth + y, 0));
        if (side > 0.2) d.add(box(side + p, ch, p, cm, s * (sw / 2 + p - (side + p) / 2), plinth + y, sw / 2 + p / 2));
      }
    }
  }
  // The upper storeys: a balcony ledge round the wall with railings on the three free faces, a niche
  // with an image in the middle of every face, and an eave under the next floor.
  for (let k = 1; k < storeys; k++) {
    const y = plinth + g0 + (k - 1) * fu, b = Math.max(0.8, w * 0.08), nw = sw * 0.14, nh = fu * 0.55;
    d.add(box(sw + 2 * b, 0.35, sw + 2 * b, shade, 0, y - 0.35, 0));
    for (const a of FACES) {
      if (a !== 0) d.add(onFace(at(railing(sw + 2 * b - 0.4, 0.9, 0.18, m), 0, y, 0), a, sw / 2 + b - 0.12));
      d.add(onFace(at(templeNiche(nw, nh, m, { figure: idol(nh * 0.85, m) }), 0, y + fu * 0.18, 0), a, sw / 2));
      d.add(onFace(at(chhajja(sw + 2 * b, b, b * 0.4, 0.12, shade), 0, y + fu - 0.25, 0), a, sw / 2));
    }
  }
  const nw = sw * 0.17, nh = g0 * 0.42, ny = plinth + g0 * 0.24;
  // A band of carved figures round the foot of the wall, under the niches.
  const fh = Math.min(1.1, g0 * 0.2 - 4.6 * u);
  if (fh > 0.45) for (const a of [Math.PI, Math.PI / 2, -Math.PI / 2]) d.add(onFace(at(figureFrieze(sw - 0.6, fh, m, { pitch: fh * 0.75 * friezeSpacing, kinds: ['standing', 'dancer', 'standing', 'musician'] }), 0, plinth + 4.6 * u, 0), a, sw / 2));
  for (const a of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
    d.add(onFace(at(templeNiche(nw, nh, m, { figure: nicheFigure ? nicheFigure(nh * 0.85, m) : small ? idol(nh * 0.85, m) : guardian(nh * 0.88, m) }), 0, ny, 0), a, sw / 2));
    // The smaller niches either side hold images on desktops (js/detail.js), and stand empty on phones.
    if (sw > 10) for (const s of [-1, 1]) d.add(onFace(at(templeNiche(nw * 0.6, nh * 0.62, m, { figure: detail.low ? null : idol(nh * 0.62 * 0.85, m) }), 0, ny + nh * 0.12, 0), a, sw / 2, s * sw * 0.32));
  }
  const sy = plinth + wh, am = small ? new THREE.SphereGeometry(1, 10, 4) : new THREE.SphereGeometry(1, 16, 6);
  for (let k = 1; k <= 4; k++) {
    const t = k / 5, wt = w * prof(t), y = sy + t * h, r = wt * 0.085;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const o = mesh(am, spireM, sx * wt * 0.42, y, sz * wt * 0.42);
      o.scale.set(r, r * 0.42, r);
      d.add(o);
    }
  }
  return mergeByMaterial(d);
}

// A carved temple pillar h tall: a square base block, an octagonal shaft girdled by two carved
// bands, a cushion and a square capital.
export function carvedPillar(h, m) {
  const g = new THREE.Group();
  g.add(box(0.95, h * 0.12, 0.95, m), cyl(0.38, 0.42, h * 0.76, m, 0, h * 0.12, 0, 8));
  for (const t of [0.34, 0.6]) g.add(cyl(0.47, 0.47, h * 0.07, frieze(m), 0, h * t, 0, 8));
  g.add(cyl(0.5, 0.36, h * 0.06, m, 0, h * 0.88, 0, 8), box(0.95, h * 0.06, 0.95, m, 0, h * 0.94));
  return g;
}

// A pillared hall: a solid core inside a ring of columns, a slab and a stepped roof with a bell and
// kalash. doors: the faces (0 = +z, as onFace) that open, each with a doorway in the core and a gap
// in the columns in front of it.
export function mandap(w, h, roofCount, m, shade, doors = []) {
  const g = new THREE.Group();
  g.add(box(w - 3, h, w - 3, shade));
  const ds = doorSize(h), probe = templeDoorway(ds.w, ds.h, { m, guardians: false });
  const gap = probe.userData.outerW / 2 + 0.3;
  const n = Math.max(3, Math.round(w / 2.6)), cols = new THREE.Group();
  for (let i = 0; i <= n; i++) {
    const t = -w / 2 + 0.6 + (i / n) * (w - 1.2);
    for (const [x, z, a] of [[t, w / 2 - 0.6, 0], [t, -w / 2 + 0.6, Math.PI], [w / 2 - 0.6, t, Math.PI / 2], [-w / 2 + 0.6, t, -Math.PI / 2]]) {
      if (doors.some((d) => Math.abs(Math.atan2(Math.sin(d - a), Math.cos(d - a))) < 0.01) && Math.abs(t) < gap) continue;
      cols.add(at(carvedPillar(h, m), x, 0, z));
    }
  }
  g.add(mergeByMaterial(cols));
  if (doors.length) {
    const e = new THREE.Group();
    for (const a of doors) e.add(onFace(templeDoorway(ds.w, ds.h, { m, guardians: false }), a, (w - 3) / 2));
    g.add(mergeByMaterial(e));
  }
  g.add(box(w + 1, 1, w + 1, m, 0, h));
  const roof = pidaRoof(w * 0.92, w * 0.42, roofCount, 0.9, m, shade);
  g.add(at(roof, 0, h + 1, 0));
  const ry = h + 1 + roof.userData.top;
  g.add(at(bell(w * 0.2, m), 0, ry, 0));
  g.add(at(kalash(w * 0.12), 0, ry + w * 0.2, 0));
  return g;
}

// Small spires on the corners of each tier of a stepped roof made by pidaRoof(w0, w1, n, u).
export function tierSpires(w0, w1, n, u, y0, s = 0.75) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const w = w0 + (w1 - w0) * (i / Math.max(1, n - 1)), c = w / 2 - 0.4;
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) list.push([sx * c, y0 + i * u * 1.55 + u, sz * c, 0, s]);
  }
  return list;
}

// A hall of `floors` storeys, each F high, w square, its foot at y = 0. On each floor a gallery of carved pillars
// round a solid core, a cusped arch in each bay, the beam and floor above, and a chhajja round the
// outside; a balustrade between the pillars of the upper floors. Doors open on the ground floor on
// the faces in `doors`. Where the hall meets another (`others`: [x, z, half-width] in the frame
// that x0, z0 place this hall in), it has no pillars, arches or balustrade. Roofed by a spire of
// `roofs` stepped tiers with a bell stone and kalash.
export function storeyedHall(w, roofs, m, sh, { floors = 3, F = 5.5, doors = [], others = [], x0 = 0, z0 = 0 } = {}) {
  const g = new THREE.Group(), carved = new THREE.Group(), arches = [];
  const n = Math.max(3, Math.round(w / 2.6)), step = (w - 1.2) / n, e = w / 2 - 0.6, ph = F - 1;
  const free = (x, z) => !others.some(([ox, oz, oh]) => Math.abs(x0 + x - ox) < oh + 1 && Math.abs(z0 + z - oz) < oh + 1);
  const isDoor = (a) => doors.some((d) => Math.abs(Math.atan2(Math.sin(d - a), Math.cos(d - a))) < 0.01);
  const dh = Math.min(4.4, Math.max(1.6, F * 0.55));
  const gap = templeDoorway(dh * 0.5, dh, { m, guardians: false }).userData.outerW / 2 + 0.3;
  const on = (a, t) => [Math.sin(a) * e + Math.cos(a) * t, Math.cos(a) * e - Math.sin(a) * t];
  g.add(box(w - 3, floors * F, w - 3, sh));
  for (let f = 0; f < floors; f++) {
    const y = f * F, seen = new Set();
    for (const a of FACES) {
      const door = f === 0 && isDoor(a);
      for (let i = 0; i <= n; i++) {
        const t = -e + i * step, [x, z] = on(a, t), key = `${x.toFixed(2)},${z.toFixed(2)}`;
        if (!seen.has(key) && free(x, z) && !(door && Math.abs(t) < gap)) carved.add(at(carvedPillar(ph, m), x, y, z));
        seen.add(key);
        if (i === n) continue;
        const tm = t + step / 2, [bx, bz] = on(a, tm);
        if (!free(bx, bz) || (door && Math.abs(tm) < gap)) continue;
        arches.push([bx, y + ph, bz, a]);
        if (f) carved.add(onFace(at(railing(step - 0.95, 1, 0.2, m, 2), 0, y, 0), a, e, tm));
      }
    }
    g.add(box(w - 0.2, 1, w - 0.2, m, 0, y + ph));
    for (const a of FACES) carved.add(onFace(at(chhajja(w + 2.2, 1.1, 0.45, 0.14, m), 0, y + F - 0.2, 0), a, w / 2 - 0.1));
  }
  carved.add(placeAll(cuspedArchGeo(step - 0.9, 1.5), arches, m));
  for (const a of doors) carved.add(onFace(templeDoorway(dh * 0.5, dh, { m, guardians: false }), a, (w - 3) / 2));
  // The roof: a parapet course, the stepped spire with its corner spires, bell stone and kalash.
  const y = floors * F + 0.7, w0 = w * 0.9, w1 = w * 0.36, u = 0.85;
  g.add(box(w + 0.4, 0.7, w + 0.4, sh, 0, floors * F));
  const roof = pidaRoof(w0, w1, roofs, u, m, sh);
  g.add(at(roof, 0, y, 0));
  carved.add(placeAll(miniSpireGeo(), tierSpires(w0, w1, roofs, u, y, 0.9 + w * 0.02), m));
  const ry = y + roof.userData.top;
  g.add(at(bell(w * 0.15, m), 0, ry, 0), at(kalash(w * 0.1), 0, ry + w * 0.15, 0));
  g.add(mergeByMaterial(carved));
  return g;
}

// A straight wall `len` long along the x or z axis, centred at (x, z), h high and t thick, with
// openings where gates stand: gaps are [centre, width] along the wall's axis, in the same
// coordinates as x (for an x wall) or z (for a z wall). Lets a gopuram's passage open onto the
// courtyard instead of onto the wall running through it.
export function wallWithGaps(axis, len, h, t, m, gaps = [], x = 0, z = 0) {
  const g = new THREE.Group(), c0 = axis === 'x' ? x : z, end = c0 + len / 2;
  let start = c0 - len / 2;
  for (const [a, b] of gaps.map(([c, w]) => [c - w / 2, c + w / 2]).sort((p, q) => p[0] - q[0])) {
    if (a > start) g.add(axis === 'x' ? box(a - start, h, t, m, (a + start) / 2, 0, z) : box(t, h, a - start, m, x, 0, (a + start) / 2));
    start = Math.max(start, b);
  }
  if (end > start) g.add(axis === 'x' ? box(end - start, h, t, m, (end + start) / 2, 0, z) : box(t, h, end - start, m, x, 0, (end + start) / 2));
  return g;
}

// A Dravidian vimana: the tower over a South Indian sanctum, standing on y = 0. `tiers` square
// storeys (talas), each tierH high, a wall course and a cornice in `shade` standing proud of it,
// narrowing by `taper` of the base width w from the foot to the top storey. On the ledge of every
// storey but the last, the hara: miniature shrines, a kuta on each corner and a shala in the middle
// of each side. Then the griva (a short neck) and the crowning cap (sikhara), octagonal or round,
// and a kalash. Not a pidha roof: that is the Kalinga or mandapa roof of the north and east.
// userData.top is the height of the kalash's tip.
export function dravidaVimana(w, tiers, tierH, m, shade = m, { taper = 0.45, cap = 'octagon', capScale = 0.32, kalashM = m, kalashScale = 0.6 } = {}) {
  const g = new THREE.Group(), hara = new THREE.Group(), th = tierH;
  let y = 0;
  for (let i = 0; i < tiers; i++) {
    const tw = w * (1 - (taper * i) / tiers);
    g.add(box(tw, th * 0.72, tw, m, 0, y), box(tw + 0.8, th * 0.28, tw + 0.8, shade, 0, y + th * 0.72));
    const k = tw * 0.12;
    if (i < tiers - 1) {
      for (const x of [-1, 1]) for (const z of [-1, 1]) hara.add(at(kuta(k, m), x * (tw / 2 - k / 2), y + th, z * (tw / 2 - k / 2)));
      for (const a of FACES) hara.add(onFace(at(shala(tw * 0.32, k, m), 0, y + th, 0), a, tw / 2 - k / 2));
    }
    y += th;
  }
  g.add(tag(mergeByMaterial(hara), 'hara'));
  const r = w * capScale;
  g.add(tag(box(r * 1.2, th * 0.5, r * 1.2, shade, 0, y), 'griva'));
  y += th * 0.5;
  const oct = cap === 'octagon';
  const dome = mesh(new THREE.SphereGeometry(r, oct ? 8 : 20, oct ? 6 : 10, 0, Math.PI * 2, 0, Math.PI / 2), oct ? flat(m) : m, 0, y, 0);
  if (oct) dome.rotation.y = Math.PI / 8;
  const k = kalash(r * kalashScale, kalashM);
  g.add(tag(dome, 'sikhara'), at(k, 0, y + r, 0));
  g.userData.top = y + r + r * kalashScale * 1.12;
  return g;
}

// The gold flagstaff (dwajasthambha) h tall before the sanctum at (x, z): a moulded granite
// pedestal, a gilt shaft girdled by bands, a small square platform near the top with bells hanging
// from its corners, and a finial.
export function dwajasthambha(x, z, h) {
  const g = new THREE.Group(), ph = 1.8, sh = h - ph - 2.2;
  g.add(box(3, 0.6, 3, M.granite, 0, 0, 0), box(2.4, ph - 0.9, 2.4, M.granite, 0, 0.6, 0), box(2.8, 0.3, 2.8, M.granite, 0, ph - 0.3, 0));
  g.add(cyl(0.32, 0.5, sh, M.gild, 0, ph, 0, 12));
  for (let k = 1; k < 6; k++) g.add(cyl(0.55 - k * 0.035, 0.55 - k * 0.035, 0.22, M.gildDeep, 0, ph + (k / 6) * sh, 0, 12));
  const ty = ph + sh;
  g.add(box(1.6, 0.25, 1.6, M.gild, 0, ty, 0), box(1.1, 0.7, 1.1, M.gildDeep, 0, ty + 0.25, 0), box(1.7, 0.2, 1.7, M.gild, 0, ty + 0.95, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.05, 0.14, 0.3, M.gild, sx * 0.75, ty - 0.3, sz * 0.75, 8));
  g.add(at(kalash(0.9, M.gild), 0, ty + 1.15, 0));
  g.position.set(x, 0, z);
  return g;
}

// Dravidian gateway tower: a granite base with a passage running through it between stepped
// doorframes, its great doors standing open, then tapering storeys of painted stucco figures and
// a barrel-vault crown.
const paletteMats = new Map();
// cheap: the simplest stucco figure ('stuccoLow'), for phones (js/detail.js). By default the
// figures stand closer, with a kudu over every second bay, on desktops.
export function gopuram(w, d, h, tiers, seed, palette = PAINT, { pitch = detail.low ? 2.1 : 1.8, kuduEvery = detail.low ? 3 : 2, cheap = false } = {}) {
  if (!paletteMats.has(palette)) paletteMats.set(palette, palette.map((c) => mat(c, 0.75)));
  const pm = paletteMats.get(palette);
  const g = new THREE.Group(), R = rng(seed), figs = [], pilas = [], kudus = [], kutas = [];
  const bh = h * 0.2, pw = Math.max(2.6, w * 0.2), ph = bh * 0.85;
  // The base in two courses, split either side of the passage, and the block over it.
  const lw = (w - pw) / 2, uw = (w * 0.96 - pw) / 2;
  for (const s of [-1, 1]) {
    g.add(box(lw, bh * 0.3, d, M.graniteDark, s * (pw / 2 + lw / 2)));
    g.add(box(uw, bh * 0.7, d * 0.96, M.granite, s * (pw / 2 + uw / 2), bh * 0.3));
  }
  // The block over the passage stands 2 cm inside the courses either side, so their faces never meet.
  g.add(box(pw + 0.4, bh - ph, d * 0.96 - 0.04, M.granite, 0, ph));
  g.add(box(w * 1.02, bh * 0.08, d * 1.02, M.graniteDark, 0, bh));
  // The base's finer detail, on both faces (the upper course's set 1.5 cm proud of the passage's
  // door frames, whose backs lie in the same plane): mouldings along the plinth course, and on the upper
  // course a niche with an image either side of the passage, between pilasters.
  const bd = new THREE.Group(), nw = Math.min(uw * 0.3, 2.2), nh = bh * 0.7 * 0.52;
  for (const a of [0, Math.PI]) for (const sx of [-1, 1]) {
    const lo = sx * (pw / 2 + lw / 2), up = sx * (pw / 2 + uw / 2);
    for (const [y, t] of [[bh * 0.04, 0.1], [bh * 0.16, 0.06]]) bd.add(onFace(box(lw - 0.1, bh * 0.05, t, M.granite, 0, y, t / 2), a, d / 2 - 0.01, lo));
    bd.add(onFace(at(templeNiche(nw, nh, M.granite, { figure: idol(nh * 0.86, M.granite), crown: false }), 0, bh * 0.3 + bh * 0.7 * 0.2, 0), a, d * 0.48 + 0.015, up));
    bd.add(onFace(at(pilasters(uw * 0.84, 2, Math.min(0.5, uw * 0.06), bh * 0.66, 0.1, M.granite), 0, bh * 0.31, 0), a, d * 0.48 + 0.015, up));
    bd.add(onFace(box(uw - 0.1, bh * 0.04, 0.16, M.granite, 0, bh * 0.94, 0.08), a, d * 0.48 + 0.015, up));
  }
  g.add(mergeByMaterial(bd));
  // The passage: stepped frames at both ends, beams across its ceiling, the doors at its middle.
  const p = new THREE.Group(), bw = Math.min(0.45, Math.max(0.18, (bh * 1.08 - ph) / 3.4));
  for (const a of [0, Math.PI]) p.add(onFace(doorFrame(pw - 0.04, ph - 0.02, { bands: 3, bw, depth: 0.95, d0: 0.5, m: M.granite, carve: frieze(M.granite) }), a, d * 0.48));
  const nb = Math.max(2, Math.floor(d / 2.2));
  for (let k = 1; k < nb; k++) p.add(box(pw, 0.32, 0.4, M.graniteDark, 0, ph - 0.32, -d * 0.48 + (k / nb) * d * 0.96));
  p.add(doorLeaves(pw, ph * 0.93, { open: 1.42 }));
  p.add(box(pw, 0.16, 0.6, M.graniteDark, 0, 0, 0));
  g.add(mergeByMaterial(p));
  const th = (h * 0.68) / tiers;
  let y = bh * 1.08, tw = w, td = d;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    tw = w * (1 - 0.55 * t); td = d * (1 - 0.5 * t);
    g.add(box(tw, th * 0.74, td, M.stucco, 0, y));
    g.add(box(tw + 0.6, th * 0.26, td + 0.6, pm[(i + seed) % pm.length], 0, y + th * 0.74));
    // Each face of the storey: a figure in each bay between pilasters, a kudu over every third bay
    // along the cornice, and a kuta on each corner of the ledge above.
    const nx = Math.max(2, Math.floor(tw / pitch)), nz = Math.max(1, Math.floor(td / pitch));
    for (const [n, len, dist, axis] of [[nx, tw, td / 2, 'x'], [nz, td, tw / 2, 'z']]) for (const s of [-1, 1]) {
      const ry = axis === 'x' ? (s > 0 ? 0 : Math.PI) : (s > 0 ? Math.PI / 2 : -Math.PI / 2);
      const put = (lat, off) => (axis === 'x' ? [lat, s * (dist + off)] : [s * (dist + off), lat]);
      for (let k = 0; k < n; k++) {
        const lat = -len / 2 + (k + 0.5) * (len / n), [fx, fz] = put(lat, 0.24);
        figs.push([fx, y + th * 0.06, fz, 0.8, th * (0.5 + R() * 0.16), 0.45, ry]);
        const [px, pz] = put(-len / 2 + k * (len / n), 0.06);
        if (k) pilas.push([px, y, pz, axis === 'x' ? 0.22 : 0.12, th * 0.74, axis === 'x' ? 0.12 : 0.22]);
        if (k % kuduEvery === kuduEvery >> 1) { const [kx, kz] = put(lat, 0.33); kudus.push([kx, y + th * 0.8, kz, 1, 1, 1, ry]); }
      }
    }
    if (i < tiers - 1) for (const sx of [-1, 1]) for (const sz of [-1, 1]) kutas.push([sx * (tw / 2 - 0.3), y + th, sz * (td / 2 - 0.3), Math.min(1.4, th * 0.42), Math.min(1.4, th * 0.42) * 1.3, Math.min(1.4, th * 0.42), 0]);
    y += th;
  }
  const sr = td * 0.32, sl = tw * 0.92;
  const shala = mesh(new THREE.CylinderGeometry(sr, sr, sl, 18), M.stucco, 0, y + sr * 0.5, 0);
  shala.rotation.z = Math.PI / 2;
  g.add(shala);
  // The crowning vault's gable ends, each a horseshoe arch (kudu) round a mask, and a great kudu
  // window on its front and back.
  const cy = y + sr * 0.5, kd = new THREE.Group();
  for (const sx of [-1, 1]) {
    const k = mesh(new THREE.TorusGeometry(sr * 1.06, sr * 0.13, 6, 20, Math.PI * 1.3).rotateZ(-Math.PI * 0.15), M.stucco, sx * (sl / 2 + 0.05), cy, 0);
    k.rotation.y = Math.PI / 2;
    const mask = mesh(new THREE.SphereGeometry(sr * 0.35, 12, 8), pm[(seed + 2) % pm.length], sx * (sl / 2 + 0.02), cy + sr * 0.1, 0);
    mask.scale.x = 0.4;
    kd.add(k, mask);
  }
  for (const sz of [-1, 1]) {
    const k = mesh(new THREE.TorusGeometry(sr * 0.5, sr * 0.1, 6, 16, Math.PI * 1.3).rotateZ(-Math.PI * 0.15), M.stucco, 0, cy + sr * 0.05, sz * sr * 0.93);
    kd.add(k, mesh(new THREE.CircleGeometry(sr * 0.42, 16), M.recess, 0, cy + sr * 0.05, sz * (sr * 0.96 + 0.02)).rotateY(sz < 0 ? Math.PI : 0));
  }
  g.add(mergeByMaterial(kd));
  const nk = Math.max(3, Math.round(sl / 2.6) | 1);
  for (let k = 0; k < nk; k++) g.add(at(kalash(Math.min(2.2, sr * 0.9), M.gild), -sl / 2 + (k + 0.5) * (sl / nk), y + sr * 1.45, 0));
  // The painted stucco figures, in two poses, each in a colour of the palette.
  const c = new THREE.Color();
  for (const [pose, part] of cheap ? [['stuccoLow', 0], ['stuccoLow', 1]] : [['stucco', 0], ['stuccoArm', 1]]) {
    const mine = figs.filter((_, k) => k % 2 === part), im = instances(figureGeo(pose), mine, mat('#ffffff', 0.75));
    mine.forEach((_, k) => im.setColorAt(k, c.set(palette[Math.floor(R() * palette.length)])));
    g.add(im);
  }
  g.add(instances(unitBox(), pilas, M.stucco), instances(kuduGeo(), kudus, M.stucco), instances(kutaGeo(), kutas, M.stucco));
  return g;
}

// A temple gate on post-and-lintel lines: a gatehouse w × h × d (front face at z = d/2) with a
// passage pw × ph through it under a flat lintel, stepped frames on both faces, the leaves standing
// open inward at its middle, a paved floor, and optionally guardians or a pair of carved beasts
// before it: beasts 'lion', 'tiger' (the seated lion's figure: Puri's tiger gate carves them the
// same way), 'elephant' or 'horse'. lions: true is beasts: 'lion'.
export function trabeateGate(w, h, d, pw, ph, { m, trim = m, bands = 3, bw = Math.min(0.45, pw * 0.1), guardians = false, lions = false, beasts = lions ? 'lion' : null, open = 1.35 } = {}) {
  const g = new THREE.Group(), sw = (w - pw) / 2;
  for (const s of [-1, 1]) g.add(box(sw, h, d, m, s * (pw / 2 + sw / 2), 0, 0));
  g.add(box(pw + 0.2, h - ph, d, m, 0, ph, 0));
  for (const a of [0, Math.PI]) g.add(onFace(doorFrame(pw, ph, { bands, bw, depth: 0.7, d0: 0.3, m: trim }), a, d / 2));
  g.add(box(pw, 0.3, d, trim, 0, -0.28, 0));
  g.add(at(doorLeaves(pw * 0.996, ph * 0.97, { open, inward: true }), 0, 0.02, d * 0.1));
  const ow = pw / 2 + bands * bw;
  if (guardians) for (const s of [-1, 1]) g.add(at(guardian(Math.min(2.6, ph * 0.5), trim), s * (ow + 0.6), 0, d / 2 + 0.45));
  if (beasts) for (const s of [-1, 1]) {
    if (beasts === 'lion' || beasts === 'tiger') g.add(at(lion(Math.min(1.3, ph * 0.22), trim), s * (ow + 1.6), 0, d / 2 + 1.6));
    else if (beasts === 'elephant') { const e = Math.min(0.6, ph * 0.09); g.add(at(elephant(trim, e, { coarse: detail.low }), s * (ow + 1.4 + 1.8 * e), 0, d / 2 + 2.6 * e + 0.4)); }
    else if (beasts === 'horse') { const e = Math.min(0.6, ph * 0.09), o = horse(trim, { coarse: detail.low }); o.scale.setScalar(e); g.add(at(o, s * (ow + 1.2 + e), 0, d / 2 + 2.4 * e + 0.4)); }
  }
  return mergeByMaterial(g);
}

// A manastambha, the pillar of honour that stands before a Jain temple, h tall on y = 0 (17.6 m
// by default, as at Shravanabelagola): a base of three steps, a slender shaft girdled by carved
// bands, a lotus capital, and on it a small open pavilion of four posts under a pointed cap. With
// `images`, a seated tirthankara faces each way in the pavilion (the chaumukha).
export function manastambha(h = 17.6, m = M.marble, { images = false } = {}) {
  const p = new THREE.Group(), s = h / 17.6;
  for (let k = 0; k < 3; k++) p.add(box((5 - k * 1.2) * s, 0.6 * s, (5 - k * 1.2) * s, m, 0, k * 0.6 * s, 0));
  p.add(cyl(0.45 * s, 0.55 * s, 12 * s, m, 0, 1.8 * s, 0, 8));
  for (const y of [4, 7.5, 11]) p.add(cyl(0.62 * s, 0.62 * s, 0.4 * s, frieze(m), 0, y * s, 0, 8));
  p.add(at(petalRing(0.5 * s, 10, 1.0 * s, 0.6 * s, 0.6, m), 0, 13.8 * s, 0), box(1.8 * s, 0.3 * s, 1.8 * s, m, 0, 14.4 * s, 0));
  for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) p.add(cyl(0.08 * s, 0.08 * s, 1.4 * s, m, x * s, 14.7 * s, z * s, 6));
  p.add(box(2 * s, 0.3 * s, 2 * s, m, 0, 16.1 * s, 0), cyl(0, 0.9 * s, 1.2 * s, m, 0, 16.4 * s, 0, 8));
  if (images) for (const a of FACES) p.add(onFace(figure(0.9 * s, m, 'seated'), a, 0.3 * s).translateY(14.72 * s));
  p.userData.top = h;
  return mergeByMaterial(p);
}

// The carved timber gable (mukhappu) of a Kerala temple roof, as a small gabled dormer w wide and
// h high whose face stands at z = 0, its roof running back d into the slope it sits on (set it
// into a roof so the back is buried). A triangular face of carved boards in `wood`, framed by
// barge boards that run out past the eaves, under two roof slopes in `roofM`, with a brass kalash
// at the apex and a carved pendant hanging under it.
export function keralaGable(w, h, d, roofM, wood) {
  const g = new THREE.Group(), half = w / 2, ov = w * 0.12, t = Math.max(0.08, w * 0.02);
  const tri = new THREE.Shape();
  tri.moveTo(-half, 0); tri.lineTo(half, 0); tri.lineTo(0, h); tri.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.12, bevelEnabled: false }), frieze(wood), 0, 0, -0.14));
  // The slopes: each a board from the ridge down past the eave, over the face and back into the roof.
  const len = Math.hypot(half + ov, h * (1 + ov / half)), a = Math.atan2(h, half);
  for (const sgn of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0, h + t, 0);
    pivot.rotation.z = -sgn * a;
    // From the ridge out to the eave, and 0.4 m out over the face.
    pivot.add(box(len, t, d + 0.4, roofM, sgn * len / 2, -t, -d / 2 + 0.2));
    // The barge board along the face's edge, under the roof's front lip.
    pivot.add(box(len * 0.96, t * 1.6, 0.1, wood, sgn * len * 0.48, -t * 2.6, 0.3));
    g.add(pivot);
  }
  g.add(at(kalash(Math.max(0.25, w * 0.07), D_BRASS), 0, h + t, 0.05));
  g.add(cyl(0.02, Math.max(0.05, w * 0.025), h * 0.2, wood, 0, h * 0.62, 0.02, 6));
  return g;
}

// A deepmala, the lamp tower of the temples of Maharashtra, h tall on y = 0 (9 m by default): a
// stepped square base, a tapering octagonal shaft bristling with stone arms in staggered rings,
// a brass lamp cup on the tip of every arm, and a small cap with a kalash. The flames show at night.
// On phones (js/detail.js) the rings stand twice as far apart.
export function deepmala(h = 9, m = DARK_STONE, { lampM = D_BRASS } = {}) {
  const g = new THREE.Group(), u = h / 9, bh = 1.0 * u, sh = h - bh - 1.3 * u, r0 = 0.62 * u, r1 = 0.3 * u;
  g.add(box(2.6 * u, 0.5 * u, 2.6 * u, m), box(2 * u, 0.5 * u, 2 * u, m, 0, 0.5 * u));
  g.add(cyl(r1, r0, sh, m, 0, bh, 0, 8));
  const arms = [], cups = [], flames = [], step = (detail.low ? 1.1 : 0.55) * u, n = 8;
  for (let y = bh + 0.6 * u, k = 0; y < bh + sh - 0.3 * u; y += step, k++) {
    const r = r0 + (r1 - r0) * ((y - bh) / sh), len = 0.5 * u;
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
      arms.push([sa * (r + len / 2 - 0.05 * u), y, ca * (r + len / 2 - 0.05 * u), 0.13 * u, 0.13 * u, len, a]);
      const tx = sa * (r + len - 0.08 * u), tz = ca * (r + len - 0.08 * u);
      cups.push([tx, y + 0.13 * u, tz, 0.16 * u, 0.06 * u, 0.16 * u]);
      flames.push(V(tx, y + 0.24 * u, tz));
    }
  }
  g.add(inst(unitBox(), arms, m), inst(unitCyl(6), cups, lampM), bulbPoints(flames));
  const top = bh + sh;
  g.add(box(r1 * 3, 0.25 * u, r1 * 3, m, 0, top), cyl(r1 * 0.9, r1 * 1.4, 0.5 * u, m, 0, top + 0.25 * u, 0, 8), at(kalash(0.35 * u, M.gold), 0, top + 0.75 * u, 0));
  g.userData.top = h;
  return g;
}

// An open Nandi mandapa, the pavilion on a temple's axis where the bull lies facing the sanctum
// (towards -z): a moulded platform, a ring of eight carved pillars round the bull under a flat roof
// and a small stepped one with a kalash. w is the width of the pillared square, h the pillars'
// height; the bull is scaled to fit (s, as nandi()).
export function nandiMandapa(w, h, m, trim = m, { roofM = m, nandiM = m, s = w / 8.6 } = {}) {
  const g = new THREE.Group();
  g.add(box(w + 1.6, 1, w + 1.6, m), box(w + 0.6, 0.3, w + 0.6, trim, 0, 1));
  const cols = new THREE.Group();
  for (const px of [-1, 0, 1]) for (const pz of [-1, 0, 1]) if (px || pz) cols.add(at(carvedPillar(h, m), px * (w / 2 - 0.5), 1.3, pz * (w / 2 - 0.5)));
  g.add(mergeByMaterial(cols));
  g.add(box(w + 1.4, 0.8, w + 1.4, m, 0, 1.3 + h), box(w + 2, 0.3, w + 2, trim, 0, 2.1 + h));
  const roof = pidaRoof(w * 0.8, w * 0.36, 3, Math.max(0.5, w * 0.09), roofM, trim);
  g.add(at(roof, 0, 2.4 + h, 0), at(kalash(Math.max(0.5, w * 0.11), M.gold), 0, 2.4 + h + roof.userData.top, 0));
  g.add(at(nandi(nandiM, s), 0, 1.3, 0).rotateY(Math.PI));
  g.userData.top = 2.4 + h + roof.userData.top + w * 0.25;
  return g;
}

// The dress of a South Indian hall or shrine block w × d and h high, standing on y = 0: a moulded
// base (adhishthana), pilasters on every face, a curved eave (kapota) under the roof and, along its
// edges, a parapet (hara) of miniature shrines, a kuta at each corner and shalas between. Set it
// round a plain block of the same size. eaveM, haraM: the eave's and the parapet's materials.
export function dravidaDress(w, d, h, m, { eaveM = m, haraM = m, base = true, hara = true } = {}) {
  const g = new THREE.Group(), ks = Math.min(1.1, Math.max(0.6, Math.min(w, d) * 0.07));
  if (base) g.add(tag(mouldings(w, d, [[0, 0.45, 0.35], [0.45, 0.3, 0.18], [0.75, 0.35, 0.28]], m), 'adhishthana'));
  for (const a of FACES) {
    const side = Math.abs(Math.sin(a)) > 0.5, len = side ? d : w, dist = side ? w / 2 : d / 2;
    g.add(onFace(at(pilasters(len - 1.2, Math.max(2, Math.round(len / 2.6)), 0.55, h - 2.2, 0.14, m), 0, 1.15, 0), a, dist));
    g.add(onFace(at(tag(chhajja(len + 0.8, 1.1, 0.45, 0.14, eaveM), 'kapota'), 0, h - 0.2, 0), a, dist));
    if (hara && len > 4 * ks) g.add(onFace(at(haraRow(len - 2.4 * ks, ks, haraM), 0, h, 0), a, dist - 0.64 * ks));
  }
  if (hara) for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(kuta(ks, haraM), sx * (w / 2 - 0.64 * ks), h, sz * (d / 2 - 0.64 * ks)));
  return mergeByMaterial(g);
}

// ---- Regional forms: Kerala roofs and gateways, the chaitya arch, the Valabhi and shala roofs, the
// timber canopy of Himalayan spires, the broken spire of a ruin, the apsidal plan and the Kakatiya
// gateway. Each faces +z and stands on y = 0 unless it says otherwise.

// The materials of Kerala's temples and palaces: laterite, teak, clay tiles and brass.
const K_LATERITE = photo(mat('#99583c', 0.95), 'laterite');
const K_TEAK = photo(mat('#57381f', 0.7), 'timber');
const K_TILE = mat('#8e4630', 0.82);
const K_BRASS = mat('#c99a3a', 0.35, 0.8);

// A roof that runs round a courtyard (Kerala's nalukettu, a temple's cloister): from the outer
// eaves (W × D, ov beyond the walls) up to a ridge over the middle of each wing (wd deep), and down
// again to the eaves over the courtyard, with hips at the corners. One shell, drawn from both sides.
export function ringRoof(W, D, wd, ov, h, m) {
  const rect = (hw, hd, y) => [[-hw, y, -hd], [hw, y, -hd], [hw, y, hd], [-hw, y, hd]];
  const pos = [...rect(W / 2 + ov, D / 2 + ov, 0), ...rect(W / 2 - wd / 2, D / 2 - wd / 2, h), ...rect(W / 2 - wd - ov, D / 2 - wd - ov, 0)].flat(), idx = [];
  for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; idx.push(k, n, 4 + n, k, 4 + n, 4 + k, 4 + k, 4 + n, 8 + n, 4 + k, 8 + n, 8 + k); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const flatGeo = geo.toNonIndexed();
  flatGeo.computeVertexNormals();
  return mesh(flatGeo, doubleSided(m));
}

// A Kerala gateway (gopuram), w wide and d deep: a laterite storey with the passage through it, a
// timber storey with lattice screens over it, and three tiers of tiled roof, the upper two with
// carved gables (keralaGable) to front and back and a row of brass finials on the ridge.
export function keralaGopuram(w, d, { base = K_LATERITE, wood = K_TEAK, roof = K_TILE, brass = K_BRASS } = {}) {
  const g = new THREE.Group(), b = 5.2, pw = 4.2;
  g.add(box(w + 1, 0.8, d + 1, base));
  for (const s of [-1, 1]) g.add(box((w - pw) / 2, b, d, base, s * (w + pw) / 4, 0.8, 0));
  g.add(box(w, 0.6, d, base, 0, 0.8 + b - 0.01, 0));
  // The first roof, low and broad; the timber storey; the second and third roofs.
  const y1 = 0.8 + b + 0.6;
  g.add(at(hipRoof(w + 4, d + 4, 2, roof), 0, y1, 0));
  g.add(box(w - 3, 4.6, d - 2.6, wood, 0, y1 + 0.2, 0), box(w - 2.6, 0.3, d - 2.2, wood, 0, y1 + 4.5, 0));
  const lat = windowFrame(1.5, 1.6, wood, { shape: 'flat', screen: jali(wood), frame: 0.14 }), ls = new THREE.Group();
  for (const a of [0, Math.PI]) for (let k = -2; k <= 2; k++) ls.add(onFace(at(lat.clone(), 0, y1 + 2.4, 0), a, (d - 2.6) / 2 + 0.01, k * 2.1));
  g.add(mergeByMaterial(ls));
  const y2 = y1 + 4.8;
  g.add(at(hipRoof(w + 1.2, d + 1.6, 2.8, roof), 0, y2, 0));
  g.add(box(w - 6, 1.4, d - 4.6, wood, 0, y2 + 1.2, 0));
  const y3 = y2 + 2.6;
  g.add(at(hipRoof(w - 3, d - 2, 3.4, roof), 0, y3, 0));
  for (let k = -2; k <= 2; k++) g.add(at(kalash(0.32, brass), k * 1.2, y3 + 3.4 - 0.1, 0));
  // The gables in the second and third roofs.
  for (const a of [0, Math.PI]) {
    const g2 = keralaGable(5, 1.9, 2.6, roof, wood), g3 = keralaGable(3.8, 1.6, 2.2, roof, wood);
    g2.position.set(0, y2 + 0.6, Math.cos(a) * ((d + 1.6) / 2 - 0.6 * (d + 1.6) / 2 / 2.8 + 0.2)); g2.rotation.y = a;
    g3.position.set(0, y3 + 1.2, Math.cos(a) * ((d - 2) / 2 - 1.2 * (d - 2) / 2 / 3.4 + 0.2)); g3.rotation.y = a;
    g.add(g2, g3);
  }
  return g;
}

// A horseshoe arch-window (chandrashala) of radius r carved on a wall at z = 0: a thick ring open
// at the foot, a dark recess inside it, and a finial block above. Its centre at y = 0. depth: how
// far the ring stands out; recess: the material of the hollow (a dark stone by default).
export function chandrashala(r, m, depth = 0.4, recess = null) {
  const g = new THREE.Group(), arc = Math.PI * 1.45;
  const ring = mesh(new THREE.TorusGeometry(r, r * 0.16, 6, 28, arc), m);
  // The torus is drawn from +x anticlockwise: start it so that the gap is at the foot.
  ring.rotation.z = -Math.PI / 2 + (Math.PI * 2 - arc) / 2;
  ring.position.z = depth * 0.5;
  ring.scale.z = depth / (r * 0.32);
  g.add(ring);
  const disc = mesh(new THREE.CircleGeometry(r * 0.86, 24), recess || mat('#3e342b', 0.9), 0, 0, 0.03);
  g.add(disc, box(r * 0.5, r * 0.5, depth * 0.8, m, 0, r * 1.05, depth * 0.4));
  return g;
}

// The chaitya window (gavaksha) moulded in brick, as on the brick temples of Sirpur and Bhitargaon,
// w wide on a wall at z = 0 from y = 0: a dark round-headed recess in a ring, on two short jambs,
// with a little finial on its crown. hollow: the recess's material (give it a polygon offset, as it
// lies against the wall).
export function gavaksha(w, m, hollow) {
  const g = new THREE.Group(), r = w * 0.5;
  g.add(mesh(new THREE.CircleGeometry(r * 0.72, 12, 0, Math.PI), hollow, 0, r * 0.4, 0.04));
  g.add(box(r * 1.44, r * 0.4, 0.04, hollow, 0, 0, 0.02));
  g.add(at(mesh(new THREE.TorusGeometry(r * 0.84, r * 0.14, 4, 12, Math.PI), m), 0, r * 0.4, 0.06));
  for (const s of [-1, 1]) g.add(box(r * 0.26, r * 0.42, 0.12, m, s * r * 0.84, 0, 0.06));
  g.add(box(r * 0.22, r * 0.3, 0.1, m, 0, r * 1.25, 0.05));
  return g;
}

// A barrel (wagon) roof, the shala of a Dravidian rock-cut or early temple: the vault len long along
// x over a body d deep, its ridge with a row of finials, and at each gable end a great horseshoe arch
// (kudu) round a blind window. Its eaves at y = 0.
export function wagonRoof(len, d, m) {
  const g = new THREE.Group(), r = d / 2;
  const v = mesh(new THREE.CylinderGeometry(r, r, len, 16, 1, false, 0, Math.PI), m);
  v.rotation.z = Math.PI / 2;
  v.scale.set(1, 1, 1.25);
  g.add(v);
  // The ridge with its row of finials (stupis).
  g.add(box(len, 0.25, 0.5, m, 0, r * 1.25 - 0.08, 0));
  for (let k = 0; k < 7; k++) g.add(at(kalash(0.32, m), -len / 2 + 0.6 + (k / 6) * (len - 1.2), r * 1.25 + 0.15, 0));
  const kg = new THREE.TorusGeometry(r * 0.96, r * 0.13, 4, 14, Math.PI * 1.25).rotateZ(-Math.PI * 0.125);
  for (const s of [-1, 1]) {
    const k = mesh(kg, m, s * (len / 2 + 0.02), 0, 0);
    k.rotation.y = Math.PI / 2;
    k.scale.set(1, 1.2, 1);
    g.add(k);
  }
  return g;
}

// The timber canopy (chhatra) set over the amalaka of a Himalayan spire (Jageshwar): a short post,
// a square pyramidal roof w wide with a thin eave, and a small kalasha of `m` on its peak.
export function spireCanopy(w, m, wood = surface(mat('#4e3a2a', 0.85), 'ground')) {
  const g = new THREE.Group();
  g.add(cyl(w * 0.06, w * 0.08, w * 0.35, wood, 0, 0, 0, 8));
  g.add(box(w * 1.02, w * 0.05, w * 1.02, wood, 0, w * 0.35, 0), at(hipRoof(w * 1.3, w * 1.3, w * 0.32, wood), 0, w * 0.4, 0));
  g.add(at(kalash(w * 0.12, m), 0, w * 0.7, 0));
  return g;
}

// A Nagara spire w across its foot and h high (were it whole), in courses on the cross-shaped plan,
// of which only the lower `keep` fraction stands: the rest broken away, the top course left ragged
// with a few blocks of `rubble`. With keep 1 it ends in a ribbed amalaka of `amalakaM`. n: courses.
export function brokenSpire(w, h, keep, m, { n = 14, rubble = m, amalakaM = m } = {}) {
  const g = new THREE.Group(), sh = h / n, last = Math.max(2, Math.round(n * keep));
  for (let i = 0; i < last; i++) {
    const wi = w * nagaraProfile(i / n), y = i * sh, ragged = i === last - 1 && keep < 1;
    g.add(box(wi * 0.84, sh, wi * 0.84, m, 0, y, 0));
    if (!ragged) g.add(box(wi, sh * 0.8, wi * 0.6, m, 0, y, 0), box(wi * 0.6, sh * 0.8, wi, m, 0, y, 0));
    else g.add(box(wi * 0.6, sh * 0.6, wi * 0.4, rubble, wi * 0.12, y + sh, -wi * 0.1), box(wi * 0.35, sh * 0.9, wi * 0.5, rubble, -wi * 0.2, y + sh, wi * 0.08));
  }
  if (keep >= 1) {
    const top = w * nagaraProfile(1), ar = top * 0.64;
    g.add(box(top * 0.62, sh * 0.7, top * 0.62, m, 0, h, 0));
    const am = mesh(new THREE.SphereGeometry(ar, 24, 8), flat(amalakaM), 0, h + sh * 0.7 + ar * 0.42, 0);
    am.scale.y = 0.42;
    g.add(am);
  }
  return g;
}

// An apsidal plan, for planPrism and planBand: a rectangle w wide whose front (+z) is straight at
// z = z1 and whose back is a half circle of radius w / 2 ending at z = z0; [x, z] points round it,
// n segments to the half circle. The plan of a chaitya hall, and of the Durga temple at Aihole.
export function apsePlan(w, z0, z1, n = 14) {
  const r = w / 2, c = z0 + r, pts = [[r, z1], [-r, z1]];
  for (let k = 0; k <= n; k++) { const a = Math.PI - (k / n) * Math.PI; pts.push([Math.cos(a) * r, c - Math.sin(a) * r]); }
  return pts;
}

// A Kakatiya Kala Thoranam (Warangal): a free-standing gateway about 10 m high, its opening facing
// +z. Two frames, one behind the other: in each two square pillars on moulded bases, carved in
// bands, with a capital block; angled brackets spring from the pillars on both sides to carry a
// long lintel; over it a crest, a carved band with a raised panel and a medallion in its middle and
// the curled, upturned horns of makaras at its two ends; a kalasha on top. Cross-beams join the
// frames over the pillars. shade: the darker stone of the bases, beams and cornices.
export function kakatiyaThorana(m, shade = m) {
  const PX = 2.35, PZ = 1.1, LIN = 6.6, g = new THREE.Group(), S = m, Sd = shade;
  g.add(box(8.4, 0.45, 4.2, Sd), box(7.8, 0.2, 3.6, S, 0, 0.45));
  for (const x of [-PX, PX]) for (const z of [-PZ, PZ]) {
    // The pillar: a moulded base, a shaft square below and octagonal-cornered above, three carved
    // bands, a cushion and a capital block.
    g.add(box(1.35, 0.5, 1.35, Sd, x, 0.65, z), box(1.2, 0.3, 1.2, S, x, 1.15, z), box(1.0, 1.6, 1.0, S, x, 1.45, z));
    g.add(box(1.08, 0.5, 1.08, frieze(S), x, 3.05, z), box(0.96, 1.2, 0.96, S, x, 3.55, z), box(1.06, 0.45, 1.06, frieze(S), x, 4.75, z));
    g.add(box(0.92, 0.85, 0.92, S, x, 5.2, z), cyl(0.62, 0.5, 0.25, Sd, x, 6.05, z, 8), box(1.3, 0.3, 1.3, S, x, 6.3, z));
  }
  // The angled brackets (two per pillar, inward and outward) under the lintel.
  const brk = new THREE.Shape();
  brk.moveTo(0, 0); brk.lineTo(0, 1.2); brk.lineTo(1.25, 1.2); brk.lineTo(1.25, 0.95); brk.lineTo(0.32, 0); brk.closePath();
  const bg = new THREE.ExtrudeGeometry(brk, { depth: 0.6, bevelEnabled: false }).translate(0, 0, -0.3);
  for (const x of [-PX, PX]) for (const z of [-PZ, PZ]) for (const s of [-1, 1]) {
    const b = mesh(bg, S, x + s * 0.5, 5.4, z);
    if (s < 0) b.rotation.y = Math.PI;
    g.add(b);
  }
  // The lintels of the two frames, and the cross-beams over the pillars.
  for (const z of [-PZ, PZ]) g.add(box(8.6, 0.95, 1.05, S, 0, LIN, z), box(8.8, 0.2, 1.2, Sd, 0, LIN + 0.95, z));
  for (const x of [-PX, PX]) g.add(box(1.1, 0.9, 3.2, Sd, x, LIN + 0.02, 0));
  // The crests: a carved band, the raised middle panel and its medallion, the makara horns.
  const horn = new THREE.TorusGeometry(0.7, 0.22, 8, 14, Math.PI * 0.8);
  for (const z of [-PZ, PZ]) {
    const side = Math.sign(z);
    g.add(box(7.0, 0.8, 0.8, frieze(S), 0, LIN + 1.15, z), box(7.3, 0.15, 0.95, Sd, 0, LIN + 1.95, z));
    g.add(box(2.4, 1.45, 0.9, S, 0, LIN + 2.1, z), box(2.7, 0.2, 1.05, Sd, 0, LIN + 3.55, z));
    g.add(at(rosette(0.5, S, 12), 0, LIN + 2.82, z + side * 0.47).rotateY(side > 0 ? 0 : Math.PI));
    for (const s of [-1, 1]) {
      // The horn curls up and back in over the lintel's end, its tip turned inward.
      const h = mesh(horn, S, s * 3.35, LIN + 2.5, z);
      if (s < 0) h.rotation.y = Math.PI;
      g.add(h, box(1.0, 0.55, 0.75, S, s * 3.55, LIN + 1.95, z), box(0.5, 0.55, 0.5, S, s * 4.05, LIN + 2.4, z));
    }
    g.add(at(kalash(0.9, S), 0, LIN + 3.75, z));
  }
  return mergeByMaterial(g);
}

// Anatomy (js/anatomy.js): what these parts make is tagged as a component by default.
carvedPillar = auto(carvedPillar, 'column');
dravidaVimana = auto(dravidaVimana, 'vimana', { keep: true });
dwajasthambha = auto(dwajasthambha, 'flagstaff');
gopuram = auto(gopuram, 'gopuram', { keep: true });
keralaGopuram = auto(keralaGopuram, 'gopuram', { keep: true });
trabeateGate = auto(trabeateGate, 'gateway', { keep: true });
manastambha = auto(manastambha, 'manastambha');
keralaGable = auto(keralaGable, 'gable');
deepmala = auto(deepmala, 'deepmala');
nandiMandapa = auto(nandiMandapa, 'nandi', { keep: true });
kakatiyaThorana = auto(kakatiyaThorana, 'torana');
chandrashala = auto(chandrashala, 'gavaksha');
gavaksha = auto(gavaksha, 'gavaksha');
brokenSpire = auto(brokenSpire, 'shikhara');
wagonRoof = auto(wagonRoof, 'vault');
mandap = auto(mandap, 'mandapa', { keep: true });

/* ---------- parts named by the Anatomy view ---------- */

// An amalaka: the ribbed stone disc that caps a northern spire, r in radius, on a short neck,
// standing on y = 0.
export function amalaka(r, m, { ribs = 24 } = {}) {
  const g = new THREE.Group(), geo = new THREE.SphereGeometry(r, ribs * 2, 10), p = geo.attributes.position;
  // The ribs: the rim drawn in and out round the disc.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), f = 1 + 0.07 * Math.cos(Math.atan2(z, x) * ribs);
    p.setX(i, x * f);
    p.setZ(i, z * f);
  }
  geo.computeVertexNormals();
  const disc = mesh(geo, m, 0, r * 0.3 + r * 0.42, 0);
  disc.scale.y = 0.42;
  g.add(cyl(r * 0.62, r * 0.7, r * 0.3, m, 0, 0, 0, 24), disc);
  return g;
}

// A sukanasa: the gabled front that stands out from a spire over the vestibule, w wide and h
// high: a stepped block carrying a great horseshoe arch. Faces +z, its back at z = 0.
export function sukanasa(w, h, m, shade = m) {
  const g = new THREE.Group(), d = w * 0.35;
  g.add(box(w, h * 0.34, d, m, 0, 0, d / 2), box(w * 1.06, h * 0.05, d + 0.2, shade, 0, h * 0.34, d / 2));
  g.add(box(w * 0.78, h * 0.2, d * 0.8, m, 0, h * 0.39, d * 0.4), box(w * 0.84, h * 0.04, d * 0.8 + 0.2, shade, 0, h * 0.59, d * 0.4));
  g.add(at(chandrashala(w * 0.3, m, d * 0.5, shade), 0, h * 0.63, d * 0.35));
  return g;
}

// A temple tank w × d: a stone kerb h high, flights of steps down to the water on all four sides
// (n treads, each `tread` deep), and the water. Centred on the origin, the ground at y = 0.
export function templeTank(w, d, m, { h = 2.4, n = 6, tread = 0.9, waterM = M.water } = {}) {
  const g = new THREE.Group(), rise_ = (h - 0.4) / n;
  for (let k = 0; k <= n; k++) {
    const iw = w - 2 * k * tread, id = d - 2 * k * tread, hh = h - k * rise_;
    for (const s of [-1, 1]) g.add(box(iw, hh, tread, m, 0, 0, s * (id / 2 - tread / 2)), box(tread, hh, id - 2 * tread, m, s * (iw / 2 - tread / 2), 0, 0));
  }
  const ww = w - 2 * (n + 1) * tread, wd = d - 2 * (n + 1) * tread;
  g.add(box(ww, 0.3, wd, waterM, 0, 0, 0));
  return g;
}
amalaka = auto(amalaka, 'amalaka');
sukanasa = auto(sukanasa, 'sukanasa');
templeTank = auto(templeTank, 'tank');
