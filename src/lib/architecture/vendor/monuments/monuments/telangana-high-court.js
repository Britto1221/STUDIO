import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, minaret, chhatri } from '../helpers.js';
import { mergeByMaterial, chhajja, chhajjaRing, merlons, lotusDome, mughalChhatri, crescentFinial } from '../parts/components.js';
import { arcadeSkin, iwan } from '../parts/mughal.js';
import { addDetails } from '../details/telangana-high-court.js';
import { detail } from '../detail.js';

// The High Court at Hyderabad (plan by Shankar Lal of Jaipur, design by Vincent Esch; built
// 1915–19, opened 1920), after photographs of its north front on the south bank of the Musi: a
// two-storey range 362.5 ft long and 154 ft deep (110.5 m by 47 m), the ground storey of pink
// granite and the upper of red sandstone, with pointed arcades on both floors under deep
// chhajjas. At the middle a great Mughal arch 58 ft (17.7 m) high stands forward in its frame
// between two minarets; behind it the principal dome rises over the central hall, with a smaller
// dome on either hand and one over each end pavilion, chhatris at the corners. The domes carry
// finials of lapis blue and gilt. The lengths and the arch's height are from the record of Esch's
// drawings (MIT Dome); the storey heights and the domes are read off photographs.
// The river front faces +z, at z = FZ. Shared with the detail file through HC.
export const HC = { W: 110.5, D: 47, FZ: 23.5, G: 7, H: 13.6, sk: 1.3, CW: 22, CP: 4.5, PH: 22.6, EW: 15, EP: 2.5, RH: 17.4, DZ: 10.5 };
export const GRAN = mat('#dfc0ae', 0.85), RED = mat('#b3583f', 0.88), CREAM = mat('#efe4cf', 0.8), DOME = mat('#c8765c', 0.7), LAPIS = mat('#24408f', 0.35, 0.2);

// A dome of the court, r in radius on y = 0: an eight-sided drum, an eave, the ribbed dome in its
// cup of petals, and the finial with its lapis ball under the gilt.
export function courtDome(r, drum = r * 0.5) {
  const g = new THREE.Group(), d = cyl(r * 1.04, r * 1.04, drum, RED, 0, 0, 0, 8), top = drum + 0.3 + r * 1.83;
  d.rotation.y = Math.PI / 8;
  g.add(d, chhajjaRing(r * 1.0, r * 1.3, drum + 0.3, r * 0.1, r * 0.03, CREAM, 32), cyl(r * 0.95, r * 0.95, 0.3, CREAM, 0, drum, 0, 24));
  g.add(at(lotusDome(r, DOME, { ribs: detail.low ? 0 : 24, petals: detail.low ? 0 : 20, petalM: CREAM }), 0, drum + 0.3, 0));
  g.add(cyl(r * 0.1, r * 0.2, r * 0.12, CREAM, 0, top - r * 0.08, 0, 12), at(new THREE.Mesh(new THREE.SphereGeometry(r * 0.15, 14, 10), LAPIS), 0, top + r * 0.13, 0), at(crescentFinial(r * 0.55, M.gild), 0, top + r * 0.24, 0));
  return g;
}

// A roof kiosk: the Mughal chhatri in red stone under a small dome (a plain one on phones).
export function kiosk(r, h) {
  return detail.low ? chhatri(r, h, RED, DOME) : mughalChhatri(r, h, RED, { domeM: DOME, eave: CREAM, finialM: M.gild, crescent: false });
}

// One stretch of the outer wall, len long, facing +z with its face at z = 0: pointed arcades in
// pink granite below and red sandstone above, a chhajja over each, and a parapet of merlons.
export function facade(len, ring = true) {
  const { G, H, sk } = HC, g = new THREE.Group(), n = Math.round(len / 4), p = len / n, low = [], up = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    low.push([x, 0.7, 2.6, 5.2, 'room']); up.push([x, 0.8, 2.4, 4.6, 'room']);
  }
  g.add(at(arcadeSkin(len, G, low, sk, GRAN, { trim: CREAM, ring }), 0, 0, -sk), at(arcadeSkin(len, H - G, up, sk, RED, { trim: CREAM, ring }), 0, G, -sk));
  g.add(box(len, 0.6, 0.2, GRAN, 0, 0, 0.08), box(len, 0.3, 0.3, CREAM, 0, G - 0.12, 0.12));
  g.add(at(chhajja(len, 1.0, 0.35, 0.12, RED), 0, G + 0.5, 0.02), at(chhajja(len, 1.6, 0.55, 0.14, RED), 0, H + 0.3, 0.02));
  g.add(box(len, 1.2, 0.45, RED, 0, H, -0.3), box(len, 0.18, 0.56, CREAM, 0, H + 1.2, -0.3), at(merlons(len - 0.3, 0.6, 0.7, 0.25, RED, 0.4), 0, H + 1.38, -0.3));
  return g;
}

