import * as THREE from 'three';
import { M, mesh, box, cyl, ring, at, chhatri } from '../helpers.js';
import { addDetails } from '../details/qutub-minar.js';
import { tag, tagged } from '../anatomy.js';

// Storey radii at base and top, and heights (m). Base slab 1.2 m + 71.3 m of shaft = 72.5 m.
export const TIERS = (() => {
  const hs = [28.7, 14.9, 11.4, 7.9, 8.4], total = hs.reduce((a, b) => a + b, 0), R0 = 7.16, R1 = 1.375;
  let acc = 0;
  return hs.map((h) => { const rb = R0 - (R0 - R1) * acc / total; acc += h; return [rb, R0 - (R0 - R1) * acc / total, h]; });
})();

export function buildQutub() {
  const g = new THREE.Group();
  g.add(tag(box(26, 1.2, 26, M.redLight), 'base'));
  // 72.5 m from the ground, tapering evenly from 14.32 m across at the base to 2.75 m at the top.
  const tiers = TIERS.map(([rb, rt, h], i) => [rb, rt, h, i < 3 ? M.red : M.marble, i]);
  let y = 1.2;
  for (const [rb, rt, h, m, i] of tiers) {
    const geo = new THREE.CylinderGeometry(rt, rb, h, 144, 6);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k);
      if (Math.hypot(x, z) < 0.01) continue;
      const a = Math.atan2(z, x);
      let f;
      if (i === 0) f = 1 + 0.07 * Math.abs(Math.cos(a * 12));           // alternating round and angular flutes
      else if (i === 1) f = 1 + 0.06 * Math.abs(Math.cos(a * 12));
      else if (i === 2) { const t = ((a / Math.PI) * 12) % 2; f = 1 + 0.08 * (1 - Math.abs((t < 0 ? t + 2 : t) - 1)); } // star flutes
      else f = 1 + 0.025 * Math.abs(Math.cos(a * 16));
      pos.setX(k, x * f); pos.setZ(k, z * f);
    }
    geo.computeVertexNormals();
    const storey = [mesh(geo, m, 0, y + h / 2, 0)];
    if (i < 3) for (const t of [0.28, 0.62]) storey.push(cyl(rb - (rb - rt) * t + 0.35, rb - (rb - rt) * t + 0.35, 0.7, M.redLight, 0, y + h * t, 0, 48));
    if (i === 3) storey.push(cyl(rt * 1.07, rb * 1.07, 1.2, M.red, 0, y + h * 0.45, 0, 48));
    g.add(tagged(`storey${i + 1}`, ...storey));
    y += h;
    if (i < 4) {
      g.add(tagged('balcony', cyl(rt + 1.4, rt + 0.3, 1.1, i < 3 ? M.redLight : M.marble, 0, y - 1.1, 0, 48), ring(rt + 1.4, 0.8, i < 3 ? M.red : M.marbleShade, y, 48)));
    }
  }
  // The top today is a plain parapet. Major Smith's cupola of 1828 was taken down in 1848 and set
  // on the lawn to the south-east, where it stands as "Smith's Folly".
  g.add(tagged('summit', cyl(TIERS[4][1] + 0.35, TIERS[4][1] + 0.35, 0.5, M.marbleShade, 0, y, 0, 32), ring(TIERS[4][1] + 0.3, 0.9, M.marble, y + 0.5, 32)));
  g.add(tagged('cupola', at(chhatri(2.1, 5, M.red, M.marble), 34, 0.9, 30), box(6, 0.9, 6, M.redLight, 34, 0, 30)));
  // The minar is what the camera frames; the court, the ruins and the lawns are its setting.
  const f = new THREE.Group();
  f.add(...g.children);
  g.add(f);
  addDetails(f, g);
  // The home view takes in Smith's cupola on the lawn; the other views and the Anatomy view take
  // the minar alone as their subject.
  return { group: g, focus: f, view: [0.9, 0.3, 1.25], subject: [-9, 0, -9, 9, 73.6, 9], views: VIEWS, parts: PARTS };
}

// Camera views beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'complex', name: 'Whole complex', az: 25, el: 36, box: [-78, 0, -74, 78, 73, 40] },
  // Standing on the lawn 40 m from the foot, looking up the shaft through a wide lens.
  { id: 'foot', name: 'From the foot', pos: [-21, 1.7, 34], target: [0, 27, 0], fov: 64 },
  { id: 'flutes', name: 'First balcony', part: 'balcony', nth: 0, el: -4, pad: 2.6 },
  { id: 'top', name: 'Top storeys', box: [-4.5, 44, -4.5, 4.5, 74, 4.5], el: 3 },
  { id: 'pillar', name: 'Iron Pillar', part: 'ironpillar', az: 225, el: 24, pad: 2.4 },
  { id: 'darwaza', name: 'Alai Darwaza', part: 'alai-darwaza', az: 20, el: 12, pad: 1.5 },
];

