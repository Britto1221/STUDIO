import * as THREE from 'three';
import { M, mat, photo, surface, box, cyl, lathe, at, FACES, inst, unitBox, unitCyl, curvedBand } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { classicalDoor, porch, column } from '../parts/colonial.js';
import { grandStair } from '../parts/doorways.js';
import { addDetails } from '../details/raj-bhavan-kolkata.js';

// Raj Bhavan, Kolkata: Government House, built 1799–1803 for Lord Wellesley by Captain Charles
// Wyatt after Kedleston Hall. After photographs and the published plan: a central block of three
// storeys (a rusticated basement, the state floor and a bedroom floor) holding the Marble Hall and
// the Throne Room, and four wings, one towards each corner, each joined to it by a quadrant
// corridor. The whole has 7,800 m² of floor. On the north a broad flight of steps climbs over
// the basement to a portico of six Ionic columns under a pediment; on the south a colonnaded bow
// stands out under the shallow metal dome Lord Elgin added in the 1860s. Brick, plastered and
// washed cream, the orders and cornices white, the shutters green.
// The measures are estimated from the floor area and photographs (no survey is published). The
// north front faces +z. Shared with the detail file through RB.
export const RB = { CW: 30, CD: 46, G: 4.6, P: 7.4, H: 17, PAR: 1.3, WW: 28, WD: 14, WX: 39, WZ: 36, R: 17, AX: 15, AZ: 12, CH: 12, PW: 20, PD: 6.5 };
export const WASH = photo(mat('#efe6cb', 0.86), 'plaster'), WHITE = mat('#f5f1e6', 0.8), RUST = mat('#d9cca8', 0.9);
export const SHUT = surface(mat('#4d7d5e', 0.75), 'none'), LEAD = mat('#aab0b1', 0.45, 0.55);

// The windows of the house, gathered and drawn as instanced blocks: a dark opening, two closed
// louvred leaves, jambs, a sill and a head (on the state floor a cornice over it as well).
export function windowKit() {
  const rec = [], leaf = [], trim = [];
  // A window w × h whose sill is at y, on a wall whose outward normal points at angle a (0 = +z),
  // at (bx, bz) on that wall; `lift` stands it further off a curved wall.
  const win = (bx, bz, a, y, w, h, { hood = false, lift = 0 } = {}) => {
    const nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
    const put = (list, on, ot, yy, sx, sy, sz) => list.push([bx + nx * (on + lift) + tx * ot, yy, bz + nz * (on + lift) + tz * ot, sx, sy, sz, a]);
    put(rec, 0.02, 0, y, w, h, 0.04);
    for (const s of [-1, 1]) {
      put(leaf, 0.09, s * w * 0.25, y + 0.06, w / 2 - 0.08, h - 0.12, 0.05);
      put(trim, 0.08, s * (w / 2 + 0.09), y, 0.18, h, 0.16);
    }
    put(trim, 0.11, 0, y + h, w + 0.56, 0.2, 0.22); put(trim, 0.1, 0, y - 0.14, w + 0.44, 0.14, 0.2);
    if (hood) { put(trim, 0.07, 0, y + h + 0.2, w + 0.36, 0.3, 0.12); put(trim, 0.18, 0, y + h + 0.5, w + 0.9, 0.16, 0.36); }
  };
  return { win, trim, meshes: () => [inst(unitBox(), rec, M.recess), inst(unitBox(), leaf, SHUT), inst(unitBox(), trim, WHITE)] };
}

// The three floors of windows of one bay: [sill, width, height, hooded].
export const FLOORS = [[1.2, 1.4, 2.5, false], [RB.G + 1.0, 1.6, 4.5, true], [RB.G + RB.P + 0.9, 1.5, 2.7, false]];

