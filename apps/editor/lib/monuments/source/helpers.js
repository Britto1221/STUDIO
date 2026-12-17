import * as THREE from 'three';
import { auto, tag } from './anatomy.js';
import { attachSurface, surface } from './surface.js';
import { detail } from './detail.js';
export { surface };

// Give a material a photo texture set (js/textures.js) by key: 'laterite', 'blocks', 'rubble',
// 'concrete', 'timber', or one of the older sets. Timber takes the jointless 'carved' surface
// unless the material already has one, so planks are not crossed by masonry joints.
export function photo(m, key) {
  m.userData.photoKey = key;
  if (key === 'timber' && !m.userData.surface) m.userData.surface = 'carved';
  return m;
}

export const mat = (color, roughness = 0.85, metalness = 0, extra = {}) =>
  attachSurface(new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.7, ...extra }));

// Water: a dark body colour, since most of what reads as water is the sky reflected at a low angle,
// and ripples of the given [wavelength in metres, speed, steepness].
function water(color, wave, reflect = true) {
  const m = surface(mat(color, 0.06, 0, { envMapIntensity: 1 }), 'water');
  m.userData.wave = wave;
  m.userData.reflect = reflect;
  return m;
}

export const M = {
  marble: mat('#f2eee6', 0.45),
  marbleShade: mat('#c9c0b0', 0.6),
  recess: mat('#4a3f38', 0.9),
  // The red laterite of the Konkan and Malabar coasts, cut in blocks: Goa's churches, Kerala's temples.
  laterite: photo(mat('#9b5b3f', 0.95), 'laterite'),
  red: mat('#a4553b', 0.85),
  redLight: mat('#b86b4f', 0.85),
  buff: mat('#cfae86', 0.85),
  basalt: mat('#c4a46c', 0.85),
  plaster: mat('#ddd3bf', 0.85),
  granite: mat('#a08d70', 0.9),
  graniteDark: mat('#7d6d57', 0.9),
  pink: mat('#e3ad93', 0.8),
  pinkShade: mat('#c98f77', 0.85),
  puri: mat('#e4ddcf', 0.85),
  puriShade: mat('#b8ab95', 0.9),
  bronze: mat('#8a6644', 0.45, 0.6),
  steel: mat('#8e9ba5', 0.5, 0.55),
  gold: mat('#d6a640', 0.3, 0.85),
  concrete: mat('#aaa59b', 0.9),
  asphalt: surface(mat('#3c3c40', 0.9), 'ground'),
  water: water('#2b5b63', [1.2, 0.5, 0.05], false),
  sea: water('#1d4458', [9, 0.6, 0.06]),
  river: water('#4b5847', [4, 0.9, 0.05]),
  lake: water('#24505a', [5, 0.4, 0.035]),
  grass: mat('#6b8a4c', 0.95),
  path: surface(mat('#cdbd9c', 0.95), 'paving'),
  bank: mat('#7d7059', 0.95),
  stoneDark: mat('#2d2a2a', 0.8),
  wood: surface(mat('#5b4330', 0.8), 'ground'),
  gild: mat('#e3b54a', 0.28, 0.85),
  gildDeep: mat('#b8862a', 0.38, 0.75),
  hawa: mat('#df8f78', 0.85),
  hawaLight: mat('#eba792', 0.85),
  lime: mat('#f3ede2', 0.85),
  khond: mat('#7f705f', 0.95),
  khondDark: mat('#5f5347', 0.95),
  stucco: mat('#e9dcc0', 0.85),
  lotus: surface(mat('#f4f3ef', 0.4, 0, { side: THREE.DoubleSide }), 'cladding'),
  deccan: mat('#8d877c', 0.9),
  deccanLight: mat('#b3ada1', 0.85),
  mysore: mat('#bcb3a4', 0.85),
  mysoreRose: mat('#d8a29c', 0.7),
  sanchi: mat('#c8a885', 0.9),
  bodh: mat('#c3b294', 0.9),
  leaf: mat('#4e7c3b', 0.95, 0, { flatShading: true }),
  flagSaffron: surface(mat('#ff9933', 0.7), 'none'),
  flagWhite: surface(mat('#f6f6f2', 0.7), 'none'),
  flagGreen: surface(mat('#138808', 0.7), 'none'),
  navy: surface(mat('#06038d', 0.6), 'none'),
  cream: mat('#e5d2aa', 0.85),
  khaj: mat('#d4b48c', 0.9),
  khajShade: mat('#b39570', 0.9),
  ranak: mat('#efe7d6', 0.6),
  soap: mat('#7d7a6b', 0.9),
  soapDark: mat('#5e5c50', 0.9),
  saffron: surface(mat('#ef7d1a', 0.7, 0, { side: THREE.DoubleSide }), 'none'),
  flagRed: surface(mat('#d23a24', 0.7, 0, { side: THREE.DoubleSide }), 'none'),
};
// A recess (the dark back of a blind arch, a window or a niche) is often laid exactly on the wall it
// decorates: a small depth offset makes it always draw over that wall instead of flickering with it.
// It is a few millimetres at most, so it never shows through anything standing in front of it.
Object.assign(M.recess, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });

// Objects shown only in the night scene (e.g. festival lighting); applyTheme toggles them.
export const nightState = { on: false, objects: [] };

export const flatCache = new Map();

export const flat = (m) => {
  if (!flatCache.has(m)) { const c = attachSurface(m.clone()); c.flatShading = true; c.userData.keepFacets = true; flatCache.set(m, c); }
  return flatCache.get(m);
};


export const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function mesh(geo, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

export const box = (w, h, d, m, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);

// A sea or river as one flat sheet at height y: no sides to cut through banks and ghats, and no
// bottom face lying near the ground.
export function sheet(w, d, m, x = 0, y = 0, z = 0) {
  const o = mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m, x, y, z);
  o.castShadow = false;
  return o;
}

