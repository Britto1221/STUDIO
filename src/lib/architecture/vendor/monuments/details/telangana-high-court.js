import * as THREE from 'three';
import { M, mat, box, at, onFace, inst, unitBox, sheet, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, railing, jharokha, windowFrame, jali } from '../parts/components.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, along, scatter, cityAround, traffic, boats } from '../parts/realism.js';
import { HC, GRAN, RED, CREAM, DOME } from '../monuments/telangana-high-court.js';

// The High Court, finer detail and the setting. From photographs: pierced balustrades stand in
// the upper arcade, stone brackets carry the chhajjas, a jharokha under a curved roof hangs on
// each end pavilion and either side of the great arch, and each drum is lit by small arched
// windows. The front looks north (+z here) over a railed forecourt and the riverside road to the
// Musi, which runs in a wide bed between stone embankments with the Naya Pul bridge downstream;
// the old city of Hyderabad lies behind, Afzalgunj on the far bank.
// Dimensions follow js/monuments/telangana-high-court.js (HC).
function architecture(f) {
  const d = new THREE.Group(), { W, FZ, G, H, CW, CP, EW, EP, RH, DZ } = HC, hx = W / 2, wing = hx - EW - CW / 2, br = [];
  for (const s of [-1, 1]) {
    const cx = s * (CW / 2 + wing / 2), n = Math.round(wing / 4), p = wing / n;
    for (let k = 0; k <= 2 * n; k++) br.push([cx - wing / 2 + k * p / 2, H - 0.85, FZ + 0.32, 0.22, 0.6, 0.64], [cx - wing / 2 + k * p / 2, G - 0.1, FZ + 0.22, 0.2, 0.36, 0.44]);
    if (!detail.low) for (let k = 0; k < n; k++) d.add(at(railing(2.36, 0.95, 0.1, RED, 1.2, jali(CREAM)), cx - wing / 2 + (k + 0.5) * p, G + 0.72, FZ - 0.55));
    // The jharokhas: one on the front of each end pavilion, one either side of the great arch.
    d.add(at(jharokha(2.6, 3.6, RED, { roofM: DOME, trim: CREAM, screen: jali(CREAM) }), s * (hx - EW / 2), G + 1.4, FZ + EP + 0.02));
    if (!detail.low) d.add(onFace(at(jharokha(2.4, 3.4, RED, { roofM: DOME, trim: CREAM, screen: jali(CREAM) }), 0, G + 1.4, 0), s * Math.PI / 2, hx + 0.02, -s * (FZ + EP - EW / 2)));
  }
  d.add(inst(unitBox(), br, RED));
  // Windows round the drums of the principal dome and its two neighbours.
  const c = at(new THREE.Group(), 0, 0, DZ), l = at(new THREE.Group(), -27, 0, DZ), r = at(new THREE.Group(), 27, 0, DZ);
  for (const [grp, y, rad, w, h] of [[c, RH + 2.5, 6.6, 1.7, 2.2], [l, H + 3.2, 4.4, 1.2, 1.7], [r, H + 3.2, 4.4, 1.2, 1.7]]) {
    for (let k = 0; k < 8; k++) grp.add(onFace(at(windowFrame(w, h, CREAM, { frame: 0.16, screen: detail.low ? null : jali(CREAM) }), 0, y, 0), k * Math.PI / 4, rad * 1.04 * Math.cos(Math.PI / 8) + 0.02));
    d.add(grp);
  }
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(8, 3.2), 0, RH + 0.65, DZ + 10.5));
}

