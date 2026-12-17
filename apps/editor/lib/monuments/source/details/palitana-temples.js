import { M, mat, at, inst, unitBox, unitCyl } from '../helpers.js';
import { merlonGeo } from '../parts/components.js';
import { manastambha } from '../parts/temples.js';
import { detail } from '../detail.js';
import { trees, shrubs, scatter } from '../parts/realism.js';
import { shatrunjaya, TUKS, stretches, WALL } from '../monuments/palitana-temples.js';
import { heightField, fbm, ridged, smooth } from '../parts/terrain.js';

// Palitana, finer detail. From photographs of the tuks on Shatrunjaya: each shrine, however small,
// stands on a moulded plinth under a cornice, its doorway dark in its front; the enclosure walls are
// battlemented, with round bastions along them; and in the courts stand manastambhas. Dimensions
// follow js/monuments/palitana-temples.js: the summits level at H = 44, the shrines' bodies listed
// there (f.userData.shrines, [x, y, z, w, h, w, turn]) on a platform whose top is H + 0.4, and each
// tuk walled by a ring of straight stretches (TUKS and stretches there) up to H + 3.2, 1.4 thick,
// the higher one's open on the south (+z) where the stair arrives.
const MARBLE = mat('#f1ede4', 0.6);
const SHADE = mat('#d6cebd', 0.8);
const H = 44;

// A plinth and a cornice on every shrine, and its doorway in the face it turns to (+z, turned).
function shrines(f) {
  const list = f.userData.shrines || [], plinths = [], cornices = [], doors = [];
  for (const [x, , z, w, h, , ry] of list) {
    plinths.push([x, H + 0.38, z, w * 1.14, 0.4, w * 1.14, ry]);
    cornices.push([x, H + h - 0.32, z, w * 1.1, 0.26, w * 1.1, ry]);
    const o = w / 2 + 0.015;
    if (H + 0.78 + w * 0.42 < H + h - 0.4) doors.push([x + Math.sin(ry) * o, H + 0.78, z + Math.cos(ry) * o, w * 0.26, w * 0.42, 0.03, ry]);
  }
  f.add(inst(unitBox(), plinths, SHADE), inst(unitBox(), cornices, SHADE), inst(unitBox(), doors, M.recess));
}

// Merlons along the top of every stretch of the tuks' walls, a round bastion at every third corner
// and one great drum tower on the south of the lower tuk, all founded in the scarp like the wall.
function walls(f) {
  const merls = [], towers = [], caps = [], rings = [], geo = merlonGeo(0.8, 1.0, 0.5), seg = detail.low ? 10 : 18;
  TUKS.forEach((t, ti) => {
    for (const e of stretches(t)) {
      if (e.gate) continue;
      const n = Math.round(e.len / 1.8);
      for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; merls.push([e.x0 + (e.x1 - e.x0) * u, H + 3.2, e.z0 + (e.z1 - e.z0) * u, 1, 1, 1, e.ry]); }
    }
    t.pts.forEach(([x, z], k) => {
      const big = ti === 1 && k === 2, l = Math.hypot(x - t.cx, z);
      if (!big && (k % 3 !== 0 || (t.gate && (k === 3 || k === 4)))) return;
      const r = big ? 4.6 : 1.9, tx = x + ((x - t.cx) / l) * r * 0.5, tz = z + (z / l) * r * 0.5, top = big ? H + 2.4 : H + 3.8;
      towers.push([tx, H - (big ? 13 : 9), tz, r * 2, top - H + (big ? 13 : 9), r * 2]);
      caps.push([tx, top, tz, r * 2 + 0.5, 0.4, r * 2 + 0.5]);
      if (big) for (let j = 0; j < 14; j++) { const a = (j / 14) * Math.PI * 2; rings.push([tx + Math.cos(a) * (r - 0.2), top + 0.4, tz + Math.sin(a) * (r - 0.2), 1, 1, 1, Math.PI / 2 - a]); }
    });
  });
  f.add(inst(geo, [...merls, ...rings], WALL), inst(unitCyl(seg), towers, WALL), inst(unitCyl(seg), caps, WALL));
}

// The ranges of hills that stand round Shatrunjaya, tawny and bare, fading into the haze.
function ranges(g) {
  g.add(heightField(2600, 2600, detail.low ? 70 : 130, (x, z) => {
    const r = Math.hypot(x, z) + 60 * fbm(x, z, { scale: 0.004, octaves: 2 });
    return smooth(420, 760, r) * (34 + 26 * fbm(x, z, { scale: 0.003, octaves: 3 })) * (0.5 + 0.7 * ridged(x, z, { scale: 0.004, octaves: 4 })) - 2;
  }, { rock: ['#7d7552', '#8a8160', '#6f6a4f'], cover: '#a39566', steep: 0.8, band: 6 }));
}

// The Jain temple city on Shatrunjaya hill at Palitana: scrub and trees on the lower slopes below
// the 3,800 steps to the summit, and none on the pilgrim stair (x -54 to -26, z 30 to 96, from
// js/monuments/palitana-temples.js).
export function addDetails(f, g) {
  shrines(f);
  walls(f);
  ranges(g);
  // Manastambhas: one in the court before Adinath's temple, one in the middle of the lower tuk.
  f.add(at(manastambha(12, MARBLE, { images: true }), -40, H + 0.4, 16), at(manastambha(10, MARBLE, { images: true }), 45, H + 0.4, 12));
  const ground = (x, z) => Math.max(0, shatrunjaya(x, z));
  const onStair = (x, z) => x > -56 && x < -24 && z > 26 && z < 100;
  const slope = scatter(detail.low ? 110 : 240, [-250, 250, -170, 170], { seed: 5, gap: 9 }).map(([x, z]) => [x, z, ground(x, z)]).filter(([x, z, y]) => y > 1 && y < H - 8 && !onStair(x, z));
  g.add(trees(slope.map(([x, z, y]) => [x, z, null, y - 0.5]), { kind: 'dhok', seed: 6, h: 4 }));
  // Clumps of dark green trees close under the walls, where the rock holds water.
  const under = scatter(detail.low ? 30 : 70, [-95, 90, -50, 50], { seed: 21, gap: 5 }).map(([x, z]) => [x, z, ground(x, z)]).filter(([x, z, y]) => y > H - 16 && y < H - 3 && !onStair(x, z) && !(Math.abs(x - 4) < 11 && Math.abs(z - 39) < 8));
  g.add(trees(under.map(([x, z, y]) => [x, z, null, y - 0.5]), { kind: 'neem', seed: 22, h: 7 }));
  // Dry thorn scrub between the trees, thicker towards the foot.
  const scrub = scatter(detail.low ? 90 : 420, [-260, 260, -180, 180], { seed: 9, gap: 4 }).map(([x, z]) => [x, z, ground(x, z)]).filter(([x, z, y]) => y > 0.6 && y < H - 6 && !onStair(x, z) && !(Math.abs(x - 4) < 10 && Math.abs(z - 39) < 7));
  g.add(shrubs(scrub.map(([x, z, y], i) => [x, z, 0.9 + (i % 5) * 0.25, y - 0.2]), { seed: 9, dry: true }));
}
