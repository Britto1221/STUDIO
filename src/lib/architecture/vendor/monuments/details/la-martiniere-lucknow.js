import * as THREE from 'three';
import { M, mat, box, cyl, at, inst, unitBox, mown } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { balustrade } from '../parts/colonial.js';
import { urn, figureRow } from '../parts/sculpture.js';
import { lion } from '../parts/animals.js';
import { trees, shrubs, lampPosts, benches, scatter, along } from '../parts/realism.js';
import { detail } from '../detail.js';
import { LM, STUCCO, WHITE, SHADE, lat, wingPts } from '../monuments/la-martiniere-lucknow.js';

// La Martinière, finer detail. From photographs: stucco statues stand along the parapet of every
// stage and on the frontispiece; a great lion sits on each of the front towers of the first stage
// and smaller ones on the terrace's bastions, beside old cannon; urns stand over the piers of the
// wings; a balustrade edges the terrace. Measures follow js/monuments/la-martiniere-lucknow.js (LM).
function architecture(f) {
  const d = new THREE.Group(), { PL, W1, D1, H1, W2, D2, H2, W3, D3, H3, TZ, WT, WH, WP } = LM, y2 = PL + H1 + 0.5, y3 = y2 + H2 + 0.5;
  // Statues, 2.3 m tall with their pedestals' share, facing outward from each parapet.
  const figs = [], ped = [], stand = (x, y, z, ry, h = 2.3) => { figs.push([x, y + 0.6, z, h * 0.36, h, h * 0.24, ry]); ped.push([x, y, z, 0.8, 0.6, 0.8, ry]); };
  const ring = (w, dd, y, step, clear = 0) => {
    for (let x = -w / 2 + step; x < w / 2 - step / 2; x += step) { if (Math.abs(x) > clear) stand(x, y, dd / 2 - 0.7, 0); if (!detail.low) stand(x, y, -dd / 2 + 0.7, Math.PI); }
    for (let z = -dd / 2 + step; z < dd / 2 - step / 2; z += step) for (const sx of [-1, 1]) stand(sx * (w / 2 - 0.7), y, z, sx * Math.PI / 2);
  };
  ring(W1, D1, PL + H1 + 1.8, 4.2, 9); ring(W2, D2, y2 + H2 + 1.8, 3.6); ring(W3, D3, y3 + H3 + 1.8, 3.4);
  for (const x of [-6.6, -2.2, 2.2, 6.6]) stand(x, PL + H1 + 2.2 + 2.7, D1 / 2 + 2.5, 0, 2.6);
  d.add(figureRow(figs, WHITE, { poses: ['standing', 'dancer', 'standing'], outward: false }), inst(unitBox(), ped, WHITE));
  // The lions: on the front towers of the first stage, and on the bastions of the terrace.
  for (const sx of [-1, 1]) {
    const big = detail.low ? box(1.6, 3, 2.4, WHITE) : lion(1.5, WHITE), small = detail.low ? box(0.9, 1.7, 1.5, WHITE) : lion(0.8, WHITE);
    d.add(at(big, sx * W1 / 2, PL + H1 + 2.6 + 1.53, D1 / 2), at(small, sx * (W1 / 2 + 6), PL + 0.9, TZ + 4.4));
    // A cannon on its carriage on each bastion, trained over the lake.
    const gun = cyl(0.2, 0.3, 3.2, M.bronze, 0, 0, 0, 12);
    gun.rotation.x = Math.PI / 2 - 0.08; gun.position.set(sx * (W1 / 2 + 3.4), PL + 2.0, TZ + 2.6);
    d.add(gun, box(1.1, 0.75, 2, mat('#4a3a2c', 0.8), sx * (W1 / 2 + 3.4), PL + 0.9, TZ + 2.2));
    d.add(at(balustrade(9.4, 1.0, WHITE), sx * 18.6, PL, TZ - 0.4));
    for (const z of [-D1 / 2 + 1, 0, D1 / 2 - 1]) d.add(at(urn(1.6, WHITE), sx * (W1 / 2 - 0.7), PL + H1 + 1.8, z + 1.6));
  }
  // Urns over the piers of the wings, on both edges of their parapet.
  const urns = [], ug = urn(1.3, WHITE).geometry;
  for (const sx of [-1, 1]) for (const [x, z, nx, nz] of wingPts(sx)) for (const e of detail.low ? [-1] : [-1, 1]) urns.push([x + e * nx * (WT / 2 - 0.5), WP + WH + 1.6, z + e * nz * (WT / 2 - 0.5), 1, 1, 1]);
  d.add(inst(ug, urns, WHITE));
  f.add(mergeByMaterial(d));
}

