import * as THREE from 'three';
import { M, mat, mesh, box, surface, photo, inst, rng, unitBox, unitHemi } from '../helpers.js';
import { detail } from '../detail.js';

// Terrain as one heightfield mesh, coloured by height and slope: the shared part for hills,
// ridges, cliffs and mountain ranges, in place of cones and domes.
//
// heightField(w, d, n, fn, opts): a grid w × d (centred on cx, cz) with n cells along its longer
// side, each vertex raised to fn(x, z). Faces are coloured per vertex: where the ground is steep
// (its normal's y below `steep`) the rock colours, in bands by height; where it is gentle, the
// `cover` colour (grass, forest, sand); above `snow` (a height), snow. dense: [x, z, power] draws
// the grid in towards a point, for fine ground where the monument stands. Those vertex colours are what
// the site reads to match the open land to the hill (js/landscape.js); what is drawn comes from
// the terrain surface (terrainMaterial, below), which makes the same choice again at every pixel.

// The terrain's material: the 'terrain' surface of js/surface.js, which decides rock, cover, scree
// and snow at every pixel from the slope and the height, with the rock photo over the rock. One
// material for each set of colours. rock: three colours of its beds; band: the depth of a bed (m);
// cover: the grass, forest floor or sand on gentle ground; steep: the slope (the normal's y) below
// which rock shows; snow: the height of the snow line; canopy: how far the cover is drawn as the
// crowns of a forest seen from above (0 to 1); wet: [nx, nz, c, width], a straight water's edge
// (nx x + nz z + c is the distance inland of it) beside which the cover lies dark and wet for
// `width` metres. Any mesh can wear it, not only a height
// field: a cliff's wall, a quarried face, a boulder.
export function terrainMaterial({ rock = ['#8c7a66', '#9a8670', '#7f7366'], band = 18, cover = '#5b7a43', steep = 0.8, snow = Infinity, snowColor = '#f2f4f6', canopy = 0, wet = null } = {}) {
  const m = photo(surface(mat('#ffffff', 0.95), 'terrain'), 'rock');
  // Kept as plain values, which survive a material's clone(); js/surface.js makes the uniforms.
  m.userData.terrain = { rock: [rock[0], rock[1] ?? rock[0], rock[2] ?? rock[0]], cover, snowColor, par: [steep, band, Number.isFinite(snow) ? snow : 1e9, canopy], wet: wet || [0, 0, 0, 0] };
  return m;
}

