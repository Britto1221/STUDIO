import * as THREE from 'three';
import { M, mat, mesh, box, cyl, lathe, at, tricolour, mown, chhatri } from '../helpers.js';
import { mergeByMaterial, railing, jali } from '../parts/components.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, fountains, scatter, along } from '../parts/realism.js';
import { SEC, RED, CREAM, BUFF } from '../monuments/secretariat-new-delhi.js';

// North Block and South Block, finer detail and the setting. From photographs of the Great Court
// and of the blocks from Vijay Chowk: the four Dominion Columns (unveiled 1930), given by Canada,
// Australia, New Zealand and South Africa, stand in pairs before the blocks, each a red sandstone
// shaft on a base carrying the dominion's arms in bronze, under a lotus capital, a globe and a
// bronze ship in full sail; pierced red sandstone parapets edge the plinth and the head of the
// ramp, with domed kiosks at their corners; lawns and lamps line the avenue across the court; the
// national flag flies over each block, and chhatris stand on the corners of the roofs. Dimensions follow js/monuments/secretariat-new-delhi.js
// (SEC); everything on the hill is raised by SEC.H.
const BRONZE = mat('#5a4a36', 0.45, 0.6);

// A Dominion Column, about 14 m to the ship's masthead.
function dominionColumn() {
  const g = new THREE.Group();
  g.add(box(3.4, 0.5, 3.4, RED), box(2.6, 2.6, 2.6, RED, 0, 0.5, 0), box(3, 0.35, 3, CREAM, 0, 3.1, 0), cyl(0.72, 0.9, 7.6, RED, 0, 3.45, 0, 20));
  for (const [x, z] of [[0, 1.32], [0, -1.32], [1.32, 0], [-1.32, 0]]) g.add(box(x ? 0.06 : 1.1, 1.3, x ? 1.1 : 0.06, BRONZE, x, 1.2, z));
  // The lotus bell of an Ashokan capital, its abacus, the globe and the ship.
  g.add(at(lathe([[0.72, 0], [0.95, 0.25], [1.0, 0.6], [0.8, 0.95], [0.6, 1.1], [0.9, 1.2], [0.9, 1.45], [0, 1.45]], CREAM, 20), 0, 11.05, 0));
  g.add(at(mesh(new THREE.SphereGeometry(0.62, 16, 12), BUFF), 0, 13.0, 0), box(1.1, 0.22, 0.34, BRONZE, 0, 13.6, 0), box(0.05, 1.0, 0.05, BRONZE, 0.1, 13.8, 0), box(0.05, 0.75, 0.05, BRONZE, -0.3, 13.8, 0));
  g.add(box(0.03, 0.62, 0.5, BRONZE, 0.13, 14.05, 0), box(0.03, 0.46, 0.4, BRONZE, -0.27, 14.0, 0));
  return mergeByMaterial(g);
}

