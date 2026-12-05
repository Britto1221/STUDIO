import { M, mat, photo, box, at, inst, unitBox, unitCyl, unitHemi } from '../helpers.js';
import { manastambha } from '../parts/temples.js';
import { trees, scatter } from '../parts/realism.js';
import { ridgeY, PEAKS, SUMMIT, JAL_Y, JAL_AT, WAYS } from '../monuments/shikharji.js';
import { detail } from '../detail.js';

// Shikharji, finer architecture. Dimensions follow js/monuments/shikharji.js, which lists the
// tonks it builds (f.userData.tonks: each body [x, y, z, w, h, w] and its dome [x, y, z, w, rise, w],
// a hemisphere of diameter w). Each tonk stands on a moulded base under a cornice, its doorway dark
// in the face towards the pilgrims' path (south, +z), and its dome is crowned by a lotus cap and a
// gilt finial. From photographs of the Jal Mandir: it stands on a white terrace with a parapet and a
// domed kiosk at each corner, a manastambha before it, and beside it the plain flat-roofed
// rest-houses of buff plaster where pilgrims stay.
const WHITE = mat('#f2eee6', 0.7);
const SHADE = mat('#d8d1c2', 0.85);
const BUFF = photo(mat('#cdbb92', 0.9), 'plaster'), ROOF = mat('#a99f8c', 0.95);

function tonks(f) {
  const { bodies = [], domes = [] } = f.userData.tonks || {}, base = [], cornice = [], doors = [], caps = [], spikes = [];
  for (const [x, y, z, b, h] of bodies) {
    base.push([x, y, z, b * 1.1, 0.35, b * 1.1]);
    cornice.push([x, y + h - 0.32, z, b * 1.12, 0.24, b * 1.12]);
    doors.push([x, y + 0.35, z + b / 2 + 0.015, b * 0.28, Math.min(h * 0.6, b * 0.6), 0.03]);
  }
  for (const [x, y, z, , r] of domes) {
    const top = y + r * 0.5;
    caps.push([x, top - 0.06, z, 0.5, 0.22, 0.5]);
    spikes.push([x, top + 0.16, z, 0.12, 0.9, 0.12]);
  }
  f.add(inst(unitBox(), base, SHADE), inst(unitBox(), cornice, SHADE), inst(unitBox(), doors, M.recess), inst(unitCyl(10), caps, WHITE), inst(unitCyl(6), spikes, M.gold));
}

// The Jal Mandir's terrace: a parapet round it, a domed kiosk at each corner, and the rest-houses.
function jalMandir(f, g) {
  const [jx, jz] = JAL_AT, jy = JAL_Y, rail = [], kb = [], kd = [], wins = [];
  for (const s of [-1, 1]) rail.push([jx + s * 12.8, jy + 0.4, jz, 0.35, 1.1, 30], [jx, jy + 0.4, jz + s * 14.8, s > 0 ? 9 : 26, 1.1, 0.35, 0, s > 0 ? -8.5 : 0], ...(s > 0 ? [[jx + 8.5, jy + 0.4, jz + 14.8, 9, 1.1, 0.35]] : []));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { kb.push([jx + sx * 11, jy + 0.4, jz + sz * 13, 3, 3.2, 3]); kd.push([jx + sx * 11, jy + 3.6, jz + sz * 13, 3, 2.4, 3]); }
  f.add(inst(unitBox(), rail.map(([x, y, z, w, h, d, , dx = 0]) => [x + dx, y, z, w, h, d]), WHITE), inst(unitBox(), kb, WHITE), inst(unitHemi(12), kd, WHITE));
  f.add(at(manastambha(8, WHITE, { images: true }), jx + 7, jy + 0.4, jz + 9));
  // Rest-houses on the slope beside the terrace, each standing on its own levelled foot.
  for (const [x, z, w, d, h] of [[jx - 32, jz - 6, 20, 12, 7], [jx - 30, jz + 12, 16, 10, 4], [jx + 28, jz - 10, 14, 10, 6.5]]) {
    const y = Math.max(ridgeY(x - w / 2, z - d / 2), ridgeY(x + w / 2, z - d / 2), ridgeY(x - w / 2, z + d / 2), ridgeY(x + w / 2, z + d / 2));
    g.add(box(w, h + 9, d, BUFF, x, y - 9, z), box(w + 0.8, 0.35, d + 0.8, ROOF, x, y + h, z));
    for (let k = 0; k < Math.floor(w / 3); k++) for (let fl = 0; fl * 3.2 + 3 < h; fl++) wins.push([x - w / 2 + 1.5 + k * 3, y + 0.9 + fl * 3.2, z + d / 2 + 0.02, 1.1, 1.6, 0.05]);
  }
  g.add(inst(unitBox(), wins, M.recess));
}

// Shikharji on Parasnath Hill. The forest that covers the mountain is drawn on its ground (the
// terrain's canopy); here only the trees that stand out of it: by the tonks along the crest, round
// the Jal Mandir, and beside the ways, none on a knoll, a terrace or a tread.
export function addDetails(f, g) {
  tonks(f);
  jalMandir(f, g);
  const [jx, jz] = JAL_AT, onWay = (x, z) => WAYS.some((w) => w.some(([wx, wz], k) => k % 4 === 0 && Math.hypot(x - wx, z - wz) < 5));
  const spots = scatter(detail.low ? 70 : 150, [-260, 190, -70, 150], { seed: 5, gap: 11 })
    .filter(([x, z]) => !PEAKS.some(([px, pz], i) => Math.hypot(x - px, z - pz) < (i === SUMMIT ? 30 : 9)) && !(Math.abs(x - jx) < 46 && Math.abs(z - jz) < 26) && !onWay(x, z))
    .map(([x, z]) => [x, z, null, ridgeY(x, z) - 0.4]);
  g.add(trees(spots, { kind: 'sal', seed: 5, h: 11 }));
}