export function heightField(w, d, n, fn, {
  cx = 0, cz = 0, rock = ['#8c7a66', '#9a8670', '#7f7366'], band = 18, cover = '#5b7a43', steep = 0.8,
  snow = Infinity, snowColor = '#f2f4f6', canopy = 0, wet = null, material = terrainMaterial({ rock, band, cover, steep, snow, snowColor, canopy, wet }), dense = null,
} = {}) {
  const nx = w >= d ? n : Math.max(2, Math.round((n * w) / d)), nz = w >= d ? Math.max(2, Math.round((n * d) / w)) : n;
  const geo = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).translate(cx, 0, cz), p = geo.attributes.position;
  if (dense) {
    // The grid drawn in towards a point: cells small round (fx, fz), where the monument stands and
    // the camera looks, and growing towards the edges, so a field kilometres wide is still fine
    // underfoot. Each side of the point is stretched by the power pw of its distance.
    const [fx, fz, pw = 2] = dense, pull = (v, f, lo, hi) => (v >= f ? f + (hi - f) * ((v - f) / (hi - f || 1)) ** pw : f - (f - lo) * ((f - v) / (f - lo || 1)) ** pw);
    for (let k = 0; k < p.count; k++) p.setXYZ(k, pull(p.getX(k), fx, cx - w / 2, cx + w / 2), 0, pull(p.getZ(k), fz, cz - d / 2, cz + d / 2));
  }
  for (let k = 0; k < p.count; k++) p.setY(k, fn(p.getX(k), p.getZ(k)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal, col = [], c = new THREE.Color();
  const rocks = rock.map((h) => new THREE.Color(h)), cov = new THREE.Color(cover), sn = new THREE.Color(snowColor);
  for (let k = 0; k < p.count; k++) {
    const y = p.getY(k), x = p.getX(k), z = p.getZ(k), ny = nrm.getY(k), wob = fbm(x, z, { scale: 0.02, octaves: 3 });
    // Rock in strata by height, the bands wavering; scree (rock and cover mixed) on the slopes
    // between rock and level ground; a ragged snow line; and a slight variation over everything,
    // so a slope is never one flat colour.
    const strata = rocks[((Math.floor((y + wob * band * 0.35) / band) % rocks.length) + rocks.length) % rocks.length];
    if (y > snow + 12 * Math.sin(x * 0.05) + 8 * wob && ny > 0.45) c.copy(sn);
    else if (ny < steep) c.copy(strata);
    else if (ny < steep + 0.08) c.copy(strata).lerp(cov, smooth(steep, steep + 0.08, ny));
    else c.copy(cov);
    c.multiplyScalar(1 + 0.07 * fbm(x, z, { scale: 0.05, octaves: 2 }) + 0.04 * wob);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const o = mesh(geo, material);
  o.receiveShadow = true;
  return o;
}

// A little roughness to break up a smooth surface: a sum of sines, about ±1 at amp 1.
export function rough(x, z, amp = 1, s = 1) {
  return amp * (0.5 * Math.sin(x * 0.11 * s + z * 0.07 * s) + 0.3 * Math.sin(x * 0.23 * s - z * 0.19 * s + 1.7) + 0.2 * Math.sin(z * 0.41 * s + x * 0.05 * s + 0.4));
}

// A smooth step from 0 at a to 1 at b.
export function smooth(a, b, t) { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); }

// Value noise: a lattice of repeatable random values, smoothly interpolated (0 to 1).
function hash(i, j) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Fractal noise, about -1 to 1: octaves of value noise, each finer and fainter. scale is the
// frequency of the first (1 / its wavelength in metres).
export function fbm(x, z, { scale = 0.01, octaves = 5, gain = 0.5, lacunarity = 2.03 } = {}) {
  let sum = 0, amp = 1, norm = 0, f = scale;
  for (let o = 0; o < octaves; o++) { sum += amp * (noise(x * f + o * 17.3, z * f - o * 9.1) * 2 - 1); norm += amp; amp *= gain; f *= lacunarity; }
  return sum / norm;
}
// Ridged noise, 0 to 1: sharp crests where the noise crosses its middle, as mountain ridges.
export function ridged(x, z, { scale = 0.01, octaves = 4, gain = 0.5, lacunarity = 2.1 } = {}) {
  let sum = 0, amp = 1, norm = 0, f = scale, w = 1;
  for (let o = 0; o < octaves; o++) {
    const r = 1 - Math.abs(noise(x * f + o * 31.7, z * f + o * 11.3) * 2 - 1), q = r * r * w;
    sum += amp * q; norm += amp; w = Math.min(1, q * 2); amp *= gain; f *= lacunarity;
  }
  return sum / norm;
}

// A ring of mountains round a valley: the ground is flat (and below 0) within `inner` of the
// centre, rises steeply to ridges between `inner` and `outer`, and stays high beyond. The ridges
// rise to `h` give or take `vary`: ridged noise for crests, spurs and gullies, the foot of the range
// wandering in and out. aspect stretches the ring along z; sharp (0 to 1) draws the crests up into
// peaks. Finer on desktops (js/detail.js).
export function mountainRing({ inner = 400, outer = 700, h = 260, vary = 90, size = 2600, n = detail.low ? 120 : 170, aspect = 1, cx = 0, cz = 0, sharp = 0, ...opts } = {}) {
  return heightField(size, size, n, (x, z) => {
    const dx = x - cx, dz = (z - cz) / aspect, r = Math.hypot(dx, dz) + 70 * fbm(x, z, { scale: 0.003, octaves: 3 });
    const t = smooth(inner, outer, r);
    // sharp: from rounded ranges (0) to the horns and knife-edges of the high Himalaya (1), where
    // single peaks stand far above the ridge between them.
    const rg = ridged(x, z, { scale: 0.0045, octaves: 5 });
    const ridge = (h + vary * fbm(x, z, { scale: 0.0022, octaves: 3 })) * (0.62 + 0.55 * rg + sharp * (1.1 * ridged(x, z, { scale: 0.0026, octaves: 2 }) ** 2 - 0.2));
    return t * ridge - 3;
  }, { cx, cz, ...opts });
}

/* ---------- kinds of country ---------- */

// Colours for heightField and mountainRing, by the country a monument stands in.
export const COUNTRY = {
  // The granite of the Deccan plateau round Hampi: tawny rock, dry grass.
  boulder: { rock: ['#a98a68', '#9c7b5c', '#b39672'], cover: '#a59a6c', steep: 0.86, band: 9 },
  // Ladakh and Spiti, above the trees: bare mountains in beds of ochre, purple-brown and grey,
  // scree in place of grass.
  coldDesert: { rock: ['#b59a78', '#8f7a74', '#9b9488'], cover: '#b7a482', steep: 0.9, band: 30 },
  // A sandy shore: pale sand, dark wave-worn rock where it is steep.
  shore: { rock: ['#5a534b', '#4b4640', '#6a6156'], cover: '#d9c9a3', steep: 0.55, band: 3 },
  // The Thar: open sand, no rock, rippled by the wind (steep 0 tells the surface so).
  dunes: { rock: ['#d2ad72', '#d2ad72', '#d2ad72'], cover: '#dcb97c', steep: 0, band: 6 },
  // The high Himalaya above the tree line: grey rock walls, alpine turf, snow from the snow line.
  himalaya: { rock: ['#7d7a74', '#6a6763', '#8c8881'], cover: '#6f7550', steep: 0.84, band: 22 },
  // The Aravallis: old, dry, worn ridges of quartzite under thorn scrub.
  aravalli: { rock: ['#8a7a5c', '#7d6f55', '#978767'], cover: '#8d8a58', steep: 0.8, band: 10 },
  // The bed of a great river of the plains: pale grey-buff silt and sand, no rock.
  riverbank: { rock: ['#b5aa8e', '#b5aa8e', '#b5aa8e'], cover: '#c3b898', steep: 0, band: 6 },
};

// Dunes: a height to add to a site's own. Long crests lie across the wind (which blows along
// `wind`, radians from +x), each with a gentle windward back and a steep slip face in its lee,
// `len` metres from one to the next and up to h high, the crests wandering and running out.
export function dunes(x, z, { h = 14, len = 150, wind = 0.5, seed = 0 } = {}) {
  const c = Math.cos(wind), s = Math.sin(wind), u = x * c + z * s, v = -x * s + z * c;
  const t = (u + 0.35 * len * fbm(u + seed * 91, v, { scale: 1.3 / len, octaves: 2 }) + 0.5 * len * fbm(v + seed * 37, 0, { scale: 0.6 / len, octaves: 2 })) / len;
  const p = t - Math.floor(t), saw = p < 0.72 ? p / 0.72 : (1 - p) / 0.28;
  return h * saw * saw * (3 - 2 * saw) * (0.45 + 0.55 * Math.max(0, 0.5 + fbm(u, v + seed * 13, { scale: 0.4 / len, octaves: 2 }) * 1.4));
}

// Ridges: a height to add to a site's own. Long parallel hills running along `strike` (radians
// from +x), `gap` metres apart and up to h high, each crest rising and falling along its length
// and broken by a gap here and there: the grain of the Aravallis, one ridge behind another.
export function ridges(x, z, { h = 90, gap = 420, strike = 0.9, seed = 0 } = {}) {
  const c = Math.cos(strike), s = Math.sin(strike), u = x * c + z * s, v = -x * s + z * c;
  const t = (v + 0.3 * gap * fbm(u + seed * 53, v, { scale: 0.8 / gap, octaves: 2 })) / gap, p = Math.abs(2 * (t - Math.floor(t)) - 1);
  const along = 0.35 + 0.65 * Math.max(0, 0.5 + 1.3 * fbm(u * 0.5 + Math.floor(t) * 211 + seed, 0, { scale: 1.4 / gap, octaves: 3 }));
  return h * along * Math.pow(1 - p, 1.6) * (0.8 + 0.4 * ridged(x, z, { scale: 2.2 / gap, octaves: 3 }));
}

// A glacier down a valley along the points [x, z]: a tongue of ice `width` across, ridged along its
// length, a stripe of dark moraine down its middle and one along each edge, ending in a snout.
const ICE = surface(mat('#dfe9ee', 0.5), 'none'), MORAINE = mat('#7a766f', 0.95);
export function glacier(pts, { width = 60, y = 0.6 } = {}) {
  const g = new THREE.Group();
  g.add(ribbon(pts, width, y, ICE, { wobble: width * 0.06, wave: width * 3 }));
  for (const [off, w] of [[0, 0.09], [-0.44, 0.1], [0.44, 0.1]]) {
    const side = pts.map(([x, z], k) => { const [ax, az] = pts[Math.max(0, k - 1)], [bx, bz] = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(bx - ax, bz - az) || 1; return [x - ((bz - az) / l) * off * width, z + ((bx - ax) / l) * off * width]; });
    g.add(ribbon(side, width * w, y + 0.05, MORAINE, { wobble: width * 0.05, wave: width * 2.2, phase: off * 9 }));
  }
  return g;
}


// Tors: the ground heaved up into whalebacks of bare rock, as the granite country of Hampi is.
// A height to add to a site's own: in each cell of `cell` metres one dome, somewhere in it, up to
// h high and between a third and a half of the cell across, rounded on top and steep at its foot.
export function tors(x, z, { cell = 70, h = 16, seed = 0 } = {}) {
  const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
  let y = 0;
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const a = hash(i + seed * 7, j - seed * 3), b = hash(i * 3 + 11 + seed, j * 5 - 7), c = hash(i - 19, j + 23 + seed);
    if (c < 0.3) continue; // a cell in three is level ground
    const r = cell * (0.3 + 0.22 * a), d = Math.hypot(x - (i + 0.25 + 0.5 * a) * cell, z - (j + 0.25 + 0.5 * b) * cell);
    if (d < r) y = Math.max(y, h * (0.45 + 0.55 * c) * Math.sqrt(1 - (d / r) ** 2));
  }
  return y;
}

