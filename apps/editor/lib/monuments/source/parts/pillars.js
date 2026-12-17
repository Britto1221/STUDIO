import * as THREE from 'three';
import { auto } from '../anatomy.js';
import { box, cyl, lathe, mesh, at, onFace, FACES, inst, ribbed } from '../helpers.js';
import { frieze, bracketGeo, petalRing, mergeByMaterial } from './components.js';
import { detail } from '../detail.js';

// The pillars by which a school of building is known, one function each. Every one stands on
// y = 0, is h high and about d across its base (a share of h unless given), and is one material
// apart from its carved bands, so a hall of them can be instanced: pillarsAt, below.
//
//   khajurahoPillar   the Nagara pillar of the Chandelas: a pot overflowing with leaves, brackets
//   hoysalaPillar     turned on the lathe: a bell, discs and bulbs under a wide capital
//   jainPillar        the Maru-Gurjara pillar of Abu, Ranakpur and Modhera, banded all the way up
//   dravidaPillar     Pallava and Chola: square, eight-sided and square again, under a corbel
//   cushionPillar     the rock-cut pillar of the Deccan caves, with its ribbed cushion capital
//   shahjahaniColumn  Shah Jahan's baluster column: a leafy bulb, a twelve-sided shaft, a lotus cap
//   delhiOrderColumn  Lutyens' order for New Delhi: a plain shaft, a band of flutes, four bells

const seg = (hi, lo) => (detail.low ? lo : hi);
// Four brackets under a capital whose underside is at y, each reaching `out` from the axis.
function brackets(g, y, out, size, m) {
  if (detail.low) return;
  for (const a of FACES) g.add(onFace(mesh(bracketGeo(size, size * 0.9, size * 0.6), m, 0, y, 0), a, out));
}

// The pillar of a Chandela hall, as at Khajuraho: a moulded square foot; a shaft eight-sided below;
// the ghata-pallava, a round pot with leaves spilling over its lip; a sixteen-sided shaft above it
// ringed by carved bands (a chain of bells, a row of faces); a ribbed cushion; and a capital whose
// four brackets, carved as dwarfs, carry the beams.
export function khajurahoPillar(h, m, { d = h * 0.17 } = {}) {
  const g = new THREE.Group(), r = d * 0.36;
  g.add(box(d, h * 0.05, d, m), box(d * 0.86, h * 0.05, d * 0.86, m, 0, h * 0.05, 0), cyl(r, r * 1.06, h * 0.26, m, 0, h * 0.1, 0, 8));
  g.add(at(lathe([[r, 0], [r * 1.5, 0.3], [r * 1.62, 0.55], [r * 1.3, 0.85], [r * 1.05, 1]].map(([a, b]) => [a, b * h * 0.12]), m, seg(16, 8)), 0, h * 0.36, 0));
  if (!detail.low) g.add(at(petalRing(r * 1.2, 8, h * 0.07, r * 0.7, 2.3, m), 0, h * 0.475, 0));
  g.add(cyl(r * 0.86, r * 0.92, h * 0.3, m, 0, h * 0.48, 0, seg(16, 8)));
  for (const t of [0.56, 0.68]) g.add(cyl(r * 1.08, r * 1.08, h * 0.045, frieze(m), 0, h * t, 0, seg(16, 8)));
  g.add(at(ribbed(lathe([[r * 0.9, 0], [r * 1.35, 0.5], [r * 0.9, 1]].map(([a, b]) => [a, b * h * 0.07]), m, seg(20, 10)), 10, 0.06), 0, h * 0.78, 0));
  g.add(box(d * 0.8, h * 0.05, d * 0.8, m, 0, h * 0.85, 0), box(d * 1.25, h * 0.1, d * 1.25, m, 0, h * 0.9, 0));
  brackets(g, h * 0.9, d * 0.4, h * 0.07, m);
  return g;
}

