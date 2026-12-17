import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, FACES, inst, unitBox, surface, hemi } from '../helpers.js';
import { mergeByMaterial, jali, windowFrame, star, gableRoof } from '../parts/components.js';
import { arcadeSkin, pierced } from '../parts/mughal.js';
import { steps } from '../parts/doorways.js';
import { addDetails } from '../details/st-stephens-college.js';
import { detail } from '../detail.js';

// St. Stephen's College, University Enclave, Delhi (foundation stone 1939, occupied 1941), designed
// by Walter Sykes George with Sardar Nand Singh. After photographs of the main front and the
// courts and the accounts on Wikipedia ("St. Stephen's College, Delhi", "Walter Sykes George") and
// decoindelhi.com: plain two-storey ranges of red brick on a plinth of Delhi quartzite, the main
// building linked to the residence blocks round four lawned courts (Allnutt, Rudra and Mukarji);
// deep-set windows under thin sunshades with brick jaalis in the vents over them; arcaded
// verandahs to the courts; and over the main entrance a square tower with a recessed, stepped top
// in George's spare Art Deco manner, carrying the five-pointed star of the college arms and a
// cross. The college hall stands on the axis behind the tower. Sizes are read off photographs and
// the air view: the main front about 130 m long and 9.5 m to its parapet, the tower about 29 m to its cross.
// The front faces +z. Shared with the detail file through SSC.
export const SSC = { W: 132, D: 13, FZ: 30, H1: 4.7, T: 9.4, RD: 9, BZ: -67, XA: 18, XB: 57, ZC: -25, TW: 9, TH: 19.5 };
export const BRICK = surface(mat('#9a4f38', 0.93), 'brick'), BRICK_D = surface(mat('#7f3f2e', 0.95), 'brick');
export const CONC = mat('#c9c0ae', 0.9), QUARTZ = mat('#8d8782', 0.95), ROOF = mat('#a39a8c', 0.95), TILE = surface(mat('#8a4a36', 0.85), 'tiles');

// Deep-set windows on a plain brick wall, instanced: spots are [x, y, z, turn], the middle of each
// sill on the wall's face. Each is a dark opening w × h with a concrete sill, a thin sunshade over
// it and, above that, the vent filled with a brick jaali.
export function windows(spots, w, h) {
  const dark = [], conc = [], vent = [];
  for (const [x, y, z, ry = 0] of spots) {
    const sx = Math.sin(ry), cz = Math.cos(ry);
    dark.push([x, y, z, w, h, 0.06, ry]);
    conc.push([x + sx * 0.07, y - 0.14, z + cz * 0.07, w + 0.4, 0.14, 0.26, ry], [x + sx * 0.3, y + h + 0.02, z + cz * 0.3, w + 0.9, 0.1, 0.7, ry]);
    if (!detail.low) vent.push([x + sx * 0.02, y + h + 0.3, z + cz * 0.02, w, 0.5, 0.06, ry]);
  }
  const g = new THREE.Group().add(inst(unitBox(), dark, M.recess), inst(unitBox(), conc, CONC));
  if (vent.length) g.add(inst(unitBox(), vent, jali(BRICK_D)));
  return g;
}

// One brick mass between (x0, z0) and (x1, z1), `top` high: the quartzite plinth, the wall, a
// concrete band at the first floor, the parapet's coping and the flat roof inside it.
function mass(g, x0, x1, z0, z1, top = SSC.T) {
  const w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
  g.add(box(w + 0.3, 0.8, d + 0.3, QUARTZ, x, 0, z), box(w, top + 0.9, d, BRICK, x, 0, z), box(w + 0.2, 0.16, d + 0.2, CONC, x, SSC.H1 - 0.3, z));
  g.add(box(w + 0.3, 0.16, d + 0.3, CONC, x, top + 0.9, z), box(w - 0.8, 0.1, d - 0.8, ROOF, x, top + 1.0, z));
}

// A verandah front len long, facing +z with its back at z = 0: round brick arches on the ground
// floor and smaller ones over a solid parapet above, the galleries dark behind them.
export function verandah(len) {
  const { H1, T } = SSC, n = Math.max(1, Math.round(len / 3.5)), p = len / n, low = [], up = [];
  for (let k = 0; k < n; k++) { const x = -len / 2 + (k + 0.5) * p; low.push([x, 0.82, 2.3, 3.3, 'room']); up.push([x, 1.0, 1.9, 2.7, 'room']); }
  const g = new THREE.Group();
  g.add(arcadeSkin(len, H1, low, 0.5, BRICK, { trim: BRICK_D, pointed: false, ring: !detail.low }));
  g.add(at(arcadeSkin(len, T + 0.9 - H1, up, 0.5, BRICK, { trim: BRICK_D, pointed: false, ring: !detail.low }), 0, H1, 0));
  g.add(box(len, 0.16, 0.7, CONC, 0, H1 - 0.3, 0.37), box(len, 0.16, 0.7, CONC, 0, T + 0.9, 0.3));
  return g;
}