export function addDetails(f, g) {
  architecture(f);
  const { W, D, FZ, CP } = HC, IRON = mat('#2a2c2b', 0.6, 0.5), BANKM = mat('#b9ab95', 0.92), SAND = mat('#b7a98a', 0.95);
  const rz = FZ + 46, bz = rz + 12, far = bz + 86, WY = -4.6;
  // The south bank: the court's lawns, the forecourt and the riverside road; then the embankment,
  // the Musi in its bed with sandbanks, and the far bank.
  g.add(mown(box(440, 6, bz + 190, M.grass, 0, -6, (bz - 190) / 2)));
  g.add(box(440, 0.16, 12, M.asphalt, 0, 0, rz), box(440, 0.2, 3, M.path, 0, 0, rz - 8), box(440, 0.2, 4, M.path, 0, 0, rz + 8.2));
  g.add(box(60, 0.18, 26, M.path, 0, 0, FZ + CP + 15), box(W + 30, 0.17, 7, M.path, 0, 0, FZ + CP + 9));
  for (const s of [-1, 1]) g.add(box(7, 0.17, D + 40, M.path, s * (W / 2 + 11), 0, 0));
  g.add(box(440, 7, 1.4, BANKM, 0, -6, bz - 0.7), box(440, 0.9, 0.5, BANKM, 0, 0.2, bz - 0.6), box(440, 7, 1.4, BANKM, 0, -6, far + 0.7), box(440, 6, 140, M.grass, 0, -6, far + 71.4));
  g.add(sheet(440, far - bz, M.river, 0, WY, (bz + far) / 2), box(440, 1.2, far - bz, SAND, 0, -6, (bz + far) / 2));
  for (const [x, z, w, dd] of [[-120, bz + 16, 130, 22], [60, far - 15, 190, 20], [150, bz + 12, 90, 16]]) g.add(box(w, 1.6, dd, SAND, x, -6, z));
  g.add(boats([[-40, bz + 40, 0.3], [30, bz + 52, 1.9]], { y: WY }));
  // The Naya Pul downstream: a deck on stone piers, its road running on to either bank.
  const bridge = new THREE.Group(), bx = -165;
  bridge.add(box(13, 1.3, far - bz + 6, BANKM, bx, -1.1, (bz + far) / 2), box(11, 0.1, far - bz + 60, M.asphalt, bx, 0.12, (bz + far) / 2));
  for (const s of [-1, 1]) bridge.add(box(0.4, 1.0, far - bz + 6, BANKM, bx + s * 6.4, 0.2, (bz + far) / 2));
  for (let z = bz + 9; z < far - 4; z += 11.5) bridge.add(box(12, 5, 2.4, BANKM, bx, -6, z));
  g.add(mergeByMaterial(bridge));
  // The forecourt's railing on a granite plinth, open at the gate on the axis.
  const fence = new THREE.Group(), fz = rz - 10;
  for (const [x0, x1] of [[-W / 2 - 16, -7], [7, W / 2 + 16]]) fence.add(at(railing(x1 - x0, 1.9, 0.1, IRON, 3), (x0 + x1) / 2, 0.5, fz), box(x1 - x0, 0.5, 0.45, GRAN, (x0 + x1) / 2, 0, fz));
  for (const x of [-7, 7]) fence.add(box(1.5, 3.6, 1.5, RED, x, 0, fz), box(1.8, 0.3, 1.8, CREAM, x, 3.6, fz));
  g.add(mergeByMaterial(fence));
  g.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 5 : 11, [s * 12, fz - 2], [s * 66, fz - 2]), ...along(detail.low ? 3 : 6, [s * 34, FZ + CP + 4], [s * 34, fz - 5])]).map(([x, z]) => [x, z, 1.2]), { flowers: '#d24a5a', seed: 5 }));
  // Trees: ashoka by the drives, neem and tamarind on the lawns and behind, rain trees along the
  // river road and on the far bank.
  g.add(trees([-1, 1].flatMap((s) => [...along(4, [s * 30, FZ + CP + 22], [s * 30, fz - 4]), ...along(7, [s * (W / 2 + 6), -D / 2], [s * (W / 2 + 6), FZ + 14])]), { kind: 'ashoka', seed: 3 }));
  g.add(trees(scatter(16, [-W / 2 - 14, W / 2 + 14, FZ + 12, fz - 4], { seed: 11, gap: 12, avoid: [[-32, 32, 0, 200]] }), { kind: 'neem', seed: 11 }));
  g.add(trees(scatter(detail.low ? 16 : 26, [-W / 2 - 30, W / 2 + 30, -D / 2 - 50, -D / 2 - 8], { seed: 21, gap: 11 }), { kind: 'tamarind', seed: 21 }));
  g.add(trees(along(13, [-210, rz + 8.6], [210, rz + 8.6]).filter(([x]) => Math.abs(x) > 40 && Math.abs(x + 165) > 12), { kind: 'banyan', seed: 31, h: 10 }));
  g.add(trees(scatter(detail.low ? 14 : 24, [-215, 215, far + 5, far + 26], { seed: 41, gap: 12, avoid: [[-175, -155, 0, 600]] }), { kind: 'banyan', seed: 41, h: 12 }));
  g.add(lampPosts([...along(14, [-205, rz - 6.8], [205, rz - 6.8]), ...along(4, [-24, FZ + CP + 16], [24, FZ + CP + 16])], { h: 5 }));
  g.add(traffic([[rz - 3, 1], [rz + 3, -1]], -215, 215, { buses: 0.12, seed: 9 }));
  // The old city behind and beside the court, and Afzalgunj beyond the river.
  g.add(cityAround([-W / 2 - 34, W / 2 + 34, -D / 2 - 54, rz + 6], { rows: detail.low ? 1 : 2, gap: 6, storeys: [2, 4], seed: 17, every: detail.low ? 2 : 1, keep: [[-400, 400, rz - 9, 600]] }));
  g.add(cityAround([-215, 215, far + 30, far + 34], { rows: 1, gap: 2, storeys: [2, 4], seed: 29, every: detail.low ? 2 : 1, keep: [[-400, 400, -100, far + 30], [-172, -158, 0, 600]] }));
}
