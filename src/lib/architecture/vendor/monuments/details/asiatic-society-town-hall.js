import * as THREE from 'three';
import { M, mat, box, cyl, at, onFace, tricolour, mown } from '../helpers.js';
import { mergeByMaterial, railing, railingRing } from '../parts/components.js';
import { detail } from '../detail.js';
import { trees, shrubs, lampPosts, benches, fountains, along, around, scatter, cityAround, townHouses, traffic } from '../parts/realism.js';
import { TH, STONE, TRIM } from '../monuments/asiatic-society-town-hall.js';

// The Town Hall, finer detail and the setting. From photographs: iron railings close the end
// porticoes between their columns and antae, iron handrails run down the great flight, lamp
// standards stand on its cheek walls, and a flagstaff rises behind the pediment. The front looks
// west (+z here) across Shahid Bhagat Singh Marg to Horniman Circle (the old Bombay Green, laid
// out as Elphinstone Circle in the 1860s): a round railed garden about 90 m across with a
// fountain at its centre, ringed by a road and by crescents of uniform arcaded blocks.
// Dimensions follow js/monuments/asiatic-society-town-hall.js (TH).
const IRON = mat('#25282a', 0.6, 0.5);
// The circle: its centre, the garden's radius and the outer edge of the ring road.
const CZ = 107, GR = 45, RR = 58;

function architecture(f) {
  const d = new THREE.Group(), { W, D, FZ, B, CH, EN, PW, PD, EW, EP } = TH, hx = W / 2, pz = FZ + PD;
  for (const s of [-1, 1]) {
    d.add(at(railing(EW - 2.8, 1.05, 0.08, IRON, 1.1), s * (hx - EW / 2), B + 0.1, FZ + EP - 0.5));
    d.add(onFace(at(railing(11, 1.05, 0.08, IRON, 1.1), 0, B + 0.1, 0), s * Math.PI / 2, hx + 2.6));
    // Lamp standards on the cheek walls at the head and the foot of the steps.
    for (const [k, z] of [[0, pz + 0.9], [2, pz + 9.9]]) {
      const y = B - k * 1.72 + 0.55, x = s * (PW / 2 + 0.55);
      d.add(cyl(0.07, 0.1, 2.4, IRON, x, y, z, 8), cyl(0.2, 0.26, 0.3, IRON, x, y, z, 8), box(0.34, 0.5, 0.34, mat('#f3e9c4', 0.4, 0, { emissive: '#f0d890', emissiveIntensity: 0.25 }), x, y + 2.4, z), cyl(0, 0.3, 0.22, IRON, x, y + 2.9, z, 4));
    }
    // A handrail down each third of the flight.
    const rail = box(0.06, 0.06, Math.hypot(10.8, B) + 0.3, IRON, 0, 0, 0);
    rail.position.set(s * (PW / 6), B / 2 + 0.95, pz + 5.4);
    rail.rotation.x = Math.atan2(B, 10.8);
    d.add(rail);
    for (let k = 0; k <= 6; k++) d.add(box(0.06, 0.95, 0.06, IRON, s * (PW / 6), B - (k / 6) * B * 0.97, pz + 0.15 + (k / 6) * 10.5));
  }
  f.add(mergeByMaterial(d));
  f.add(at(tricolour(9, 3.2), 0, B + CH + EN + 3.4, FZ + 1));
}