// A kiosk for the roofs, in place of a chhatri: eight brick piers r out on a concrete base, a thin
// round slab and a shallow concrete dome; the tower's carries the cross.
export function kiosk(r, h, cross = false) {
  const g = new THREE.Group(), WHITE = mat('#ece7dc', 0.8), d = hemi(r, CONC, 24);
  g.add(cyl(r * 1.1, r * 1.1, 0.2, CONC, 0, 0, 0, 8), cyl(r * 1.28, r * 1.28, 0.16, CONC, 0, h + 0.2, 0, 24), cyl(r * 1.02, r * 1.02, 0.14, CONC, 0, h + 0.36, 0, 24));
  for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2, p = box(r * 0.2, h, r * 0.2, BRICK_D, Math.sin(a) * r * 0.86, 0.2, Math.cos(a) * r * 0.86); p.rotation.y = a; g.add(p); }
  d.scale.y = 0.62; d.position.y = h + 0.5;
  g.add(d);
  if (cross) g.add(box(0.16, 1.8, 0.16, WHITE, 0, h + 0.5 + r * 0.6, 0), box(0.95, 0.16, 0.16, WHITE, 0, h + 1.5 + r * 0.6, 0));
  return g;
}

// The tower over the main entrance, TW square on y = 0: brick fins at the corners, a tall jaali
// in a recess on each face, the star of the college arms, and a top that steps back twice to a
// domed kiosk with the cross.
function tower() {
  const { TW, TH } = SSC, g = new THREE.Group(), h = TW / 2;
  g.add(box(TW, TH, TW, BRICK), box(TW + 0.5, 0.3, TW + 0.5, CONC, 0, TH, 0), box(TW - 1.6, 2, TW - 1.6, BRICK, 0, TH + 0.3, 0), box(TW - 1.2, 0.25, TW - 1.2, CONC, 0, TH + 2.3, 0));
  g.add(box(TW - 3.4, 1.6, TW - 3.4, BRICK, 0, TH + 2.55, 0), box(TW - 3, 0.22, TW - 3, CONC, 0, TH + 4.15, 0), at(kiosk(1.9, 2.5, true), 0, TH + 4.37, 0));
  for (const a of FACES) {
    for (const s of [-1, 1]) g.add(onFace(box(1.3, TH, 0.35, BRICK, s * (h - 0.65), 0, 0.17), a, h));
    g.add(onFace(box(2.6, 9.4, 0.06, M.recess, 0, 6.6, 0), a, h), onFace(box(2.3, 9.2, 0.08, jali(BRICK_D), 0, 6.7, 0.06), a, h), onFace(box(3.2, 0.2, 0.5, CONC, 0, 16.05, 0.25), a, h), onFace(box(3.2, 0.2, 0.4, CONC, 0, 6.4, 0.2), a, h));
    for (const s of [-1, 1]) g.add(onFace(box(0.3, 9.6, 0.2, BRICK_D, s * 1.45, 6.6, 0.1), a, h));
  }
  // The star in its roundel on the front.
  const disc = cyl(1.05, 1.05, 0.12, CONC, 0, 0, 0, 28);
  disc.rotation.x = Math.PI / 2; disc.position.set(0, TH - 1.7, h + 0.06);
  g.add(disc, at(star(5, 0.78, M.gild, 0.06), 0, TH - 1.7, h + 0.13));
  return mergeByMaterial(g);
}

// The entrance porch before the tower: three arches in front and one in each side, on steps.
function porch() {
  const g = new THREE.Group(), w = 12.4, d = 5, h = 5.6, arch = (x) => [x, 0, 2.6, 4.1];
  g.add(at(pierced(w, h, [arch(-3.9), arch(0), arch(3.9)], 0.7, BRICK, false), 0, 0, d - 0.7));
  for (const s of [-1, 1]) { const side = pierced(d - 0.7, h, [[0, 0, 2.4, 4.1]], 0.7, BRICK, false); side.rotation.y = Math.PI / 2; g.add(at(side, s * (w / 2) - (s > 0 ? 0.7 : 0), 0, (d - 0.7) / 2)); }
  g.add(box(w + 0.4, 0.2, d + 0.2, CONC, 0, h, d / 2), box(w, 0.9, 0.3, BRICK, 0, h + 0.2, d - 0.15), box(w - 0.4, 0.08, d - 0.3, M.path, 0, 0.3, d / 2 - 0.1), box(w + 0.6, 0.3, d + 0.3, QUARTZ, 0, 0, d / 2));
  for (const s of [-1, 1]) g.add(box(0.3, 0.9, d, BRICK, s * (w / 2 - 0.15), h + 0.2, d / 2));
  g.add(at(windowFrame(2.8, 4.4, CONC, { shape: 'round', frame: 0.25 }), 0, 0.3, 0.02), at(steps(w - 1.4, 0.3, 2, QUARTZ, 0.4), 0, 0, d + 0.15));
  return mergeByMaterial(g);
}

