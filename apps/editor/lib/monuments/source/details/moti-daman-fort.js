import * as THREE from 'three';
import { M, mat, mesh, box, cyl, at, onFace, hemi, inst, unitBox, sheet, planPrism, offsetPlan, archWall, photo, surface } from '../helpers.js';
import { mergeByMaterial, keystone, archRing, archSlab } from '../parts/components.js';
import { pediment, column, oculus } from '../parts/colonial.js';
import { trees, boats, asiBoard, scatter, townHouses, lampPosts } from '../parts/realism.js';
import { detail } from '../detail.js';
import { STONE, STONE_DARK, LIME, H, PTS, GATES, bastionPlan, gatePose, LIGHT } from '../monuments/moti-daman-fort.js';
import { part } from '../anatomy.js';

const ROAD = mat('#6a645a', 0.95), DOOR = mat('#4a3424', 0.8), DOOR_PALE = photo(mat('#b3a678', 0.85), 'timber');
const ASHLAR = photo(mat('#8d887c', 0.9), 'blocks'), PLASTER = surface(mat('#9c978a', 0.95), 'carved'), TABLET = surface(mat('#b9b3a4', 0.9), 'carved'), INK = mat('#4f4a42', 0.9), BRONZE = mat('#5a4a32', 0.5, 0.6), FAN = mat('#6b2f25', 0.8);