export const cyl = (rt, rb, h, m, x = 0, y = 0, z = 0, seg = 24) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y + h / 2, z);

export const ring = (r, h, m, y = 0, seg = 40) => {
  const o = mesh(new THREE.CylinderGeometry(r, r, h, seg, 1, true), m, 0, y + h / 2, 0);
  o.material = m.side === THREE.DoubleSide ? m : doubleSided(m);
  return o;
};

export const dsCache = new Map();

export function doubleSided(m) {
  if (!dsCache.has(m)) { const c = attachSurface(m.clone()); c.side = THREE.DoubleSide; dsCache.set(m, c); }
  return dsCache.get(m);
}

export const lathe = (pts, m, seg = 40) => mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), m);

// Mark a lawn as mown: a ceremonial lawn, kept clipped, on which scatterGround drops no tufts.
export function mown(o) { o.userData.mown = true; return o; }

export function group(...kids) { const g = new THREE.Group(); kids.forEach((k) => g.add(k)); return g; }

export function at(o, x = 0, y = 0, z = 0) { o.position.set(x, y, z); return o; }

// Place an object on the face of a building whose outward normal points at `angle` (0 = +z).
export function onFace(o, angle, dist, lat = 0) {
  o.position.x = Math.sin(angle) * dist + Math.cos(angle) * lat;
  o.position.z = Math.cos(angle) * dist - Math.sin(angle) * lat;
  o.rotation.y = angle;
  return o;
}

export const FACES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];


export function strut(a, b, t, m) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(t, t, a.distanceTo(b)), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.lookAt(b);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

export function limb(a, b, r1, r2, m) {
  const o = mesh(new THREE.CylinderGeometry(r2, r1, a.distanceTo(b), 20), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}


export function archTop(p, r, s, pointed) {
  if (pointed) {
    p.bezierCurveTo(-r, s + r * 0.75, -r * 0.3, s + r * 1.1, 0, s + r * 1.4);
    p.bezierCurveTo(r * 0.3, s + r * 1.1, r, s + r * 0.75, r, s);
  } else {
    p.absarc(0, s, r, Math.PI, 0, true);
  }
}

export const rise = (r, pointed) => (pointed ? r * 1.4 : r);

// A wall of w×h×d with an arch of width aw and apex height ah cut through it (front/back faces on ±z).
export function archWall(w, h, d, aw, ah, pointed, m) {
  const r = aw / 2, s = ah - rise(r, pointed);
  const p = new THREE.Shape();
  p.moveTo(-w / 2, 0); p.lineTo(-r, 0); p.lineTo(-r, s);
  archTop(p, r, s, pointed);
  p.lineTo(r, 0); p.lineTo(w / 2, 0); p.lineTo(w / 2, h); p.lineTo(-w / 2, h); p.closePath();
  const geo = new THREE.ExtrudeGeometry(p, { depth: d, bevelEnabled: false, curveSegments: 18 });
  geo.translate(0, 0, -d / 2);
  return mesh(geo, m);
}

// A wall, bank or cliff following a curve, as one continuous mesh. pts are [x, z, nx, nz]: a point
// on the curve and the direction the band runs across it there. The band spans a to b along that
// direction (a < b) and y0 to y1. A curve built from overlapping straight boxes instead leaves
// neighbouring faces crossing at a shallow angle, and they flicker where they meet.
export function curvedBand(pts, a, b, y0, y1, m, closed = false) {
  const P = (k, d, y) => V(pts[k][0] + pts[k][2] * d, y, pts[k][1] + pts[k][3] * d);
  const pos = [];
  // Two triangles for the quad A B C D, wound so the face points along `out`.
  const quad = (A, B, C, D, out) => {
    const flip = B.clone().sub(A).cross(C.clone().sub(A)).dot(out) < 0;
    for (const v of flip ? [A, C, B, A, D, C] : [A, B, C, A, C, D]) pos.push(v.x, v.y, v.z);
  };
  const n = (k) => V(pts[k][2], 0, pts[k][3]);
  for (let k = 0; k < pts.length - 1; k++) {
    const side = n(k).add(n(k + 1));
    quad(P(k, a, y0), P(k + 1, a, y0), P(k + 1, a, y1), P(k, a, y1), side.clone().negate());
    quad(P(k, b, y0), P(k + 1, b, y0), P(k + 1, b, y1), P(k, b, y1), side);
    quad(P(k, a, y1), P(k + 1, a, y1), P(k + 1, b, y1), P(k, b, y1), V(0, 1, 0));
    quad(P(k, a, y0), P(k + 1, a, y0), P(k + 1, b, y0), P(k, b, y0), V(0, -1, 0));
  }
  const last = pts.length - 1;
  for (const [k, j] of closed ? [] : [[0, 1], [last, last - 1]]) {
    const out = V(pts[k][0] - pts[j][0], 0, pts[k][1] - pts[j][1]);
    quad(P(k, a, y0), P(k, b, y0), P(k, b, y1), P(k, a, y1), out);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return mesh(geo, m);
}

// A wall t thick round the ellipse x = cx + A cos a, z = cz + B sin a, for a from `from` to `to`
// (a full turn closes the ring; a negative B runs z the other way), standing from y0 to y1. Built
// with curvedBand, so it has no seams to flicker.
export function ellipseWall(A, B, from, to, t, y0, y1, m, cx = 0, cz = 0) {
  const turn = Math.abs(to - from) >= Math.PI * 2 - 1e-6;
  const n = Math.max(24, Math.ceil(Math.abs(to - from) * Math.max(A, Math.abs(B)) / 2)), pts = [];
  for (let k = 0; k <= n; k++) {
    const a = from + (to - from) * (turn && k === n ? 0 : k / n);
    const nx = Math.cos(a) / A, nz = Math.sin(a) / B, l = Math.hypot(nx, nz);
    pts.push([cx + A * Math.cos(a), cz + B * Math.sin(a), nx / l, nz / l]);
  }
  return curvedBand(pts, -t / 2, t / 2, y0, y1, m, turn);
}

// The soffit of a barrel vault running along z, open underneath and seen from inside.
export function barrelVault(radius, length, m) {
  const geo = new THREE.CylinderGeometry(radius, radius, length, 28, 1, true, -Math.PI / 2, Math.PI);
  geo.rotateX(-Math.PI / 2);
  const o = mesh(geo, doubleSided(m));
  o.castShadow = false;
  return o;
}

// A thin arch-shaped slab, used for niches and recessed arches on facades (faces +z).
export function archPanel(aw, ah, pointed, m, depth = 0.3) {
  const r = aw / 2, s = ah - rise(r, pointed);
  const p = new THREE.Shape();
  p.moveTo(-r, 0); p.lineTo(-r, s);
  archTop(p, r, s, pointed);
  p.lineTo(r, 0); p.closePath();
  return mesh(new THREE.ExtrudeGeometry(p, { depth, bevelEnabled: false, curveSegments: 14 }), m);
}


export const ONION = [[0.86, 0], [0.98, 0.18], [1.06, 0.45], [1.0, 0.75], [0.8, 1.05], [0.5, 1.32], [0.22, 1.58], [0.06, 1.78], [0, 1.85]];

// The bulbous dome. A dome of any size (r of 1.5 m or more; 4 m on phones) is finished as built ones are: a
// moulded neck where it springs from its drum, and at its crown the inverted lotus (mahapadma)
// from which the finial rises, its rim scalloped into petals. Both ride on the dome's own mesh, so
// callers that move, scale or rib the dome carry them along; { crown: false } or { neck: false }
// leaves one off where a monument models its own.
const DOME_NECK = [[0.86, -0.02], [0.925, 0.0], [0.945, 0.05], [0.925, 0.1], [0.885, 0.125]];
const DOME_CROWN = [[0.3, 1.5], [0.335, 1.525], [0.325, 1.56], [0.25, 1.62], [0.15, 1.71], [0.085, 1.8], [0.05, 1.87], [0, 1.875]];
export function onionDome(r, m, { crown = r >= (detail.low ? 4 : 1.5), neck = r >= (detail.low ? 4 : 1.5) } = {}) {
  const o = lathe(ONION.map(([a, b]) => [a * r, b * r]), m, 48);
  if (neck) o.add(lathe(DOME_NECK.map(([a, b]) => [a * r, b * r]), m, 32));
  if (crown) o.add(ribbed(lathe(DOME_CROWN.map(([a, b]) => [a * r, b * r]), m, 32), 16, 0.1));
  return o;
}

export function hemi(r, m, seg = 32) {
  return mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg / 2), 0, Math.PI * 2, 0, Math.PI / 2), m);
}