export function buildStStephensCollege() {
  const g = new THREE.Group(), f = new THREE.Group(), { W, D, FZ, H1, T, RD, BZ, XA, XB, ZC, TW } = SSC, hx = W / 2, mz = FZ - D;
  g.add(f);
  const b = new THREE.Group(), spots = [], arc = new THREE.Group();
  const row = (a, fx, fz, len, skip = () => false) => { for (let k = 0, n = Math.round(len / 3.6); k < n; k++) { const l = -len / 2 + (k + 0.5) * (len / n), x = fx + Math.cos(a) * l, z = fz - Math.sin(a) * l; if (!skip(x, z)) for (const y of [1.5, H1 + 1.1]) spots.push([x, y, z, a]); } };

  /* The main building: a long two-storey range, a taller pavilion at each end with a kiosk on its
     roof, and brick piers between the bays of the front. */
  mass(b, -hx + 12, hx - 12, mz, FZ);
  const piers = [];
  for (const s of [-1, 1]) {
    mass(b, s > 0 ? hx - 12 : -hx, s > 0 ? hx : -hx + 12, mz - 1, FZ + 1.4, T + 1.5);
    b.add(at(kiosk(1.5, 2), s * (hx - 6), T + 2.6, FZ - 4));
    row(0, s * (hx - 6), FZ + 1.4, 11); row(s * Math.PI / 2, s * hx, FZ - D / 2 + 0.2, D + 1);
    const L = hx - 12 - TW / 2 - 1, x0 = TW / 2 + 0.5;
    row(0, s * (x0 + L / 2), FZ, L);
    for (let k = 0, n = Math.round(L / 3.6); k <= n; k++) piers.push([s * (x0 + (k * L) / n), 0.8, FZ + 0.1, 0.55, T + 0.1, 0.2]);
  }
  b.add(inst(unitBox(), piers, BRICK_D));

  /* The residence blocks behind: on each side two courts, one behind the other, closed by ranges
     with arcaded verandahs to the lawns and windows to the outside. */
  for (const s of [-1, 1]) {
    const xs = (a, c) => (s > 0 ? [a, c] : [-c, -a]);
    mass(b, ...xs(XB, hx), BZ, mz); mass(b, ...xs(XA, XA + RD), BZ, mz); mass(b, ...xs(XA + RD, XB), ZC - RD / 2, ZC + RD / 2); mass(b, ...xs(XA + RD, XB), BZ, BZ + RD);
    row(s * Math.PI / 2, s * hx, (BZ + mz) / 2, mz - BZ - 2); row(Math.PI, s * (XA + hx) / 2, BZ, hx - XA - 2); row(-s * Math.PI / 2, s * XA, (BZ + mz) / 2 - 8, mz - BZ - 20);
    for (const [z0, z1] of [[ZC + RD / 2, mz], [BZ + RD, ZC - RD / 2]]) {
      const cx = s * (XA + RD + XB) / 2, cz = (z0 + z1) / 2, cw = XB - XA - RD, cd = z1 - z0;
      for (const a of FACES) { const along = Math.abs(Math.sin(a)) > 0.5, v = onFace(verandah(along ? cd : cw), a, (along ? cw : cd) / 2); v.position.x += cx; v.position.z += cz; v.rotation.y = a + Math.PI; arc.add(v); }
    }
  }

  /* The hall on the axis behind the tower, under a tiled roof, and the dining hall across the back. */
  mass(b, -9, 9, ZC - 6, mz, 11.5);
  b.add(at(gableRoof(19.4, mz - ZC + 7, 3.4, TILE), 0, 12.56, (mz + ZC - 6) / 2), at(gableRoof(18, mz - ZC + 7.2, 3.15, BRICK), 0, 12.56, (mz + ZC - 6) / 2));
  mass(b, -XA, XA, BZ, BZ + 14);
  for (const s of [-1, 1]) for (let k = 0; k < 8; k++) b.add(onFace(at(windowFrame(1.5, 5.2, CONC, { shape: 'round', frame: 0.18, screen: jali(BRICK_D) }), 0, 4.4, 0), s * Math.PI / 2, 9.01, -s * (13 - k * 5.6)));
  row(Math.PI, 0, BZ, 2 * XA - 2);
  f.add(mergeByMaterial(b), arc, windows(spots, 1.5, 2));

  /* The tower and its porch. */
  f.add(at(tower(), 0, 0, FZ - 0.5), at(porch(), 0, 0, FZ + TW / 2 - 0.5));

  addDetails(f, g);
  // The home view: across the front lawn, a little to one side of the drive.
  return { views: VIEWS, group: g, focus: f, view: [0.24, 0.13, 1.2], zoom: 0.4, target: [0, 9, 0] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the lawn', pos: [32, 2.5, 107], target: [18, 12, -14], fov: 52 },
  { id: 'tower', name: 'Central tower', box: [-12, 0, 10, 12, 28, 40], az: 20, el: 8 },
  { id: 'court', name: 'Courts', box: [-67, 0, -68, 102, 28, 39], az: 25, el: 40, pad: 0.8 },
  { id: 'along', name: 'Along the front', pos: [-87, 5.6, 90], target: [9.0, 11, 28], fov: 38 },
];
