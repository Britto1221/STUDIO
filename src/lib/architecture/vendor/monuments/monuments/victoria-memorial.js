import * as THREE from 'three';
import { part } from '../anatomy.js';
import { M, mesh, box, cyl, lathe, at, onFace, FACES, hemi, doubleSided, mown } from '../helpers.js';
import { figure } from '../parts/sculpture.js';
import { allegory, hold } from '../parts/figures.js';
import { detail } from '../detail.js';
import { mergeByMaterial } from '../parts/components.js';
import { steps } from '../parts/doorways.js';
import { classicalDoor, porch } from '../parts/colonial.js';
import { addDetails } from '../details/victoria-memorial.js';

// The Angel of Victory (by Esch, cast by H. H. Martyn), 4.9 m of bronze turning with the wind on a
// ball on the lantern: a winged woman in drapery blown back, poised on her left foot, the right
// leg trailing, the right hand raising a bugle to her lips and the left held out behind with a
// wreath (js/parts/figures.js). On phones, a robed figure from the light kit, with flat wings.
export function angelOfVictory() {
  const g = new THREE.Group(), B = M.bronze;
  g.add(mesh(new THREE.SphereGeometry(0.55, 14, 10), B, 0, 0.3, 0));
  if (detail.low) {
    g.add(at(figure(3.6, B, 'robed'), 0, 0.75, 0));
    const wing = new THREE.Shape();
    wing.moveTo(0, 0); wing.quadraticCurveTo(0.9, 0.9, 2.2, 2.6); wing.quadraticCurveTo(1.6, 1.4, 1.9, 0.7); wing.quadraticCurveTo(1.0, 0.5, 1.5, -0.3); wing.quadraticCurveTo(0.6, -0.1, 0, 0);
    const wg = new THREE.ShapeGeometry(wing, 8);
    for (const s of [-1, 1]) { const w = mesh(wg, doubleSided(B), s * 0.2, 2.9, -0.35); w.scale.set(s, 1, 1); w.rotation.y = s * 0.5; g.add(w); }
    return g;
  }
  const fig = allegory('angel', { flying: true, right: 'lips', left: 'back' }, B, 0.022), a = new THREE.Group();
  a.add(fig.mesh);
  hold(a, fig, 'r', 'trumpet', B, { axis: [-0.1, 0.45, 1], offset: [0.03, 0.02, 0.0] });
  hold(a, fig, 'l', 'wreath', B, { axis: [0, 0, 1] });
  a.scale.setScalar(4.9 / 2.3);
  a.position.y = 0.82;
  return g.add(a);
}
// Queen Victoria (George Frampton), enthroned and aged, in the robes of the Star of India with the
// collar of the order, a small crown and veil, the sceptre upright in her right hand and the orb in
// her left (js/parts/figures.js). On phones, the enthroned figure of the light kit.
export function queenVictoria() {
  if (detail.low) return figure(4.4, M.bronze, 'enthroned');
  const g = new THREE.Group(), B = M.bronze, fig = allegory('victoria', { seated: true, throne: true, mantle: true, head: 'queen', stout: true, right: 'throne', left: 'lap', hand: { l: 'cup' } }, B, 0.018);
  g.add(fig.mesh);
  hold(g, fig, 'r', 'sceptre', B, { axis: [0, 1, 0.12] });
  hold(g, fig, 'l', 'orb', B, { offset: [0, 0.03, 0] });
  g.scale.setScalar(2.6);
  return g;
}

