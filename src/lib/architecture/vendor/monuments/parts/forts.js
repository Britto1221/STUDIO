import * as THREE from 'three';
import { auto } from '../anatomy.js';
import { M, mesh, box, cyl, at, onFace, archWall, rise, hemi, finial, inst, unitBox, unitCyl } from '../helpers.js';
import { detail } from '../detail.js';
import { archRing, hood, merlons, mergeByMaterial, bracketGeo } from './components.js';
import { doorLeaves, interior } from './doorways.js';
import { pierced } from './mughal.js';

// Fort and city gates. A gate here is a gatehouse w wide, h high and d deep (centred on its own
// position, front face at z = d/2, facing +z) with a real arched passage aw × ah running through it.
// Inside the passage: guard niches cut into both side walls, and at its middle two great timber
// leaves with iron spikes against war elephants, standing open inward against the walls. Options:
// - iwan: { w, h, depth }, a deep arched recess with a half-dome at the front, at whose back the
//   passage opens (as at the Lahori Gate);
// - through: false ends the passage at a dim inner doorway instead of running through;
// - towers: { r, h, cap: 'dome' | 'merlons', seg }, a tower at each front corner;
// - crest: merlons along the top; ramp: [rise, run], a ramp up to the sill from the ground in front;
// - box: a machicolation over the arch.
export function fortGate(w, h, d, aw, ah, {
  m, trim = m, pointed = true, iwan = null, through = true, open = 1.3, niches = true, crest = true,
  towers = null, ramp = null, spikes = true, leafM = undefined, box: mbox = false,
} = {}) {
  const g = new THREE.Group();
  const id = iwan ? iwan.depth : 0, pd = d - id, pz = -d / 2 + pd / 2;
  const nd = niches ? Math.min(0.9, aw * 0.18) : 0, W = aw + 2 * nd;
  const s = ah - rise(aw / 2, pointed), AH = s + rise(W / 2, pointed);
  // The passage block, its arch nd wider each side than the passage, for the guard niches.
  g.add(at(archWall(w, h, pd, W, AH, pointed, m), 0, 0, pz));
  if (nd > 0) {
    const nw = Math.min(1.5, pd * 0.16), nh = Math.min(2.8, s - 0.5);
    const holes = nh > rise(nw / 2, true) + 0.4 ? [[-pd * 0.3, 0.3, nw, nh], [pd * 0.3, 0.3, nw, nh]] : [];
    for (const sx of [-1, 1]) {
      const skin = pierced(pd, s, holes, nd, m);
      skin.rotation.y = -sx * Math.PI / 2;
      skin.position.set(sx * (aw / 2 + nd), 0, pz);
      g.add(skin);
    }
  }
  // Mouldings round the passage mouths.
  const band = Math.min(0.4, aw * 0.06);
  g.add(at(archRing(W, AH, pointed, band, 0.08, trim), 0, 0, pz + pd / 2));
  if (through) {
    const r = at(archRing(W, AH, pointed, band, 0.08, trim), 0, 0, pz - pd / 2);
    r.rotation.y = Math.PI;
    g.add(r);
  } else {
    g.add(at(interior(W, AH, 0.12, 0.08), 0, 0, -d / 2 + 0.03));
  }
  // A paved floor through the passage, its top just above the ground.
  g.add(box(W - 0.02, 0.3, d - 0.02, trim, 0, -0.28, 0));
  // The spiked leaves, a little in front of the middle of the passage, and the threshold under them.
  const dz = pz + pd * 0.12;
  g.add(at(doorLeaves(aw * 0.996, s * 0.97, { open, inward: true, spikes, ...(leafM ? { m: leafM } : {}) }), 0, 0.12, dz));
  g.add(box(aw, 0.12, 0.7, trim, 0, 0, dz));
  if (iwan) {
    const fz = d / 2 - id;
    g.add(at(pierced(w, h, [[0, 0, iwan.w, iwan.h]], id, m, pointed), 0, 0, fz));
    g.add(at(hood(iwan.w * 0.995, iwan.h * 0.995, pointed, id, m), 0, 0, fz));
    g.add(at(archRing(iwan.w, iwan.h, pointed, Math.min(0.45, iwan.w * 0.035), 0.08, trim), 0, 0, d / 2));
  }
  if (crest) g.add(at(merlons(w - 0.4, Math.min(0.9, w * 0.05), Math.min(1.2, w * 0.065), 0.5, m, 0.35), 0, h, d / 2 - 0.3));
  // box: a machicolation over the arch, high on the gate's face, to guard its mouth.
  if (mbox) { const ms = Math.min(1.4, aw / 3.4); g.add(machicolations([[0, Math.min(h - 2.4 * ms, AH + (h - AH) * 0.45), d / 2, 0, ms]], m, trim)); }
  if (towers) {
    const { r, h: th, cap = 'dome', seg = 8 } = towers;
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 + r * 0.45), z = d / 2 - r * 0.6;
      g.add(cyl(r, r * 1.08, th, m, x, 0, z, seg), cyl(r * 1.12, r * 1.12, 0.35, trim, x, th * 0.55, z, seg));
      g.add(cyl(r * 1.15, r * 1.15, 0.45, trim, x, th - 0.47, z, seg));
      if (cap === 'dome') g.add(at(hemi(r * 0.9, m, 20), x, th, z), at(finial(r * 0.9), x, th + r * 0.88, z));
      else {
        const n = Math.max(6, Math.round(r * 2.6));
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          g.add(box(0.7, 1, 0.5, m, x + Math.sin(a) * r * 0.95, th, z + Math.cos(a) * r * 0.95).rotateY(a));
        }
      }
    }
  }
  if (ramp) {
    const [rise_, run] = ramp, sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(run, 0); sh.lineTo(0, rise_); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: aw + 1, bevelEnabled: false });
    geo.rotateY(-Math.PI / 2);
    geo.translate((aw + 1) / 2, -rise_, d / 2);
    g.add(mesh(geo, trim));
  }
  return mergeByMaterial(g);
}

