import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, inst, unitBox, mown } from '../helpers.js';
import { mergeByMaterial, jali, windowFrame, gableRoof } from '../parts/components.js';
import { oculus } from '../parts/colonial.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, scatter, along } from '../parts/realism.js';
import { SSC, BRICK, BRICK_D, CONC, QUARTZ, TILE, kiosk } from '../monuments/st-stephens-college.js';

// St. Stephen's College, finer detail and the setting. From photographs: the college chapel
// (Walter George, 1952) stands apart to one side of the main front, a plain brick nave under a
// tiled roof with jaali windows down its sides, a round window and a cross in its gable and an
// apse behind; brick jaalis band the parapets of the main front; each court is a lawn inside a
// paved walk with a tree or two; and the front looks down a drive across lawns to the gate on
// Sudhir Bose Marg. Dimensions follow js/monuments/st-stephens-college.js (SSC).

// The chapel, its door facing +z: 10 m by 24 m, 7 m to the eaves.
function chapel() {
  const g = new THREE.Group(), w = 10, len = 24, h = 7, WHITE = mat('#ece7dc', 0.8);
  g.add(box(w + 0.3, 0.7, len + 0.3, QUARTZ), box(w, h, len, BRICK), at(gableRoof(w + 1.2, len - 0.1, 3.6, TILE), 0, h, 0), at(gableRoof(w, len, 3.3, BRICK), 0, h, 0));
  g.add(cyl(4.2, 4.2, h - 0.8, BRICK, 0, 0, -len / 2, 20), cyl(4.4, 4.4, 0.2, CONC, 0, h - 0.8, -len / 2, 20), cyl(0.3, 4.3, 1.5, TILE, 0, h - 0.6, -len / 2, 20));
  // The front: a door in a concrete surround under a hood, the round window, and the cross.
  g.add(at(windowFrame(2, 3.4, CONC, { shape: 'round', frame: 0.25 }), 0, 0.7, len / 2 + 0.01), box(3.6, 0.14, 1.2, CONC, 0, 4.5, len / 2 + 0.6), at(oculus(0.85, { m: BRICK_D, trim: CONC }), 0, 7.2, len / 2));
  g.add(box(0.18, 2, 0.18, WHITE, 0, h + 3.3, len / 2 - 0.3), box(1.1, 0.18, 0.18, WHITE, 0, h + 4.5, len / 2 - 0.3), box(3.2, 0.5, 0.5, CONC, 0, 0, len / 2 + 0.5));
  for (const s of [-1, 1]) {
    g.add(box(0.7, h + 0.4, 0.7, BRICK_D, s * (w / 2 - 0.2), 0, len / 2 - 0.2));
    for (let k = 0; k < 5; k++) {
      const lat = -8.6 + k * 4.3;
      g.add(onFace(at(windowFrame(1.1, 3.4, CONC, { shape: 'round', frame: 0.16, screen: jali(BRICK_D) }), 0, 2.3, 0), s * Math.PI / 2, w / 2 + 0.01, lat));
      if (k < 4) g.add(onFace(box(0.6, h - 0.4, 0.35, BRICK_D, 0, 0, 0.17), s * Math.PI / 2, w / 2, lat + 2.15));
    }
  }
  return mergeByMaterial(g);
}

function architecture(f) {
  const d = new THREE.Group(), { W, FZ, T, TW } = SSC, hx = W / 2;
  // Brick jaali panels in the parapet over each bay of the main front, and a kiosk at each of the
  // tower's shoulders where the wings meet it.
  if (!detail.low) {
    const pan = [];
    for (const s of [-1, 1]) { const L = hx - 12 - TW / 2 - 1, x0 = TW / 2 + 0.5, n = Math.round(L / 3.6); for (let k = 0; k < n; k++) pan.push([s * (x0 + ((k + 0.5) * L) / n), T + 0.15, FZ + 0.02, 2.2, 0.55, 0.06]); }
    d.add(inst(unitBox(), pan, jali(BRICK_D)));
  }
  for (const s of [-1, 1]) d.add(at(kiosk(1.2, 1.7), s * (TW / 2 + 2.4), T + 1.1, FZ - 2.4));
  f.add(mergeByMaterial(d), at(chapel(), 96, 0, 6));
}