export function buildTelanganaHighCourt() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, FZ, G, H, sk, CW, CP, PH, EW, EP, RH, DZ } = HC;
  g.add(f);
  const m = new THREE.Group(), hx = W / 2, rings = !detail.low, ROOF = mat('#b9a596', 0.9);

  /* The range: a core in two stones behind its arcaded skins. */
  const cw = W - 2 * EP - 2 * sk;
  m.add(box(cw, G, D - 2 * sk, GRAN), box(cw, H - G, D - 2 * sk, RED, 0, G, 0), box(cw - 1, 0.3, D - 3, ROOF, 0, H, 0));
  const wing = hx - EW - CW / 2;
  for (const s of [-1, 1]) m.add(onFace(facade(wing), 0, FZ, s * (CW / 2 + wing / 2)), onFace(facade(D + 2 * EP - 2 * EW, rings), s * Math.PI / 2, hx - EP));
  m.add(onFace(facade(W - 2 * EW, rings), Math.PI, FZ));

  /* The end pavilions, EW square at the four corners, standing EP proud of the front, the back and the ends, a storey
     of blind arches above the eave, a dome over each and a chhatri at each corner. */
  for (const s of [-1, 1]) for (const e of [-1, 1]) {
    const p = at(new THREE.Group(), s * (hx - EW / 2), 0, e * (FZ + EP - EW / 2));
    p.add(box(EW - sk, G, EW - sk, GRAN, -s * sk / 2, 0, -e * sk / 2), box(EW - sk, H - G, EW - sk, RED, -s * sk / 2, G, -e * sk / 2));
    for (const a of [e > 0 ? 0 : Math.PI, s * Math.PI / 2]) p.add(onFace(facade(EW, rings || e > 0), a, EW / 2));
    p.add(box(EW - 2.6, 2.4, EW - 2.6, RED, 0, H + 0.3, 0), box(EW - 2.2, 0.3, EW - 2.2, CREAM, 0, H + 2.7, 0));
    p.add(at(courtDome(e > 0 ? 4.3 : 3.6, 2.4), 0, H + 3.0, 0));
    for (const x of [-1, 1]) for (const z of [-1, 1]) if (e > 0 || !detail.low) p.add(at(kiosk(1.25, 4.6), x * (EW / 2 - 2.6), H + 3.0, z * (EW / 2 - 2.6)));
    m.add(p);
  }

  /* The centre: the great arch in its frame, CP forward of the front, between two minarets; three
     kiosks on its head. */
  const c = at(new THREE.Group(), 0, 0, FZ + CP), dp = 3.2;
  c.add(box(CW, PH, CP + 6 - dp, RED, 0, 0, -dp - (CP + 6 - dp) / 2), box(CW + 0.1, 2.2, CP + 6 - dp + 0.06, GRAN, 0, 0, -dp - (CP + 6 - dp) / 2 + 0.03));
  c.add(at(iwan(11.5, 17.7, { m: RED, trim: CREAM, shade: GRAN, depth: dp, frame: (CW - 11.5) / 2, top: PH - 17.7, door: [4.2, 7], rosettes: true, script: false, crest: true }), 0, 0, -dp));
  for (const s of [-1, 1]) {
    c.add(at(minaret(32, 1.9, RED, { balconies: 3, capM: DOME, seg: 8 }), s * (CW / 2 + 0.6), 0, -1.2));
    // Two tiers of small arched lights in the frame either side of the arch.
    for (const y of [3, 9.5, 15]) c.add(at(arcadeSkin(2.6, 5, [[0, 0.6, 1.5, 3.6, 'jali']], 0.3, RED, { trim: CREAM }), s * (CW / 2 - 2.7), y, 0.0));
  }
  for (const x of [-6.5, 0, 6.5]) c.add(at(kiosk(x ? 1.5 : 1.9, x ? 5.4 : 6.6), x, PH + 0.02, -3.4));
  m.add(c);

  /* The central hall behind it: a raised block, the principal dome on its drum with a chhatri at
     each corner, and the lesser dome on either hand. */
  m.add(box(30, RH - H, 24, RED, 0, H + 0.3, DZ), box(30.6, 0.35, 24.6, CREAM, 0, RH + 0.3, DZ), box(17, 1.4, 17, RED, 0, RH + 0.65, DZ));
  m.add(at(courtDome(6.6, 3.2), 0, RH + 2.05, DZ));
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.add(at(kiosk(1.9, 6.6), x * 12.6, RH + 0.65, DZ + z * 9.6));
  for (const s of [-1, 1]) m.add(box(11, 2.2, 11, RED, s * 27, H + 0.3, DZ), box(11.5, 0.3, 11.5, CREAM, s * 27, H + 2.5, DZ), at(courtDome(4.4, 2.6), s * 27, H + 2.8, DZ));
  f.add(mergeByMaterial(m));

  addDetails(f, g);
  // The home view: the river front from the far bank of the Musi, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.4, 0.14, 1.2], zoom: 0.62 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the Musi', pos: [11, 2.8, 81], target: [0.0, 17, 1.0], fov: 52 },
  { id: 'iwan', name: 'Entrance arch', box: [-15, 0, 20, 15, 36, 31], az: 20, el: 6 },
  { id: 'domes', name: 'Domes', box: [-20, 20, -4, 20, 40, 24], az: 30, el: 14 },
  { id: 'along', name: 'Along the front', pos: [-71, 8.0, 64], target: [-5.7, 16, 24], fov: 38 },
];