// The components the Anatomy view names (js/anatomy-ui.js), from the top down, then the complex.
const BLUES = ['#1864ab', '#4dabf7', '#1c7ed6', '#a5d8ff', '#339af0'];
const PARTS = [
  { key: 'summit', kind: 'parapet', name: 'Summit', note: 'A plain railing 72.5 m above the ground. The cupola that once crowned it fell in an earthquake in 1803; the one made to replace it now stands on the lawn.' },
  { key: 'storey5', kind: 'storey', name: 'Fifth storey', colour: BLUES[4], note: 'Added by Firoz Shah Tughlaq in the 1360s, when he rebuilt the top of the tower after lightning struck it. Smooth and round, in white marble and sandstone.' },
  { key: 'storey4', kind: 'storey', name: 'Fourth storey', colour: BLUES[3], note: 'Also Firoz Shah Tughlaq’s work: a plain round shaft faced in white marble, unlike the fluted red storeys below.' },
  { key: 'storey3', kind: 'fluting', name: 'Third storey', colour: BLUES[2], note: 'Built by Iltutmish. Its flutes are all angular, so that in plan the storey is a star.' },
  { key: 'storey2', kind: 'fluting', name: 'Second storey', colour: BLUES[1], note: 'Built by Iltutmish, Aibak’s successor. Its flutes are all rounded.' },
  { key: 'storey1', kind: 'fluting', name: 'First storey', colour: BLUES[0], note: 'Begun by Qutb ud-Din Aibak about 1199 and nearly 29 m high. Its 24 flutes are by turns rounded and angular.' },
  { key: 'balcony', kind: 'muqarnas', name: 'Balcony', note: 'Each of the four lower storeys ends in a balcony carried out from the shaft on tiers of stalactite corbelling, an early example of the form in India.', view: { nth: 0, el: -4, pad: 2.6 } },
  { key: 'inscription', kind: 'inscription', name: 'Inscription band', note: 'Belts of Arabic lettering carved in the sandstone girdle the three lower storeys: verses of the Quran and the praises of the sultans who built the tower.', view: { nth: 1, el: 4, pad: 1.5 } },
  { key: 'doorway', kind: 'doorway', name: 'Balcony door', note: 'A small arched door opens onto each balcony from the spiral stair inside, which climbs to the top in 379 steps.', view: { nth: 0, pad: 4 } },
  { key: 'base', kind: 'plinth', name: 'Base', note: 'The tower is 14.3 m across at its foot and tapers to 2.7 m at the top.', view: { el: 14, pad: 1.3 } },
  { key: 'cupola', kind: 'cupola', name: 'Smith’s cupola', note: 'Set on top of the tower by Major Robert Smith in 1828 during repairs, taken down in 1848 as out of keeping, and left on the lawn, where it is known as Smith’s Folly.', view: { az: 140, el: 12, pad: 2 } },
  { key: 'ironpillar', kind: 'pillar', name: 'Iron Pillar', note: 'A wrought-iron pillar 7.2 m tall, made in the Gupta age some 1,600 years ago and set up here later. It has stood in the open ever since with very little rust.', view: { az: 225, el: 24, pad: 2.4 } },
  { key: 'screen', kind: 'screen', name: 'Mosque screen', note: 'Raised by Qutb ud-Din Aibak in 1199 across the prayer side of the Quwwat-ul-Islam mosque. Its pointed arches are corbelled, not true arches, and carved with inscriptions and scrolling stems.', view: { az: 100, el: 14, pad: 1.4 } },
  { key: 'cloister', kind: 'cloister', name: 'Cloisters', note: 'The colonnades of the Quwwat-ul-Islam mosque, begun in 1193, stand on carved pillars taken from earlier Hindu and Jain temples.', view: { az: 150, el: 40, pad: 1.2 } },
  { key: 'alai-darwaza', kind: 'gateway', name: 'Alai Darwaza', note: 'Alauddin Khalji’s gatehouse of 1311: red sandstone inlaid with white marble under a broad low dome. It is often called the first building in India raised on true arches and a true dome.', view: { az: 20, el: 12, pad: 1.5 } },
  { key: 'iltutmish', kind: 'tomb', name: 'Iltutmish’s tomb', note: 'Built in 1235: a square chamber carved all over inside. Its dome fell long ago and it stands open to the sky.', view: { az: 20, el: 28, pad: 1.6 } },
  { key: 'alai-minar', kind: 'ruin', name: 'Alai Minar', note: 'Alauddin Khalji meant this tower to be twice the height of the Qutub Minar. Work stopped at his death in 1316, with the rubble core about 25 m high.', view: { az: 30, el: 14, pad: 1.5 } },
];