export function addDetails(f, g) {
  architecture(f);
  const { W, D, FZ, PD } = TH, rz = FZ + PD + 20, KERB = mat('#cfc9bb', 0.85), CREAM = ['#e4d9bf', '#dccfb2', '#e9e0cb'];
  g.add(box(420, 0.12, 420, M.path, 0, 0, 70));
  // Shahid Bhagat Singh Marg before the steps, the ring road and the streets leaving the circle.
  g.add(box(420, 0.2, 13, M.asphalt, 0, 0, rz), cyl(RR, RR, 0.2, M.asphalt, 0, 0, CZ, 64), box(12, 0.2, 110, M.asphalt, 0, 0, CZ + RR + 50));
  g.add(box(420, 0.2, 11, M.asphalt, 0, 0, CZ));
  // The garden: lawn inside an iron railing on a stone kerb, cross paths, the fountain.
  g.add(cyl(GR + 0.5, GR + 0.5, 0.4, KERB, 0, 0, CZ, 64), mown(cyl(GR, GR, 0.46, M.grass, 0, 0, CZ, 64)));
  g.add(at(railingRing(GR + 0.2, 1.5, IRON), 0, 0.4, CZ));
  g.add(box(2 * GR - 2, 0.5, 3, M.path, 0, 0, CZ), box(3, 0.5, 2 * GR - 2, M.path, 0, 0, CZ), cyl(9, 9, 0.5, M.path, 0, 0, CZ, 32));
  g.add(cyl(5, 5.2, 0.9, KERB, 0, 0, CZ, 32), cyl(4.6, 4.6, 0.96, M.water, 0, 0, CZ, 32), cyl(0.5, 0.8, 2.2, KERB, 0, 0, CZ, 12), cyl(1.6, 0.4, 0.3, KERB, 0, 2.2, CZ, 16));
  g.add(fountains([[0, CZ], ...around(6, 3, 0, CZ)], { y: 0.96, h: 2.6 }));
  g.add(trees(around(16, GR - 6, 0, CZ, 0.2).filter(([, z]) => z > CZ - 24), { kind: 'banyan', seed: 5, y: 0.4, h: 13 }));
  g.add(trees(scatter(14, [-30, 30, CZ - 30, CZ + 30], { seed: 8, gap: 10, avoid: [[-11, 11, CZ - 11, CZ + 11], [-40, 40, CZ - 3, CZ + 3], [-3, 3, CZ - 40, CZ + 40]] }), { kind: 'mango', seed: 8, y: 0.4 }));
  g.add(trees(around(8, 14, 0, CZ, 0.4), { kind: 'palm', seed: 3, y: 0.4 }));
  g.add(shrubs(around(detail.low ? 20 : 48, GR - 1.6, 0, CZ).map(([x, z]) => [x, z, 1.1]), { seed: 6, y: 0.4, flowers: '#c8386a' }));
  g.add(benches(around(8, 11.5, 0, CZ, 0.4), { y: 0.5 }));
  // The crescents round the circle: uniform four-storey blocks, open towards the Town Hall and at
  // the four streets.
  const ring = [], R = RR + 11;
  for (let a = -Math.PI + 0.86; a < Math.PI - 0.86; a += 14.2 / R) {
    if ([0, Math.PI / 2, -Math.PI / 2].some((c) => Math.abs(a - c) < 0.16)) continue;
    ring.push([Math.sin(a) * R, CZ + Math.cos(a) * R, 13.6, 14, 4, a + Math.PI]);
  }
  g.add(townHouses(ring, { seed: 12, paint: CREAM, tanks: 0.2 }));
  // The Fort's blocks behind and beside the hall, and beyond the crescents.
  g.add(cityAround([-W / 2 - 16, W / 2 + 16, -FZ - 18, rz + 8], { rows: detail.low ? 1 : 2, gap: 5, storeys: [3, 5], width: [11, 18], seed: 27, tanks: 0.4, keep: [[-400, 400, rz - 8, 600]] }));
  g.add(cityAround([-R - 9, R + 9, CZ - R - 9, CZ + R + 9], { rows: 1, gap: 9, storeys: [3, 5], width: [11, 18], seed: 33, tanks: 0.4, every: detail.low ? 2 : 1, keep: [[-400, 400, -100, rz + 10], [-7, 7, 0, 600], [-400, 400, CZ - 7, CZ + 7]] }));
  // The low wall and lawn strips either side of the steps, street lamps, trees and traffic.
  for (const s of [-1, 1]) {
    g.add(mown(box(17, 0.3, 9, M.grass, s * 22, 0, FZ + 8)), at(railing(19, 1.3, 0.08, IRON, 1.6), s * 22.5, 0.3, FZ + 13), box(19, 0.3, 0.4, STONE, s * 22.5, 0, FZ + 13));
  }
  g.add(shrubs([-1, 1].flatMap((s) => along(6, [s * 15, FZ + 11.5], [s * 30, FZ + 11.5])).map(([x, z]) => [x, z, 1]), { seed: 2, y: 0.3 }));
  g.add(trees([-1, 1].flatMap((s) => along(4, [s * (W / 2 + 8), -FZ], [s * (W / 2 + 8), FZ + 6])), { kind: 'neem', seed: 13 }));
  g.add(lampPosts([...along(9, [-150, rz - 7.4], [150, rz - 7.4]).filter(([x]) => Math.abs(x) > 12), ...around(14, RR + 1.2, 0, CZ, 0.22).filter(([, z]) => z > rz + 10)], { h: 5 }));
  g.add(traffic([[rz - 3, 1], [rz + 3, -1]], -205, 205, { taxis: 0.4, buses: 0.04, seed: 5 }));
}