export function buildVictoriaMemorial() {
  const Mb = M.marble, Sh = M.marbleShade, g = new THREE.Group(), f = new THREE.Group();
  g.add(f);
  g.add(mown(box(240, 0.15, 260, M.grass, 0, 0, 40)));
  for (const s of [-1, 1]) g.add(box(16, 0.4, 90, M.water, s * 24, 0, 110), box(19, 0.3, 93, Mb, s * 24, 0, 110));
  g.add(box(12, 0.2, 200, M.path, 0, 0, 70));
  // Terrace and the main block, with projecting corner pavilions
  f.add(part('terrace', box(110, 2.5, 80, Sh), box(104, 1, 74, Mb, 0, 2.5, 0)));
  const b = 3.5;
  f.add(part('hall', box(84, 18, 56, Mb, 0, b, 0), box(86, 1.2, 58, Sh, 0, b + 18, 0)));
  // Tall arched windows with keystones below, and corniced ones above, in their marble surrounds
  const low = classicalDoor(3.4, 7.4, { m: Mb, trim: Sh, fill: 'glass', top: null, depth: 0.35, frame: 0.4 });
  const high = classicalDoor(2.6, 3.6, { m: Mb, trim: Sh, shape: 'flat', fill: 'glass', depth: 0.3, frame: 0.35 });
  const wins = new THREE.Group();
  for (const a of FACES) {
    const half = a === 0 || a === Math.PI ? 28 : 42;
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const lat = k * (half > 30 ? 6 : 9);
      wins.add(onFace(at(low.clone(), 0, b + 2.2, 0), a, half, lat), onFace(at(high.clone(), 0, b + 12, 0), a, half, lat));
    }
  }
  f.add(mergeByMaterial(wins));
  for (const x of [-38, 38]) for (const z of [-24, 24]) {
    f.add(box(14, 22, 14, Mb, x, b, z), box(15, 1, 15, Sh, x, b + 22, z));
    f.add(cyl(4.6, 4.6, 3, Mb, x, b + 23, z, 24), at(hemi(4.6, Mb, 24), x, b + 26, z), cyl(0.6, 0.9, 2.4, Mb, x, b + 30.4, z, 10));
  }
  // Entrance porch with paired columns and a balustrade, over the arched main door; steps up the
  // two terraces to it
  const door = classicalDoor(4.4, 8.4, { m: Mb, trim: Sh, depth: 0.6, frame: 0.8 });
  f.add(at(porch(26, 9, 14, { m: Mb, trim: Sh, colM: Mb, cols: 6, paired: true, r: 0.85, top: 'balustrade', door, order: 'corinthian' }), 0, b, 28));
  f.add(at(steps(20, 2.5, 7, Sh, 0.36), 0, 0, 40), at(steps(20, 1, 3, Sh, 0.36), 0, 2.5, 37));
  // Drum, Renaissance dome, lantern and the bronze Angel of Victory
  const top = b + 19.2;
  f.add(part('drum', cyl(15, 15, 9, Mb, 0, top, 0, 48), cyl(15.8, 15.8, 1, Sh, 0, top + 9, 0, 48)));
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    f.add(part('drum', cyl(0.5, 0.55, 8, Mb, Math.cos(a) * 15.6, top + 0.5, Math.sin(a) * 15.6, 8)));
  }
  f.add(at(lathe([[14.4, 0], [14.3, 3], [13.2, 7], [10.6, 10.8], [6.8, 13.6], [2.6, 15], [0, 15.2]], Mb, 48), 0, top + 10, 0));
  const lt = top + 10 + 14.9;
  f.add(cyl(2.4, 2.6, 3.2, Mb, 0, lt, 0, 16), at(hemi(2.4, Mb, 16), 0, lt + 3.2, 0), cyl(0.5, 0.8, 1.6, M.bronze, 0, lt + 5.4, 0, 10));
  f.add(at(angelOfVictory(), 0, lt + 7, 0));
  // Queen Victoria, in bronze on her throne, on a tall pedestal in the forecourt facing the approach.
  g.add(part('pedestal', box(7, 1, 7, M.granite, 0, 0, 66), box(4.4, 5, 4.4, Mb, 0, 1, 66), box(5, 0.6, 5, Mb, 0, 6, 66), at(queenVictoria(), 0, 6.6, 66)));
  addDetails(f, g);
  return { views: VIEWS, parts: NAMES, group: g, focus: f, view: [0.55, 0.3, 1.2] };
}

// This monument's own names for its components (js/anatomy-ui.js): the Anatomy view lists these
// first, under the name and with the note given here, then the rest under their general terms.
const NAMES = [
  { key: 'pedestal', kind: 'pedestal', name: 'Queen Victoria', note: 'The bronze statue of the queen on her throne, on its pedestal.' },
];

// Camera views of this monument's own, beside the standard ones (js/views.js).
const VIEWS = [
  { id: 'eye', name: 'From the lawn', pos: [0, 1.7, 120], target: [0, 24, 0] },
  { id: 'dome', name: 'Dome and Angel', box: [-16, 23, -16, 16, 62, 16], az: 0, el: 8 },
  { id: 'portico', name: 'Portico', part: 'portico', az: 0, el: 6, pad: 1.8 },
  { id: 'statue', name: 'Queen Victoria', part: 'pedestal', az: 20, el: 8, pad: 2.5 },
];