// The finer detail of a round tower or bastion, rb in radius at its foot and rt at its top, h tall
// (on y = 0, centred on its own axis): a battered plinth course, moulded string courses, and arrow
// slits in rings of n between them, staggered from one ring to the next.
export function towerDetail(rb, rt, h, m, trim = m, { n = 8, seg = 24, courses = [0.34, 0.68], slits = [0.2, 0.5, 0.82] } = {}) {
  const g = new THREE.Group(), r = (y) => rb + ((rt - rb) * y) / h;
  g.add(cyl(rb * 1.04, rb * 1.08, Math.min(1.2, h * 0.05), trim, 0, 0, 0, seg));
  for (const t of courses) { const y = t * h, rr = r(y) + Math.max(0.08, rb * 0.025); g.add(cyl(rr, rr, Math.min(0.5, h * 0.025), trim, 0, y, 0, seg)); }
  // On a polygonal tower (seg of 12 or fewer sides) the slits sit at the middle of its faces.
  const poly = seg <= 12, ap = poly ? Math.cos(Math.PI / seg) : 1;
  if (poly) n = seg;
  const sw = Math.min(0.35, rb * 0.08), sh = Math.min(1.4, h * 0.07);
  slits.forEach((t, i) => {
    const y = t * h;
    for (let k = 0; k < n; k++) {
      const a = ((k + (poly ? 0.5 : (i % 2) * 0.5)) / n) * Math.PI * 2, rr = r(y + sh / 2) * ap + 0.012;
      g.add(onFace(box(sw, sh, 0.05, M.recess, 0, y, 0), a, rr));
    }
  });
  return mergeByMaterial(g);
}

// A row of arrow slits along x on a wall face at z = 0: n slits w × h over len, from height y.
export function slitRow(len, n, y, w, h) {
  const g = new THREE.Group();
  for (let k = 0; k < n; k++) g.add(box(w, h, 0.05, M.recess, -len / 2 + ((k + 0.5) / n) * len, y, 0.02));
  return g;
}