function architecture(f) {
  const d = new THREE.Group(), { H, ZL, XI, RD, XO, ND, WX, TOP, PX, AV } = SEC, EX = XO + 12, Z1 = ZL + 12, ZR = ZL - 34;
  d.position.y = H;
  for (const s of [-1, 1]) for (const z of [-44, 44]) d.add(at(dominionColumn(), s * 27, 0, z));
  // Parapets of pierced red sandstone along the east edge of the plinth and down the cutting of
  // the ramp, with a domed kiosk where they turn.
  const p = new THREE.Group(), J = jali(RED);
  for (const s of [-1, 1]) {
    p.add(box(EX - AV, 1.3, 0.3, J, s * (AV + EX) / 2, 0, Z1 - 0.3), box(EX - AV, 0.2, 0.5, RED, s * (AV + EX) / 2, 1.3, Z1 - 0.3));
    p.add(box(0.3, 1.3, Z1 - ZR, J, s * (AV + 0.3), 0, (Z1 + ZR) / 2), box(0.5, 0.2, Z1 - ZR, RED, s * (AV + 0.3), 1.3, (Z1 + ZR) / 2));
    if (!detail.low) p.add(box(0.3, 1.3, 2 * Z1, J, s * (EX - 0.3), 0, 0), box(0.5, 0.2, 2 * Z1, RED, s * (EX - 0.3), 1.3, 0));
    for (const [x, z] of [[AV + 2.6, Z1 - 2.6], [EX - 2.6, Z1 - 2.6], [AV + 2.6, ZR - 4]]) p.add(box(5.2, 0.4, 5.2, RED, s * x, 0, z), at(chhatri(2.2, 6.4, RED, CREAM), s * x, 0.4, z));
  }
  // Chhatris on the roofs: at the outer corners of each block and where the cross ranges meet
  // the court range.
  for (const s of [-1, 1]) for (const [x, z] of [[XO - 4, ZL - 4], [XO - 4, -ZL + 4], [XI + 4, -ZL + 4], [XI + RD - 4, ZL - 26], [XI + RD - 4, -ZL + 26], [XO - ND + 4, 0], [XO - 4, 0]]) p.add(at(chhatri(1.9, 5.6, CREAM), s * x, TOP + 1.3, z));
  d.add(mergeByMaterial(p));
  // The court: the avenue between kerbs, a lawn either side, and a walk before each block.
  d.add(box(2 * AV - 6, 0.06, ZR + ZL + 80, M.asphalt, 0, 0, (ZR - ZL - 80) / 2));
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[-ZL + 4, -52], [-36, 36], [52, ZR - 12]]) d.add(mown(box(13, 0.1, z1 - z0, M.grass, s * 20, 0, (z0 + z1) / 2)));
    // The flag over each block, on the roof of the middle pavilion.
    d.add(at(tricolour(10, 4.5), s * (PX - 14), TOP + 4.2, 0));
  }
  f.add(shrubs([-1, 1].flatMap((s) => [...along(detail.low ? 10 : 26, [s * 13.2, -ZL + 6], [s * 13.2, ZR - 14]), ...along(detail.low ? 10 : 26, [s * 26.8, -ZL + 6], [s * 26.8, ZR - 14])]).filter(([, z]) => Math.abs(Math.abs(z) - 44) > 7).map(([x, z]) => [x, z, 0.9]), { seed: 6, y: H + 0.1 }));
  f.add(lampPosts([-1, 1].flatMap((s) => along(12, [s * 11, -ZL], [s * 11, ZR - 16])), { h: 5, y: H }));
  // A few trees in the corners of the court, as stand there now.
  f.add(trees([-1, 1].flatMap((s) => [[s * (WX + 14), 62], [s * (WX + 14), -62], [s * (XI - 12), 30], [s * (XI - 12), -30]]), { kind: 'neem', seed: 8, h: 9, y: H }));
  f.add(d);
}

