import * as THREE from 'three';

// The named components of a monument (its dome, drum, chhatris, minarets ...), for the Anatomy
// view: each can be tinted on the model, labelled, and flown to.
//
// A builder marks a component as it makes it: tag(object, 'dome'). The key is the builder's own;
// what it is called and what it means are in the builder's `parts` list and js/glossary.js. Several
// objects may share a key (the four chhatris of the Taj Mahal), and a tag inside a tagged object
// wins over the outer one (a balcony on a minaret).
//
// Most carved detail is merged by material into a few meshes (mergeByMaterial, batchStatic), so a
// component is rarely an object of its own by the time it is drawn. Two things survive merging:
// - every vertex carries the number of its component in a `part` attribute (a byte; 0 for none),
//   which the surface shader reads to tint it (js/surface.js) and a click reads to pick it;
// - every tagged object leaves a marker, an empty object holding its bounding box, which gives the
//   label its anchor and the close-up its framing.
// A monument with no tags gets neither, and costs nothing.

let ids = new Map();
// Called before a monument is built: component numbers start again from 1.
export function resetParts() { ids = new Map(); autoIds.clear(); }
// The number of a component's key in the monument being built: 1 to 255.
export function partId(key) {
  if (!ids.has(key)) ids.set(key, (ids.size % 255) + 1);
  return ids.get(key);
}

// The shared parts every builder draws on (an onion dome, a chhatri, a gopuram: js/helpers.js and
// js/parts/) tag what they make themselves, through auto() below, so a monument whose builder tags
// nothing still has an Anatomy view of whatever shared parts it is made of. Such a tag is a
// default and gives way: where one tagged part is built of others (a minaret capped by a chhatri),
// the outer one is the component, and a builder's own tag() replaces any default inside it.
const autoIds = new Set();
function strip(o) {
  const gone = [];
  o.traverse((c) => {
    if (c.userData.partMark) { if (c.userData.partMark.auto) gone.push(c); return; }
    if (c.userData.partAuto) { delete c.userData.part; delete c.userData.partAuto; }
    const a = c.isMesh && c.geometry.attributes.part;
    if (a) { for (let i = 0; i < a.count; i++) if (autoIds.has(a.array[i])) a.array[i] = 0; a.needsUpdate = true; }
  });
  gone.forEach((c) => c.parent && c.parent.remove(c));
}
function mark(o, key, auto, keep = false) {
  if (!keep) strip(o);
  o.userData.part = key;
  if (auto) { o.userData.partAuto = true; autoIds.add(partId(key)); } else delete o.userData.partAuto;
  partId(key);
  o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o);
  if (!b.isEmpty()) {
    // The box in o's own frame, so it follows o wherever it is placed afterwards.
    b.applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld).invert());
    const mk = new THREE.Object3D();
    // Plain numbers, so the marker survives Object3D.clone() (which copies userData as JSON).
    mk.userData.partMark = { key, box: [...b.min.toArray(), ...b.max.toArray()], auto };
    o.add(mk);
  }
  return o;
}

// Mark `o` (a mesh or a group, already shaped but not necessarily placed) as the component `key`.
// keep: the shared parts it is built of stay components of their own (a porch keeps its columns).
export const tag = (o, key, { keep = false } = {}) => mark(o, key, false, keep);

// A shared part's maker, made to tag what it returns as `key` by default. keep: for a part the
// size of a building (a gopuram, a vimana, a portico), whose own parts (its niches, its columns,
// its kalashas) stay components in their own right instead of giving way to it.
export function auto(fn, key, { keep = false } = {}) {
  return function (...args) {
    const o = fn.apply(this, args);
    return o && o.isObject3D ? mark(o, key, true, keep) : o;
  };
}

// Make `o` part of the component `key` without counting it as another one: the blind arcade round
// a drum that was tagged as a plain cylinder elsewhere.
export function join(o, key) {
  strip(o);
  o.userData.part = key;
  partId(key);
  return o;
}

// A group of objects that together are the component `key`.
export function tagged(key, ...objects) {
  const g = new THREE.Group();
  g.add(...objects);
  return tag(g, key);
}

