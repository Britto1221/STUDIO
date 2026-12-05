import * as THREE from 'three';
import { M, mat, box, cyl, at, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, dentils } from '../parts/components.js';
import { balustrade } from '../parts/colonial.js';
import { urn } from '../parts/sculpture.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, fountains, scatter, along, around } from '../parts/realism.js';
import { IR, WHITE, TRIM } from '../monuments/iit-roorkee.js';

// The James Thomason Building, finer detail. From photographs: a balustrade stands on the cornice
// of the wings and of the end pavilions; urns mark the corners of the middle block and the
// pediments; a dentil course runs under the middle block's cornice; chimney stacks stand on the
// wings' roofs. Measures follow js/monuments/iit-roorkee.js (IR).
function architecture(f) {
  const d = new THREE.Group(), { W, FZ, WH, CW, CF, CB, CH, EW, EP, EH } = IR, ex = W / 2 - EW / 2, wl = ex - EW / 2 - CW / 2, wx = (ex - EW / 2 + CW / 2) / 2;
  for (const s of [-1, 1]) {
    if (!detail.low) d.add(at(balustrade(wl - 0.6, 0.9, TRIM), s * wx, WH + 1.1, FZ - 0.4));
    for (const x of [-3.3, 3.3]) d.add(at(balustrade(3.6, 0.9, TRIM), s * ex + x * 2.55, EH + 1.2, FZ + EP - 0.3));
    for (const x of [-EW / 2 + 0.5, EW / 2 - 0.5]) d.add(at(urn(1.3, TRIM), s * ex + x, EH + 1.2, FZ + EP - 0.5));
    for (const z of [CF - 0.6, CB + 0.6]) d.add(at(urn(1.5, TRIM), s * (CW / 2 - 0.6), CH + 1.42, z));
    d.add(at(urn(1.5, TRIM), s * 12.2, CH + 1.42, CF - 0.6));
    for (const k of [-1, 1]) d.add(box(1.5, 1.8, 1.1, WHITE, s * (wx + k * 10), WH + 0.2, -2), box(1.8, 0.25, 1.4, TRIM, s * (wx + k * 10), WH + 2.0, -2));
  }
  if (!detail.low) for (const s of [-1, 1]) d.add(at(dentils(5.6, 0.24, 0.24, 0.24, TRIM), s * 14.1, CH - 0.74, CF + 0.62));
  f.add(mergeByMaterial(d));
}

