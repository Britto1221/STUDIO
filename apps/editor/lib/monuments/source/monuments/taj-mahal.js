import * as THREE from 'three';
import { M, mesh, box, cyl, at, onionDome, mown } from '../helpers.js';
import { addTajDetails, addDetails } from '../details/taj-mahal.js';
import { tag, tagged } from '../anatomy.js';

export function buildTaj() {
  const g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  f.add(box(118, 1.5, 118, M.red));
  f.add(tag(box(95, 6, 95, M.marble, 0, 1.5), 'plinth'));
  const P = 7.5;
  const s = 28.5, c = 9.5, H = 30;
  const sh = new THREE.Shape();
  sh.moveTo(-s + c, -s); sh.lineTo(s - c, -s); sh.lineTo(s, -s + c); sh.lineTo(s, s - c);
  sh.lineTo(s - c, s); sh.lineTo(-s + c, s); sh.lineTo(-s, s - c); sh.lineTo(-s, -s + c); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: H, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  f.add(tag(mesh(geo, M.marble, 0, P, 0), 'chamber'));
  const top = P + H;
  f.add(tagged('drum', cyl(14, 14, 7, M.marble, 0, top, 0, 48), cyl(14.6, 14.6, 0.8, M.marbleShade, 0, top + 6.2, 0, 48)));
  f.add(tag(at(onionDome(14.5, M.marble, { crown: false, neck: false }), 0, top + 7, 0), 'dome'));
  // The pishtaqs, alcoves, calligraphy, inlay, parapets, guldastas, lotus crown and finial, the
  // chhatris and the minarets: see js/details/taj-mahal.js.
  addTajDetails(f, { P, s, c, H });
  // The charbagh: a square garden about 300 m a side between the terrace and the great gate,
  // quartered by water channels on raised walks, each quarter split again into four beds, with the
  // raised marble pool (al-Hawd al-Kawthar) where the channels cross.
  const G0 = 60, GL = 300, GW = 300, gc = G0 + GL / 2;
  // The lawn runs 40 m past the side walls, so its fade into the open land happens outside them.
  g.add(tag(mown(box(GW + 80, 0.15, GL, M.grass, 0, 0, gc)), 'charbagh'));
  // The cross channel sits 2 cm lower than the long one, so their walks and water never share a
  // plane: the coplanar pass would otherwise lift one walk over the other channel's water.
  for (const [w, d, x, z, dy] of [[12, GL, 0, gc, 0], [GW, 12, 0, gc, -0.02]]) g.add(box(w, 0.3 + dy, d, M.path, x, 0, z), box(w > d ? w : w - 4, 0.35 + dy, w > d ? d - 4 : d, M.water, x, 0, z));
  for (const q of [-1, 1]) {
    g.add(box(6, 0.25, GL, M.path, q * GW / 4, 0, gc), box(GW, 0.25, 6, M.path, 0, 0, gc + q * GL / 4));
  }
  for (const s of [-1, 1]) g.add(box(GW, 0.25, 5, M.path, 0, 0, G0 + 2.5 + (s > 0 ? GL - 5 : 0)), box(5, 0.25, GL, M.path, s * (GW / 2 - 2.5), 0, gc));
  g.add(tagged('pool', box(30, 1.4, 30, M.marble, 0, 0, gc), box(24, 1.5, 24, M.water, 0, 0, gc)));
  addDetails(f, g, { G0, GL, GW });
  // The home view matches the best-known photograph: from the great gate, down the garden's long axis.
  return { group: g, focus: f, view: [0, 0.1, 1], zoom: 0.8, target: [0, 30, 0], views: VIEWS, parts: PARTS };
}

// Camera views beside the standard ones (js/views.js). The garden lies to the south (+z), the
// river to the north.
const VIEWS = [
  { id: 'back', name: 'Riverfront' },
  { id: 'complex', name: 'Whole complex', az: 0, el: 36, box: [-155, 0, -50, 155, 75, 395] },
  // Standing on the raised pool at the middle of the garden, where the tomb is mirrored in the water.
  { id: 'eye', name: 'Eye level', pos: [0, 3.2, 228], target: [0, 31, 0] },
  { id: 'dome', name: 'Dome', part: 'dome', az: 0, el: 8, pad: 1.5 },
  { id: 'portal', name: 'Portal', part: 'pishtaq', az: 0, el: 5, pad: 1.3 },
  { id: 'minaret', name: 'Minaret', part: 'minaret', az: 35, el: 6, pad: 1.2 },
];