// One boulder of unit radius, sitting on y = 0: a sphere pressed out of round by broad swellings,
// flattened a little where it rests, smooth all over as weathered granite is. Four shapes.
const boulderGeos = [];
function boulderGeo(k) {
  if (!boulderGeos[k]) {
    const g = new THREE.SphereGeometry(1, detail.low ? 9 : 16, detail.low ? 6 : 11), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = 1 + 0.26 * fbm(x * 90 + k * 37, z * 90 + y * 61, { scale: 0.011, octaves: 2 }) + 0.1 * fbm(x * 90 - y * 40, z * 90 + k * 53, { scale: 0.03, octaves: 2 });
      p.setXYZ(i, x * s, Math.max(y * s, -0.62) + 0.62, z * s);
    }
    g.computeVertexNormals();
    boulderGeos[k] = g;
  }
  return boulderGeos[k];
}
const boulderMats = new Map();
// The stone of a boulder, by colour: plain weathered rock under the rock photo, without beds.
export function boulderMaterial(color = '#a98a68') {
  if (!boulderMats.has(color)) boulderMats.set(color, photo(surface(mat(color, 0.92), 'rock'), 'rock'));
  return boulderMats.get(color);
}
// Heaps of boulders at the places [x, z, radius, ground]: at each, one great boulder with lesser
// ones leaning against it and, on some, one more balanced on top, as Hampi's hills are piled.
// heap: how many lesser boulders at most; squat: their height as a share of their width.
export function boulders(spots, { seed = 1, color = '#a98a68', m = boulderMaterial(color), heap = 3, squat = 0.78 } = {}) {
  const R = rng(seed), lists = [[], [], [], []], g = new THREE.Group();
  const put = (x, y, z, r, sq) => lists[Math.floor(R() * 4)].push([x, y - r * 0.12, z, r * (0.85 + 0.3 * R()), r * sq, r * (0.85 + 0.3 * R()), R() * Math.PI * 2]);
  for (const [x, z, r = 4, y = 0] of spots) {
    put(x, y, z, r, squat * (0.85 + 0.3 * R()));
    const n = Math.floor(R() * (heap + 1));
    for (let k = 0; k < n; k++) { const a = R() * Math.PI * 2, q = r * (0.35 + 0.35 * R()); put(x + Math.cos(a) * (r + q * 0.45), y, z + Math.sin(a) * (r + q * 0.45), q, squat); }
    if (R() < 0.3) { const q = r * (0.4 + 0.2 * R()); put(x + (R() - 0.5) * r * 0.4, y + r * squat * 1.45, z + (R() - 0.5) * r * 0.4, q, 0.9); }
  }
  lists.forEach((list, k) => { if (list.length) { const o = inst(boulderGeo(k), list, m); o.castShadow = o.receiveShadow = true; g.add(o); } });
  return g;
}

