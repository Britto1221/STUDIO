import * as THREE from 'three';
import { M, mat, box, cyl, hemi, finial, at, onFace, inst, unitBox } from '../helpers.js';
import { mergeByMaterial, chhajja, merlons } from '../parts/components.js';
import { arcadeSkin } from '../parts/mughal.js';
import { addDetails } from '../details/mumbai-gpo.js';
import { detail } from '../detail.js';

// The General Post Office, Mumbai (John Begg, designed 1902, built 1904–13), after photographs of
// its west front on Walchand Hirachand Marg: a long three-storey range of black basalt dressed
// with yellow Kurla stone and white Dhrangadhra stone, covering about 11,000 m². Pointed arcades
// run along every floor under a deep bracketed eave. At the middle a square block stands forward
// round the central hall, a porch of three arches before it, an octagonal tower in storeys at
// each corner and over it the great dome, 65 ft (19.8 m) across and about 36 m up at its crown,
// both taken from the Gol Gumbaz of Bijapur. A pavilion with two domed turrets closes each end.
// The length of the front (taken here as about 160 m) and the storey heights are read off
// photographs. The front faces +z, at z = FZ. Shared with the detail file through GP.
export const GP = { W: 159, D: 44, FZ: 22, F1: 6.6, F2: 12.6, H: 18, sk: 1.2, CW: 34, CP: 5, HC: 20.4, EW: 18, EP: 3, DR: 9.9 };
export const BASALT = mat('#625f5c', 0.92), KURLA = mat('#cdaa66', 0.85), WHITE = mat('#e8e2d4', 0.7), ROOF = mat('#8b867d', 0.9);

// One stretch of the outer wall, len long, facing +z with its face at z = 0: an arcade of pointed
// arches on the ground and first floors, a pair of small arched windows to each bay on the second,
// string courses of Kurla stone at the floors, the eave and a parapet of merlons over it.
export function facade(len, ring = true) {
  const { F1, F2, H, sk } = GP, g = new THREE.Group(), n = Math.round(len / 4.2), p = len / n, cells = [];
  for (let k = 0; k < n; k++) {
    const x = -len / 2 + (k + 0.5) * p;
    cells.push([x, 0.9, 2.7, 4.7, 'room'], [x, F1 + 0.9, 2.5, 4.4, 'room']);
    for (const s of [-1, 1]) cells.push([x + s * 0.85, F2 + 1.0, 1.15, 3.1, 'room']);
  }
  g.add(at(arcadeSkin(len, H, cells, sk, BASALT, { trim: KURLA, ring }), 0, 0, -sk));
  for (const y of [F1 - 0.35, F2 - 0.35]) g.add(box(len, 0.4, 0.24, KURLA, 0, y, 0.1));
  g.add(box(len, 0.5, 0.2, KURLA, 0, 0, 0.08));
  g.add(at(chhajja(len, 1.4, 0.5, 0.14, KURLA), 0, H + 0.3, 0.02));
  g.add(box(len, 1.3, 0.5, BASALT, 0, H, -0.3), box(len, 0.2, 0.62, KURLA, 0, H + 1.3, -0.3));
  g.add(at(merlons(len - 0.4, 0.7, 0.8, 0.3, KURLA, 0.5), 0, H + 1.5, -0.3));
  return g;
}

// An octagonal tower r in radius on y = 0, in `n` storeys each `sh` high, as at the corners of the
// Gol Gumbaz: a moulded band and a row of small arched lights to every storey, then a white dome.
export function tower(r, n, sh, dome = true) {
  const g = new THREE.Group(), lights = [], ap = r * Math.cos(Math.PI / 8);
  for (let i = 0; i < n; i++) {
    g.add(cyl(r, r, sh - 0.4, BASALT, 0, i * sh, 0, 8), cyl(r + 0.3, r + 0.3, 0.4, KURLA, 0, (i + 1) * sh - 0.4, 0, 8));
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) * Math.PI / 4;
      lights.push([Math.sin(a) * (ap + 0.01), i * sh + sh * 0.25, Math.cos(a) * (ap + 0.01), r * 0.3, sh * 0.5, 0.06, a]);
    }
  }
  g.add(inst(unitBox(), lights, M.recess));
  const y = n * sh;
  g.add(cyl(r + 0.55, r + 0.3, 0.3, KURLA, 0, y, 0, 8), cyl(r * 0.96, r * 0.96, 0.7, BASALT, 0, y + 0.3, 0, 16));
  if (dome) g.add(at(hemi(r * 1.02, WHITE, 24), 0, y + 1.0, 0), cyl(r * 0.16, r * 0.3, 0.3, WHITE, 0, y + 1.0 + r * 1.0, 0, 10), at(finial(r * 0.6), 0, y + 1.2 + r * 1.0, 0));
  return g;
}