export function finial(h, m = M.gold) {
  const g = new THREE.Group();
  g.add(cyl(h * 0.03, h * 0.05, h * 0.75, m, 0, 0, 0, 8));
  g.add(at(mesh(new THREE.SphereGeometry(h * 0.09, 12, 8), m), 0, h * 0.32, 0));
  g.add(at(mesh(new THREE.SphereGeometry(h * 0.07, 12, 8), m), 0, h * 0.52, 0));
  g.add(cyl(0, h * 0.04, h * 0.25, m, 0, h * 0.75, 0, 8));
  return g;
}

export function kalash(s, m = M.gold) {
  return lathe([[0, 0], [0.32, 0], [0.45, 0.22], [0.38, 0.42], [0.14, 0.52], [0.24, 0.6], [0.1, 0.72], [0.05, 1.0], [0, 1.12]]
    .map(([a, b]) => [a * s, b * s]), m, 24);
}

export function bell(r, m) {
  return lathe([[r, 0], [r * 0.96, r * 0.28], [r * 0.72, r * 0.68], [r * 0.38, r * 0.95], [0, r * 1.05]], m, 32);
}

export function chhatri(r, h, m, domeM = m) {
  const g = new THREE.Group();
  g.add(cyl(r * 1.05, r * 1.05, h * 0.06, m));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, x = Math.cos(a) * r * 0.82, z = Math.sin(a) * r * 0.82;
    g.add(cyl(r * 0.07, r * 0.07, h * 0.38, m, x, h * 0.06, z, 6));
    // Each column on a moulded base under a spreading capital (full detail only).
    if (!detail.low) g.add(cyl(r * 0.085, r * 0.115, h * 0.03, m, x, h * 0.06, z, 6), cyl(r * 0.125, r * 0.075, h * 0.03, m, x, h * 0.41, z, 6));
  }
  g.add(cyl(r * 1.0, r * 1.25, h * 0.07, m, 0, h * 0.44));
  // The eave's drip edge, and the low drum the dome springs from.
  if (!detail.low) g.add(cyl(r * 1.27, r * 1.27, h * 0.012, m, 0, h * 0.428), cyl(r * 0.9, r * 0.9, h * 0.025, m, 0, h * 0.51 - h * 0.012));
  g.add(at(onionDome(r * 0.95, domeM), 0, h * 0.51, 0));
  g.add(at(finial(r * 0.9), 0, h * 0.51 + r * 1.72, 0));
  return g;
}