// Moti Daman Fort, finer detail. From photographs: the curtain has a rounded cordon a little below
// its parapet and wide embrasures cut through the parapet for guns; a domed sentry box (guarita)
// of weathered plaster hangs over the point of each bastion; both gates carry the arms and
// inscription tablets over a dressed stone arch; stairs climb the inner face to the wall-walk;
// Bom Jesus has a carved stone portal in a plain gabled front. Dimensions follow
// js/monuments/moti-daman-fort.js.
function architecture(f, { cw, ch }) {
  const d = new THREE.Group(), n = PTS.length, notch = [];
  PTS.forEach(([x0, z0], i) => {
    const [x1, z1] = PTS[(i + 1) % n], len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(-(z1 - z0), x1 - x0);
    const gate = GATES.find((q) => q.i === i), parts = gate ? [[12 / len, gate.t - 8 / len], [gate.t + 8 / len, 1 - 12 / len]] : [[12 / len, 1 - 12 / len]];
    for (const [t0, t1] of parts) {
      const tm = (t0 + t1) / 2, l = len * (t1 - t0);
      // The cordon, proud of both faces, and the parapet with its embrasures.
      const c = box(l, 0.5, 6.7, STONE_DARK, x0 + (x1 - x0) * tm, H - 1.6, z0 + (z1 - z0) * tm);
      c.rotation.y = ry;
      d.add(c);
      const p = box(l, 1.4, 1.2, STONE, 0, 0, 0);
      p.position.set(x0 + (x1 - x0) * tm, H, z0 + (z1 - z0) * tm);
      // The parapet stands on the outer edge of the wall.
      const nx = Math.sin(ry), nz = Math.cos(ry), out = nx * p.position.x + nz * p.position.z > 0 ? 1 : -1;
      p.position.x += nx * out * 2.4; p.position.z += nz * out * 2.4;
      p.rotation.y = ry;
      d.add(p);
      const k = Math.floor(l / 14);
      for (let m = 0; m < k; m++) {
        const t = t0 + ((m + 0.5) / k) * (t1 - t0);
        notch.push([x0 + (x1 - x0) * t + nx * out * 2.4, H + 0.55, z0 + (z1 - z0) * t + nz * out * 2.4, 1.6, 0.9, 1.26, ry]);
      }
    }
  });
  d.add(inst(unitBox(), notch, M.recess));
  // The bastions' cordon and parapet, and their sentry boxes.
  for (let i = 0; i < n; i++) {
    const plan = bastionPlan(i);
    d.add(planPrism(offsetPlan(plan, 0.35), H - 1.4, 0.5, STONE_DARK));
    const [sx, sz] = plan[2], [vx, vz] = PTS[i], a = Math.atan2(sx - vx, sz - vz), px = sx - Math.sin(a) * 1.1, pz = sz - Math.cos(a) * 1.1;
    d.add(cyl(1.3, 0.3, 1.6, STONE_DARK, px, H - 1.0, pz, 12), cyl(1.3, 1.3, 2.6, PLASTER, px, H + 0.6, pz, 12), cyl(1.5, 1.5, 0.25, STONE_DARK, px, H + 3.2, pz, 12));
    d.add(at(hemi(1.35, PLASTER, 12), px, H + 3.45, pz), cyl(0.06, 0.12, 0.7, STONE_DARK, px, H + 4.7, pz, 6));
    d.add(at(onFace(box(0.3, 0.9, 0.06, M.recess, 0, H + 1.4, 0), a, 1.31), px, 0, pz));
  }
  // The gates' fronts, alike at both: the arch framed in dressed stone between pilasters under an
  // entablature; above it a plastered face with the crowned arms of Portugal between supporters
  // over an inscription tablet, a smaller tablet either side and round holes for the drawbridge
  // chains; a parapet block, and in its middle a domed aedicule with a shell niche.
  for (const q of GATES) {
    const gf = new THREE.Group(), { x, z, rot } = gatePose(q), T = H + 1.6;
    gf.add(at(archWall(8.6, 7.3, 0.5, 4.4, 6, false, ASHLAR), 0, 0, 0.2), at(archRing(4.4, 6, false, 0.55, 0.16, ASHLAR, false), 0, 0, 0.45), at(keystone(0.6, 0.9, 0.3, ASHLAR), 0, 5.75, 0.45));
    for (const sx of [-1, 1]) gf.add(box(1.1, 7.3, 0.3, ASHLAR, sx * 3.75, 0, 0.5), box(1.5, 0.35, 0.6, ASHLAR, sx * 3.75, 3.6, 0.45));
    gf.add(box(9.4, 0.3, 0.8, ASHLAR, 0, 7.3, 0.4), box(9.8, 0.3, 1.0, ASHLAR, 0, 7.6, 0.45));
    gf.add(box(8.2, T - 7.9, 0.16, PLASTER, 0, 7.9, 0.08));
    // The arms: a shield under a crown between two rampant beasts, and the tablet of 1581 below.
    gf.add(box(3.0, 2.0, 0.1, TABLET, 0, 9.4, 0.2), box(3.0, 1.4, 0.1, TABLET, 0, 7.95, 0.2), box(0.9, 1.15, 0.12, PLASTER, 0, 9.6, 0.3), cyl(0.45, 0.45, 0.12, PLASTER, 0, 9.54, 0.3, 12).rotateX(Math.PI / 2), box(0.7, 0.3, 0.12, PLASTER, 0, 10.85, 0.3));
    for (const sx of [-1, 1]) gf.add(box(0.5, 1.5, 0.1, PLASTER, sx * 0.98, 9.6, 0.3), box(0.9, 1.2, 0.1, TABLET, sx * 3.1, 8.5, 0.2), at(mesh(new THREE.CircleGeometry(0.2, 10), M.recess), sx * 2.7, 10.6, 0.17), at(mesh(new THREE.CircleGeometry(0.24, 10), M.recess), sx * 2.5, T + 0.75, 0.47));
    for (let r = 0; r < 5; r++) gf.add(box(2.5 - (r === 4 ? 0.8 : 0), 0.07, 0.02, INK, 0, 8.12 + r * 0.24, 0.26));
    for (const sx of [-1, 1]) for (let r = 0; r < 4; r++) gf.add(box(0.6, 0.06, 0.02, INK, sx * 3.1, 8.7 + r * 0.22, 0.26));
    gf.add(box(8.4, 1.3, 1.1, STONE, 0, T, -0.1), box(2.4, 2.2, 1.2, PLASTER, 0, T, 0), box(2.7, 0.2, 1.4, PLASTER, 0, T + 2.2, 0), box(0.7, 1.2, 0.06, M.recess, 0, T + 0.6, 0.61));
    const cap = at(hemi(1.2, PLASTER, 14), 0, T + 2.4, 0);
    cap.scale.y = 0.75;
    gf.add(cap, at(mesh(new THREE.SphereGeometry(0.32, 8, 6), PLASTER), 0, T + 3.4, 0));
    for (const sx of [-1, 1]) gf.add(box(0.3, 2.2, 0.1, PLASTER, sx * 0.95, T, 0.62));
    gf.position.set(x + Math.sin(rot) * 3.5, 0, z + Math.cos(rot) * 3.5);
    gf.rotation.y = rot;
    d.add(gf);
    // The gate's inner face: the plain arch ring, and the heavy plank doors folded back in the
    // passage (one is cut with the date it was hung).
    const gi = new THREE.Group();
    gi.add(at(archRing(4.4, 6, false, 0.5, 0.14, ASHLAR, true), 0, 0, 0));
    gi.position.set(x - Math.sin(rot) * 3.5, 0, z - Math.cos(rot) * 3.5);
    gi.rotation.y = rot + Math.PI;
    d.add(gi);
    for (const sx of [-1, 1]) { const leaf = box(0.14, 5.2, 2.3, DOOR_PALE, sx * 2.1, 0, 1.6); const lg = new THREE.Group(); lg.add(leaf); lg.position.set(x, 0, z); lg.rotation.y = rot; d.add(lg); }
  }
  // Stairs to the wall-walk against the inner face of the curtain, a long straight flight at five
  // points round the town.
  const steps = [];
  for (const i of [0, 3, 5, 8, 9]) {
    const [x0, z0] = PTS[i], [x1, z1] = PTS[(i + 1) % n], len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, ry = Math.atan2(-uz, ux);
    let nx = -uz, nz = ux;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    if (nx * mx + nz * mz > 0) { nx = -nx; nz = -nz; }
    for (let k = 0; k < 20; k++) steps.push([mx + ux * (k - 9.5) * 0.8 + nx * 4.4, 0, mz + uz * (k - 9.5) * 0.8 + nz * 4.4, 0.8, (k + 1) * (H / 20), 2.8, ry]);
  }
  d.add(inst(unitBox(), steps, STONE));
  // Bom Jesus's front (at -40, 30): the carved stone portal, paired columns on pedestals either
  // side of the arched door with its fan, an entablature with ball finials, and over it a window
  // between scrolls under a little pediment; a round window high in the gable and a cross on its
  // point.
  const fr = new THREE.Group(), fz = 1.6;
  fr.add(box(7.6, 7.2, 0.2, ASHLAR, 0, 0, fz + 0.1), at(archSlab(2.7, 5.4, false, DOOR, 0.1), 0, 0, fz + 0.2), at(archRing(2.7, 5.4, false, 0.35, 0.2, ASHLAR, true), 0, 0, fz + 0.2));
  fr.add(at(mesh(new THREE.CircleGeometry(1.33, 14, 0, Math.PI), FAN), 0, 4.05, fz + 0.31));
  for (let k = 1; k < 8; k++) fr.add(at(box(0.05, 1.25, 0.04, DOOR, 0, 0, 0), 0, 4.05, fz + 0.32).rotateZ((k / 8 - 0.5) * Math.PI));
  for (const sx of [-1, 1]) {
    fr.add(box(2.0, 2.2, 1.0, ASHLAR, sx * 2.75, 0, fz + 0.5), box(2.2, 0.25, 1.2, ASHLAR, sx * 2.75, 2.2, fz + 0.6));
    for (const dx of [2.35, 3.15]) fr.add(at(column(0.24, 4.2, ASHLAR), sx * dx, 2.45, fz + 0.65));
    fr.add(box(0.7, 0.9, 0.7, ASHLAR, sx * 3.3, 7.5, fz + 0.6), at(mesh(new THREE.SphereGeometry(0.36, 10, 8), ASHLAR), sx * 3.3, 8.75, fz + 0.6));
    const sc = new THREE.Shape();
    sc.moveTo(sx * 1.05, 7.5); sc.lineTo(sx * 2.9, 7.5); sc.quadraticCurveTo(sx * 1.4, 8.1, sx * 1.05, 10.4); sc.closePath();
    fr.add(mesh(new THREE.ExtrudeGeometry(sc, { depth: 0.3, bevelEnabled: false }), ASHLAR, 0, 0, fz + 0.05));
    fr.add(box(0.35, 3.0, 0.4, ASHLAR, sx * 0.95, 7.5, fz + 0.2), at(mesh(new THREE.SphereGeometry(0.16, 8, 6), ASHLAR), sx * 1.0, 10.9, fz + 0.35));
  }
  fr.add(box(7.8, 0.35, 1.3, ASHLAR, 0, 6.65, fz + 0.65), box(8.1, 0.5, 1.5, ASHLAR, 0, 7.0, fz + 0.75));
  fr.add(box(1.55, 2.6, 0.08, mat('#3a2a2a', 0.4), 0, 7.7, fz + 0.1), at(pediment(2.5, 0.8, 0.5, ASHLAR), 0, 10.5, fz), box(0.14, 0.7, 0.14, ASHLAR, 0, 11.3, fz + 0.3), box(0.45, 0.12, 0.14, ASHLAR, 0, 11.65, fz + 0.3));
  fr.add(at(oculus(1.0, { m: LIME, trim: LIME }), 0, 16.2, fz));
  fr.add(box(0.28, 1.6, 0.28, STONE_DARK, 0, 22.4, 1), box(1.0, 0.26, 0.28, STONE_DARK, 0, 23.3, 1));
  // The three bells in their arches.
  for (let k = 0; k < 3; k++) fr.add(cyl(0.22, 0.42, 0.7, BRONZE, -14.4 + k * 2.3, ch + 0.5 + 1.2 + k * 0.7, -2, 10));
  d.add(at(fr, -40, 0, 30));
  f.add(mergeByMaterial(d));
}

