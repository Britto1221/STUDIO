import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mat, flat, mesh, box, cyl, at, kalash, bell, shikhara, pidaRoof, flag, kalingaProfile } from '../helpers.js';
import { trabeateGate, wallWithGaps } from '../parts/temples.js';
import { templeDoorway, grandStair } from '../parts/doorways.js';
import { mergeByMaterial } from '../parts/components.js';
import { addDetails } from '../details/jagannath-puri-temple.js';

export function buildJagannath() {
  const m = M.puri, d = M.puriShade, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  // The inner enclosure (Kurma Bedha) is a terrace 4.5 m high, faced in stone, its wall standing
  // on it; the front of the wall is open where the Baisi Pahacha arrives.
  const B = 4.5, SW = 12;
  const ASHTADHATU = mat('#9c7b52', 0.45, 0.75);
  g.add(part('jagati', box(92, B, 120, d, 0, 0, 0), box(86, 0.1, 114, M.path, 0, B, 0)));
  for (const [w, dd, x, z] of [[90, 2, 0, -59], [2, 120, -45, 0], [2, 120, 45, 0], [45 - SW, 2, -(SW + 45) / 2, 59], [45 - SW, 2, (SW + 45) / 2, 59]]) g.add(part('prakara', box(w, 5.5, dd, d, x, B, z)));
  // The Baisi Pahacha: twenty-two broad steps, each about 21 m long, 1.8 m deep and 0.2 m high,
  // from inside the Lion Gate up to the terrace.
  const stair = grandStair(B, 21, d, m, { n: 22, tread: 1.8 });
  g.add(at(stair, 0, 0, 60));
  // The outer wall (Meghanada Pacheri) round the lower court, with a gate on each side: the Lion
  // Gate on the east (+z) at the foot of the steps, the Tiger Gate on the west, the Elephant Gate
  // on the north (+x) and the Horse Gate on the south.
  const GZ = 60 + stair.userData.run + 5.6, OX = 68, OZ = -84, ow = 2.4, oh = 7.5, len = GZ - OZ, cz = (GZ + OZ) / 2;
  g.add(box(OX * 2, 0.08, len, M.path, 0, 0, cz));
  g.add(wallWithGaps('x', OX * 2 + ow, oh, ow, d, [[0, 18]], 0, GZ), wallWithGaps('x', OX * 2 + ow, oh, ow, d, [[0, 14]], 0, OZ));
  for (const s of [-1, 1]) g.add(wallWithGaps('z', len, oh, ow, d, [[cz, 14]], s * OX, cz));
  const gateAt = (w, beasts, x, z, ry) => {
    const gt = new THREE.Group();
    gt.add(trabeateGate(w, 9, 10, 4.5, 6, { m, trim: d, beasts }));
    gt.add(at(pidaRoof(w, w * 0.4, 5, 0.9, m, d), 0, 9, 0));
    g.add(at(gt, x, 0, z).rotateY(ry));
  };
  gateAt(18, 'lion', 0, GZ, 0);
  gateAt(14, 'tiger', 0, OZ, Math.PI);
  gateAt(14, 'elephant', OX, cz, Math.PI / 2);
  gateAt(14, 'horse', -OX, cz, -Math.PI / 2);
  // Rekha deula (main sanctum tower)
  const dz = -30;
  f.add(part('garbhagriha', box(22, 16, 22, m, 0, B, dz), box(26, 16, 14, m, 0, B, dz), box(14, 16, 26, m, 0, B, dz)));
  f.add(box(27, 1, 27, d, 0, B + 15, dz));
  // The temple stands 65 m to the top of the Nila Chakra: the spire rises from the sanctum's walls
  // to a small kalash under the wheel, 3.5 m across, with the flags on their mast above it.
  const TH = 30;
  const tower = shikhara(24, TH, m, kalingaProfile, 20, M.gold, 0.45);
  f.add(at(tower, 0, B + 16, dz));
  const ty = B + 16 + tower.userData.top;
  const chakra = new THREE.Group();
  // The Nila Chakra is cast in ashtadhatu, an alloy of eight metals: eight spokes in a rim.
  chakra.add(mesh(new THREE.TorusGeometry(1.75, 0.25, 8, 32), ASHTADHATU));
  for (let i = 0; i < 4; i++) chakra.add(box(0.18, 3.4, 0.18, ASHTADHATU, 0, -1.7, 0).rotateZ((i / 4) * Math.PI));
  f.add(at(chakra, 0, ty + 1.8, dz));
  f.add(at(flag(6, M.flagRed), 0, ty + 1.5, dz + 0.6));
  f.add(at(flag(5, M.saffron), 0.6, ty + 1.5, dz - 0.4).rotateY(Math.PI * 0.7));
  // Jagamohana, Natamandapa and Bhogamandapa with stepped pida roofs. The jagamohana's rises to
  // about 37 m in two tiers of pidhas, seven and six, with a recessed kanthi between them, and
  // carries a kalasa and the ayudha, a small wheel; the other two have a single flight each.
  const halls = [[22, 11, [[24, 15, 7, 1.0], [13.5, 8, 6, 1.0]], -5], [18, 9, [[19, 8.5, 7, 1.2]], 15], [15, 8, [[16, 7, 6, 1.2]], 31]];
  // The main doorway, at the front of the Bhogamandapa, and doors on the sides of the Natamandapa
  const doors = new THREE.Group();
  doors.add(at(templeDoorway(2, 4, { m, bands: 4 }), 0, B, 40.5));
  for (const s of [-1, 1]) doors.add(at(templeDoorway(1.8, 3.8, { m, guardians: false }), s * 11, B, 15).rotateY(s * Math.PI / 2));
  f.add(mergeByMaterial(doors));
  halls.forEach(([w, h, flights, z], i) => {
    f.add(part('mandapa', box(w, h, w, m, 0, B, z), box(w + 4, h, w * 0.6, m, 0, B, z), box(w * 0.6, h, w + 4, m, 0, B, z)));
    let ry = B + h;
    flights.forEach(([w0, w1, n, u], k) => {
      const roof = pidaRoof(w0, w1, n, u, m, d);
      f.add(at(roof, 0, ry, z));
      ry += roof.userData.top;
      if (k < flights.length - 1) { f.add(box(w1 - 2.4, 1.1, w1 - 2.4, d, 0, ry, z)); ry += 1.1; }
    });
    const w1 = flights[flights.length - 1][1];
    f.add(at(bell(w1 * 0.55, m), 0, ry, z));
    const am = mesh(new THREE.SphereGeometry(w1 * 0.3, 24, 8), flat(m), 0, ry + w1 * 0.62, z);
    am.scale.y = 0.4;
    f.add(am);
    f.add(at(kalash(w1 * 0.35, m), 0, ry + w1 * 0.72, z));
    if (i === 0) {
      const wheel = new THREE.Group(), ky = ry + w1 * 0.72 + w1 * 0.35 * 1.1;
      wheel.add(mesh(new THREE.TorusGeometry(0.6, 0.09, 6, 24), ASHTADHATU));
      for (let k = 0; k < 4; k++) wheel.add(box(0.07, 1.2, 0.07, ASHTADHATU, 0, -0.6, 0).rotateZ((k / 4) * Math.PI));
      f.add(cyl(0.05, 0.05, 0.6, ASHTADHATU, 0, ky, z, 6), at(wheel, 0, ky + 1.2, z));
    }
  });
  addDetails(f, g, { B, TH, gateZ: GZ });
  return { views: VIEWS, parts: NAMES, group: g, focus: f, view: [1.05, 0.4, 1.05] };
}

