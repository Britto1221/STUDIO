import * as THREE from 'three';
import { M, mat, box, at, onFace, mown } from '../helpers.js';
import { mergeByMaterial, railing, windowFrame } from '../parts/components.js';
import { figure, gothicPinnacle } from '../parts/sculpture.js';
import { attribute } from '../parts/figures.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, scatter, along, cityAround, traffic } from '../parts/realism.js';
import { HC, BASALT, LT, TILE, IRON, gablet } from '../monuments/bombay-high-court.js';

// Bombay High Court, finer detail. From photographs: Justice, with her sword and scales, and
// Mercy, her hands folded, stand on the spires of the two stair towers; gabled dormers light the
// attics along the wings' roofs and stone lucarnes the tower's; pinnacles rise over the buttresses
// of the eaves, with a pierced parapet between them, and stone chimney stacks ride the ridges.
// Dimensions follow js/monuments/bombay-high-court.js (HC).
function statue(justice) {
  const g = new THREE.Group(), h = 3.1, k = h / 1.76;
  g.add(figure(h, LT, 'robed'));
  if (justice) for (const [kind, x, y] of [['sword', -0.36, 1.05], ['scales', 0.4, 1.5]]) { const o = at(attribute(kind, LT), x * k, y * k, 0.12 * k); o.scale.setScalar(k * 1.5); g.add(o); }
  return g;
}

function architecture(f) {
  const d = new THREE.Group(), { W, FZ, Y, EC, CW, CZ, PW, TW, TZ, TH, OX, OH } = HC, top = Y[3], hc = CW / 2, wl = W / 2 - PW - hc;
  for (const s of [-1, 1]) {
    f.add(at(statue(s < 0), s * OX, OH + 8.8, CZ));
    const n = Math.round(wl / 4.4), p = wl / n;
    // The eaves of each wing: parapet, pinnacles over the buttresses, dormers and chimneys.
    d.add(at(railing(wl, 1.0, 0.2, LT, p / 2), s * (hc + wl / 2), top + 0.4, FZ + 0.15));
    for (let k = 1; k < n; k++) {
      const x = s * (hc + k * p);
      if (!detail.low || k % 2 === 0) d.add(at(gothicPinnacle(2.6, LT), x, top + 0.4, FZ + 0.15));
      if (k % 2 === 0) continue;
      d.add(box(2, 2.2, 2.6, BASALT, x, top + 1.6, FZ - 2.6), at(gablet(2.4, 1.6, 2.9, TILE), x, top + 3.8, FZ - 4.1), at(windowFrame(0.9, 1.6, LT, { frame: 0.14 }), x, top + 2.0, FZ - 1.29));
    }
    for (const k of [0.25, 0.75]) d.add(box(1.6, 3.4, 1.2, BASALT, s * (hc + k * wl), top + 6.4, 0), box(1.9, 0.3, 1.5, LT, s * (hc + k * wl), top + 9.8, 0));
    d.add(box(wl - 1, 0.45, 0.1, IRON, s * (hc + wl / 2), top + 8, 0));
    // Lucarnes on the centre's roof beside the stair towers.
    d.add(box(2.4, 2.6, 3, BASALT, s * 15.5, EC + 0.9, CZ - 3), at(gablet(2.8, 2, 3.3, TILE), s * 15.5, EC + 3.5, CZ - 4.7), at(windowFrame(1.1, 1.9, LT, { frame: 0.16 }), s * 15.5, EC + 1.3, CZ - 1.49));
  }
  // The tower's roof: a stone lucarne on each face.
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const l = new THREE.Group();
    l.add(box(2.6, 3.2, 2.4, BASALT, 0, 0, -1.2), at(gablet(3, 2.2, 2.6, LT), 0, 3.2, -2.5), at(windowFrame(1.2, 2.3, LT, { frame: 0.16 }), 0, 0.5, 0.01));
    d.add(at(onFace(l, a, TW / 2 - 2.6), 0, TH + 1.6, TZ).translateZ(TW / 2 - 2.6));
  }
  f.add(mergeByMaterial(d));
}