export function minaret(h, r, m, { balconies = 3, cap = 'chhatri', seg = 16, capM = m } = {}) {
  const g = new THREE.Group();
  const shaftTop = h * 0.8;
  g.add(cyl(r * 1.3, r * 1.35, h * 0.04, m, 0, 0, 0, seg));
  let y = h * 0.04, rt = r;
  const sec = (shaftTop - y) / balconies;
  for (let i = 0; i < balconies; i++) {
    const rb = r * (1 - 0.14 * i / balconies);
    rt = r * (1 - 0.14 * (i + 1) / balconies);
    g.add(cyl(rt, rb, sec, m, 0, y, 0, seg));
    y += sec;
    const bh = Math.max(0.3, r * 0.28);
    g.add(cyl(rt * 1.55, rt * 1.05, bh, m, 0, y - bh, 0, seg));
    g.add(ring(rt * 1.55, bh * 1.1, m, y, seg));
  }
  if (cap === 'chhatri') g.add(at(chhatri(rt * 1.25, h - y, m, capM), 0, y, 0));
  else {
    g.add(cyl(rt * 0.95, rt * 0.95, r * 1.2, m, 0, y, 0, seg));
    g.add(at(onionDome(rt * 1.1, capM), 0, y + r * 1.2, 0));
    g.add(at(finial(r * 1.4), 0, y + r * 1.2 + rt * 2.0, 0));
  }
  return g;
}

// Curvilinear temple tower built from stacked cross-shaped slices; prof(t) gives width at height t∈[0,1].
// kalashM: the crowning pot's material; gilded by default, stone where the temple's finials are stone.
// crown scales the kalash on top (1 = 0.65 of the tower's top width).
export function shikhara(baseW, h, m, prof, n = 16, kalashM = M.gold, crown = 1) {
  const g = new THREE.Group();
  const sh = h / n;
  for (let i = 0; i < n; i++) {
    const w = baseW * prof(i / n), y = i * sh;
    g.add(box(w * 0.84, sh, w * 0.84, m, 0, y, 0));
    g.add(box(w, sh * 0.8, w * 0.6, m, 0, y, 0));
    g.add(box(w * 0.6, sh * 0.8, w, m, 0, y, 0));
  }
  const top = baseW * prof(1);
  g.add(box(top * 0.62, sh * 0.7, top * 0.62, m, 0, h, 0));
  const ar = top * 0.64, ay = h + sh * 0.7;
  const am = mesh(new THREE.SphereGeometry(ar, 28, 10), flat(m), 0, ay + ar * 0.42, 0);
  am.scale.y = 0.42;
  g.add(tag(am, 'amalaka'));
  const ky = ay + ar * 0.84;
  g.add(at(kalash(top * 0.65 * crown, kalashM), 0, ky, 0));
  g.userData.top = ky + top * 0.65 * crown * 1.12;
  g.userData.topW = top;
  return g;
}

// Stacked horizontal slabs (pida roof) from width w0 to w1.
export function pidaRoof(w0, w1, count, u, m, mRecess) {
  const g = new THREE.Group();
  let y = 0;
  for (let i = 0; i < count; i++) {
    const w = w0 + (w1 - w0) * (i / Math.max(1, count - 1));
    g.add(box(w, u, w, m, 0, y, 0));
    g.add(box(w - u * 1.6, u * 0.55, w - u * 1.6, mRecess, 0, y + u, 0));
    y += u * 1.55;
  }
  g.userData.top = y;
  return g;
}

// The cloth of a flag w long (along +x from the staff at x = 0) and h deep, its top at y = 0: a
// grid that ripples in a travelling wave growing from the hoist to the fly and droops a little at
// the fly; with taper it narrows to a point, as a temple pennant. clothZ gives its z offset at any
// point, so emblems can be set on the cloth.
export function clothZ(w, h, x, y) {
  const u = x / w;
  return u * h * 0.16 * Math.sin(u * 7.5 + (y * 0.6) / h) + u * u * h * 0.05;
}
export function clothGeometry(w, h, { taper = 0, y0 = 0, y1 = h, nx = 20, ny = 8 } = {}) {
  const pos = [], idx = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const u = i / nx, x = u * w, k = 1 - taper * u, mid = -h / 2;
    let y = -(y0 + (y1 - y0) * (j / ny));
    y = mid + (y - mid) * k - u * u * h * 0.08;
    pos.push(x, y, clothZ(w, h, x, y));
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const p = i * (ny + 1) + j, q = p + ny + 1;
    idx.push(p, q, p + 1, q, q + 1, p + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A temple pennant on a staff h tall: a tapering cloth flying from its top, double-sided.
export function flag(h, m, poleM = M.wood) {
  const g = new THREE.Group();
  g.add(cyl(h * 0.012, h * 0.018, h, poleM, 0, 0, 0, 6), at(mesh(new THREE.SphereGeometry(h * 0.025, 8, 6), M.gold), 0, h, 0));
  g.add(at(mesh(clothGeometry(h * 0.6, h * 0.3, { taper: 0.92 }), doubleSided(m)), 0, h * 0.98, 0));
  return g;
}


export function nagaraProfile(t) { return 1 - 0.6 * Math.pow(t, 1.45); }

export function kalingaProfile(t) { return 1 - 0.44 * Math.pow(t, 2.3); }

// Radial ribs on a lathe or cylinder, e.g. a lotus-ribbed dome.
export function ribbed(o, n, amt) {
  const p = o.geometry.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k);
    if (Math.hypot(x, z) < 1e-3) continue;
    const f = 1 + amt * Math.abs(Math.cos(Math.atan2(z, x) * n / 2));
    p.setX(k, x * f); p.setZ(k, z * f);
  }
  o.geometry.computeVertexNormals();
  return o;
}

export function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}