// The components the Anatomy view names (js/anatomy-ui.js), from the crown down, then the site.
const PARTS = [
  { key: 'finial', kind: 'finial', name: 'Finial', note: 'Once of gold; since the early 19th century a gilded bronze copy. It ends in a crescent moon with its horns turned up.' },
  { key: 'lotus', kind: 'lotus', name: 'Lotus crown', note: 'Carved petals curl down over the top of the dome and soften its meeting with the finial.' },
  { key: 'dome', kind: 'dome', name: 'Main dome', note: 'White marble, about 35 m from its foot to its crown: nearly as tall as the building under it. It is a double dome; a second, lower shell roofs the chamber inside.' },
  { key: 'drum', kind: 'drum', name: 'Drum', note: 'About 7 m high and ringed by a blind arcade. It lifts the dome clear of the roof so that it shows above the pishtaqs.' },
  { key: 'chhatri', kind: 'chhatri', name: 'Chhatri', note: 'Four domed kiosks stand at the corners of the roof and repeat the shape of the main dome at a smaller size.' },
  { key: 'parapet', kind: 'parapet', name: 'Parapet', anchor: { side: 0.7 }, note: 'A line of leaf-shaped merlons runs round the top of the walls and along the top of each pishtaq.' },
  { key: 'pishtaq', kind: 'pishtaq', name: 'Pishtaq', note: 'One on each of the four faces, all alike: a pointed arch about 33 m tall, cut deep into the wall under a half-dome, with the door at its back.' },
  { key: 'calligraphy', kind: 'calligraphy', name: 'Calligraphy', anchor: { lift: 0.93 }, note: 'Passages of the Quran in black marble set into the white, designed by the calligrapher Amanat Khan. The letters grow larger towards the top, so they look the same size from the ground.' },
  { key: 'guldasta', kind: 'guldasta', name: 'Guldasta', note: 'Slim pinnacles at the edges of each pishtaq and at the corners of the tomb, rising clear of the parapet.' },
  { key: 'alcove', kind: 'alcove', name: 'Alcove', note: 'Two storeys of arched alcoves stand either side of each pishtaq and on the cut-off corners, each closed by a pierced marble screen (jali).' },
  { key: 'chamber', kind: 'chamber', name: 'Tomb chamber', anchor: { lift: 0.45, side: -0.72 }, note: 'A square about 57 m across with its corners cut off. The cenotaphs of Mumtaz Mahal and Shah Jahan lie in the eight-sided hall at its centre.' },
  { key: 'minaret', kind: 'minaret', name: 'Minaret', note: 'Four, each more than 40 m tall, at the corners of the plinth. They lean slightly outwards, so that in an earthquake they would fall away from the tomb.' },
  { key: 'balcony', kind: 'balcony', name: 'Balcony', note: 'Each minaret has three, carried on brackets and ringed by a pierced railing, which divide it into stages.', view: { el: 10, pad: 2.2 } },
  { key: 'plinth', kind: 'plinth', name: 'Plinth', anchor: { side: -0.6 }, note: 'A marble platform about 95 m square and 6 m high, faced with a blind arcade, which carries the tomb and its four minarets.', view: { el: 20 } },
  { key: 'mosque', kind: 'mosque', name: 'Mosque', note: 'Red sandstone under three marble domes, on the west side of the terrace. It is still used for Friday prayers.', view: { az: 82, el: 16 } },
  { key: 'jawab', kind: 'jawab', name: 'Jawab', note: 'The mosque’s mirror image on the east side. It faces away from Mecca, so it could not be a mosque; it is thought to have been a guest house.', view: { az: -82, el: 16 } },
  { key: 'gate', kind: 'gateway', name: 'Great gate', note: 'The Darwaza-i-Rauza: red sandstone trimmed with marble, with a row of eleven small domed kiosks along the top of each front. The tomb is first seen framed in its arch.', view: { az: 205, el: 12 } },
  { key: 'charbagh', kind: 'charbagh', name: 'Charbagh', note: 'A square garden about 300 m a side. Unusually, the tomb stands at its north end above the river, not at the crossing of the walks.', view: { az: 0, el: 42, pad: 1.15, all: true } },
  { key: 'pool', kind: 'pool', name: 'Reflecting pool', note: 'The raised marble tank where the channels cross, named al-Hawd al-Kawthar after the pool of abundance promised in paradise.', view: { az: 0, el: 30, pad: 2.4 } },
];
