import * as THREE from 'three';
import { M, mat, V, mesh, box, cyl, lathe, at, inst, unitBox, sheet, planPrism, offsetPlan, strut, tricolour, mown } from '../helpers.js';
import { mergeByMaterial } from '../parts/components.js';
import { pediment } from '../parts/colonial.js';
import { trees, shrubs, boats, ships, asiBoard, lampPosts, scatter, along, townHouses, traffic } from '../parts/realism.js';
import { detail } from '../detail.js';
import { WALL, WALL_DARK, LIME, TRIM, GREY, LEAD, H, THICK, PTS, GATES, SITE, bastionPlan, gatePose, columns } from '../monuments/fort-st-george.js';

const IRON = mat('#2a2b2c', 0.6, 0.5), TIMBER = mat('#5a4330', 0.85), ROAD = mat('#77716a', 0.95), EARTH = mat('#8f9364', 0.95), SAND = mat('#d9c9a0', 0.95);
// Old iron guns on their carriages, at [x, y, z, turn], muzzles along the turn.
const BARREL = new THREE.CylinderGeometry(0.15, 0.24, 2.6, 10).rotateX(Math.PI / 2).translate(0, 0.85, 0.5);
function cannons(list) {
  const g = new THREE.Group();
  g.add(inst(BARREL, list.map(([x, y, z, a]) => [x, y, z, 1, 1, 1, a]), IRON), inst(unitBox(), list.map(([x, y, z, a]) => [x, y, z, 0.9, 0.6, 1.5, a]), TIMBER));
  return g;
}