// A Hoysala pillar, turned on a lathe from soapstone: a square foot; then, all round, a bell, sharp
// discs and bulbs, each moulding cut clean; and a wide square capital on brackets. The profile is
// [radius, height] as shares of d and h.
const TURNED = [[0.42, 0.13], [0.26, 0.15], [0.26, 0.3], [0.36, 0.34], [0.36, 0.4], [0.22, 0.45], [0.25, 0.6], [0.4, 0.66], [0.4, 0.7], [0.26, 0.74], [0.31, 0.84], [0.5, 0.9]];
export function hoysalaPillar(h, m, { d = h * 0.2 } = {}) {
  const g = new THREE.Group();
  g.add(box(d * 0.9, h * 0.13, d * 0.9, m), lathe(TURNED.map(([r, y]) => [r * d, y * h]), m, seg(20, 8)));
  g.add(box(d * 1.15, h * 0.04, d * 1.15, m, 0, h * 0.9, 0), box(d * 1.45, h * 0.06, d * 1.45, m, 0, h * 0.94, 0));
  brackets(g, h * 0.94, d * 0.5, h * 0.05, m);
  return g;
}

// The Maru-Gurjara pillar of the Jain temples of Abu and Ranakpur and of Modhera: a moulded square
// foot, a shaft eight-sided below and round above, girdled by carved bands from top to bottom so
// that no part of it is left plain, a flaring cap and a bracket capital. The toranas spring from
// its brackets: toranaArch.
export function jainPillar(h, m, { d = h * 0.16 } = {}) {
  const g = new THREE.Group(), r = d * 0.38;
  g.add(box(d, h * 0.06, d, m), box(d * 0.84, h * 0.06, d * 0.84, m, 0, h * 0.06, 0), cyl(r, r * 1.08, h * 0.3, m, 0, h * 0.12, 0, 8));
  g.add(cyl(r * 0.92, r * 0.92, h * 0.44, m, 0, h * 0.42, 0, seg(12, 8)));
  for (const t of detail.low ? [0.3, 0.62] : [0.2, 0.33, 0.5, 0.64, 0.77]) g.add(cyl(r * 1.2, r * 1.2, h * 0.05, frieze(m), 0, h * t, 0, seg(12, 8)));
  g.add(cyl(r * 1.5, r * 0.95, h * 0.06, m, 0, h * 0.86, 0, seg(12, 8)), box(d * 1.05, h * 0.08, d * 1.05, m, 0, h * 0.92, 0));
  brackets(g, h * 0.92, d * 0.32, h * 0.08, m);
  return g;
}
// A torana between two pillars `span` apart: not a true arch but a carved stone garland, hanging
// in `n` scallops from the brackets and rising to a point in the middle. Along x, centred, its
// springing at y = 0; rise is the height of its middle.
export function toranaArch(span, rise, m, { n = 5, t = span * 0.035 } = {}) {
  const g = new THREE.Group(), pt = (k) => { const u = k / n; return [(u - 0.5) * span, rise * (1 - Math.abs(2 * u - 1) ** 1.6)]; };
  for (let k = 0; k < n; k++) {
    const [x0, y0] = pt(k), [x1, y1] = pt(k + 1), len = Math.hypot(x1 - x0, y1 - y0);
    const lobe = mesh(new THREE.TorusGeometry(len / 2, t, seg(6, 4), seg(12, 6), Math.PI).rotateX(Math.PI), m, (x0 + x1) / 2, (y0 + y1) / 2, 0);
    lobe.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    g.add(lobe);
  }
  return mergeByMaterial(g);
}