// The ground inside the walls: streets of tiled houses round Bom Jesus and the square, gardens,
// palms and old trees; outside, the moat, the Damanganga with its fishing boats, Nani Daman across
// it, and the Arabian Sea to the west.
export function addDetails(f, g, dims) {
  architecture(f, dims);
  const out = offsetPlan(PTS, 26), moatOut = offsetPlan(PTS, 42);
  // The ground round the fort, and the moat's water between the walls and its counterscarp.
  g.add(sheet(1500, 1160, M.grass, 50, -0.2, 430), sheet(1500, 500, M.grass, 50, -0.2, -760));
  const ring = new THREE.Shape(moatOut.map(([x, z]) => new THREE.Vector2(x, -z)));
  ring.holes.push(new THREE.Path(out.map(([x, z]) => new THREE.Vector2(x, -z))));
  const moat = new THREE.Mesh(new THREE.ShapeGeometry(ring).rotateX(-Math.PI / 2), M.water);
  moat.position.y = -0.05;
  g.add(part('moat', moat));
  // The town's ground inside the walls, raised a little, and its streets.
  g.add(planPrism(out, -0.2, 0.2, mat('#8b8a5f', 0.95)));
  const st = new THREE.Group();
  st.add(box(8, 0.06, 220, ROAD, -10, 0, 0), box(260, 0.06, 7, ROAD, 0, 0, 70), box(240, 0.06, 7, ROAD, 0, 0, -20), box(7, 0.06, 200, ROAD, 75, 0, -5), box(7, 0.06, 180, ROAD, -75, 0, 10));
  st.add(box(16, 0.4, 44, STONE_DARK, -10, -0.3, 136), box(14, 0.4, 36, STONE_DARK, 25, -0.3, -140));
  g.add(mergeByMaterial(st));
  // Houses on the blocks between the streets, 1–2 storeys under red tiles.
  const keep = [[-62, -14, -18, 40], [-122, -70, -76, -30], [20, 110, 24, 56], [82, 108, -28, 30], [24, 56, -78, -46], [LIGHT[0] - 9, LIGHT[0] + 9, LIGHT[1] - 9, LIGHT[1] + 9], [-14, -6, -120, 120], [-140, 150, 66, 74], [-140, 150, -24, -16], [71, 79, -110, 100], [-79, -71, -90, 100]];
  const R = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
  const spots = [];
  for (let x = -128; x < 140; x += 12) for (let z = -96; z < 96; z += 15) {
    const w = 8 + R() * 3, dd = 9 + R() * 3, X = x + R() * 3, Z = z + R() * 3;
    const inside = PTS.length && Math.hypot(X / 135, Z / 98) < 1;
    if (!inside || keep.some(([a, b, c, e]) => X + w / 2 > a && X - w / 2 < b && Z + dd / 2 > c && Z - dd / 2 < e)) continue;
    if (detail.low && R() < 0.4) continue;
    spots.push([X, Z, w, dd, 1 + Math.floor(R() * 2), [0, Math.PI / 2, Math.PI, -Math.PI / 2][Math.floor(R() * 4)]]);
  }
  g.add(townHouses(spots, { seed: 5, roof: 'pitched', roofs: ['#a0503a', '#9a4632', '#b25a3c'], paint: ['#f1ede4', '#e7c16d', '#d9a26a', '#c9dbe0', '#e8d6b0'], tanks: 0, fine: !detail.low }));
  // Trees: palms along the streets and in the gardens, banyans and mangoes.
  const free = (pts) => pts.filter(([x, z]) => Math.hypot(x / 140, z / 102) < 1 && !keep.slice(0, 6).some(([a, b, c, e]) => x > a - 3 && x < b + 3 && z > c - 3 && z < e + 3));
  g.add(trees(free(scatter(detail.low ? 30 : 60, [-140, 150, -110, 110], { seed: 4, gap: 10 })), { kind: 'palm', seed: 4 }));
  g.add(trees(free(scatter(detail.low ? 8 : 16, [-140, 150, -110, 110], { seed: 6, gap: 22 })), { kind: 'banyan', seed: 6 }));
  g.add(trees(free(scatter(detail.low ? 8 : 16, [-140, 150, -110, 110], { seed: 8, gap: 18 })), { kind: 'mango', seed: 8 }));
  g.add(trees(scatter(detail.low ? 40 : 90, [-400, 500, 160, 520], { seed: 11, gap: 18 }), { kind: 'palm', seed: 11 }));
  g.add(lampPosts([[-18, 62], [-2, 62], [-18, 120], [-2, 120]]));
  g.add(asiBoard('Fort of Moti Daman', 12, 160, 0.2));
  // The Damanganga to the north, its mouth to the west in the Arabian Sea, with fishing boats.
  g.add(sheet(1600, 360, M.river, 0, -0.35, -330), sheet(760, 2400, M.sea, -1080, -0.36, 0));
  g.add(boats([[-60, -200, 0.4], [-20, -240, 1.2], [40, -210, -0.3], [120, -260, 2.1], [-140, -230, 0.9], [200, -220, 1.6], [10, -290, 0.2]], { y: -0.35, size: 2.4, canopy: true }));
  // Nani Daman on the far bank.
  const far = [];
  for (let x = -480; x < 560; x += 16) for (let z = -540; z > -800; z -= 18) if (R() < (detail.low ? 0.35 : 0.75)) far.push([x + R() * 4, z - R() * 4, 9 + R() * 4, 10 + R() * 3, 1 + Math.floor(R() * 3), R() < 0.5 ? 0 : Math.PI]);
  g.add(townHouses(far, { seed: 9, roof: 'pitched', roofs: ['#a0503a', '#9a4632', '#7a7f84'], tanks: 0.3, fine: false }));
  g.add(trees(scatter(detail.low ? 20 : 50, [-480, 560, -800, -530], { seed: 13, gap: 20 }), { kind: 'palm', seed: 13 }));
}