export function wheel(r, m) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(r, r * 0.11, 6, 28), m));
  g.add(mesh(new THREE.TorusGeometry(r * 0.78, r * 0.04, 4, 28), m));
  const hub = mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, r * 0.35, 12), m);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 8; i++) {
    const s = mesh(new THREE.BoxGeometry(i % 2 ? r * 0.05 : r * 0.12, r * 2, r * 0.08), m);
    s.rotation.z = (i * Math.PI) / 8;
    g.add(s);
  }
  return g;
}

export const PAINT = ['#3d7cc0', '#d4493a', '#e6b13a', '#4c9a5a', '#f0e8d6', '#b65aa0', '#e07a2e'];

export const paintMats = PAINT.map((c) => mat(c, 0.75));

// One marble petal as a curved shell; its spine is a quadratic curve in (radius, height), and it faces +z.
export function petal(P0, P1, P2, halfW, bulge, segU = 12, segV = 28) {
  const pos = [], idx = [];
  for (let j = 0; j <= segV; j++) {
    const v = j / segV, a = (1 - v) * (1 - v), b = 2 * (1 - v) * v, c = v * v;
    const r = a * P0[0] + b * P1[0] + c * P2[0], y = a * P0[1] + b * P1[1] + c * P2[1];
    const dr = 2 * (1 - v) * (P1[0] - P0[0]) + 2 * v * (P2[0] - P1[0]);
    const dy = 2 * (1 - v) * (P1[1] - P0[1]) + 2 * v * (P2[1] - P1[1]);
    const len = Math.hypot(dr, dy) || 1, nr = dy / len, ny = -dr / len;
    const w = halfW * Math.sin(Math.PI * (0.15 + 0.85 * v));
    for (let i = 0; i <= segU; i++) {
      const u = -1 + (2 * i) / segU, off = bulge * w * (1 - u * u);
      pos.push(u * w, y + ny * off, r + nr * off);
    }
  }
  for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
    const p = j * (segU + 1) + i;
    idx.push(p, p + segU + 1, p + 1, p + 1, p + segU + 1, p + segU + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(geo, M.lotus);
}

export function instBoxes(list, m) {
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, list.length);
  const o = new THREE.Object3D();
  list.forEach(([x, y, z, sx, sy, sz], i) => {
    o.position.set(x, y + sy / 2, z);
    o.scale.set(sx, sy, sz);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}


// Instanced copies of a base-anchored geometry: list items are [x, y, z, sx, sy, sz, rotY?].
export function inst(geo, list, m) {
  const im = new THREE.InstancedMesh(geo, m, list.length);
  const o = new THREE.Object3D();
  list.forEach(([x, y, z, sx, sy, sz, ry = 0], i) => {
    o.position.set(x, y, z);
    o.rotation.set(0, ry, 0);
    o.scale.set(sx, sy, sz);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

export const unitBox = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

export const unitCyl = (seg = 12) => new THREE.CylinderGeometry(0.5, 0.5, 1, seg).translate(0, 0.5, 0);

export const unitHemi = (seg = 20) => new THREE.SphereGeometry(0.5, seg, Math.max(4, seg / 2), 0, Math.PI * 2, 0, Math.PI / 2);

export const unitSpire = () => new THREE.ConeGeometry(0.5, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);

// Points spaced along the edges of a rectangle, for colonnades and rows of shrine cells.
export function aroundRect(w, d, step, inset = 0) {
  const pts = [], hw = w / 2 - inset, hd = d / 2 - inset;
  for (let x = -hw; x <= hw + 1e-6; x += step) pts.push([x, -hd, 0], [x, hd, Math.PI]);
  // The sides stop half a step short of the far corner, which the first loop has already placed.
  for (let z = -hd + step; z < hd - step / 2; z += step) pts.push([-hw, z, Math.PI / 2], [hw, z, -Math.PI / 2]);
  return pts;
}

// A square prism with chamfered corners (Mughal tomb plan), base at y = 0.
export function chamferPrism(s, c, h, m) {
  const sh = new THREE.Shape();
  sh.moveTo(-s + c, -s); sh.lineTo(s - c, -s); sh.lineTo(s, -s + c); sh.lineTo(s, s - c);
  sh.lineTo(s - c, s); sh.lineTo(-s + c, s); sh.lineTo(-s, s - c); sh.lineTo(-s, -s + c); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return mesh(geo, m);
}

// The plan of a building that steps in and out along its length, mirrored about x = 0, as [x, z]
// points running anticlockwise in the x-z plane (up the +x side from back to front). profile: [[z, halfWidth],
// ...] from back to front, each half-width holding until the next z; the last entry gives only
// the front z. grow: the plan is grown by this much all round (each block grown, then joined).
// cut: each outer corner is cut back in `notches` square steps of this size, the offsets
// (rathas) of a temple's plinth; a corner whose edges are too short to take them is left square.
export function steppedPlan(profile, { grow = 0, cut = 0, notches = 2 } = {}) {
  const blocks = profile.slice(0, -1).map(([z, w], i) => [z - grow, profile[i + 1][0] + grow, w + grow]);
  const zs = [...new Set(blocks.flatMap(([a, b]) => [a, b]))].sort((a, b) => a - b), runs = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const m = (zs[i] + zs[i + 1]) / 2, w = Math.max(...blocks.filter(([a, b]) => a <= m && m <= b).map((b) => b[2]));
    if (runs.length && runs[runs.length - 1][2] === w) runs[runs.length - 1][1] = zs[i + 1];
    else runs.push([zs[i], zs[i + 1], w]);
  }
  const pts = [];
  for (const [a, b, w] of runs) pts.push([w, a], [w, b]);
  for (let i = runs.length - 1; i >= 0; i--) pts.push([-runs[i][2], runs[i][1]], [-runs[i][2], runs[i][0]]);
  if (!cut) return pts;
  const n = pts.length, L = cut * notches, dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };
  const convex = pts.map((p, i) => { const d1 = dir(pts[(i + n - 1) % n], p), d2 = dir(p, pts[(i + 1) % n]); return d1[0] * d2[1] - d1[1] * d2[0] > 0; });
  const fits = (i, j) => dir(pts[i], pts[j])[2] >= L * (convex[i] + convex[j]) + 0.3;
  const out = [];
  pts.forEach((p, i) => {
    const h = (i + n - 1) % n, j = (i + 1) % n;
    if (!convex[i] || !fits(h, i) || !fits(i, j)) { out.push(p); return; }
    const d1 = dir(pts[h], p), d2 = dir(p, pts[j]);
    let x = p[0] - d1[0] * L, z = p[1] - d1[1] * L;
    out.push([x, z]);
    for (let k = 0; k < notches; k++) {
      x += d2[0] * cut; z += d2[1] * cut; out.push([x, z]);
      x += d1[0] * cut; z += d1[1] * cut; out.push([x, z]);
    }
  });
  return out;
}

// A plan of right-angled corners ([x, z] points, the same way round as steppedPlan) moved out by d.
export function offsetPlan(pts, d) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(...e1), l2 = Math.hypot(...e2);
    return [p[0] + d * (e1[1] / l1 + e2[1] / l2), p[1] - d * (e1[0] / l1 + e2[0] / l2)];
  });
}

