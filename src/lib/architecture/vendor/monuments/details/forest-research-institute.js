import * as THREE from 'three';
import { M, mat, box, cyl, at, tricolour, mown } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { urn } from '../parts/sculpture.js';
import { heightField, fbm, ridged, smooth } from '../parts/terrain.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, scatter, along } from '../parts/realism.js';
import { FR, BRICK, STONE } from '../monuments/forest-research-institute.js';

// The Forest Research Institute, finer detail. From photographs: brick chimney stacks with stone
// caps ride the ridges of the wings; stone urns stand on the corners of the pediments and of the
// middle block; a stone keystone marks each arch of the pavilions; lamp standards flank the steps.
// Measures follow js/monuments/forest-research-institute.js (FR).
function architecture(f) {
  const d = new THREE.Group(), { W, R, FZ, PL, G, T, CW, CF, CT, PW, PD, EW, EP, ET, MW } = FR, hx = W / 2, ex = hx - EW / 2, wl = (hx - EW - CW / 2 - MW) / 2, xm = CW / 2 + wl + MW / 2;
  for (const s of [-1, 1]) {
    // Chimney stacks along the front ridge.
    for (const x of [CW / 2 + 8, CW / 2 + 24, xm + 16, xm + 32]) d.add(box(1.5, 2.6, 1.5, BRICK, s * x, T + 3.2, FZ - R / 2), box(1.9, 0.25, 1.9, STONE, s * x, T + 5.8, FZ - R / 2));
    // Urns on the pediments' corners and apexes.
    for (const x of [-10.2, 0, 10.2]) d.add(at(urn(1.5, STONE), s * ex + x, x ? ET + 0.3 : ET + 4.6, FZ + EP + 1.3));
    for (const x of [-MW / 2, 0, MW / 2]) d.add(at(urn(1.2, STONE), s * xm + x, x ? T + 1.25 : T + 4.4, FZ + 1.6));
    d.add(at(urn(1.5, STONE), s * (CW / 2 - 0.6), CT + 1.3, CF - 20), at(urn(1.5, STONE), s * (PW / 2), CT + 0.1, CF + PD - 0.4));
    // Keystones of the pavilions' arches.
    if (!detail.low) for (const x of [-4.6, 0, 4.6]) for (const [y, cx, z] of [[PL + 4.5, ex, FZ + EP], [PL + G + 4.0, ex, FZ + EP], [PL + 4.5, xm, FZ + 1.4], [PL + G + 4.0, xm, FZ + 1.4]]) d.add(box(0.5, 0.75, 0.14, STONE, s * cx + x, y, z + 0.1));
    // Lamp standards on the cheeks of the steps.
    d.add(cyl(0.12, 0.2, 2.4, M.bronze, s * (PW / 2 - 0.2), PL + 1.3, CF + PD + 4, 8), at(new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), mat('#f3efdc', 0.4)), s * (PW / 2 - 0.2), PL + 4.0, CF + PD + 4));
  }
  d.add(at(urn(1.6, STONE), 0, CT + 5.3, CF + PD - 0.4));
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(18, 5.4), 0, 0.5, CF + PD + 44));
}

// The Mussoorie hills behind: the forested ridge of the Lesser Himalaya rising across the whole
// northern horizon (brought nearer and lower than the real 1,400 m at 12 km, to stand in the view).
const hillsY = (x, z) => smooth(-420, -1700, z) * (230 + 100 * fbm(x, z, { scale: 0.0012, octaves: 3 })) * (0.72 + 0.36 * ridged(x, z, { scale: 0.0022, octaves: 4 })) - 3;

// The setting: the immense lawn before the south front, the straight drive up its middle from
// the gate and the roads round it; lines of trees down its sides, the sal and teak of the
// institute's plantations round the building and deodars towards the hills.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, CF, PD } = FR, front = CF + PD, z2 = 330;
  g.add(heightField(4800, 2100, detail.low ? 110 : 170, hillsY, { cz: -1250, rock: ['#5f6a52', '#667058'], cover: '#4a6a3c', steep: 0.6, band: 30 }));
  g.add(box(700, 0.15, 720, M.grass, 0, 0, 60), mown(box(W + 30, 0.17, z2 - front - 22, M.grass, 0, 0, (front + 22 + z2) / 2)));
  // The drive along the front, the avenue up the middle of the lawn, the roads round it.
  g.add(box(W + 60, 0.2, 10, M.path, 0, 0, front + 12), box(9, 0.21, z2 - front - 10, M.path, 0, 0, (front + 14 + z2) / 2), box(W + 80, 0.2, 9, M.asphalt, 0, 0, z2 + 6), box(W + 60, 0.2, 8, M.path, 0, 0, -D / 2 - 16));
  for (const s of [-1, 1]) g.add(box(9, 0.2, z2 + D / 2 + 30, M.asphalt, s * (W / 2 + 24), 0, (z2 - D / 2 - 12) / 2));
  g.add(cyl(11, 11, 0.21, M.path, 0, 0, front + 44, 40), cyl(5.5, 5.5, 0.5, mat('#d8cfba', 0.85), 0, 0, front + 44, 32), cyl(5, 5, 0.55, M.grass, 0, 0, front + 44, 32));
  g.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 14 : 34, [s * 16, front + 5.5], [s * 138, front + 5.5]), ...along(detail.low ? 16 : 40, [s * 6, front + 60], [s * 6, z2 - 6])]).map(([x, z]) => [x, z, 1.0]), { seed: 7 }));
  g.add(shrubs(along(detail.low ? 8 : 16, [-12, front + 5.5], [12, front + 5.5]).filter(([x]) => Math.abs(x) > 14).concat([-1, 1].flatMap((s) => along(detail.low ? 5 : 10, [s * 30, front + 22], [s * 120, front + 22]))).map(([x, z]) => [x, z, 1.1]), { flowers: '#d9452f', seed: 12 }));
  g.add(benches([[-14, front + 44], [14, front + 44]]));
  // Trees: down both sides of the lawn, round the building, and the plantations beyond.
  g.add(trees([-1, 1].flatMap((s) => [...along(18, [s * (W / 2 + 12), front + 10], [s * (W / 2 + 12), z2 - 4]), ...along(18, [s * (W / 2 + 36), -D / 2], [s * (W / 2 + 36), z2 - 4])]), { kind: 'sal', seed: 3 }));
  g.add(trees(along(22, [-W / 2 - 30, z2 + 16], [W / 2 + 30, z2 + 16]), { kind: 'teak', seed: 9 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(detail.low ? 30 : 50, [s > 0 ? W / 2 + 48 : -340, s > 0 ? 340 : -W / 2 - 48, -140, z2 + 60], { seed: 50 + s, gap: 15 })), { kind: 'teak', seed: 51 }));
  g.add(trees(scatter(detail.low ? 40 : 70, [-340, 340, -290, -D / 2 - 26], { seed: 61, gap: 14 }), { kind: 'sal', seed: 61 }));
  g.add(trees(scatter(detail.low ? 30 : 60, [-420, 420, -520, -300], { seed: 71, gap: 18 }).map(([x, z]) => [x, z, null, Math.max(0, hillsY(x, z))]), { kind: 'deodar', seed: 71 }));
  g.add(lampPosts([...along(12, [-140, front + 18], [140, front + 18]).filter(([x]) => Math.abs(x) > 8), ...along(8, [-5.6, front + 70], [-5.6, z2 - 10]), ...along(8, [5.6, front + 70], [5.6, z2 - 10])], { h: 5 }));
}