// Fort St. George, finer detail. From photographs: a rounded cordon runs below the parapet of the
// ramparts, which is cut by wide embrasures; old guns stand on the bastions and in a row before
// the museum; each gate is a tunnel through the rampart behind a plastered classical front; the
// flagstaff is rigged like a ship's mast, with a crosstree and stays; the Cornwallis cupola, a
// round canopy on eight columns, stands on the parade ground near the Secretariat. Dimensions
// follow js/monuments/fort-st-george.js.
function architecture(f) {
  const d = new THREE.Group(), n = PTS.length, notch = [], guns = [], top = (THICK * 0.62) / 2;
  PTS.forEach(([x0, z0], i) => {
    const [x1, z1] = PTS[(i + 1) % n], len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
    const gate = GATES.find((q) => q.i === i), e = 20 / len, parts = gate ? [[e, gate.t - 9 / len], [gate.t + 9 / len, 1 - e]] : [[e, 1 - e]];
    const nx = Math.sin(ry), nz = Math.cos(ry), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, out = nx * mx + nz * (mz + 40) > 0 ? 1 : -1;
    for (const [t0, t1] of parts) {
      const tm = (t0 + t1) / 2, l = len * (t1 - t0), px = x0 + (x1 - x0) * tm, pz = z0 + (z1 - z0) * tm, o = out * (top - 0.6);
      // The cordon on the outer face, and the parapet with its embrasures on the outer edge.
      const c = box(l, 0.4, 0.6, WALL_DARK, px + nx * out * (top + 0.75), H - 1.3, pz + nz * out * (top + 0.75)), p = box(l, 1.2, 1.2, WALL, px + nx * o, H, pz + nz * o);
      c.rotation.y = p.rotation.y = ry;
      d.add(c, p);
      const k = Math.floor(l / 13);
      for (let m = 0; m < k; m++) {
        const t = t0 + ((m + 0.5) / k) * (t1 - t0);
        notch.push([x0 + (x1 - x0) * t + nx * o, H + 0.5, z0 + (z1 - z0) * t + nz * o, 1.5, 0.74, 1.26, ry]);
      }
    }
  });
  d.add(inst(unitBox(), notch, M.recess));
  // The bastions: cordon, a low parapet, and three guns behind each salient.
  for (let i = 0; i < n; i++) {
    const plan = bastionPlan(i), [sx, sz] = plan[2], [vx, vz] = PTS[i], a = Math.atan2(sx - vx, sz - vz);
    d.add(planPrism(offsetPlan(plan, 0.3), H - 0.9, 0.4, WALL_DARK));
    const rim = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
    rim.holes.push(new THREE.Path(offsetPlan(plan, -1.1).map(([x, z]) => new THREE.Vector2(x, -z))));
    d.add(mesh(new THREE.ExtrudeGeometry(rim, { depth: 1.0, bevelEnabled: false }).rotateX(-Math.PI / 2), WALL, 0, H + 0.5, 0));
    for (const k of [-1, 0, 1]) guns.push([sx - Math.sin(a) * (8 + Math.abs(k) * 5) + Math.cos(a) * k * 6, H + 0.5, sz - Math.cos(a) * (8 + Math.abs(k) * 5) - Math.sin(a) * k * 6, a + k * 0.5]);
  }
  // The row of guns before the museum, and two by the Sea Gate.
  for (let k = 0; k < 6; k++) guns.push([SITE.museum[0] - 15 + k * 6, 0, SITE.museum[1] + 15, 0]);
  d.add(cannons(guns));
  // The gates' fronts, outside and in: pilasters and an entablature round the arch, a pediment
  // over it, on a plastered face; iron-studded leaves folded back in the tunnel.
  for (const q of GATES) for (const side of [1, -1]) {
    const gf = new THREE.Group(), { x, z, rot } = gatePose(q), hz = (THICK - 1.5) / 2;
    gf.add(box(11, H + 0.6, 0.2, LIME, 0, 0, 0.1));
    gf.add(box(4.6, 3.6, 0.3, M.recess, 0, 0, 0.1), cyl(2.3, 2.3, 0.3, M.recess, 0, 0, 0, 20).rotateX(Math.PI / 2).translateY(0.1).translateZ(-3.6));
    for (const s of [-1, 1]) gf.add(box(0.9, 5.6, 0.3, TRIM, s * 3.5, 0, 0.35), box(1.2, 0.3, 0.45, TRIM, s * 3.5, 5.3, 0.4));
    gf.add(box(9, 0.5, 0.5, TRIM, 0, 5.6, 0.4), box(9.6, 0.25, 0.75, TRIM, 0, 6.1, 0.45));
    if (side > 0) gf.add(at(pediment(9.6, 1.9, 0.7, LIME, TRIM), 0, 6.35 + 0.35, 0.05));
    gf.position.set(x + Math.sin(rot) * hz * side, 0, z + Math.cos(rot) * hz * side);
    gf.rotation.y = rot + (side > 0 ? 0 : Math.PI);
    d.add(gf);
  }
  // The flagstaff on its battery: a stepped base, the mast (the flag is added below), a
  // crosstree two-thirds of the way up and four stays down to the platform.
  const [fx, fz] = SITE.flag, fy = H + 0.8, mast = new THREE.Group();
  mast.add(box(4, 0.5, 4, GREY, 0, 0, 0), box(2.6, 0.6, 2.6, GREY, 0, 0.5, 0), cyl(0.5, 0.6, 2.4, mat('#f3f1ea', 0.6), 0, 1.1, 0, 12));
  mast.add(box(6, 0.16, 0.16, mat('#f3f1ea', 0.6), 0, 30, 0), box(0.16, 0.16, 3, mat('#f3f1ea', 0.6), 0, 30, 0), cyl(0.5, 0.5, 0.3, mat('#f3f1ea', 0.6), 0, 29.7, 0, 12));
  if (!detail.low) for (const [sx, sz] of [[-1, 0], [1, 0]]) mast.add(strut(V(sx * 3, 30, 0), V(sx * 13, 0, sz), 0.07, IRON), strut(V(sx * 3, 30, 0), V(0, 44, 0), 0.06, IRON));
  d.add(at(mast, fx, fy, fz + 2));
  // The Cornwallis cupola: a round canopy on eight columns, on three steps, with a lead dome.
  const c = new THREE.Group(), cols = [];
  c.add(cyl(5.4, 5.4, 0.3, GREY, 0, 0, 0, 24), cyl(4.8, 4.8, 0.3, GREY, 0, 0.3, 0, 24), cyl(4.2, 4.2, 0.3, GREY, 0, 0.6, 0, 24));
  for (let k = 0; k < 8; k++) cols.push([Math.sin((k + 0.5) * Math.PI / 4) * 3.3, 0.9, Math.cos((k + 0.5) * Math.PI / 4) * 3.3, 0.33, 5.2]);
  c.add(columns(cols, LIME, TRIM), cyl(3.9, 3.9, 0.9, LIME, 0, 6.1, 0, 24), cyl(4.3, 4.3, 0.3, TRIM, 0, 7.0, 0, 24));
  c.add(at(lathe([[3.7, 0], [3.5, 1.0], [2.8, 2.0], [1.6, 2.7], [0, 3.0]], LEAD, 24), 0, 7.3, 0), cyl(0.9, 1.1, 1.6, GREY, 0, 0.9, 0, 12));
  d.add(at(c, SITE.cupola[0], 0, SITE.cupola[1]));
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(46, 11), fx, fy + 1.1, fz + 2));
}