// A three-storey block w × d centred on (ox, oz): its walls, the belt courses between the storeys,
// the grooves of the rusticated basement, the cornice and a parapet; its windows go into the kit.
// skip(face, lat, floor) leaves a window out where a portico, the bow or a corridor meets the wall.
function block(g, kit, w, d, ox, oz, skip = () => false) {
  const { G, P, H, PAR } = RB, grooves = [];
  g.add(box(w, G, d, RUST, ox, 0, oz), box(w, H - G, d, WASH, ox, G, oz));
  FACES.forEach((a, i) => {
    const len = i % 2 ? d : w, dist = i % 2 ? w / 2 : d / 2, n = Math.round(len / 3.5), p = len / n;
    for (let j = 0; j < n; j++) {
      const lat = (j + 0.5) * p - len / 2, bx = ox + Math.sin(a) * dist + Math.cos(a) * lat, bz = oz + Math.cos(a) * dist - Math.sin(a) * lat;
      FLOORS.forEach(([y, ww, hh, hood], fl) => { if (!skip(i, lat, fl)) kit.win(bx, bz, a, y, ww, hh, { hood }); });
    }
    for (let k = 1; k < 6; k++) grooves.push([ox + Math.sin(a) * dist, k * 0.72, oz + Math.cos(a) * dist, len + 0.02, 0.07, 0.03, a]);
  });
  g.add(inst(unitBox(), grooves, WASH));
  g.add(box(w + 0.4, 0.4, d + 0.4, WHITE, ox, G - 0.4, oz), box(w + 0.24, 0.3, d + 0.24, WHITE, ox, G + P - 0.2, oz));
  g.add(box(w + 0.3, 0.5, d + 0.3, WHITE, ox, H - 1.5, oz), box(w + 1.3, 0.45, d + 1.3, WHITE, ox, H - 0.45, oz));
  g.add(box(w - 0.3, PAR, d - 0.3, WASH, ox, H, oz), box(w, 0.2, d, WHITE, ox, H + PAR, oz));
}

