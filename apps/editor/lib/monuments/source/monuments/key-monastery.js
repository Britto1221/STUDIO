import * as THREE from 'three';
import { M, mat, mesh, box, at, rng, hipRoof, TIBETAN, inst, unitBox } from '../helpers.js';
import { tibetanDoor } from '../parts/doorways.js';
import { heightField, fbm, smooth, braidedRiver } from '../parts/terrain.js';
import { detail } from '../detail.js';
import { quarters, hall, ganjira, roofCorners } from '../parts/tibetan.js';
import { addDetails } from '../details/key-monastery.js';


const VALLEY = mat('#ffffff', 0.95, 0, { flatShading: true, vertexColors: true });
// The valley's walls as one heightfield 2400 m square: flat (and hidden under the ground) within
// about 330 m of the valley's axis, which runs north–south along x = -80, then rising steeply to
// ridges 300-450 m high, with gullies down the slopes; rock in bands of brown and grey, snow above
// 285 m.
function valleyGeo() {
  const geo = new THREE.PlaneGeometry(2400, 2400, 220, 220).rotateX(-Math.PI / 2), p = geo.attributes.position, col = [];
  const c = new THREE.Color(), bands = ['#8c7a66', '#9a8670', '#7f7366', '#a28f78', '#857262'].map((h) => new THREE.Color(h)), snow = new THREE.Color('#f2f4f6');
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k), d = Math.max(Math.abs(x + 80), Math.abs(z) * 0.7 - 260);
    const t = Math.min(1, Math.max(0, (d - 330) / 320)), ramp = t * t * (3 - 2 * t);
    const ridge = 300 + 110 * Math.sin(z * 0.006 + x * 0.002) + 45 * Math.sin(z * 0.019 + 1.3) + 25 * Math.sin(x * 0.03 + z * 0.011);
    const gully = 1 - 0.22 * Math.pow(Math.abs(Math.sin((z + x * 0.3) * 0.045)), 6);
    const y = ramp * ridge * gully - 3;
    p.setY(k, y);
    if (y > 285 + 20 * Math.sin(x * 0.05)) c.copy(snow);
    else c.copy(bands[Math.floor((y + 40) / 26) % bands.length]);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// The hill's height and radius at its foot.
export const HILL_H = 60, HILL_R = 56;

// A cluster of whitewashed buildings stacked round a conical hill in the Spiti valley.
export function buildKeyMonastery() {
  const g = new THREE.Group(), f = new THREE.Group(), R = rng(67);
  g.add(f);
  // The Spiti valley: a broad floor of gravel with the river braided across it, between bare
  // mountain walls that rise steeply in bands of rock, scored by gullies and scree fans, to snow.
  g.add(box(760, 0.2, 1800, mat('#a89377', 0.95), -80, 0, 0), braidedRiver(Array.from({ length: 73 }, (_, k) => [-150 + 16 * Math.sin(k * 0.21), -900 + k * 25]), { width: 130, n: 5, y: 0.24 }));
  g.add(mesh(valleyGeo(), VALLEY));
  // A steep conical hill of scree, and the monastery heaped up over its upper half: blocks of every
  // size crowded at irregular levels, thickest on the south face (+z) above the road, thinning
  // round the back, each standing on the slope at its outer, lowest edge and tall enough to reach
  // the slope at its inner edge.
  const H = HILL_H, RH = HILL_R;
  // The hill as terrain: the even cone the blocks are fitted to, with ribs of rock and gullies of
  // scree running down it (relief that only raises the slope, by up to 1.6 m), its foot sinking
  // under the valley floor.
  f.add(heightField(150, 150, detail.low ? 90 : 140, (x, z) => {
    const r = Math.hypot(x, z), y = Math.max(0, H * (1 - r / RH)), a = Math.atan2(z, x);
    return y + smooth(0.5, 5, y) * (1 - smooth(H - 3, H, y)) * 0.8 * (1 + Math.sin(a * 9 + fbm(x, z, { scale: 0.05, octaves: 2 }) * 3)) - 0.4 * (1 - smooth(0, 3, y));
  }, { rock: ['#8f7f6c', '#9d8b78', '#857565'], cover: '#a8977f', steep: 0.75, band: 6 }));
  const slopeY = (r) => H * (1 - r / RH), blocks = [];
  for (let k = 0; k < 150; k++) {
    const a = R() * Math.PI * 2, south = 0.5 + 0.5 * Math.sin(a);
    if (R() > 0.35 + 0.65 * south) continue;
    const y0 = H * (0.42 + R() * 0.5), d = 4 + R() * 4, w = 4 + R() * 6 + (R() < 0.15 ? 8 : 0);
    const r = RH * (1 - y0 / H) + d / 2;
    if (r < 6 || (Math.abs(a - Math.PI / 2) < 0.18 && y0 > H * 0.7)) continue; // the summit hall, and the way up to its door
    const base = slopeY(r + d / 2) - 0.4, h = 3.5 + R() * 4 + (slopeY(r - d / 2) - base);
    blocks.push([Math.cos(a) * r, base, Math.sin(a) * r, w, h, d, -a + Math.PI / 2 + (R() - 0.5) * 0.4]);
  }
  f.add(inst(unitBox(), blocks, TIBETAN.white), inst(unitBox(), blocks.map(([x, y, z, w, h, d, ry]) => [x, y + h, z, w + 0.3, 0.6, d + 0.3, ry]), TIBETAN.maroon));
  // Windows, doors, beam ends and roofs for the houses (js/parts/tibetan.js).
  f.add(quarters(blocks, { cap: 0.6 }));
  f.add(at(tibetanDoor(1.4, 2.4), 0, H - 4, 5));
  // The top hall, its windows and awnings, under a gilded roof with a finial and corner bells
  // (js/parts/tibetan.js).
  f.add(at(hall(10, 6.7, 10, { floors: 1, cap: 0.7, y0: 2.4, door: 0, doorW: 1.4 }), 0, H - 4, 0), at(hipRoof(11, 11, 3, M.gild), 0, H + 2.7, 0));
  f.add(at(ganjira(2.4), 0, H + 5.55, 0), at(roofCorners(11, 11), 0, H + 2.7, 0));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.6, 0.32, 1.25] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the valley road', pos: [60, 6, 160], target: [0, 36, 0], fov: 48 },
  { id: 'gompa', name: 'Stacked houses', box: [-36, 18, -42, 36, 66, 42], az: 25, el: 6 },
  { id: 'top', name: 'Assembly hall at the top', box: [-10, 50, -10, 10, 66, 10], az: 30, el: 12, pad: 2 },
  { id: 'above', name: 'Hill and river', box: [-75, 0, -75, 75, 66, 75], az: 40, el: 28, pad: 0.8 },
];