// The setting: the front lawns and the drive from the gate, the lawns of the four courts, the low
// brick wall on the road, and the neem, jamun, peepal and ashoka of the campus.
export function addDetails(f, g) {
  architecture(f);
  const { W, D, FZ, RD, BZ, XA, XB, ZC } = SSC, hx = W / 2, mz = FZ - D, GZ = 124;
  g.add(box(380, 0.15, 340, M.grass, 0, 0, 24));
  // The drive and the walks: from the gate to the porch, across the front and round the buildings.
  g.add(box(7, 0.2, GZ - FZ - 9, M.path, 0, 0, (GZ + FZ + 9) / 2), box(W + 30, 0.2, 6, M.path, 0, 0, FZ + 12), box(22, 0.21, 8, M.path, 0, 0, FZ + 12.5), box(30, 0.2, 5, M.path, hx + 15, 0, 22));
  for (const s of [-1, 1]) {
    g.add(mown(box(hx + 4, 0.22, GZ - FZ - 24, M.grass, s * (hx + 12) / 2, 0, (GZ + FZ + 12) / 2)), box(5, 0.2, 130, M.path, s * (hx + 9), 0, -12));
    // The four courts: a paved walk round a lawn.
    for (const [z0, z1] of [[ZC + RD / 2, mz], [BZ + RD, ZC - RD / 2]]) {
      const cx = s * (XA + RD + XB) / 2, cz = (z0 + z1) / 2, cw = XB - XA - RD, cd = z1 - z0;
      g.add(box(cw, 0.2, cd, M.path, cx, 0, cz), mown(box(cw - 7, 0.26, cd - 7, M.grass, cx, 0, cz)));
    }
    g.add(box(XA - 9, 0.2, mz - BZ - 14, M.path, s * (XA + 9) / 2, 0, (mz + BZ + 14) / 2));
  }
  // The low brick wall and its railing on the road, with the gate piers and the road beyond.
  const wall = new THREE.Group(), IRON = mat('#2a2d2c', 0.6, 0.5);
  for (const s of [-1, 1]) {
    wall.add(box(180, 1.1, 0.45, BRICK, s * 95, 0, GZ), box(180, 0.12, 0.6, CONC, s * 95, 1.1, GZ), box(180, 0.9, 0.06, IRON, s * 95, 1.22, GZ));
    wall.add(box(1.5, 3.2, 1.5, BRICK, s * 5, 0, GZ), box(1.8, 0.2, 1.8, CONC, s * 5, 3.2, GZ), cyl(0.3, 0.3, 0.3, CONC, s * 5, 3.4, GZ, 12));
    for (let x = 23; x < 186; x += 18) wall.add(box(0.7, 2.1, 0.7, BRICK, s * x, 0, GZ), box(0.9, 0.12, 0.9, CONC, s * x, 2.1, GZ));
  }
  g.add(mergeByMaterial(wall), box(380, 0.2, 14, M.asphalt, 0, 0, GZ + 12), box(380, 0.24, 3, M.path, 0, 0, GZ + 3));
  // Beds and hedges before the front, benches on the lawns, lamps along the drive.
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 8 : 20, [s * 9, FZ + 3.5], [s * (hx - 3), FZ + 3.5])).map(([x, z]) => [x, z, 1]), { flowers: '#d0306f', seed: 4 }));
  g.add(shrubs([-1, 1].flatMap((s) => along(detail.low ? 10 : 24, [s * 5.5, FZ + 20], [s * 5.5, GZ - 6])).map(([x, z]) => [x, z, 1.1]), { seed: 7 }));
  g.add(benches([[-22, FZ + 26, 0], [22, FZ + 26, 0], [-40, 0, 1.57], [40, 0, -1.57]]));
  g.add(lampPosts([...along(5, [-4.6, FZ + 22], [-4.6, GZ - 8]), ...along(5, [4.6, FZ + 22], [4.6, GZ - 8]), ...along(6, [-60, FZ + 16], [60, FZ + 16]).filter(([x]) => Math.abs(x) > 10)], { h: 4.2 }));
  // Trees: ashoka by the drive, old neem and peepal on the lawns, one in each court, jamun behind.
  g.add(trees([-1, 1].flatMap((s) => along(5, [s * 9.5, FZ + 52], [s * 9.5, GZ - 6])), { kind: 'ashoka', seed: 3 }));
  g.add(trees(scatter(16, [-hx - 10, hx + 10, FZ + 26, GZ - 8], { seed: 15, gap: 15, avoid: [[-30, 30, 0, GZ]] }), { kind: 'neem', seed: 15 }));
  g.add(trees([[-70, GZ - 30], [78, GZ - 22], [-104, 60]], { kind: 'peepal', seed: 5 }));
  g.add(trees([-1, 1].flatMap((s) => [[s * 42, -2], [s * 36, -44], [s * 48, -42]]), { kind: 'neem', seed: 19, h: 8 }));
  g.add(trees([...scatter(detail.low ? 16 : 26, [-170, 170, -130, BZ - 12], { seed: 23, gap: 13 }), ...[-1, 1].flatMap((s) => scatter(12, [s > 0 ? hx + 16 : -175, s > 0 ? 175 : -hx - 16, BZ, 100], { seed: 30 + s, gap: 14, avoid: [[84, 108, -12, 22]] }))], { kind: 'jamun', seed: 23 }));
}