const planShape = (pts) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
const extrudeUp = (sh, h) => new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);

// A block standing on a plan ([x, z] points), from y to y + h.
export function planPrism(pts, y, h, m) { return mesh(extrudeUp(planShape(pts), h), m, 0, y, 0); }

// A solid of height h from y = 0 over the plan `outer` with `holes` cut through it (each a list of
// [x, z], or a THREE.Path for a round one): its top and its walls as separate meshes, so that each
// takes its own material. The ground round a stepwell, with the well and its shafts cut out.
export function planSolid(outer, holes, h, topM, sideM) {
  const toV = ([x, z]) => new THREE.Vector2(x, -z);
  const sh = new THREE.Shape(outer.map(toV));
  for (const hole of holes) sh.holes.push(Array.isArray(hole) ? new THREE.Path(hole.map(toV)) : hole);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2);
  const g = new THREE.Group();
  geo.groups.forEach(({ start, count, materialIndex }) => {
    const part = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) {
      const a = geo.attributes[k];
      part.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
    }
    g.add(mesh(part, materialIndex === 0 ? topM : sideM));
  });
  return g;
}

// A moulded course h high at y, standing `proud` out from every face of a block on this plan, and
// 2 mm clear of it, as beltCourse for a rectangle.
export function planBand(pts, y, h, proud, m) {
  const sh = planShape(offsetPlan(pts, proud));
  sh.holes.push(new THREE.Path(offsetPlan(pts, 0.002).map(([x, z]) => new THREE.Vector2(x, -z))));
  return mesh(extrudeUp(sh, h), m, 0, y, 0);
}

// A star-shaped prism (Hoysala stellate plan), base at y = 0.
export function starPrism(n, rO, rI, h, m) {
  const sh = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, r = i % 2 ? rI : rO;
    if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return mesh(geo, m);
}

// A half-ring arch spanning between two points at the same height.
export function hoopArch(a, b, m, tube = 0.18) {
  const r = a.distanceTo(b) / 2;
  const o = mesh(new THREE.TorusGeometry(r, tube, 6, 18, Math.PI), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
  return o;
}


export function persianDome(r, m) {
  return lathe([[1, 0], [1.04, 0.35], [0.96, 0.72], [0.72, 1.02], [0.4, 1.2], [0, 1.27]].map(([a, b]) => [a * r, b * r]), m, 48);
}

// Vertical inlay stripes on a dome or shaft: n thin gores following the lathe profile pts
// ([r, y] pairs on the surface), each frac of its share of the circle wide, centred on the angles
// k·2π/n so they can sit on a faceted cylinder's vertices. One mesh. The gores stand `lift` off the
// surface along its normal (the same distance all the way up, so they stay clear of it where the
// dome narrows to its apex) and draw with a depth offset, so they never flicker against it.
const inlays = new Map();
export function latheStripes(pts, n, frac, m, seg = 3, lift = 0.04) {
  const v = pts.map(([r, y], i) => {
    const [r0, y0] = pts[Math.max(0, i - 1)], [r1, y1] = pts[Math.min(pts.length - 1, i + 1)], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1;
    return new THREE.Vector2(Math.max(0, r + (dy / l) * lift), y - (dr / l) * lift);
  });
  const step = (Math.PI * 2) / n, w = step * frac, pos = [], idx = [];
  for (let k = 0; k < n; k++) {
    const g = new THREE.LatheGeometry(v, seg, k * step - w / 2, w), base = pos.length / 3;
    pos.push(...g.attributes.position.array);
    for (const i of g.index.array) idx.push(base + i);
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (!inlays.has(m)) { const c = attachSurface(m.clone()); c.polygonOffset = true; c.polygonOffsetFactor = -2; c.polygonOffsetUnits = -6; inlays.set(m, c); }
  return mesh(geo, inlays.get(m));
}

// A Hoysala tower on a star-shaped plan, r in radius and h high: `tiers` star-shaped storeys
// stepping in under a domed cap and kalash, with darker (md) mouldings between them.
// A Hoysala tower on a sixteen-pointed star: `tiers` storeys narrowing upward, a ribbed lotus
// crown and a kalash (finial: its size against the crown, finialM: its material).
export function stellateTower(r, h, m, md, tiers = 7, { finial = 0.9, finialM = M.gold } = {}) {
  const g = new THREE.Group(), th = h / tiers;
  for (let i = 0; i < tiers; i++) {
    const rr = r * (1 - (0.55 * i) / tiers);
    g.add(at(starPrism(16, rr, rr * 0.82, th * 0.7, m), 0, i * th, 0), at(starPrism(16, rr * 1.04, rr * 0.86, th * 0.3, md), 0, i * th + th * 0.7, 0));
  }
  const tr = r * 0.45;
  g.add(at(ribbed(hemi(tr, m, 32), 16, 0.08), 0, h, 0), at(kalash(tr * finial, finialM), 0, h + tr * 0.95, 0));
  return g;
}

export function bulbPoints(pts) {
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const p = new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color(2.4, 1.8, 0.8), size: 0.55, sizeAttenuation: true }));
  p.visible = nightState.on;
  nightState.objects.push(p);
  return p;
}