// The setting: the wet ditch round the three landward sides with its ravelins and causeways; the
// parade ground and tree-shaded streets within; Rajaji Salai along the sea front, and beyond it
// the sand, the harbour's ships and the Bay of Bengal; the Cooum to the south, George Town to
// the north and the Island Grounds' trees to the west.
export function addDetails(f, g) {
  architecture(f);
  const n = PTS.length, clamp = (pts) => pts.map(([x, z], i) => (i === 0 || i === n - 1 ? [x, 150] : [x, z]));
  const inner = clamp(offsetPlan(PTS, 42)), outer = clamp(offsetPlan(PTS, 90));
  g.add(sheet(1500, 1000, M.grass, 0, -0.3, -330));
  // The ditch, a C of water round the west; the glacis ground inside it; the ravelins.
  const ditch = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([...outer, ...inner.slice().reverse()].map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2), M.water);
  ditch.position.y = -0.12;
  g.add(ditch, planPrism(inner, -0.3, 0.2, mat('#7f8a55', 0.95)), planPrism(offsetPlan(PTS, -4), -0.25, 0.25, EARTH));
  const works = new THREE.Group();
  PTS.forEach(([x0, z0], i) => {
    if (i === n - 1) return;
    const [x1, z1] = PTS[i + 1], len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    let nx = -uz, nz = ux;
    if (nx * mx + nz * (mz + 40) < 0) { nx = -nx; nz = -nz; }
    const P = (o, l) => [mx + nx * o + ux * l, mz + nz * o + uz * l];
    if (GATES.some((q) => q.i === i)) {
      // A causeway across the ditch to the gate.
      const c = box(9, 0.5, 96, ROAD, mx + nx * 50, -0.3, mz + nz * 50);
      c.rotation.y = Math.atan2(nx, nz);
      works.add(c);
    } else works.add(planPrism([P(50, -30), P(86, 0), P(50, 30)], -0.2, 3.6, WALL_DARK), planPrism([P(52, -25), P(82, 0), P(52, 25)], 3.4, 0.2, mat('#7f8a55', 0.95)));
  });
  g.add(works);
  // Within: the parade ground behind the Secretariat, the streets, lawns before the buildings.
  const st = new THREE.Group();
  st.add(box(130, 0.08, 52, SAND, 0, 0, -20), box(9, 0.07, 322, ROAD, 78, 0, -45), box(9, 0.07, 322, ROAD, -78, 0, -45), box(470, 0.07, 9, ROAD, 0, 0, 98), box(10, 0.07, 30, ROAD, 0, 0, 108));
  st.add(box(480, 0.07, 8, ROAD, 0, 0, -92), box(8, 0.07, 90, ROAD, -220, 0, 40), box(8, 0.07, 90, ROAD, 220, 0, 40));
  g.add(mergeByMaterial(st));
  g.add(mown(box(140, 0.1, 34, M.grass, 0, 0, 70)), mown(box(40, 0.1, 50, M.grass, SITE.church[0], 0, SITE.church[1])), mown(box(52, 0.1, 30, M.grass, SITE.museum[0], 0, SITE.museum[1] + 10)));
  const keep = [[-78, 78, 8, 100], [-66, 66, -78, 8], [-140, -116, 16, 62], [94, 142, 38, 68], [-172, -128, -50, -18], [60, 190, -90, -20], [-124, -60, -132, -92], [50, 106, -146, -112], [-206, -186, 40, 80], [186, 206, 54, 98], [190, 210, -26, 10], [48, 80, 70, 102], [-83, -73, -210, 120], [73, 83, -210, 120], [-240, 240, 93, 125], [-240, 240, -97, -87]];
  const inside = (pts) => pts.filter(([x, z]) => Math.abs(x) < 236 - Math.max(0, -z - 40) * 1.0 && z > -196 && z < 100 && !keep.some(([a, b, c, e]) => x > a - 2 && x < b + 2 && z > c - 2 && z < e + 2));
  g.add(trees(inside(scatter(detail.low ? 34 : 70, [-240, 240, -200, 100], { seed: 4, gap: 13 })), { kind: 'neem', seed: 4 }));
  g.add(trees(inside(scatter(detail.low ? 10 : 22, [-240, 240, -200, 100], { seed: 6, gap: 24 })), { kind: 'banyan', seed: 6 }));
  g.add(trees(inside(scatter(detail.low ? 14 : 30, [-240, 240, -200, 100], { seed: 8, gap: 15 })), { kind: 'palm', seed: 8 }));
  g.add(shrubs(along(detail.low ? 12 : 26, [-62, 56], [62, 56]).filter(([x]) => Math.abs(x) > 22).map(([x, z]) => [x, z, 1.2]), { flowers: '#d8442f', seed: 5 }));
  g.add(asiBoard('Fort St. George', -16, 150, 0));
  // Outside: the esplanade's trees, George Town to the north, the Cooum to the south.
  g.add(trees(scatter(detail.low ? 50 : 110, [-560, 560, -400, -290], { seed: 11, gap: 16 }), { kind: 'neem', seed: 11 }));
  g.add(trees(scatter(detail.low ? 20 : 44, [-360, 360, -300, 60], { seed: 13, gap: 16, avoid: [[-340, 340, -296, 200]] }), { kind: 'palm', seed: 13 }));
  g.add(sheet(90, 1010, M.river, -430, -0.22, -325));
  const town = [], R = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(11);
  for (let x = 400; x < 660; x += 22) for (let z = -430; z < 130; z += 24) if (R() < (detail.low ? 0.35 : 0.75)) town.push([x + R() * 4, z + R() * 4, 9 + R() * 4, 11 + R() * 4, 2 + Math.floor(R() * 3), R() < 0.5 ? 0 : Math.PI / 2]);
  // Park Town and the railway quarter beyond the esplanade to the west.
  for (let x = -330; x < 400; x += 26) for (let z = -600; z < -400; z += 26) if (R() < (detail.low ? 0.3 : 0.6)) town.push([x + R() * 6, z + R() * 6, 10 + R() * 5, 12 + R() * 5, 2 + Math.floor(R() * 4), R() < 0.5 ? 0 : Math.PI / 2]);
  g.add(townHouses(town, { seed: 9, fine: false }));
  g.add(trees(scatter(detail.low ? 14 : 30, [-700, -480, -600, 120], { seed: 15, gap: 20 }), { kind: 'banyan', seed: 15 }));
  // The sea front: the beach road, the sand, and the bay with the harbour's ships and boats.
  g.add(box(1500, 0.3, 34, EARTH, 0, -0.3, 153), box(1500, 0.12, 22, M.asphalt, 0, 0, 181), box(1500, 0.14, 0.5, mat('#e8e6df', 0.8), 0, 0, 181), box(1500, 0.3, 50, SAND, 0, -0.3, 217));
  g.add(traffic([[176, 1], [186, -1]], -700, 700, { y: 0.12, gap: 34, seed: 4, buses: 0.2, trucks: 0.15 }));
  g.add(lampPosts(along(18, [-520, 168], [520, 168]), { h: 6 }), trees(along(detail.low ? 14 : 28, [-560, 196], [560, 196]).filter(([x]) => Math.abs(x) > 60), { kind: 'palm', seed: 21 }));
  g.add(sheet(1500, 700, M.sea, 0, -0.4, 590));
  g.add(ships([[330, 470, 1.5], [620, 700, 1.2], [-380, 640, -1.6]], { y: -0.4 }), boats([[-120, 300, 0.4], [-60, 340, 1.2], [90, 310, -0.3], [180, 380, 2.1], [-240, 330, 0.9], [20, 420, 1.6]], { y: -0.4, size: 2.2 }));
}
