import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, box, cyl, at, chhatri, hemi, finial, onFace, sheet } from '../helpers.js';
import { iwan } from '../parts/mughal.js';
import { addDetails } from '../details/sher-shah-suri-tomb.js';

const STONE = mat('#c39a6e', 0.88);
const SHADE = mat('#a27b52', 0.9);

// An octagonal storey: eight faces, each with an arch, and a kiosk at every corner.
function octStorey(r, h, m, kiosk) {
  const g = new THREE.Group();
  const body = cyl(r, r, h, m, 0, 0, 0, 8);
  body.rotation.y = Math.PI / 8;
  g.add(body, cyl(r * 1.06, r * 1.06, 0.8, SHADE, 0, h - 0.8, 0, 8).rotateY(Math.PI / 8));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    // A recessed arch on each face, screened at the back.
    const ah = h * 0.7, aw = Math.min(r * 0.42, (ah - 1.2) / 0.7);
    g.add(onFace(at(iwan(aw, ah, { m, trim: SHADE, shade: SHADE, depth: r * 0.06, frame: r * 0.05, top: h * 0.08, fill: 'jali', band: false }), 0, 0.4, 0), a, r * Math.cos(Math.PI / 8)));
    if (kiosk) {
      const c = a + Math.PI / 8;
      g.add(at(chhatri(kiosk, kiosk * 2.8, m), Math.sin(c) * r, h, Math.cos(c) * r));
    }
  }
  return g;
}

export function buildSherShahSuri() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // The square artificial lake and the causeway to the tomb
  g.add(box(260, 0.15, 260, M.grass), sheet(200, 200, M.lake, 0, 0.3, 0), box(8, 1.2, 70, SHADE, 0, 0, 66));
  // Stepped square platform with corner pavilions, rising from the water: the terrace the tomb's
  // 37.5 m are measured from. The dome is crowned by an amalaka (replacing a lost kiosk, 1882).
  f.add(box(80, 4, 80, SHADE), box(66, 4, 66, STONE, 0, 4));
  for (const x of [-30, 30]) for (const z of [-30, 30]) f.add(at(chhatri(3.4, 10, STONE), x, 8, z));
  // The octagonal tomb in three tiers under its broad dome
  f.add(part('chamber', at(octStorey(22, 13, STONE, 2.6), 0, 8, 0), at(octStorey(17, 7, STONE, 2), 0, 21, 0), cyl(14, 14, 3, STONE, 0, 28, 0, 32)));
  f.add(part('chamber', at(hemi(14, STONE, 40), 0, 31, 0), cyl(1.6, 2.4, 2.4, STONE, 0, 44.6, 0, 12), at(finial(2), 0, 46.8, 0)));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.55, 0.3, 1.25] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'Across the tank', pos: [40, 2, 110], target: [0, 22, 0], fov: 46 },
  { id: 'dome', name: 'Dome', box: [-16, 28, -16, 16, 46, 16], az: 35, el: 10 },
  { id: 'chhatri', name: 'Corner chhatri', box: [-35, 8, -35, -25, 23, -25], az: -135, el: 8 },
  { id: 'tiers', name: 'Octagonal tiers', box: [-32, 6, -32, 32, 46, 32], az: 0, el: 6 },
];