// The main building lawn: a wide mown lawn before the front, laid out as a formal garden with an
// axial walk from the steps, a round basin with a fountain, flower beds and clipped hedges in a
// pattern either side, and a walk all round; the drive along the front, the campus road beyond,
// ashoka along the walks, and the old mango, jamun and neem of the campus round about.
export function addDetails(f, g) {
  architecture(f);
  const { W, CF, PD } = IR, KERB = mat('#ddd7c8', 0.85), z0 = CF + PD + 5, z1 = z0 + 14, z2 = 160;
  g.add(mown(box(380, 0.15, 400, M.grass, 0, 0, 40)));
  // The drive along the front and round the building; the campus road beyond the lawn.
  g.add(box(W + 40, 0.2, 8, M.path, 0, 0, z0 + 6), box(W + 40, 0.2, 7, M.path, 0, 0, -44));
  for (const s of [-1, 1]) g.add(box(7, 0.2, z0 + 60, M.path, s * (W / 2 + 16.5), 0, (z0 - 40) / 2 - 3));
  g.add(box(380, 0.2, 10, M.asphalt, 0, 0, z2 + 12), box(380, 0.23, 3, M.path, 0, 0, z2 + 4));
  // The garden: the walks round and across it, the basin, the beds.
  g.add(box(5, 0.19, z2 - z1 + 4, M.path, 0, 0, (z1 + z2) / 2), box(W - 8, 0.19, 3.5, M.path, 0, 0, z1), box(W - 8, 0.19, 3.5, M.path, 0, 0, z2));
  for (const s of [-1, 1]) g.add(box(3.5, 0.19, z2 - z1, M.path, s * (W / 2 - 5.7), 0, (z1 + z2) / 2), box(3, 0.19, z2 - z1, M.path, s * 38, 0, (z1 + z2) / 2));
  const mz = (z1 + z2) / 2, beds = new THREE.Group(), SOIL = mat('#6a4f3a', 0.95), flowers = [], hedge = [];
  g.add(cyl(14, 14, 0.19, M.path, 0, 0, mz, 48), cyl(7.5, 7.5, 0.6, KERB, 0, 0, mz, 40), cyl(6.9, 6.9, 0.65, M.water, 0, 0, mz, 40), cyl(1.1, 1.3, 1.4, KERB, 0, 0, mz, 16));
  g.add(fountains([[0, mz], [3.5, mz], [-3.5, mz], [0, mz + 3.5], [0, mz - 3.5]], { y: 0.65, h: 3 }));
  for (const s of [-1, 1]) for (const [bx, bz, r] of [[19, mz - 26, 6], [19, mz + 26, 6], [56, mz, 9], [56, mz - 34, 5], [56, mz + 34, 5]]) {
    beds.add(cyl(r, r, 0.22, SOIL, s * bx, 0, bz, 28));
    flowers.push(...around(Math.round(r * (detail.low ? 1 : 2)), r * 0.6, s * bx, bz), [s * bx, bz]);
    hedge.push(...around(Math.round(r * (detail.low ? 1.5 : 3.5)), r + 0.4, s * bx, bz));
  }
  g.add(beds, shrubs(flowers.map(([x, z]) => [x, z, 1.0]), { flowers: '#d6335a', seed: 3 }), shrubs(hedge.map(([x, z]) => [x, z, 0.8]), { seed: 8 }));
  g.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 10 : 24, [s * 4.5, z1 + 4], [s * 4.5, mz - 16]), ...along(detail.low ? 10 : 24, [s * 4.5, mz + 16], [s * 4.5, z2 - 3])]).map(([x, z]) => [x, z, 0.9]), { flowers: '#e8b02e', seed: 6 }));
  g.add(trees([-1, 1].flatMap((s) => [...along(6, [s * 38, z1 + 8], [s * 38, mz - 14]), ...along(6, [s * 38, mz + 14], [s * 38, z2 - 6])]), { kind: 'cypress', seed: 5, h: 6 }));
  g.add(benches([[-12, mz + 9], [12, mz + 9], [-12, mz - 9], [12, mz - 9]]));
  // Trees round the lawn and the building.
  g.add(trees([-1, 1].flatMap((s) => along(12, [s * (W / 2 - 1.5), z1 + 2], [s * (W / 2 - 1.5), z2])), { kind: 'ashoka', seed: 2 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(16, [s > 0 ? W / 2 + 24 : -185, s > 0 ? 185 : -W / 2 - 24, -60, z2 - 4], { seed: 30 + s, gap: 14 })), { kind: 'mango', seed: 31 }));
  g.add(trees(scatter(34, [-185, 185, -155, -52], { seed: 22, gap: 13 }), { kind: 'jamun', seed: 22 }));
  g.add(trees(scatter(detail.low ? 18 : 30, [-185, 185, z2 + 20, z2 + 76], { seed: 41, gap: 13 }), { kind: 'neem', seed: 41 }));
  g.add(lampPosts([...along(8, [-70, z0 + 1], [70, z0 + 1]).filter(([x]) => Math.abs(x) > 14), ...along(9, [-170, z2 + 5], [170, z2 + 5]), ...along(5, [-3.5, z1 + 12], [-3.5, z2 - 8]), ...along(5, [3.5, z1 + 12], [3.5, z2 - 8])], { h: 4.6 }));
  g.add(at(tricolour(16, 4.8), -26, 0, z0 + 14));
}