// This monument's own names for its components (js/anatomy-ui.js): the Anatomy view lists these
// first, under the name and with the note given here, then the rest under their general terms.
const NAMES = [
  { key: 'garbhagriha', kind: 'garbhagriha', name: 'Bada Deula', note: 'The main tower over the sanctum, about 65 m to its top.' },
  { key: 'mandapa', kind: 'mandapa', name: 'Jagamohana, Nata Mandapa and Bhoga Mandapa', note: 'Three halls in a line before the tower: for assembly, for dance and for offerings.' },
  { key: 'jagati', kind: 'jagati', name: 'Kurma Bedha', note: 'The inner enclosure, a stone-faced terrace reached by the Baisi Pahacha, a flight of twenty-two steps.' },
  { key: 'gateway', kind: 'gateway', name: 'Singhadwara and the other gates', note: 'A gate on each side: the Lion Gate on the east, and the Tiger, Elephant and Horse Gates.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'gate', name: 'Lion Gate', pos: [22, 2.4, 134], target: [0, 16, 60], fov: 52 },
  { id: 'deul', name: 'Main spire', box: [-13, 5, -44, 13, 71, -16], az: 140, el: 6 },
  { id: 'halls', name: 'The four halls', box: [-14, 5, -44, 14, 64, 43], az: 90, el: 8 },
  { id: 'crown', name: 'Amalaka and wheel', box: [-10, 50, -40, 10, 71, -20], az: 40, el: 6 },
];