// The pillar of the Pallava and Chola halls: square at the foot, eight-sided in the middle and
// square again above (the three blocks of the Dravida order), a pot and a wide thin slab over
// them, and the corbel that takes the beam, rolled under at both ends. `lion`: the Pallava form,
// the foot carved as a seated lion (blocked out here: haunches, chest and head) carrying the shaft.
export function dravidaPillar(h, m, { d = h * 0.16, lion = false } = {}) {
  const g = new THREE.Group(), r = d * 0.42, f = lion ? 0.3 : 0.24;
  if (lion) {
    g.add(box(d * 1.05, h * 0.04, d * 1.15, m), box(d * 0.8, h * 0.14, d * 0.9, m, 0, h * 0.04, -d * 0.1), box(d * 0.62, h * 0.2, d * 0.5, m, 0, h * 0.06, d * 0.22));
    g.add(at(lathe([[d * 0.2, 0], [d * 0.36, 0.4], [d * 0.3, 0.8], [0, 1]].map(([a, b]) => [a, b * h * 0.1]), m, seg(10, 6)), 0, h * 0.22, d * 0.26));
  } else g.add(box(d, h * f, d, m));
  g.add(cyl(r, r, h * (0.58 - f), m, 0, h * f, 0, 8), box(d * 0.92, h * 0.12, d * 0.92, m, 0, h * 0.58, 0));
  if (!lion) g.add(cyl(r * 1.1, r * 1.1, h * 0.04, frieze(m), 0, h * 0.4, 0, 8));
  g.add(at(lathe([[r * 0.8, 0], [r * 1.25, 0.45], [r * 0.85, 1]].map(([a, b]) => [a, b * h * 0.09]), m, seg(16, 8)), 0, h * 0.7, 0));
  g.add(box(d * 1.5, h * 0.03, d * 1.5, m, 0, h * 0.79, 0), box(d * 0.8, h * 0.05, d * 0.8, m, 0, h * 0.82, 0));
  // The corbel, across the hall (along x): a block with a roll under each end.
  g.add(box(d * 2.1, h * 0.07, d * 0.8, m, 0, h * 0.93, 0), box(d * 1.3, h * 0.06, d * 0.8, m, 0, h * 0.87, 0));
  for (const s of [-1, 1]) { const roll = cyl(h * 0.035, h * 0.035, d * 0.8, m, 0, 0, 0, seg(10, 6)); roll.rotation.x = Math.PI / 2; roll.position.set(s * d * 0.82, h * 0.9, -d * 0.4); g.add(roll); }
  return g;
}

// The pillar of the Deccan's rock-cut halls (Elephanta, Ellora, Ajanta), left standing as the rock
// was cut away: a tall square block for nearly half its height, a short round shaft cut in flutes,
// swelling into a ribbed cushion like a flattened amalaka, a square slab, and a bracket that runs
// into the beam of the ceiling.
export function cushionPillar(h, m, { d = h * 0.24 } = {}) {
  const g = new THREE.Group(), b = h * 0.46, r = d * 0.4;
  g.add(box(d, b, d, m), box(d * 1.12, h * 0.045, d * 1.12, m));
  g.add(ribbed(cyl(r, r * 1.08, h * 0.22, m, 0, b, 0, seg(32, 12)), 16, 0.035));
  g.add(at(ribbed(lathe([[r, 0], [r * 1.44, 0.17], [r * 1.72, 0.43], [r * 1.68, 0.68], [r * 1.32, 0.9], [r, 1]].map(([a, c]) => [a, c * h * 0.16]), m, seg(40, 12)), 20, 0.045), 0, b + h * 0.22, 0));
  g.add(box(d * 1.04, h * 0.07, d * 1.04, m, 0, h * 0.84, 0), box(d * 1.52, h * 0.09, d * 0.72, m, 0, h * 0.91, 0));
  return g;
}