// A band w wide laid along the points [x, z] at height y: a strip that turns with its path.
// wobble: how far (m) its middle wanders from side to side, in waves `wave` metres long.
export function ribbon(pts, w, y, m, { wobble = 0, wave = 60, phase = 0 } = {}) {
  const pos = [], idx = [];
  let run = 0;
  pts.forEach(([x, z], k) => {
    const [ax, az] = pts[Math.max(0, k - 1)], [bx, bz] = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    if (k) run += Math.hypot(x - ax, z - az);
    const off = wobble * Math.sin((run / wave) * Math.PI * 2 + phase), hw = (w / 2) * (0.8 + 0.2 * Math.sin(run / wave * 3.1 + phase * 2));
    pos.push(x + nx * (off - hw), y, z + nz * (off - hw), x + nx * (off + hw), y, z + nz * (off + hw));
    if (k) idx.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Wound either way round, a strip must face up.
  if (geo.attributes.normal.getY(0) < 0) { geo.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]])); geo.computeVertexNormals(); }
  const o = mesh(geo, m);
  o.receiveShadow = true;
  return o;
}

// A braided river in a wide valley floor, as the Indus and the Spiti run: a bed of pale gravel
// `width` across along the points, and over it `n` shallow channels that part and join.
const GRAVEL = mat('#b9b3a6', 0.95);
export function braidedRiver(pts, { width = 70, n = 4, y = 0.12, bed = GRAVEL, water = M.river } = {}) {
  const g = new THREE.Group();
  g.add(ribbon(pts, width, y, bed));
  for (let k = 0; k < n; k++) g.add(ribbon(pts, width * (0.1 + 0.05 * ((k * 7) % 3)), y + 0.06 + k * 0.012, water, { wobble: width * 0.3, wave: width * (1.6 + 0.7 * k), phase: k * 2.3 }));
  return g;
}

