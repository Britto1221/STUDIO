import * as THREE from 'three';
import { M, mesh, box, cyl, group, petal } from '../helpers.js';
import { addDetails } from '../details/lotus-temple.js';

// A leaf, pointed at both ends, L long (along x) and W wide, as a shape.
function leaf(L, W, n = 24) {
  const sh = new THREE.Shape();
  for (let i = 0; i <= n; i++) { const u = -1 + (2 * i) / n, y = (W / 2) * Math.pow(1 - u * u, 0.75); i ? sh.lineTo(u * L / 2, y) : sh.moveTo(u * L / 2, y); }
  for (let i = n - 1; i > 0; i--) { const u = -1 + (2 * i) / n; sh.lineTo(u * L / 2, -(W / 2) * Math.pow(1 - u * u, 0.75)); }
  sh.closePath();
  return sh;
}
// One of the nine pools that ring the podium like leaves floating round the flower: a marble rim
// round a leaf of water, curving with the podium, between two of the paths.
function leafPool() {
  const g = new THREE.Group(), R = 47;
  const rim = leaf(28, 11);
  rim.holes.push(leaf(25.6, 8.6));
  const bend = (geo) => {
    // Wrap the straight leaf round the podium: x becomes an arc at radius R + y.
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), z = p.getZ(k), r = R + z, a = x / R; p.setXYZ(k, Math.sin(a) * r, p.getY(k), Math.cos(a) * r); }
    geo.computeVertexNormals();
    return geo;
  };
  const ex = (sh, h) => new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2);
  g.add(mesh(bend(ex(rim, 0.7)), M.marble, 0, 0.21, 0), mesh(bend(ex(leaf(25.7, 8.7), 0.65)), M.water, 0, 0.22, 0));
  // A coping round the rim, a little wider than it and lipped over the water.
  const cope = leaf(28.4, 11.4);
  cope.holes.push(leaf(25.3, 8.3));
  g.add(mesh(bend(ex(cope, 0.12)), M.marbleShade, 0, 0.91, 0));
  return g;
}

// The ridge down the middle of a petal (as petal() in helpers.js shapes it): the line where its
// marble panels meet, standing as a slim rib from foot to tip.
function rib(P0, P1, P2, halfW, bulge) {
  const pts = [];
  for (let j = 1; j <= 20; j++) {
    const v = j / 20, a = (1 - v) * (1 - v), b = 2 * (1 - v) * v, c = v * v;
    const r = a * P0[0] + b * P1[0] + c * P2[0], y = a * P0[1] + b * P1[1] + c * P2[1];
    const dr = 2 * (1 - v) * (P1[0] - P0[0]) + 2 * v * (P2[0] - P1[0]), dy = 2 * (1 - v) * (P1[1] - P0[1]) + 2 * v * (P2[1] - P1[1]);
    const len = Math.hypot(dr, dy) || 1, off = bulge * halfW * Math.sin(Math.PI * (0.15 + 0.85 * v));
    pts.push(new THREE.Vector3(0, y - (dr / len) * off, r + (dy / len) * off));
  }
  return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.14, 6, false), M.lotus);
}

export function buildLotusTemple() {
  const g = new THREE.Group(), f = new THREE.Group(), deg = Math.PI / 180;
  g.add(f);
  g.add(cyl(85, 85, 0.2, M.grass, 0, 0, 0, 64));
  f.add(cyl(40, 42, 2, M.plaster, 0, 0.2, 0, 9), cyl(34, 36, 2, M.marble, 0, 2.2, 0, 9));
  const B = 4.2;
  for (let k = 0; k < 9; k++) {
    const t = k * 40 * deg, t2 = t + 20 * deg;
    for (const [P0, P1, P2, w, bulge, a] of [[[11, B], [14.5, B + 20], [1.2, B + 30], 5.6, 0.35, t], [[16, B], [22, B + 15], [13, B + 23.5], 7.6, 0.35, t2], [[22, B], [31, B + 12.5], [36, B + 3.5], 8, -0.3, t]]) {
      f.add(petal(P0, P1, P2, w, bulge).rotateY(a), rib(P0, P1, P2, w, bulge).rotateY(a));
    }
    f.add(leafPool().rotateY(t2));
  }
  for (let k = 0; k < 9; k++) g.add(group(box(5, 0.3, 40, M.path, 0, 0.2, 60)).rotateY(k * 40 * deg));
  addDetails(f, g);
  return { views: VIEWS, group: g, focus: f, view: [0.9, 0.3, 1.25] };
}

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the path', pos: [20, 1.8, 96], target: [0, 16, 0], fov: 46 },
  { id: 'petals', name: 'Petals', box: [-30, 6, -30, 30, 34, 30], az: 20, el: 8, pad: 0.85 },
  { id: 'pools', name: 'Across a pool', pos: [58, 1.2, 44], target: [0, 14, 0], fov: 42 },
  { id: 'plan', name: 'Plan', box: [-42, 0, -41, 42, 34, 42], az: 0, el: 84 },
];
