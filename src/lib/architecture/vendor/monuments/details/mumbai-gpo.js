import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, finial, tricolour } from '../helpers.js';
import { mergeByMaterial, petalRing, windowFrame, jali, railing } from '../parts/components.js';
import { arcadeSkin, cellRow } from '../parts/mughal.js';
import { detail } from '../detail.js';
import { trees, lampPosts, along, scatter, cityAround, traffic, bollards } from '../parts/realism.js';
import { GP, BASALT, KURLA, WHITE } from '../monuments/mumbai-gpo.js';

// The General Post Office, finer detail. From photographs: as on the Gol Gumbaz, a ring of
// petals stands round the foot of the dome and a gallery of small arches runs under the cornice of
// the central block; the drum is lit by an arched window in each face; stone brackets carry the
// eave; pierced balustrades close the first-floor arcade. Dimensions follow
// js/monuments/mumbai-gpo.js (GP).
function architecture(f) {
  const d = new THREE.Group(), { W, FZ, F1, H, sk, CW, CP, HC, EW, EP, DR } = GP, hx = W / 2, cz = FZ + CP - CW / 2, dy = HC + 6.1;
  // The dome: petals round its foot, the drum's windows, the crowning finial.
  const c = at(new THREE.Group(), 0, 0, cz);
  c.add(at(petalRing(DR + 0.25, detail.low ? 24 : 40, 2.3, 1.5, 0.22, KURLA, 0.3), 0, dy - 0.05, 0));
  for (let k = 0; k < 16; k++) c.add(onFace(at(windowFrame(1.5, 2.6, KURLA, { frame: 0.2, screen: detail.low ? null : jali(KURLA) }), 0, HC + 2.3, 0), (k + 0.5) * Math.PI / 8, (DR + 0.9) * Math.cos(Math.PI / 16) + 0.02));
  c.add(cyl(1.0, 1.6, 0.5, WHITE, 0, dy + DR - 0.12, 0, 16), at(finial(3.4), 0, dy + DR + 0.3, 0));
  // The gallery under the central block's cornice, on its three free faces above the roofs.
  if (!detail.low) for (const a of [0, Math.PI / 2, -Math.PI / 2]) {
    const gal = arcadeSkin(CW - 8, 2.0, cellRow(11, 2.3, 0.3, 1.3, 1.5), 0.35, BASALT, { trim: KURLA, fill: 'room', ring: false });
    c.add(onFace(at(gal, 0, H + 0.4, 0), a, a === 0 ? CW / 2 - sk : CW / 2));
  }
  d.add(c);
  // Brackets under the eave and balustrades in the first-floor arches of the front.
  const br = [], rail = new THREE.Group(), runs = [[0, CW, FZ + CP]];
  for (const s of [-1, 1]) runs.push([s * (hx - EW / 2), EW, FZ + EP], [s * (CW / 2 + (hx - EW - CW / 2) / 2), hx - EW - CW / 2, FZ]);
  for (const [cx, len, z] of runs) {
    const n = Math.round(len / 4.2), p = len / n;
    for (let k = 0; k <= 2 * n; k++) br.push([cx - len / 2 + k * p / 2, H - 0.75, z + 0.3, 0.26, 0.55, 0.6]);
    if (!detail.low) for (let k = 0; k < n; k++) rail.add(at(railing(2.46, 1.0, 0.12, KURLA, 1.3), cx - len / 2 + (k + 0.5) * p, F1 + 0.92, z - 0.5));
  }
  d.add(inst(unitBox(), br, KURLA), rail);
  f.add(mergeByMaterial(d));
  // The flag over the porch.
  f.add(at(tricolour(7, 3), 0, F1 + 1.0, FZ + CP + 3));
}

// The setting: the forecourt behind its railing on Walchand Hirachand Marg, the road with its
// traffic, the yards of the Victoria Terminus across it to the west, P. D'Mello Road and the docks
// side behind, and the blocks of the Fort and Ballard Estate round about.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, FZ, CP } = GP, IRON = mat('#2b2e2c', 0.6, 0.5), rz = FZ + 34;
  g.add(box(460, 0.12, 380, M.path, 0, 0, 10));
  g.add(box(460, 0.2, 16, M.asphalt, 0, 0, rz), box(460, 0.22, 0.3, mat('#e8e6df', 0.8), 0, 0, rz));
  g.add(box(460, 0.2, 14, M.asphalt, 0, 0, -FZ - 30));
  for (const s of [-1, 1]) g.add(box(12, 0.2, 380, M.asphalt, s * (W / 2 + 22), 0, 10));
  // The forecourt: a strip of lawn either side of the drive to the porch, behind an iron railing.
  for (const s of [-1, 1]) g.add(box(60, 0.2, 12, M.grass, s * 46, 0, FZ + 16));
  const fence = new THREE.Group();
  for (const [x0, x1] of [[-W / 2 - 6, -14], [14, W / 2 + 6]]) fence.add(at(railing(x1 - x0, 1.8, 0.1, IRON, 3), (x0 + x1) / 2, 0.4, rz - 9.5), box(x1 - x0, 0.4, 0.4, BASALT, (x0 + x1) / 2, 0, rz - 9.5));
  for (const x of [-14, 14]) fence.add(box(1.2, 3, 1.2, BASALT, x, 0, rz - 9.5), box(1.5, 0.3, 1.5, KURLA, x, 3, rz - 9.5));
  g.add(mergeByMaterial(fence));
  g.add(bollards(along(9, [-12, FZ + CP + 9], [12, FZ + CP + 9]), { h: 0.8 }));
  g.add(trees([-1, 1].flatMap((s) => along(6, [s * 20, FZ + 16], [s * 72, FZ + 16])), { kind: 'ashoka', seed: 4 }));
  g.add(trees(scatter(14, [-W / 2 - 12, W / 2 + 12, -FZ - 20, -FZ - 6], { seed: 9, gap: 11 }), { kind: 'peepal', seed: 9, h: 11 }));
  g.add(trees([-1, 1].flatMap((s) => along(5, [s * (W / 2 + 11), -FZ], [s * (W / 2 + 11), FZ + 10])), { kind: 'neem', seed: 12 }));
  g.add(lampPosts([...along(10, [-200, rz - 8.6], [200, rz - 8.6]), ...along(10, [-190, rz + 8.6], [190, rz + 8.6])], { h: 5 }));
  g.add(traffic([[rz - 4, 1], [rz + 4, -1]], -225, 225, { taxis: 0.35, buses: 0.16, seed: 7 }));
  g.add(traffic([[-FZ - 33, 1], [-FZ - 27, -1]], -225, 225, { trucks: 0.3, seed: 19 }));
  // The city: the Fort's blocks across the road and to either side.
  g.add(cityAround([-W / 2 - 28, W / 2 + 28, -FZ - 37, rz + 8], { rows: detail.low ? 1 : 2, gap: 5, storeys: [3, 6], width: [12, 22], depth: [12, 18], seed: 31, tanks: 0.4, every: detail.low ? 2 : 1, keep: [[-400, 400, rz + 8, 600]] }));
  // Across the road: the wall and the trees along the station's yard.
  g.add(box(460, 2.4, 0.5, BASALT, 0, 0, rz + 13));
  g.add(trees(scatter(detail.low ? 14 : 26, [-220, 220, rz + 17, rz + 60], { seed: 44, gap: 13 }), { kind: 'banyan', seed: 44, h: 11 }));
}