/* ---------- ramparts ---------- */
// A merlon one unit wide, high and deep with a pointed head, standing on y = 0: few triangles, as
// a long wall carries hundreds of them.
function plainMerlon() {
  const sh = new THREE.Shape();
  sh.moveTo(-0.5, 0); sh.lineTo(0.5, 0); sh.lineTo(0.5, 0.62); sh.lineTo(0, 1); sh.lineTo(-0.5, 0.62); sh.closePath();
  return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
}

// The battlements of a curtain wall built as a run of plain lengths, each [x, y, z, len, h, t, ry]
// as given to inst() (the hill forts' walls: Mehrangarh, Jaisalmer, Chittorgarh). On the outer edge
// of each length's top (the side away from `centre`): a parapet course, pointed merlons along it,
// and below it a projecting string course and a row of arrow slits; on the inner edge, the low kerb
// of the wall walk. All instanced. size scales the parts (1: merlons 1.1 m wide and 1.3 high).
// On phones: merlons twice as far apart, and no slits or kerb.
export function rampart(segs, m, { trim = m, size = 1, centre = [0, 0], course = true, slits = true, kerb = true, every = 1, loopholes = true, boxes = 0 } = {}) {
  const g = new THREE.Group(), low = detail.low, s = size;
  const parapets = [], merlons = [], courses = [], loops = [], kerbs = [], guns = [], mach = [];
  const pitch = 1.9 * s * (low ? 2 : 1) * every;
  for (const seg of segs) {
    const [mx, y, mz, len, h, t, ry = 0] = seg;
    const ux = Math.cos(ry), uz = -Math.sin(ry);
    let nx = Math.sin(ry), nz = Math.cos(ry);
    if (nx * (mx - centre[0]) + nz * (mz - centre[1]) < 0) { nx = -nx; nz = -nz; }
    const top = y + h, o = t / 2, put = (out, along = 0) => [mx + nx * out + ux * along, mz + nz * out + uz * along];
    const [px, pz] = put(o - 0.25 * s);
    parapets.push([px, top, pz, len, 0.7 * s, 0.5 * s, ry]);
    const n = Math.max(1, Math.round(len / pitch));
    for (let k = 0; k < n; k++) {
      const along = ((k + 0.5) / n - 0.5) * len, [x, z] = put(o - 0.25 * s, along);
      merlons.push([x, top + 0.7 * s, z, 1.1 * s, 1.3 * s, 0.5 * s, ry]);
      // A gun-loop through the merlon: a dark slit on its outer face.
      if (loopholes && !low) { const [gx, gz] = put(o + 0.015, along); guns.push([gx, top + 0.95 * s, gz, 0.14 * s, 0.5 * s, 0.03, ry]); }
      if (slits && !low && k % 2 === 0) { const [lx, lz] = put(o + 0.02, along); loops.push([lx, top - 4.2 * s, lz, 0.24 * s, 1.6 * s, 0.06, ry]); }
    }
    if (course) { const [cx, cz] = put(o + 0.1); courses.push([cx, top - 1.5 * s, cz, len, 0.4 * s, 0.3, ry]); }
    // A machicolation in the middle of every `boxes`th length, hung from the parapet.
    if (boxes && segs.indexOf(seg) % boxes === 0) { const [bx, bz] = put(o); mach.push([bx, top - 0.05 * s, bz, Math.atan2(nx, nz), s]); }
    if (kerb && !low) { const [kx, kz] = put(-o + 0.2 * s); kerbs.push([kx, top, kz, len, 0.5 * s, 0.4 * s, ry]); }
  }
  const add = (geo, list, mm, shadow) => { if (!list.length) return; const im = inst(geo, list, mm); im.castShadow = shadow; g.add(im); };
  add(unitBox(), parapets, m, true);
  add(plainMerlon(), merlons, m, true);
  add(unitBox(), courses, trim, false);
  add(unitBox(), loops, M.recess, false);
  add(unitBox(), kerbs, m, false);
  add(unitBox(), guns, M.recess, false);
  if (mach.length) g.add(machicolations(mach, m, trim));
  return g;
}