// A sandy shore along a straight coast, between the ground a monument stands on and M.sea: the
// strand, which runs out under the water, a wet band where the waves reach, and a water's edge
// that wanders in and out. The edge lies along x at z = z0, the sea on its `side` (-1: towards -z).
// level: the height of the dry sand at its inland end; sea: the water's level. The field is w long
// and reaches `inland` metres up the sand and `out` metres under the sea; lay M.sea over that much.
// shoreZ(x) is where the water's edge runs, for the surf and for standing things by it.
export const shoreZ = (x, z0 = 0) => z0 + 5 * Math.sin(x * 0.021) + 2.5 * Math.sin(x * 0.057 + 1);
export function beach(w, z0, { side = -1, cx = 0, sea = 0.3, level = sea + 0.12, inland = 45, out = 60, n = detail.low ? 60 : 120, ...opts } = {}) {
  const d = inland + out, cz = z0 - side * (inland - out) / 2;
  return heightField(w, d, n, (x, z) => {
    const s = -side * (z - shoreZ(x, z0));
    return s > 0 ? sea + (level - sea) * smooth(0, 6, s) + 0.05 * fbm(x, z, { scale: 0.2, octaves: 2 }) * smooth(4, 12, s) : sea - 1.8 * smooth(0, -22, s);
  }, { cx, cz, ...COUNTRY.shore, wet: [0, -side, side * z0, 14], ...opts });
}
// The points of that water's edge, for surf(): from one end of the shore to the other, the sea on
// their left.
export function shoreEdge(w, z0, { side = -1, cx = 0, step = 5 } = {}) {
  const pts = [];
  for (let x = -w / 2; x <= w / 2 + 0.01; x += step) pts.push([cx + side * -x, shoreZ(cx + side * -x, z0)]);
  return pts;
}
// The surf along a shore: `n` lines of foam, the first where the waves run out on the sand and the
// rest breaking further out, each ragged and broken. edge: the points [x, z] of the water's edge,
// the sea on their left as they are listed (turn the list round for the other side).
const FOAM = surface(mat('#f3f7f6', 0.75, 0, { transparent: true, opacity: 0.8, depthWrite: false }), 'none');
export function surf(edge, { n = 3, sea = 0.3, gap = 12 } = {}) {
  const g = new THREE.Group();
  for (let k = 0; k < n; k++) {
    const out = edge.map(([x, z], i) => {
      const [ax, az] = edge[Math.max(0, i - 1)], [bx, bz] = edge[Math.min(edge.length - 1, i + 1)], l = Math.hypot(bx - ax, bz - az) || 1;
      return [x + (-(bz - az) / l) * (1.5 + k * gap), z + ((bx - ax) / l) * (1.5 + k * gap)];
    });
    g.add(ribbon(out, 2.6 + k * 1.2, sea + 0.07 + k * 0.01, FOAM, { wobble: 1.5 + k * 1.5, wave: 31 + k * 13, phase: k * 1.7 }));
  }
  return g;
}