// The park: the lawn falling from the terrace to the lake, in which the Lat stands on its base;
// a gravel walk round the forecourt; mango groves and old neem and peepal trees to either side;
// the playing fields behind.
export function addDetails(f, g) {
  architecture(f);
  const { TZ, LZ } = LM, BANK = mat('#b9ab8a', 0.95), z0 = 86, z1 = 250;
  g.add(mown(box(560, 0.12, 300, M.grass, 0, 0, -60)), box(560, 0.12, z1 - z0 + 60, M.grass, 0, 0, (z0 + z1 + 60) / 2 - 0.05));
  // The lake, its stone edge towards the house, and the island base of the Lat.
  g.add(box(250, 0.2, 5, BANK, 0, 0, z0), box(246, 0.1, z1 - z0, M.lake, 0, 0.08, (z0 + z1) / 2), cyl(11, 12, 1.0, SHADE, 0, 0, LZ, 28));
  f.add(at(lat(), 0, 0.6, LZ));
  // The forecourt: a gravel sweep before the steps and walks to the wings and the water.
  g.add(box(40, 0.06, 14, M.path, 0, 0.1, TZ + 17), box(8, 0.06, z0 - TZ - 24, M.path, 0, 0.1, (z0 + TZ + 24) / 2), box(150, 0.06, 6, M.path, 0, 0.1, z0 - 6));
  for (const s of [-1, 1]) g.add(box(6, 0.06, 28, M.path, s * 72, 0.1, z0 - 23));
  // The school's flag before the steps is left out: the staff over the crown carries it.
  const keep = [[-88, 88, -40, z0 - 2], [-130, 130, z0 - 4, z1]];
  g.add(trees(scatter(detail.low ? 30 : 48, [-250, 250, -150, z0 - 6], { seed: 13, gap: 14, avoid: keep }), { kind: 'mango', seed: 13, h: 10 }));
  g.add(trees(scatter(detail.low ? 14 : 22, [-250, 250, -180, z1 + 40], { seed: 29, gap: 22, avoid: keep }), { kind: 'neem', seed: 29, h: 13 }));
  g.add(trees(scatter(12, [-250, 250, -60, z1 + 40], { seed: 37, gap: 30, avoid: [[-140, 140, -60, z1 + 6]] }), { kind: 'peepal', seed: 37, h: 15 }));
  g.add(trees([...along(9, [-125, z1 + 12], [125, z1 + 12]), ...[-1, 1].flatMap((s) => along(6, [s * 136, z0 + 6], [s * 136, z1 - 4]))], { kind: 'jamun', seed: 4 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 6 : 12, [s * 22, TZ + 26], [s * 22, z0 - 12])).map(([x, z]) => [x, z, 1.0]), { seed: 8, flowers: '#d6453a' }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 8 : 18, [s * 8, z0 - 2.4], [s * 120, z0 - 2.4])).map(([x, z]) => [x, z, 1.1]), { seed: 15 }));
  g.add(lampPosts([-1, 1].flatMap((s) => along(4, [s * 5.2, TZ + 30], [s * 5.2, z0 - 12])), { h: 4.4 }));
  g.add(benches([[-30, z0 - 10], [30, z0 - 10], [-60, z0 - 10], [60, z0 - 10]]));
  void STUCCO;
}