// Machicolations: boxes projecting from the head of a wall, through whose floors defenders dropped
// stones and oil on attackers at its foot. Each, at [x, y, z, facing, size], has its back against
// the wall face and its floor at y: three corbels under it, a slot along its floor, a gun-loop in its
// front, a coping and two merlons. size 1: 3.2 m wide, 1.8 high, 1.1 out. All instanced, so a whole
// circuit of walls costs a few draw calls.
export function machicolations(list, m, trim = m) {
  const g = new THREE.Group(), bodies = [], copes = [], heads = [], slots = [], loops = [], corbels = [];
  for (const [x, y, z, a, s = 1] of list) {
    const sa = Math.sin(a), ca = Math.cos(a), P = (out, lat = 0) => [x + sa * out + ca * lat, z + ca * out - sa * lat];
    const [bx, bz] = P(0.55 * s), [fx, fz] = P(1.115 * s), [sx, sz] = P(0.7 * s);
    bodies.push([bx, y, bz, 3.2 * s, 1.8 * s, 1.1 * s, a]);
    copes.push([bx, y + 1.8 * s, bz, 3.4 * s, 0.22 * s, 1.3 * s, a]);
    for (const lat of [-0.85, 0.85]) { const [hx, hz] = P(0.85 * s, lat * s); heads.push([hx, y + 2.02 * s, hz, 0.9 * s, 0.9 * s, 0.45 * s, a]); }
    slots.push([sx, y - 0.012, sz, 2.6 * s, 0.03, 0.3 * s, a]);
    loops.push([fx, y + 0.6 * s, fz, 0.16 * s, 0.6 * s, 0.03, a]);
    for (const lat of [-1.2, 0, 1.2]) { const [cx, cz] = P(0, lat * s); corbels.push([cx, y, cz, s, s, s, a]); }
  }
  const brk = bracketGeo(1.1, 1.0, 0.35);
  g.add(inst(unitBox(), bodies, m), inst(unitBox(), copes, trim), inst(plainMerlon(), heads, m), inst(unitBox(), slots, M.recess), inst(unitBox(), loops, M.recess), inst(brk, corbels, trim));
  return g;
}

// The crowns of round bastions, [x, top, z, r] each: a projecting cornice under the top and a ring
// of merlons round it. size as in rampart().
export function bastionCrowns(list, m, { trim = m, size = 1, seg = 16 } = {}) {
  const g = new THREE.Group(), merlons = [], cornices = [], guns = [], s = size, step = detail.low ? 2 : 1;
  for (const [x, top, z, r] of list) {
    cornices.push([x, top - 1.3 * s, z, 2 * r + 0.5 * s, 0.45 * s, 2 * r + 0.5 * s]);
    const n = Math.max(6, Math.round((2 * Math.PI * r) / (1.9 * s)));
    for (let k = 0; k < n; k += step) {
      const a = (k / n) * Math.PI * 2;
      merlons.push([x + Math.sin(a) * (r - 0.3 * s), top, z + Math.cos(a) * (r - 0.3 * s), 1.1 * s, 1.3 * s, 0.5 * s, a]);
      // Its gun-loop, on desktops.
      if (!detail.low) guns.push([x + Math.sin(a) * (r - 0.035 * s), top + 0.25 * s, z + Math.cos(a) * (r - 0.035 * s), 0.14 * s, 0.5 * s, 0.03, a]);
    }
  }
  g.add(inst(unitCyl(seg), cornices, trim), inst(plainMerlon(), merlons, m));
  if (guns.length) g.add(inst(unitBox(), guns, M.recess));
  return g;
}

// A length of battered wall, 1 × 1 × 1 standing on y = 0, for instancing with inst(): both faces
// lean in, so its top is `top` as thick as its foot, as the walls of Tughlaqabad lean back from
// their footings. Shared between calls with the same taper.
const battered = new Map();
export function batteredGeo(top = 0.55) {
  if (battered.has(top)) return battered.get(top);
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) p.setZ(i, p.getZ(i) * top);
  geo.computeVertexNormals();
  battered.set(top, geo);
  return geo;
}