export function buildMumbaiGpo() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, FZ, F1, H, sk, CW, CP, HC, EW, EP, DR } = GP;
  g.add(f);
  const m = new THREE.Group(), hx = W / 2, rings = !detail.low;

  /* The long range: a solid core behind arcaded skins, front, back and ends. */
  m.add(box(W - 2 * sk, H, D - 2 * sk, BASALT), box(W - 3, 0.3, D - 3, ROOF, 0, H, 0));
  const wing = hx - EW - CW / 2;
  for (const s of [-1, 1]) m.add(onFace(facade(wing), 0, FZ, s * (CW / 2 + wing / 2)));
  m.add(onFace(facade(W, rings), Math.PI, FZ));

  /* The end pavilions: forward of the front by EP and a low attic higher, a turret at each front
     corner. */
  for (const s of [-1, 1]) {
    const px = s * (hx - EW / 2);
    m.add(box(EW - 2 * sk, H, EP + 0.1, BASALT, px, 0, FZ - sk + EP / 2), box(sk, H, EP, BASALT, s * (hx - EW + sk / 2), 0, FZ + EP / 2));
    m.add(onFace(facade(EW), 0, FZ + EP, px), onFace(facade(D + EP, rings), s * Math.PI / 2, hx, -s * EP / 2));
    m.add(box(EW - 2.4, 2.2, D + EP - 2.4, BASALT, px, H + 0.3, EP / 2), box(EW - 2, 0.35, D + EP - 2, KURLA, px, H + 2.5, EP / 2));
    for (const e of [-1, 1]) m.add(at(tower(2.3, 5, 4.6), px + e * (EW / 2 - 0.4), 0, FZ + EP - 0.4));
    m.add(at(tower(2.3, 5, 4.6), s * (hx - 0.4), 0, -FZ + 0.4));
  }

  /* The central block, CW square, round the hall: its front CP forward of the range, a low attic
     over the eave, the porch of three arches, and the four corner towers. */
  const cz = FZ + CP - CW / 2;
  m.add(box(CW, HC, CW - sk, BASALT, 0, 0, cz - sk / 2), box(CW + 0.5, 0.4, CW + 0.5 - sk, KURLA, 0, HC, cz - sk / 2));
  m.add(onFace(facade(CW), 0, FZ + CP));
  const porch = [[-7.2, 0, 4.4, 5.6, 'room'], [0, 0, 5.2, 6.0, 'room'], [7.2, 0, 4.4, 5.6, 'room']], pd = 6;
  m.add(at(arcadeSkin(23, F1 + 0.6, porch, pd, BASALT, { trim: KURLA }), 0, 0, FZ + CP));
  m.add(box(23.6, 0.35, pd + 0.3, KURLA, 0, F1 + 0.6, FZ + CP + pd / 2), at(merlons(23, 0.7, 0.8, 0.3, KURLA, 0.5), 0, F1 + 0.95, FZ + CP + pd - 0.3));
  for (const s of [-1, 1]) m.add(box(1.6, F1 + 1.6, 1.6, BASALT, s * 11.9, 0, FZ + CP + pd - 0.5), box(1.9, 0.3, 1.9, KURLA, s * 11.9, F1 + 1.6, FZ + CP + pd - 0.5));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.add(at(tower(3.1, 6, 4.4), sx * (CW / 2 - 0.3), 0, cz + sz * (CW / 2 - 0.9)));

  /* The great dome: a square base, a sixteen-sided drum and the white hemisphere (its ring of
     petals, the drum's windows and the finial: js/details/mumbai-gpo.js). */
  m.add(box(25, 1.2, 25, BASALT, 0, HC + 0.4, cz), cyl(DR + 0.9, DR + 0.9, 4.0, BASALT, 0, HC + 1.6, cz, 16), cyl(DR + 1.4, DR + 1.1, 0.5, KURLA, 0, HC + 5.6, cz, 32));
  m.add(at(hemi(DR, WHITE, 64), 0, HC + 6.1, cz));
  f.add(mergeByMaterial(m));

  addDetails(f, g);
  // The home view: the west front from across the road, a little to one side.
  return { views: VIEWS, group: g, focus: f, view: [0.4, 0.14, 1.2], zoom: 0.6 };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the street', pos: [13, 2.8, 90], target: [0.0, 17, 4.5], fov: 52 },
  { id: 'dome', name: 'Central dome', box: [-14, 18, -4, 14, 40, 24], az: 20, el: 8 },
  { id: 'along', name: 'Along the front', pos: [-102, 8.0, 82], target: [-8.2, 16, 27], fov: 38 },
  { id: 'corner', name: 'Corner dome', box: [55, 0, 5, 82, 34, 33], az: 45, el: 8 },
];
