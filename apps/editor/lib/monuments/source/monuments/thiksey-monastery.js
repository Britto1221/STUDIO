import * as THREE from 'three';
import { M, mat, box, at, rng, hipRoof, TIBETAN, inst, unitBox } from '../helpers.js';
import { tibetanDoor } from '../parts/doorways.js';
import { mountainRing, heightField, rough, smooth, braidedRiver, COUNTRY } from '../parts/terrain.js';
import { quarters, hall, ganjira, roofCorners } from '../parts/tibetan.js';
import { addDetails } from '../details/thiksey-monastery.js';

const OCHRE = mat('#b8562f', 0.85);

// Buildings stacked up a rocky hill, twelve storeys from foot to summit, like the Potala in Lhasa.
export function buildThiksey() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(61);
  g.add(f);
  g.add(box(400, 0.2, 400, mat('#b49e7c', 0.95)), braidedRiver(Array.from({ length: 41 }, (_, k) => [120 + 14 * Math.sin(k * 0.3), -400 + k * 20]), { width: 64, y: 0.22 })); // the Indus, braided over its gravel
  // The bare Ladakh ranges round the Indus valley, snow on the crests (js/parts/terrain.js).
  g.add(mountainRing({ inner: 560, outer: 900, h: 250, vary: 80, snow: 215, ...COUNTRY.coldDesert }));

  const H = 48;
  // The rocky hill the monastery climbs: a rough, outcropping cone, the rock breaking through scree.
  f.add(heightField(150, 150, 150, (x, z) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x), rr = 62 * (1 + 0.06 * Math.sin(a * 4 + 1));
    return r > rr ? -0.3 : H * Math.pow(1 - r / rr, 1.05) + rough(x, z, 2, 1.1) * smooth(rr, rr * 0.8, r) + 2.5 * Math.pow(Math.abs(Math.sin(a * 7 + r * 0.05)), 4) * (r / rr);
  }, { rock: ['#a08b6d', '#8e7a5f', '#ab9677'], cover: '#b19b78', steep: 0.82, band: 5 }));
  const blocks = [];
  for (let tier = 0; tier < 7; tier++) {
    const y = tier * 6, r = 56 * (1 - y / H) - 4, n = Math.max(3, Math.round(r / 4.5));
    for (let k = 0; k < n; k++) {
      const a = Math.PI * 0.15 + (k / n) * Math.PI * 0.7 + R() * 0.08;
      blocks.push([Math.cos(a) * r, y, Math.sin(a) * r, 6 + R() * 3, 6 + R() * 2, 7, -a + Math.PI / 2]);
    }
  }
  f.add(inst(unitBox(), blocks, TIBETAN.white), inst(unitBox(), blocks.map(([x, y, z, w, h, d, ry]) => [x, y + h, z, w + 0.3, 0.7, d + 0.3, ry]), TIBETAN.maroon));
  // Windows, doors, beam ends and roofs for the houses (js/parts/tibetan.js).
  f.add(quarters(blocks, { cap: 0.7 }));
  // Summit: the main assembly hall, ochre, with a timber window bay in its upper floor, under a
  // gilded roof with a finial and corner bells; and the Maitreya temple (js/parts/tibetan.js).
  f.add(at(hall(18, 9, 14, { floors: 2, wall: OCHRE, cap: 1.26, y0: 0.8, bay: 3.4 }), -4, H - 6, 0), at(hipRoof(20, 16, 3, M.gild), -4, H + 3, 0));
  f.add(at(ganjira(2.4), -4, H + 5.85, 0), at(roofCorners(20, 16), -4, H + 3, 0));
  f.add(at(hall(12, 7, 10, { floors: 2, cap: 0.98, y0: 0.8, door: 2, doorW: 1.4 }), 10, H - 8, 6), at(tibetanDoor(1.4, 2.6), 12, H - 8, 11));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.25, 0.3, 1.25], fog: 10 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the fields', pos: [30, 5, 170], target: [0, 30, 10], fov: 48 },
  { id: 'gompa', name: 'Tiers of houses', box: [-48, 0, -2, 52, 56, 57], az: 15, el: 6 },
  { id: 'top', name: 'Temples at the top', box: [-16, 38, -10, 8, 56, 10], az: 30, el: 12, pad: 2 },
  { id: 'above', name: 'On its hill', box: [-75, 0, -75, 75, 56, 75], az: 30, el: 28, pad: 0.8 },
];