/* ---------- rivers of the plains, and wet fields ---------- */

// The far bank of a great river: the wide flat of sand and silt it leaves at low water, as the
// Ganga does opposite the ghats of Varanasi. A beach (above) in the river's colours: the water's
// edge along x at z = z0, the river on its `side`, the flat rising to `level` and running `inland`.
export function riverFlat(w, z0, { side = -1, sea = 0.3, level = sea + 1.1, inland = 260, out = 50, ...opts } = {}) {
  return beach(w, z0, { side, sea, level, inland, out, ...COUNTRY.riverbank, ...opts });
}
// Sandbanks in a river, at [x, z, length, width, turn]: low shoals just clear of the water, long
// in the line of the current. sea: the river's level.
let shoalM = null;
export function sandbanks(spots, { sea = 0.3 } = {}) {
  shoalM = shoalM || terrainMaterial(COUNTRY.riverbank);
  return inst(unitHemi(detail.low ? 10 : 18), spots.map(([x, z, len = 80, wd = 22, ry = 0]) => [x, sea - 0.12, z, len, 0.55, wd, ry]), shoalM);
}

// Paddy: a block of wet rice fields w by d, centred, on y. Small fields between low earth bunds,
// no two alike: some just flooded and mirroring the sky, some in young rice, some full green, some
// ripening yellow. cell: about the length of a field.
const BUND = mat('#6d5b40', 0.95), FLOOD = surface(mat('#62725a', 0.18, 0, { envMapIntensity: 1 }), 'none');
const RICE = [mat('#7fa647', 0.9), mat('#5f8a3c', 0.9), mat('#a5a55a', 0.9)];
export function paddy(w, d, { cell = 30, seed = 1, y = 0 } = {}) {
  const g = new THREE.Group(), R = rng(seed), nx = Math.max(1, Math.round(w / cell)), nz = Math.max(1, Math.round(d / (cell * 0.7))), cw = w / nx, cd = d / nz;
  const rice = [[], [], []], bunds = [];
  g.add(box(w, 0.08, d, FLOOD, 0, y, 0));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const k = Math.floor(R() * 4), h = 0.1 + 0.25 * R();
    if (k < 3) rice[k].push([-w / 2 + (i + 0.5) * cw, y + 0.08, -d / 2 + (j + 0.5) * cd, cw - 1.1, h, cd - 1.1]);
  }
  for (let i = 0; i <= nx; i++) bunds.push([-w / 2 + i * cw, y, 0, 0.9, 0.42, d + 0.9]);
  for (let j = 0; j <= nz; j++) bunds.push([0, y, -d / 2 + j * cd, w + 0.9, 0.4, 0.9]);
  rice.forEach((list, k) => { if (list.length) g.add(inst(unitBox(), list, RICE[k])); });
  g.add(inst(unitBox(), bunds, BUND));
  return g;
}
// A canal or backwater channel along the points [x, z]: still water `width` across between two
// low earth banks. Plant its banks with palms from the same points.
export function canal(pts, { width = 12, y = 0.1, water = M.river } = {}) {
  const g = new THREE.Group(), off = (o) => pts.map(([x, z], k) => { const [ax, az] = pts[Math.max(0, k - 1)], [bx, bz] = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(bx - ax, bz - az) || 1; return [x - ((bz - az) / l) * o, z + ((bx - ax) / l) * o]; });
  g.add(ribbon(pts, width, y, water));
  for (const sd of [-1, 1]) g.add(ribbon(off(sd * (width / 2 + 1)), 2.4, y + 0.3, BUND));
  return g;
}