// The setting: the court's garden behind its railing, the road, and the open Oval Maidan to the
// west with palms along its edge; rain trees round the building, and Fort to the east.
export function addDetails(f, g) {
  architecture(f);
  const { W, CZ } = HC, RZ = 62, DARK = mat('#2b2e2c', 0.6, 0.5);
  g.add(mown(box(330, 0.15, 150, M.grass, 0, 0, -17)), box(330, 0.2, 16, M.asphalt, 0, 0, RZ + 8), box(330, 0.24, 4, M.path, 0, 0, RZ - 2.5), box(330, 0.24, 4, M.path, 0, 0, RZ + 18));
  g.add(mown(box(330, 0.15, 170, M.grass, 0, 0, RZ + 105)), box(330, 0.22, 5, mat('#b98a5e', 0.95), 0, 0, RZ + 62));
  g.add(box(W + 24, 0.21, 7, M.path, 0, 0, CZ + 12), box(8, 0.22, RZ - 4 - CZ, M.path, 0, 0, (RZ - 4 + CZ) / 2), box(W + 30, 0.2, 12, M.asphalt, 0, 0, -34), box(W + 30, 0.24, 3, M.path, 0, 0, -26.5));
  const fence = new THREE.Group();
  for (const [a, b] of [[-160, -5], [5, 160]]) fence.add(at(railing(b - a, 2, 0.1, DARK, 3), (a + b) / 2, 0.5, RZ - 5), box(b - a, 0.5, 0.5, BASALT, (a + b) / 2, 0, RZ - 5));
  for (const x of [-5, 5]) fence.add(box(1.3, 3.6, 1.3, BASALT, x, 0, RZ - 5), box(1.6, 0.3, 1.6, LT, x, 3.6, RZ - 5));
  g.add(mergeByMaterial(fence));
  g.add(trees(scatter(20, [-150, 150, 24, 52], { seed: 8, gap: 15, avoid: [[-34, 34, 0, 60]] }), { kind: 'banyan', seed: 8, h: 14 }));
  g.add(trees([...along(10, [-150, RZ - 9], [-22, RZ - 9]), ...along(10, [22, RZ - 9], [150, RZ - 9]), ...along(18, [-158, RZ + 24], [158, RZ + 24])], { kind: 'palm', seed: 5, h: 14 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(8, [s > 0 ? 96 : -150, s > 0 ? 150 : -96, -22, 20], { seed: 20 + s, gap: 13 })), { kind: 'mango', seed: 21, h: 11 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 6 : 14, [s * 8, CZ + 18], [s * 80, CZ + 18])).map(([x, z]) => [x, z, 1.2]), { flowers: '#d8442f', seed: 7 }));
  g.add(lampPosts([...along(12, [-150, RZ - 1.5], [150, RZ - 1.5]), ...along(12, [-150, RZ + 17.5], [150, RZ + 17.5]), ...along(8, [-84, CZ + 15.5], [84, CZ + 15.5])], { h: 5 }));
  g.add(traffic([[RZ + 4.5, 1], [RZ + 11.5, -1]], -160, 160, { y: 0.2, gap: 28, seed: 9, taxis: 0.3 }), traffic([[-36.5, 1], [-31, -1]], -95, 95, { y: 0.2, gap: 30, seed: 11, taxis: 0.3 }));
  g.add(cityAround([-165, 165, -40, 60], { rows: 2, gap: 8, depth: [14, 20], storeys: [3, 5], seed: 53, every: detail.low ? 2 : 1, keep: [[-999, 999, 0, 999]],
    paint: ['#d8c9ac', '#c9b08a', '#e2d6bf', '#b9a58a', '#d6cfc2', '#cdb594'] }));
}