// The plan of an arrowhead (angle) bastion of a European trace, at corner i of a curtain whose
// corners are pts ([x, z], in order): two flanks running `flank` along the curtain either side,
// stepping out `shoulder`, and two faces meeting at a salient `point` out along the corner's
// bisector. Five [x, z] points, for planPrism().
export function arrowBastion(pts, i, { flank = 12, shoulder = 9, point = 22 } = {}) {
  const n = pts.length, [vx, vz] = pts[i], [px, pz] = pts[(i + n - 1) % n], [qx, qz] = pts[(i + 1) % n];
  const la = Math.hypot(px - vx, pz - vz), lb = Math.hypot(qx - vx, qz - vz);
  const ax = (px - vx) / la, az = (pz - vz) / la, bx = (qx - vx) / lb, bz = (qz - vz) / lb;
  let ox = -(ax + bx), oz = -(az + bz);
  const ol = Math.hypot(ox, oz);
  ox /= ol; oz /= ol;
  const F = flank, S = shoulder, P = point;
  return [[vx + ax * F, vz + az * F], [vx + ax * F + ox * S, vz + az * F + oz * S], [vx + ox * P, vz + oz * P], [vx + bx * F + ox * S, vz + bz * F + oz * S], [vx + bx * F, vz + bz * F]];
}

// Anatomy (js/anatomy.js): what these parts make is tagged as a component by default.
fortGate = auto(fortGate, 'gateway', { keep: true });
rampart = auto(rampart, 'rampart', { keep: true });
bastionCrowns = auto(bastionCrowns, 'bastion');
towerDetail = auto(towerDetail, 'bastion');
slitRow = auto(slitRow, 'loophole');

/* ---------- parts named by the Anatomy view ---------- */

// A barbican: the walled court thrown forward of a gate, w wide, d deep and h high, a round tower
// at each front corner and the way in through one side, so the approach has to turn. Its open
// back (z = 0) stands against the fort wall; its front faces +z.
export function barbican(w, d, h, m, trim = m) {
  const g = new THREE.Group(), t = Math.max(1.6, h * 0.22), gw = Math.min(d * 0.4, 5);
  g.add(box(w, h, t, m, 0, 0, d - t / 2), at(merlons(w - 2, 0.7, 1, 0.35, trim), 0, h, d - 0.3));
  // The side walls: the right-hand one parted for the gate.
  g.add(box(t, h, d - t, m, -w / 2 + t / 2, 0, (d - t) / 2));
  const side = (d - t - gw) / 2;
  for (const s of [-1, 1]) g.add(box(t, h, side, m, w / 2 - t / 2, 0, (d - t) / 2 + s * (gw / 2 + side / 2)));
  g.add(box(t, h * 0.3, gw, m, w / 2 - t / 2, h * 0.7, (d - t) / 2));
  for (const s of [-1, 1]) g.add(cyl(t * 1.3, t * 1.45, h + 1.6, m, s * (w / 2 - t / 2), 0, d - t / 2, 16), cyl(t * 1.4, t * 1.4, 0.4, trim, s * (w / 2 - t / 2), h + 1.2, d - t / 2, 16));
  return g;
}

// A moat round a rectangle w × d: a ditch `width` across filled with water, between stone kerbs.
// Centred on the origin, the water a little above y = 0.
export function moat(w, d, width, m, waterM = M.water) {
  const g = new THREE.Group(), W = w + 2 * width, D = d + 2 * width;
  for (const s of [-1, 1]) {
    g.add(box(W, 0.3, width, waterM, 0, 0, s * (d / 2 + width / 2)), box(width, 0.3, d, waterM, s * (w / 2 + width / 2), 0, 0));
    g.add(box(W + 1.2, 0.5, 0.6, m, 0, 0, s * (D / 2 + 0.3)), box(0.6, 0.5, D, m, s * (W / 2 + 0.3), 0, 0));
    g.add(box(w + 0.6, 0.5, 0.6, m, 0, 0, s * (d / 2 - 0.3)), box(0.6, 0.5, d - 0.6, m, s * (w / 2 - 0.3), 0, 0));
  }
  return g;
}
barbican = auto(barbican, 'barbican', { keep: true });
moat = auto(moat, 'moat');