// A torana, the gateway of a stupa's railing as at Sanchi: two square posts carrying three
// architraves with rolled ends, uprights between them and a wheel on top.
export function torana(m) {
  const g = new THREE.Group();
  for (const x of [-2.4, 2.4]) g.add(box(0.9, 6.5, 0.9, m, x), box(1.6, 1.4, 1.6, m, x, 6.5));
  for (let k = 0; k < 3; k++) {
    const y = 7.9 + k * 1.7;
    g.add(box(8.6, 0.55, 0.6, m, 0, y));
    for (const x of [-4.4, 4.4]) {
      const v = cyl(0.42, 0.42, 0.62, m, 0, 0, 0, 12);
      v.rotation.x = Math.PI / 2;
      v.position.set(x, y + 0.27, 0);
      g.add(v);
    }
    if (k < 2) for (const x of [-1.5, 0, 1.5]) g.add(box(0.45, 1.15, 0.45, m, x, y + 0.55));
  }
  g.add(at(mesh(new THREE.TorusGeometry(0.7, 0.12, 6, 20), m), 0, 12.6, 0));
  for (const x of [-2.4, 2.4]) g.add(box(0.3, 1.2, 0.3, m, x, 11.95));
  return g;
}

// The national flag on a white staff h tall: a cloth w long in the proportions 3:2, in bands of
// saffron, white and green, with the 24-spoked Ashoka Chakra in navy on both faces.
export function tricolour(h, w = 6) {
  const g = new THREE.Group(), fh = (w * 2) / 3, top = h - 0.05;
  g.add(cyl(w * 0.02, w * 0.028, h, M.flagWhite, 0, 0, 0, 10), at(mesh(new THREE.SphereGeometry(w * 0.04, 10, 8), M.gold), 0, h, 0));
  [M.flagSaffron, M.flagWhite, M.flagGreen].forEach((m, i) => {
    g.add(at(mesh(clothGeometry(w, fh, { y0: (fh / 3) * i, y1: (fh / 3) * (i + 1) }), doubleSided(m)), 0.04, top, 0));
  });
  // The chakra at the middle of the white band, set on the cloth's ripple there.
  const r = (fh / 3) * 0.42, ch = new THREE.Group(), y = -fh / 2 - 0.25 * fh * 0.08;
  ch.add(mesh(new THREE.TorusGeometry(r, r * 0.08, 6, 32), M.navy));
  for (let k = 0; k < 12; k++) { const sp = mesh(new THREE.BoxGeometry(r * 0.04, r * 2, r * 0.06), M.navy); sp.rotation.z = (k / 12) * Math.PI; ch.add(sp); }
  ch.position.set(w / 2 + 0.04, top + y, clothZ(w, fh, w / 2, y));
  g.add(ch);
  return g;
}

// A hipped roof over a w×d rectangle, base at y = 0.
export function hipRoof(w, d, h, m) {
  const o = mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), m);
  o.scale.set(w, h, d);
  return o;
}
// A Lucknow-style roof turret (guldasta): slender fluted shaft, tiny onion dome and spike.
export function guldasta(h, r, m) {
  const g = new THREE.Group();
  g.add(cyl(r, r * 1.2, h, m, 0, 0, 0, 8), cyl(r * 1.5, r * 1.5, h * 0.06, m, 0, h * 0.55, 0, 8));
  g.add(at(onionDome(r * 1.3, m), 0, h, 0), at(finial(r * 2.2), 0, h + r * 2.3, 0));
  return g;
}
// A Tibetan-style block: whitewashed walls, dark tapering windows and a maroon parapet band.
const TIB_WHITE = mat('#efece4', 0.85), TIB_MAROON = surface(mat('#6b2a22', 0.9), 'reeds'), TIB_WINDOW = mat('#2a2220', 0.8);
export function tibetanBlock(w, h, d, floors = 2, wallM = TIB_WHITE) {
  const g = new THREE.Group();
  g.add(box(w, h, d, wallM), box(w + 0.3, Math.min(1.6, h * 0.14), d + 0.3, TIB_MAROON, 0, h - Math.min(1.6, h * 0.14)));
  // Windows on every face (the front's set a little further out, as before), so no side is blank.
  for (const a of FACES) {
    const len = Math.abs(Math.sin(a)) > 0.5 ? d : w, dist = (Math.abs(Math.sin(a)) > 0.5 ? w : d) / 2, n = Math.max(1, Math.floor(len / 3.4));
    for (let fl = 0; fl < floors; fl++) for (let k = 0; k < n; k++) {
      g.add(onFace(box(1.1, 1.5, 0.2, TIB_WINDOW, 0, 0.8 + fl * ((h * 0.8) / floors)), a, dist, -len / 2 + (k + 0.5) * (len / n)));
    }
  }
  return g;
}
export const TIBETAN = { white: TIB_WHITE, maroon: TIB_MAROON, window: TIB_WINDOW };