// The number of the component a mesh belongs to: its nearest tagged ancestor's, or 0.
export function partOf(o) {
  for (let p = o; p; p = p.parent) if (p.userData.part) return partId(p.userData.part);
  return 0;
}

// Write a component's number into a geometry's vertices. Vertices already numbered (by a tag
// further in) keep theirs.
export function stampPart(geo, id) {
  const a = geo.attributes.part;
  if (!a) {
    if (id) geo.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(geo.attributes.position.count).fill(id), 1));
    return;
  }
  if (!id) return;
  for (let i = 0; i < a.count; i++) if (!a.array[i]) a.array[i] = id;
  a.needsUpdate = true;
}

// Geometries about to be merged must hold the same attributes: if any is numbered, all are.
export function evenParts(geos) {
  if (!geos.some((g) => g.attributes.part)) return false;
  for (const g of geos) if (!g.attributes.part) g.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count), 1));
  return true;
}

// A mesh that is about to be merged away hands its markers to its parent.
export function keepMarks(o) {
  if (!o.parent) return;
  for (const c of [...o.children]) {
    if (!c.userData.partMark) continue;
    o.updateMatrix();
    c.applyMatrix4(o.matrix);
    o.parent.add(c);
  }
}

// Once a monument is built and placed: number the vertices of every mesh under a tag, and gather
// the markers. Returns null for a monument with no tags, or
// { ids: Map(key → number), keys: [key by number], boxes: Map(key → [Box3 in world space]), meshes }.
export function collectParts(root) {
  root.updateMatrixWorld(true);
  const boxes = new Map(), meshes = [], joined = new Set();
  root.traverse((o) => {
    const mk = o.userData.partMark;
    if (mk) {
      const b = new THREE.Box3(new THREE.Vector3(...mk.box.slice(0, 3)), new THREE.Vector3(...mk.box.slice(3))).applyMatrix4(o.matrixWorld);
      // A default tag on something too small to point at (a finial on a railing post) is dropped.
      if (mk.auto && b.getSize(new THREE.Vector3()).length() < 0.9) return;
      if (mk.piece) joined.add(mk.key);
      if (!boxes.has(mk.key)) boxes.set(mk.key, []);
      boxes.get(mk.key).push(b);
    }
    if (!o.isMesh) return;
    const id = partOf(o);
    if (id) {
      // Plain shapes are often shared between meshes (a cached unit cylinder): number a copy.
      if (!o.geometry.attributes.part) o.geometry = o.geometry.clone();
      stampPart(o.geometry, id);
    }
    if (o.geometry.attributes.part) meshes.push(o);
  });
  if (!boxes.size) return null;
  // What a builder tagged in pieces that touch (the storeys of one tower, the four walls of one
  // shrine) is one component, not several.
  boxes.forEach((list, key) => {
    if (!joined.has(key)) return;
    for (let merged = true; merged;) {
      merged = false;
      for (let i = 0; i < list.length && !merged; i++) for (let j = i + 1; j < list.length; j++) {
        if (!list[i].clone().expandByScalar(0.06).intersectsBox(list[j])) continue;
        list[i].union(list[j]);
        list.splice(j, 1);
        merged = true;
        break;
      }
    }
  });
  const keys = [];
  ids.forEach((n, key) => { keys[n] = key; });
  return { ids: new Map(ids), keys, boxes, meshes };
}

// The component under a ray (from a click), or null: the nearest numbered face it meets.
export function pickPart(parts, raycaster) {
  const hit = raycaster.intersectObjects(parts.meshes.filter((o) => o.visible), false)[0];
  if (!hit || !hit.face) return null;
  const n = hit.object.geometry.attributes.part.array[hit.face.a];
  return n ? parts.keys[n] || null : null;
}

// The objects of one statement in a builder, as the component `key`: what tagged() does, but the
// shared parts among them (a doorway, a row of niches) stay components of their own.
export function part(key, ...objects) {
  const g = new THREE.Group();
  g.add(...objects);
  tag(g, key, { keep: true });
  g.children[g.children.length - 1].userData.partMark.piece = true;
  return g;
}