// Shah Jahan's column, of the marble halls of Agra and Delhi: a square pedestal; a bulb wrapped in
// upright leaves, from which the shaft grows like a stem; the shaft twelve-sided and tapering; and
// a capital of lotus petals turned down under its slab. Cusped arches spring from one to the next
// (cuspedArchGeo in js/parts/components.js).
export function shahjahaniColumn(h, m, { d = h * 0.17 } = {}) {
  const g = new THREE.Group(), r = d * 0.3;
  g.add(box(d, h * 0.1, d, m), box(d * 1.1, h * 0.02, d * 1.1, m), box(d * 0.84, h * 0.03, d * 0.84, m, 0, h * 0.1, 0));
  g.add(at(lathe([[r * 1.15, 0], [r * 1.55, 0.3], [r * 1.5, 0.55], [r * 1.02, 0.9], [r, 1]].map(([a, b]) => [a, b * h * 0.14]), m, seg(12, 8)), 0, h * 0.13, 0));
  if (!detail.low) g.add(at(petalRing(r * 1.3, 8, h * 0.1, r * 0.95, 0.25, m), 0, h * 0.135, 0));
  g.add(cyl(r * 0.8, r, h * 0.55, m, 0, h * 0.27, 0, 12));
  g.add(at(lathe([[r * 0.8, 0], [r * 0.95, 0.2], [r * 1.5, 0.85], [r * 1.5, 1]].map(([a, b]) => [a, b * h * 0.1]), m, seg(12, 8)), 0, h * 0.82, 0));
  if (!detail.low) g.add(at(petalRing(r * 1.0, 8, h * 0.085, r * 0.8, 2.5, m), 0, h * 0.915, 0));
  g.add(box(d, h * 0.08, d, m, 0, h * 0.92, 0));
  return g;
}

// The Delhi Order, which Lutyens drew for the Viceroy's House: a plain round shaft on a moulded
// base, a capital that is one band of upright flutes between two slabs, and a stone bell hanging
// from each corner of the upper slab.
export function delhiOrderColumn(h, m, { d = h * 0.11 } = {}) {
  const g = new THREE.Group(), r = d / 2;
  g.add(box(d * 1.5, h * 0.03, d * 1.5, m), cyl(r * 1.2, r * 1.3, h * 0.025, m, 0, h * 0.03, 0, seg(20, 10)), cyl(r * 0.86, r, h * 0.855, m, 0, h * 0.055, 0, seg(20, 10)));
  g.add(cyl(r * 1.05, r * 1.05, h * 0.012, m, 0, h * 0.905, 0, seg(20, 10)), ribbed(cyl(r * 1.02, r * 0.9, h * 0.05, m, 0, h * 0.917, 0, seg(32, 12)), 16, 0.05), box(d * 1.5, h * 0.033, d * 1.5, m, 0, h * 0.967, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(lathe([[0, 0], [r * 0.34, 0.08], [r * 0.3, 0.4], [r * 0.14, 0.85], [r * 0.1, 1]].map(([a, b]) => [a, b * h * 0.052]), m, seg(10, 6)), sx * d * 0.62, h * 0.915, sz * d * 0.62));
  return g;
}

// A hall of pillars as a few instanced meshes. make(h, d) builds one pillar; spots are
// [x, y, z, d, h] (or [x, y, z, d, h, d] as a list of bare shafts is written), with an optional
// turn about y last. Pillars of one size share their geometry.
export function pillarsAt(make, spots) {
  const g = new THREE.Group(), sizes = new Map();
  for (const s of spots) {
    const [x, y, z, d, h] = s, ry = s.length === 7 ? s[6] : s.length === 6 && s[5] !== d ? s[5] : 0, key = `${d.toFixed(2)}:${h.toFixed(2)}`;
    if (!sizes.has(key)) sizes.set(key, { d, h, at: [] });
    sizes.get(key).at.push([x, y, z, 1, 1, 1, ry]);
  }
  for (const { d, h, at: list } of sizes.values()) for (const o of mergeByMaterial(make(h, d)).children) if (o.isMesh) g.add(inst(o.geometry, list, o.material));
  return g;
}

// Anatomy (js/anatomy.js): what these parts make is tagged as a component by default.
khajurahoPillar = auto(khajurahoPillar, 'column');
hoysalaPillar = auto(hoysalaPillar, 'column');
jainPillar = auto(jainPillar, 'column');
dravidaPillar = auto(dravidaPillar, 'column');
cushionPillar = auto(cushionPillar, 'column');
shahjahaniColumn = auto(shahjahaniColumn, 'column');
delhiOrderColumn = auto(delhiOrderColumn, 'column');
toranaArch = auto(toranaArch, 'torana');
pillarsAt = auto(pillarsAt, 'column');