// The setting: the plain below the hill, Vijay Chowk at the foot of the ramp with its two
// fountains and the start of Kartavya Path, the hill running on west to the railings and gates of
// Rashtrapati Bhavan, and the trees of the estate.
export function addDetails(f, g) {
  architecture(f);
  const { H, ZL, XO, AV } = SEC, EX = XO + 12, Z0 = -ZL - 12, Z1 = ZL + 12, ZF = ZL - 34 + 150, IRON = mat('#22262a', 0.55, 0.5), KERB = mat('#b8694d', 0.85);
  g.add(box(720, 0.15, 860, M.grass, 0, 0, 20));
  // West of the blocks the hill runs on at the court's level to the forecourt of Rashtrapati Bhavan.
  const w = new THREE.Group(), WZ0 = Z0 - 110;
  w.add(box(2 * EX, H - 0.1, 110, M.grass, 0, 0, Z0 - 55), box(2 * EX - 1, 0.12, 109, M.path, 0, H - 0.1, Z0 - 55));
  for (const s of [-1, 1]) {
    w.add(mown(box(EX - 30, 0.1, 70, M.grass, s * (EX + 20) / 2, H, Z0 - 40)));
    w.add(at(railing(EX - 14, 3, 0.14, IRON, 3.4, IRON), s * (EX + 14) / 2, H + 0.6, Z0 - 84), box(EX - 14, 0.6, 0.7, RED, s * (EX + 14) / 2, H, Z0 - 84));
    for (const x of [14, 40, 80, 130, EX - 1]) w.add(box(1.8, 5, 1.8, RED, s * x, H, Z0 - 84), box(2.2, 0.35, 2.2, CREAM, s * x, H + 5, Z0 - 84), cyl(0.35, 0.5, 0.8, CREAM, s * x, H + 5.35, Z0 - 84, 8));
  }
  // The gates across the avenue, between their piers.
  w.add(at(railing(26, 4, 0.14, IRON, 2.6, IRON), 0, H, Z0 - 84), box(2 * AV - 6, 0.14, 110, M.asphalt, 0, H, Z0 - 55));
  g.add(mergeByMaterial(w));
  // Vijay Chowk: the cross road at the foot of the ramp, Kartavya Path beyond, and a red
  // sandstone fountain on each lawn.
  g.add(box(520, 0.2, 22, M.asphalt, 0, 0, ZF + 14), box(26, 0.2, 180, M.asphalt, 0, 0, ZF + 115), box(520, 0.2, 12, M.asphalt, 0, 0, Z1 + 30));
  for (const s of [-1, 1]) {
    g.add(box(14, 0.2, 2 * EX + 240, M.asphalt, s * (EX + 26), 0, 40), mown(box(150, 0.18, 86, M.grass, s * 100, 0, ZF + 72)));
    g.add(cyl(11, 11, 0.6, KERB, s * 70, 0, ZF + 62, 36), cyl(10.2, 10.2, 0.68, M.water, s * 70, 0, ZF + 62, 36), cyl(2.2, 2.6, 1.6, KERB, s * 70, 0, ZF + 62, 16), cyl(0.5, 1.2, 3.4, KERB, s * 70, 1.6, ZF + 62, 4));
  }
  g.add(fountains([-1, 1].flatMap((s) => [[s * 70 + 5, ZF + 62], [s * 70 - 5, ZF + 62], [s * 70, ZF + 67], [s * 70, ZF + 57]]), { y: 0.68, h: 3 }));
  // Trees: jamun along Kartavya Path and the cross road, neem and ashoka below the walls.
  g.add(trees([-1, 1].flatMap((s) => [...along(8, [s * 22, ZF + 34], [s * 22, ZF + 200]), ...along(10, [s * 40, ZF + 30], [s * 250, ZF + 30])]), { kind: 'jamun', seed: 5 }));
  g.add(trees([-1, 1].flatMap((s) => along(detail.low ? 10 : 16, [s * (EX + 14), Z0], [s * (EX + 14), Z1])), { kind: 'ashoka', seed: 7 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(detail.low ? 20 : 34, [s > 0 ? EX + 36 : -340, s > 0 ? 340 : -EX - 36, Z0 - 150, Z1 + 10], { seed: 20 + s, gap: 16 })), { kind: 'neem', seed: 21 }));
  g.add(trees([-1, 1].flatMap((s) => scatter(14, [s > 0 ? 40 : -EX, s > 0 ? EX : -40, Z1 + 40, ZF], { seed: 30 + s, gap: 15, avoid: [[-EX, EX, Z1 + 20, Z1 + 40]] })), { kind: 'neem', seed: 31 }));
  g.add(trees([-1, 1].flatMap((s) => [[s * 60, Z0 - 30], [s * 110, Z0 - 50], [s * 150, Z0 - 24], [s * 90, Z0 - 70], [s * 40, Z0 - 60]]), { kind: 'jamun', seed: 9, y: H }));
  g.add(lampPosts([...along(14, [-240, ZF + 1.5], [240, ZF + 1.5]).filter(([x]) => Math.abs(x) > 16), ...along(6, [-15, ZF + 40], [-15, ZF + 190]), ...along(6, [15, ZF + 40], [15, ZF + 190])], { h: 5 }));
}