/* ---------- smooth organic forms, for statues and animals ---------- */
export function ellipsoid(rx, ry, rz, m, x = 0, y = 0, z = 0) {
  const o = mesh(new THREE.SphereGeometry(1, 40, 28), m, x, y, z);
  o.scale.set(rx, ry, rz);
  return o;
}
// A sculpted head, rx × ry × rz, facing +z: brow ridge, eye sockets with lowered lids, nose with
// nostrils, cheekbones, lips and the line between them, philtrum and chin, carved into one smooth
// mesh. jaw widens the lower face (Patel's is broad); a little asymmetry keeps it from reading as
// a mask.
export function face(rx, ry, rz, m, { jaw = 0 } = {}) {
  const geo = new THREE.SphereGeometry(1, 160, 120), pos = geo.attributes.position, v = new THREE.Vector3();
  const g = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));
  const band = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
  const step = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const { x, y, z } = v, ax = Math.abs(x), front = step(0.3, 0.8, z), lean = 1 + 0.03 * Math.sign(x);
    let d = 0;
    d += 0.06 * band(y, 0.22, 0.07) * step(0.75, 0.4, ax);
    d -= 0.09 * (g(x, y, 0.32, 0.08, 0.15, 0.1) + g(x, y, -0.32 * lean, 0.08, 0.15, 0.1));
    d += 0.05 * (g(x, y, 0.32, 0.055, 0.085, 0.045) + g(x, y, -0.32 * lean, 0.055, 0.085, 0.045));
    d += band(x, 0, 0.075) * (0.04 * band(y, 0.1, 0.12) + 0.16 * step(0.14, -0.18, y) * step(-0.29, -0.21, y));
    d += 0.05 * (g(x, y, 0.09, -0.21, 0.06, 0.05) + g(x, y, -0.09, -0.21, 0.06, 0.05));
    d += 0.04 * (g(x, y, 0.42, -0.06, 0.16, 0.12) + g(x, y, -0.42, -0.06, 0.16, 0.12));
    d -= 0.015 * band(x, 0, 0.03) * band(y, -0.32, 0.04);
    d += step(0.24, 0.12, ax) * (0.035 * band(y, -0.385, 0.04) + 0.03 * band(y, -0.475, 0.04)) - 0.03 * band(y, -0.43, 0.022) * step(0.27, 0.15, ax);
    d += 0.07 * g(x, y, 0, -0.72, 0.17, 0.12);
    v.multiplyScalar(1 + d * front);
    v.x *= 1 + jaw * step(-0.1, -0.6, y) * step(0, 0.5, z + 0.3);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const o = mesh(geo, m);
  o.scale.set(rx, ry, rz);
  return o;
}

// A row of four curled fingers along the lower edge of a hand: from `a` across to `b`, each finger
// a short capsule pointing along `dir`.
export function fingers(a, b, dir, len, r, m) {
  const g = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    const p = a.clone().lerp(b, k / 3), l = len * (k === 0 || k === 3 ? 0.82 : 1);
    g.add(capsule(p, p.clone().addScaledVector(dir, l), r, m, r * 0.85));
  }
  return g;
}

// A tapered capsule from a (radius r1) to b (radius r2): limbs, necks, trunks.
export function capsule(a, b, r1, m, r2 = r1) {
  const len = a.distanceTo(b), pts = [];
  for (let i = 0; i <= 8; i++) { const t = -Math.PI / 2 + (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * r1), Math.sin(t) * r1)); }
  for (let i = 0; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(t) * r2), len + Math.sin(t) * r2)); }
  const o = mesh(new THREE.LatheGeometry(pts, 28), m);
  o.position.copy(a);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}
// A smooth tube through points [[x, y, z], ...]: vines, snakes, tails, draped cloth ends.
export function tube(points, r, m, seg = 64, radial = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return mesh(new THREE.TubeGeometry(curve, seg, r, radial, false), m);
}
// A lathe whose profile is a smooth spline through [[radius, y], ...].
export function smoothLathe(pts, m, seg = 72, samples = 72) {
  const curve = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y)));
  return mesh(new THREE.LatheGeometry(curve.getPoints(samples).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), seg), m);
}
// Vertical folds in cloth: ripple a lathe's radius, strongest at yFrom and fading to nothing at yTo.
export function drape(o, folds, amp, yFrom, yTo) {
  const pos = o.geometry.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const w = Math.min(1, Math.max(0, (v.y - yTo) / (yFrom - yTo)));
    if (w <= 0) continue;
    const a = Math.atan2(v.x, v.z), k = 1 + amp * w * Math.cos(folds * a + Math.sin(a * 3) * 0.6);
    pos.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  o.geometry.computeVertexNormals();
  return o;
}

// Anatomy (js/anatomy.js): what these parts make is tagged as a component by default.
onionDome = auto(onionDome, 'dome');
hemi = auto(hemi, 'dome');
persianDome = auto(persianDome, 'dome');
finial = auto(finial, 'finial');
kalash = auto(kalash, 'kalasha');
chhatri = auto(chhatri, 'chhatri');
minaret = auto(minaret, 'minaret');
shikhara = auto(shikhara, 'shikhara', { keep: true });
stellateTower = auto(stellateTower, 'shikhara', { keep: true });
pidaRoof = auto(pidaRoof, 'pidaroof');
torana = auto(torana, 'torana');
hipRoof = auto(hipRoof, 'hiproof');
guldasta = auto(guldasta, 'guldasta');
archWall = auto(archWall, 'arch');
archPanel = auto(archPanel, 'arch');
barrelVault = auto(barrelVault, 'vault');
bell = auto(bell, 'ghanta');
flag = auto(flag, 'flag');
tricolour = auto(tricolour, 'flag');
wheel = auto(wheel, 'wheel');