export function buildRajBhavanKolkata() {
  const g = new THREE.Group(), f = new THREE.Group(), kit = windowKit(), s = new THREE.Group();
  g.add(f);
  const { CW, CD, G, P, H, PAR, WW, WD, WX, WZ, R, AX, AZ, CH, PW, PD } = RB, fz = CD / 2;

  /* The central block: the portico takes the middle of its north front and the bow of its south;
     the corridors leave its long sides near the corners. */
  block(s, kit, CW, CD, 0, 0, (i, lat, fl) => (i === 0 && Math.abs(lat) < PW / 2 + 0.5) || (i === 2 && Math.abs(lat) < 9.5) || (i % 2 === 1 && fl < 2 && Math.abs(Math.abs(lat) - AZ) < 3.4));
  /* The four wings, long east to west, and the quadrant corridors of two storeys that join them
     to the central block: each leaves the long side of the block and curves into the wing's inner
     face, its hollow side towards the forecourt. */
  const band = [], pil = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const inner = sz > 0 ? 2 : 0, jx = sx * (AX + R - WX) * (sz > 0 ? -1 : 1);
    block(s, kit, WW, WD, sx * WX, sz * WZ, (i, lat, fl) => i === inner && fl < 2 && Math.abs(lat - jx) < 3.6);
    const pts = [], N = 28;
    for (let k = 0; k <= N; k++) { const a = (k / N) * Math.PI / 2; pts.push([sx * (AX + R * Math.sin(a)), sz * (AZ + R * (1 - Math.cos(a))), sx * Math.sin(a), -sz * Math.cos(a)]); }
    s.add(curvedBand(pts, -2.6, 2.6, 0, G, RUST), curvedBand(pts, -2.6, 2.6, G, CH, WASH));
    band.push(curvedBand(pts, -2.8, 2.8, G - 0.4, G, WHITE), curvedBand(pts, -3.1, 3.1, CH, CH + 0.4, WHITE), curvedBand(pts, -2.45, 2.45, CH + 0.4, CH + 1.3, WASH), curvedBand(pts, -2.6, 2.6, CH + 1.3, CH + 1.5, WHITE));
    // Seven bays of windows on each side of the curve, pilasters between them on the state floor.
    for (let k = 0; k < 15; k++) {
      const a = ((k + 1) / 16) * Math.PI / 2, nx = sx * Math.sin(a), nz = -sz * Math.cos(a), cx = sx * (AX + R * Math.sin(a)), cz = sz * (AZ + R * (1 - Math.cos(a)));
      for (const o of [-1, 1]) {
        const ang = Math.atan2(o * nx, o * nz), bx = cx + o * nx * 2.6, bz = cz + o * nz * 2.6;
        if (k % 2 === 0) { kit.win(bx, bz, ang, FLOORS[0][0], 1.2, 2.4, { lift: 0.03 }); kit.win(bx, bz, ang, G + 1.0, 1.4, 4.2, { hood: true, lift: 0.03 }); }
        else pil.push([bx + o * nx * 0.1, G, bz + o * nz * 0.1, 0.5, CH - G, 0.2, ang]);
      }
    }
  }
  for (const b of band) s.add(b);
  s.add(inst(unitBox(), pil, WHITE));

  /* The north front: a podium the height of the basement, the grand flight of steps up to it, and
     the portico of six Ionic columns through the two upper storeys, under a pediment. */
  s.add(box(PW + 1.6, G, PD + 0.6, RUST, 0, 0, fz + (PD + 0.6) / 2), box(PW + 2, 0.4, PD + 1, WHITE, 0, G - 0.4, fz + (PD + 0.6) / 2));
  const door = classicalDoor(2.6, 5.4, { m: WASH, trim: WHITE, depth: 0.45, frame: 0.5, top: 'pediment' });
  const pc = porch(PW, PD, H - G - 1.75, { m: WASH, trim: WHITE, cols: 6, r: 0.72, top: 'pediment', door, side: false });
  f.add(at(pc, 0, G, fz));
  for (const x of [-6.6, 6.6]) {
    s.add(at(classicalDoor(1.9, 4.6, { m: WASH, trim: WHITE, depth: 0.35, top: 'cornice' }), x, G + 0.25, fz + 0.02));
    kit.win(x, fz, 0, G + P + 0.9, 1.5, 2.7);
  }
  kit.win(0, fz, 0, G + P + 0.9, 1.5, 2.7);
  f.add(at(grandStair(G, PW - 1.5, WHITE, RUST, { n: 26, tread: 0.44, landing: 2.6, cheek: 0.8 }), 0, 0, fz + PD + 0.6));

  /* The south front: a bow on the axis, its basement solid, a ring of columns round the state and
     bedroom floors carrying an entablature and a balustraded roof; over it the dome on its drum. */
  const bz = -fz, br = 8.6;
  s.add(cyl(br, br, G, RUST, 0, 0, bz, 40), cyl(br + 0.25, br + 0.25, 0.4, WHITE, 0, G - 0.4 + 0.01, bz, 40), cyl(br - 2.4, br - 2.4, H - G, WASH, 0, G, bz, 32));
  s.add(cyl(br, br, 1.1, WHITE, 0, H - 1.55, bz, 40), cyl(br + 0.6, br + 0.6, 0.45, WHITE, 0, H - 0.45 + 0.01, bz, 40), cyl(br - 0.4, br - 0.4, PAR, WASH, 0, H, bz, 40), cyl(br - 0.2, br - 0.2, 0.2, WHITE, 0, H + PAR, bz, 40));
  for (let k = 0; k < 8; k++) {
    const a = Math.PI + (k - 3.5) * 0.4;
    s.add(at(column(0.6, H - G - 1.55, WHITE), Math.sin(a) * (br - 0.9), G, bz + Math.cos(a) * (br - 0.9)));
    if (k < 7) { const b = a + 0.2, r = br - 2.4; kit.win(Math.sin(b) * r, bz + Math.cos(b) * r, b, G + 0.6, 1.5, 4.8, { hood: true, lift: 0.04 }); kit.win(Math.sin(b) * r, bz + Math.cos(b) * r, b, G + P + 0.9, 1.4, 2.6, { lift: 0.04 }); kit.win(Math.sin(b) * br, bz + Math.cos(b) * br, b, 1.2, 1.3, 2.4, { lift: 0.05 }); }
  }
  const dy = H + PAR + 0.2, dz = bz + 5.5, dr = 7.6, drum = [];
  s.add(cyl(dr, dr, 2.6, WASH, 0, dy, dz, 40), cyl(dr + 0.35, dr + 0.35, 0.4, WHITE, 0, dy + 2.6, dz, 40));
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; drum.push([Math.sin(a) * (dr + 0.02), dy + 0.5, dz + Math.cos(a) * (dr + 0.02), 1.1, 1.5, 0.08, a]); }
  s.add(inst(unitBox(), drum, M.recess));
  f.add(at(lathe([[dr + 0.1, 0], [dr - 0.1, 1.3], [6.5, 2.7], [5.1, 3.9], [3.2, 4.8], [1.4, 5.3], [0.7, 5.45], [0, 5.5]], LEAD, 48), 0, dy + 3, dz));
  f.add(inst(unitCyl(10), [[0, dy + 8.4, dz, 1.3, 0.5, 1.3], [0, dy + 8.9, dz, 0.5, 1.5, 0.5]], LEAD));

  f.add(mergeByMaterial(s), ...kit.meshes());
  addDetails(f, g);
  // From the north-east, over the lawn: the steps and the portico, the wings to either side.
  return { views: VIEWS, group: g, focus: f, view: [0.3, 0.17, 1.1], zoom: 0.64 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the north gate', pos: [12, 2.5, 98], target: [0.0, 13, 0.0], fov: 52 },
  { id: 'portico', name: 'Staircase and portico', box: [-14, 0, 20, 14, 26, 44], az: 25, el: 10 },
  { id: 'dome', name: 'Dome', box: [-14, 16, -14, 14, 30, 14], az: 30, el: 18 },
  { id: 'wings', name: 'Curved wings', box: [-54, 0, -44, 54, 30, 44], az: 30, el: 44 },
];
