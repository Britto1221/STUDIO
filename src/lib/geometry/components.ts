import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  archBulge, archCurve, archRise, drumSides, fixtureSpacing, seatsInRow, type ArchShape, type ComponentSpec, type SeatingSpec,
} from "./component-schema";
import { ruledSurface } from "./ruled-surface";

// Deterministic builders for parametric architectural components. Each component is assembled in a local frame
// (x along the component, y up, z across) from profiles, revolutions, extrusions and repetition, then the parts
// of one material are merged into one static mesh: GLB export, the path tracer's BVH and section caps all see
// real triangles, and a repeated element costs one draw call instead of one per copy.

export type ComponentSlot = "leaf" | "body" | "accent" | "metal" | "glass" | "diffuser";
type Profile = [number, number][];

class Parts {
  private items = new Map<string, T.BufferGeometry[]>();
  /** Add a geometry in local coordinates. `solid` parts are closed and can be cut in section. */
  add(slot: ComponentSlot, geometry: T.BufferGeometry, matrix?: T.Matrix4, solid = true) {
    if (matrix) geometry.applyMatrix4(matrix);
    const key = `${slot}|${solid ? 1 : 0}`;
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    for (const name of Object.keys(flat.attributes)) if (!["position", "normal", "uv"].includes(name)) flat.deleteAttribute(name);
    if (!flat.getAttribute("normal")) flat.computeVertexNormals();
    if (!flat.getAttribute("uv")) flat.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(flat.getAttribute("position").count * 2), 2));
    if (!this.items.has(key)) this.items.set(key, []);
    this.items.get(key)!.push(flat);
  }
  build(materials: (slot: ComponentSlot) => T.Material, id: string, role: string) {
    const meshes: T.Mesh[] = [];
    for (const [key, list] of this.items) {
      const [slot, solid] = key.split("|");
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (list.length > 1) list.forEach((geometry) => geometry.dispose());
      if (!merged) continue;
      const mesh = new T.Mesh(merged, materials(slot as ComponentSlot));
      mesh.castShadow = slot !== "glass";
      mesh.receiveShadow = true;
      mesh.userData = { kind: role, id, sectionSolid: solid === "1", slot, ...(slot === "glass" ? { section: false } : {}) };
      meshes.push(mesh);
    }
    return meshes;
  }
}

const at = (x: number, y: number, z: number, rotationY = 0) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rotationY), new T.Vector3(1, 1, 1));

/** Seeded leaf clusters add gaps and surface detail without a vegetation texture or a mesh per leaf. */
function leafCluster(width: number, height: number, depth: number, seed: number, count: number) {
  let state = seed;
  const sample = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const positions: number[] = [];
  const centre = new T.Vector3(), along = new T.Vector3(), across = new T.Vector3();
  const leaf: [number, number, number][] = [[-1, 0, 0], [0, -0.56, 0], [0, 0, 0.24], [0, -0.56, 0], [1, 0, 0], [0, 0, 0.24],
    [1, 0, 0], [0, 0.56, 0], [0, 0, 0.24], [0, 0.56, 0], [-1, 0, 0], [0, 0, 0.24]];
  const normal = new T.Vector3();
  for (let i = 0; i < count; i++) {
    const angle = sample() * Math.PI * 2, y = sample() * 2 - 1;
    const distance = 0.16 + 0.84 * Math.cbrt(sample());
    const lateral = Math.sqrt(1 - y * y);
    centre.set(width * distance * lateral * Math.cos(angle), height * y * distance, depth * distance * lateral * Math.sin(angle));
    const length = Math.min(Math.max(width, depth) * 0.29, 0.14) * (0.58 + sample() * 0.54);
    const heading = sample() * Math.PI * 2;
    along.set(Math.cos(heading), sample() - 0.5, Math.sin(heading)).setLength(length);
    across.set(-Math.sin(heading), sample() - 0.5, Math.cos(heading)).setLength(length * 0.75);
    normal.crossVectors(across, along).setLength(length);
    for (const [a, b, c] of leaf) positions.push(centre.x + a * along.x + b * across.x + c * normal.x,
      centre.y + a * along.y + b * across.y + c * normal.y, centre.z + a * along.z + b * across.z + c * normal.z);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Lathe with UVs in metres: u around the circumference at the widest radius, v along the profile. */
function lathe(profile: Profile, segments: number, tile: number, phiStart = 0, phiLength = 2 * Math.PI) {
  const geometry = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(Math.max(0, r), y)), segments, phiStart, phiLength);
  const circumference = phiLength * Math.max(...profile.map(([r]) => r));
  const along = profile.slice(1).reduce((sum, [r, y], i) => sum + Math.hypot(r - profile[i][0], y - profile[i][1]), 0);
  const uv = geometry.getAttribute("uv") as T.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circumference / tile, uv.getY(i) * along / tile);
  return geometry;
}

/** A crisp polygonal solid of revolution: faceted normals instead of averaged ones. */
function faceted(geometry: T.BufferGeometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.computeVertexNormals();
  return flat;
}

/** Scale the 0..1 UVs of a primitive to metres: one repeat per `tile` along each direction. */
function uvMetres(geometry: T.BufferGeometry, u: number, v: number, tile: number) {
  const uv = geometry.getAttribute("uv") as T.BufferAttribute | undefined;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u / tile, uv.getY(i) * v / tile);
  return geometry;
}

function scaleUvs(geometry: T.BufferGeometry, tile: number) {
  const uv = geometry.getAttribute("uv") as T.BufferAttribute | undefined;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  return geometry;
}

function box(w: number, h: number, d: number, tile: number) {
  const geometry = new T.BoxGeometry(w, h, d);
  const sizes: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const uv = geometry.getAttribute("uv") as T.BufferAttribute;
  for (let face = 0; face < 6; face++) for (let k = 0; k < 4; k++) {
    const i = face * 4 + k;
    uv.setXY(i, uv.getX(i) * sizes[face][0] / tile, uv.getY(i) * sizes[face][1] / tile);
  }
  return geometry;
}

/** A flat panel in the x-y plane, centred on z = 0 through its depth. */
function extrude(outline: Profile, depth: number, tile: number, holes: Profile[] = []) {
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
  shape.holes = holes.map((hole) => new T.Path(hole.map(([x, y]) => new T.Vector2(x, y))));
  const geometry = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  geometry.translate(0, 0, -depth / 2);
  return scaleUvs(geometry, tile);
}

/** Opening outline: jambs from the ground to the springing line, then the arch. */
function opening(arch: ArchShape, span: number, springing: number, segments = 24): Profile {
  const curve = archCurve(arch, span, segments).map(([x, y]): [number, number] => [x, y + springing]);
  return [[-span / 2, 0], ...curve, [span / 2, 0]];
}

/** A wall bay of width `bay` and height `top` with an arched opening through it, as one simple polygon. */
function archedBay(bay: number, top: number, arch: ArchShape, span: number, springing: number, legs = true): Profile {
  const curve = archCurve(arch, span).map(([x, y]): [number, number] => [x, y + springing]);
  if (!legs) return [[-bay / 2, springing], ...curve, [bay / 2, springing], [bay / 2, top], [-bay / 2, top]];
  return [[-bay / 2, 0], [-span / 2, 0], ...curve, [span / 2, 0], [bay / 2, 0], [bay / 2, top], [-bay / 2, top]];
}

// ------------------------------------------------------------------ profiles

export function domeProfile(profile: "hemispherical" | "pointed" | "onion" | "elliptical" | "faceted", radius: number, rise: number, steps = 32): Profile {
  // A faceted dome (geodesic-like): few rings, each a polygon, read with crisp edges.
  if (profile === "faceted") steps = Math.min(steps, 5);
  if (profile === "onion") {
    const control = [[1, 0], [1.16, 0.16], [1.22, 0.34], [1.02, 0.54], [0.58, 0.74], [0.2, 0.9], [0.04, 0.98], [0, 1]]
      .map(([r, y]) => new T.Vector2(r * radius, y * rise));
    return new T.SplineCurve(control).getSpacedPoints(steps).map((p): [number, number] => [Math.max(0, p.x), p.y])
      .map((p, i, all): [number, number] => i === all.length - 1 ? [0, rise] : p);
  }
  if (profile === "pointed" && rise > radius) {
    // A circle through the springing and the apex, centred on the springing line inside the dome.
    const rho = (radius * radius + rise * rise) / (2 * radius), c = radius - rho, end = Math.acos(-c / rho);
    return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
      const t = end * i / steps;
      return i === steps ? [0, rise] : [c + rho * Math.cos(t), rho * Math.sin(t)];
    });
  }
  return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const t = (Math.PI / 2) * i / steps;
    return i === steps ? [0, rise] : [radius * Math.cos(t), rise * Math.sin(t)];
  });
}

/** Turned finial of the given height: knops and a slender point. */
export function finialProfile(height: number): Profile {
  return ([[0, 0], [0.12, 0], [0.12, 0.05], [0.05, 0.1], [0.15, 0.22], [0.15, 0.27], [0.05, 0.37], [0.1, 0.45],
    [0.03, 0.55], [0.025, 0.9], [0, 1]] as Profile).map(([r, y]) => [r * height, y * height]);
}

/** Column of radius r and height h: base, a shaft with entasis, and a capital, by classical or regional order. */
export function columnProfile(order: string, r: number, h: number, shaftScale = 1): Profile {
  const k = shaftScale;
  const shaft = (from: number, to: number): Profile => [[r * k, from], [r * 0.99 * k, from + (to - from) * 0.33], [r * 0.9 * k, to]];
  switch (order) {
    case "doric": return [[0, 0], ...shaft(0, h - r * 0.7), [r * 1.05, h - r * 0.55], [r * 1.3, h - r * 0.3], [r * 1.3, h], [0, h]];
    case "tuscan": return [[0, 0], [r * 1.25, 0], [r * 1.25, r * 0.25], [r * 1.1, r * 0.35], ...shaft(r * 0.45, h - r * 0.7),
      [r * 1.05, h - r * 0.55], [r * 1.25, h - r * 0.32], [r * 1.25, h], [0, h]];
    case "ionic": return [[0, 0], [r * 1.3, 0], [r * 1.3, r * 0.12], [r * 1.12, r * 0.25], [r * 1.24, r * 0.35], ...shaft(r * 0.5, h - r * 0.55),
      [r * 1.0, h - r * 0.4], [r * 1.15, h - r * 0.22], [r * 1.15, h], [0, h]];
    case "corinthian": return [[0, 0], [r * 1.3, 0], [r * 1.3, r * 0.12], [r * 1.12, r * 0.25], [r * 1.24, r * 0.35], ...shaft(r * 0.5, h - r * 2.2),
      [r * 0.95, h - r * 1.6], [r * 1.12, h - r * 0.75], [r * 1.32, h - r * 0.3], [r * 1.32, h], [0, h]];
    case "lotus": return [[0, 0], [r * 1.2, 0], [r * 1.2, r * 0.3], [r * 1.0, r * 0.42], ...shaft(r * 0.42, h - r * 1.2),
      [r * 1.1, h - r * 0.8], [r * 1.36, h - r * 0.25], [r * 1.36, h], [0, h]];
    default: return [[0, 0], [r, 0], [r, h], [0, h]];
  }
}

/** Moulding cross-section: [outward, up] from the face of the mass at the moulding's base. */
function mouldingSection(profile: string, s: number): Profile {
  switch (profile) {
    case "torus": return [[0, 0], ...Array.from({ length: 9 }, (_, i): [number, number] => {
      const t = Math.PI * i / 8;
      return [s * 0.5 * Math.sin(t), s * 0.5 * (1 - Math.cos(t))];
    }).slice(1, -1), [0, s]];
    case "cornice": return [[0, 0], [s * 0.25, 0], [s * 0.25, s * 0.2], [s * 0.55, s * 0.35], [s * 0.95, s * 0.65], [s, s * 0.65], [s, s], [0, s]];
    case "cyma": return [[0, 0], [s * 0.15, 0], ...Array.from({ length: 7 }, (_, i): [number, number] => {
      const t = i / 6;
      return [s * (0.15 + 0.8 * (t - Math.sin(2 * Math.PI * t) / (2 * Math.PI))), s * (0.1 + 0.7 * t)];
    }), [s, s * 0.8], [s, s], [0, s]];
    case "chhajja": return [[0, s * 0.55], [s * 1.6, s * 0.12], [s * 1.6, s * 0.24], [0, s * 0.85]];
    default: return [[0, 0], [s, 0], [s, s * 0.5], [0, s * 0.5]];
  }
}

// ------------------------------------------------------------------ builders

/** Build one component in its local frame. The caller places and orients the group. */
export function buildComponent(spec: ComponentSpec, tile: number, detail = 4): Parts {
  const parts = new Parts();
  const segmentsFor = (radius: number) => Math.max(24, Math.min(96, Math.ceil(radius * 24)));
  switch (spec.type) {
    case "dome": {
      const facetedDome = spec.profile === "faceted";
      const segments = facetedDome ? Math.max(10, spec.ribs ?? 12) : spec.ribs ? Math.max(spec.ribs * 4, segmentsFor(spec.radius)) : segmentsFor(spec.radius);
      const outer = domeProfile(spec.profile, spec.radius, spec.rise);
      const t = spec.thickness ?? Math.min(spec.radius, spec.rise) * 0.06;
      const inner = domeProfile(spec.profile, Math.max(0.01, spec.radius - t), Math.max(0.01, spec.rise - t)).reverse();
      // Outer surface up to the apex, inner surface back down: a closed shell that can be cut in section.
      // A semidome is the half towards local +z; its open face abuts the hall it extends, so it is not a closed solid.
      const shell = spec.half ? lathe([...outer, ...inner, outer[0]], Math.ceil(segments / 2), tile, -Math.PI / 2, Math.PI)
        : lathe([...outer, ...inner, outer[0]], segments, tile);
      parts.add("body", facetedDome ? faceted(shell) : shell, undefined, !spec.half);
      if (spec.half) {
        // The arch ring that frames the open face, as a semidome's great arch does.
        const ring = Math.max(0.12, spec.radius * 0.04);
        const arch = archCurve("semicircular", spec.radius * 2, 24).map(([x, y]): [number, number] => [x, y * spec.rise / spec.radius]);
        const outerArch = archCurve("semicircular", (spec.radius + ring) * 2, 24).map(([x, y]): [number, number] => [x, y * (spec.rise + ring) / (spec.radius + ring)]);
        parts.add("accent", extrude([...outerArch, ...arch.slice().reverse()], ring, tile), at(0, 0, ring / 2));
      }
      if (spec.ribs && !facetedDome && !spec.half) {
        const width = Math.max(0.04, spec.radius * 0.035);
        for (let k = 0; k < spec.ribs; k++) {
          const angle = 2 * Math.PI * k / spec.ribs;
          for (let i = 0; i + 1 < outer.length - 2; i++) {
            const [r0, y0] = outer[i], [r1, y1] = outer[i + 1];
            const length = Math.hypot(r1 - r0, y1 - y0);
            const rib = box(width, length, width, tile);
            const tilt = Math.atan2(r1 - r0, y1 - y0);
            const matrix = new T.Matrix4().makeRotationY(-angle)
              .multiply(new T.Matrix4().makeTranslation((r0 + r1) / 2 + width * 0.3, (y0 + y1) / 2, 0))
              .multiply(new T.Matrix4().makeRotationZ(-tilt));
            parts.add("body", rib, matrix);
          }
        }
      }
      if (!spec.half && !facetedDome) {
        // The springing collar where the shell meets its drum, and a lotus crest round the apex under the finial.
        const R = spec.radius, c = Math.max(0.05, R * 0.035);
        parts.add("accent", lathe([[R - c, 0], [R + c * 0.6, 0], [R + c * 0.6, c * 1.2], [R + c * 0.2, c * 2], [R - c, c * 2], [R - c, 0]], segments, tile));
        if (spec.finial && spec.profile !== "elliptical") {
          const top = outer[outer.length - 1][1], k = R * 0.11;
          parts.add("accent", lathe([[0, top - k * 0.35], [k * 0.95, top - k * 0.3], [k * 1.05, top - k * 0.05], [k * 0.7, top + k * 0.25], [k * 0.35, top + k * 0.42], [0, top + k * 0.45]], 32, tile));
        }
      }
      if (spec.finial && !spec.half) parts.add("metal", lathe(finialProfile(spec.finial), 16, tile), at(0, spec.rise * 0.985 + (facetedDome ? 0 : spec.radius * 0.04), 0));
      break;
    }
    case "drum": {
      const sides = drumSides(spec);
      const wall = spec.thickness ?? Math.max(0.15, spec.radius * 0.08);
      const facet = 2 * spec.radius * Math.tan(Math.PI / sides);
      const cornice = Math.min(0.25, spec.height * 0.08);
      const body = spec.height - cornice;
      const every = spec.openings ? sides / spec.openings : 0;
      const span = Math.min(spec.openingWidth ?? facet * 0.5, facet * 0.85);
      const arch = spec.arch ?? "semicircular";
      const springing = Math.max(0.1, (spec.openingHeight ?? body * 0.6) - archRise(arch, span));
      for (let i = 0; i < sides; i++) {
        const angle = 2 * Math.PI * (i + 0.5) / sides;
        const pierced = every && Math.abs(i % every) < 1e-6;
        const outline: Profile = pierced ? archedBay(facet, body, arch, span, springing)
          : [[-facet / 2, 0], [facet / 2, 0], [facet / 2, body], [-facet / 2, body]];
        const panel = extrude(outline, wall, tile);
        // Facet normal points outward along the angle; local x of the panel runs along the facet.
        const apothem = spec.radius - wall / 2;
        parts.add("body", panel, new T.Matrix4().makeRotationY(Math.PI / 2 + angle).premultiply(at(apothem * Math.cos(angle), 0, -apothem * Math.sin(angle))));
        if (!pierced) {
          // A blind arch on each closed facet, in the rhythm of the open ones.
          const ring = Math.max(0.06, span * 0.1);
          const face = new T.Matrix4().makeRotationY(Math.PI / 2 + angle).premultiply(at((apothem + wall / 2 + 0.03) * Math.cos(angle), 0, -(apothem + wall / 2 + 0.03) * Math.sin(angle)));
          parts.add("accent", extrude(archRing(arch, span + 2 * ring, span, springing).map(([x, y]): [number, number] => [x, y + body * 0.08]), 0.06, tile), face);
        }
        if (pierced) {
          const glass = extrude(opening(arch, span, springing), 0.02, tile);
          parts.add("glass", glass, new T.Matrix4().makeRotationY(Math.PI / 2 + angle)
            .premultiply(at((apothem - wall * 0.2) * Math.cos(angle), 0, -(apothem - wall * 0.2) * Math.sin(angle))), false);
        }
      }
      // Engaged colonnettes at the facet angles, standing on a base ring.
      const colonnette = Math.max(0.05, Math.min(0.25, facet * 0.045));
      for (let i = 0; i < sides; i++) {
        const angle = 2 * Math.PI * i / sides, rc = spec.radius / Math.cos(Math.PI / sides);
        parts.add("accent", new T.CylinderGeometry(colonnette, colonnette * 1.15, body, 12).translate(0, body / 2, 0), at(rc * Math.cos(angle), 0, -rc * Math.sin(angle)));
      }
      const r = spec.radius;
      parts.add("accent", lathe([[r - wall, 0], [r + colonnette * 2.2, 0], [r + colonnette * 2.2, body * 0.06], [r - wall, body * 0.06]], Math.max(sides, 24), tile));
      parts.add("body", lathe([[r - wall, body], [r + cornice * 0.6, body], [r + cornice * 0.6, body + cornice * 0.5],
        [r + cornice, body + cornice * 0.75], [r + cornice, spec.height], [r - wall, spec.height], [r - wall, body]], Math.max(sides, 24), tile));
      break;
    }
    case "tower": {
      const sides = spec.sides || segmentsFor(spec.radius);
      const radiusAt = (y: number) => spec.radius + (spec.topRadius - spec.radius) * y / spec.height;
      let shaft: T.BufferGeometry = new T.CylinderGeometry(spec.topRadius, spec.radius, spec.height, sides, 1);
      shaft.translate(0, spec.height / 2, 0);
      if (spec.sides) shaft = faceted(shaft);
      parts.add("body", uvMetres(shaft, 2 * Math.PI * spec.radius, spec.height, tile));
      // An articulated base: plinth ring, torus and fillet where the shaft starts.
      const foot = Math.min(0.4, spec.height * 0.025), r0 = spec.radius;
      parts.add("accent", lathe([[r0 - 0.05, 0], [r0 * 1.14, 0], [r0 * 1.14, foot], [r0 * 1.08, foot * 1.3], [r0 * 1.08, foot * 2], [r0 * 1.02, foot * 2.3], [r0 - 0.05, foot * 2.3]], sides, tile));
      for (let i = 1; i <= (spec.bands ?? 0); i++) {
        const y = spec.height * i / ((spec.bands ?? 0) + 1), r = radiusAt(y) + 0.05, h = Math.min(0.25, spec.height * 0.012);
        parts.add("accent", lathe([[r - 0.1, y], [r, y], [r, y + h], [r - 0.1, y + h], [r - 0.1, y]], sides, tile));
      }
      for (const item of spec.balconies ?? []) {
        const r = radiusAt(item.height), outer = r + item.projection, slab = Math.min(0.3, item.projection * 0.4);
        // Corbelled underside in stepped tiers (an approximation of muqarnas corbelling, not its cells), the
        // walking slab, and an open railing of posts between a curb and a rail.
        const tiers = 3, drop = item.projection * 1.1;
        for (let k = 0; k < tiers; k++) {
          const rk = r + item.projection * (k + 1) / (tiers + 0.4), y0 = item.height - slab - drop * (1 - k / tiers), y1 = y0 + drop / tiers;
          parts.add("accent", lathe([[r - 0.02, y0], [rk, y0], [rk, y1], [r - 0.02, y1], [r - 0.02, y0]], sides, tile));
        }
        parts.add("body", lathe([[r, item.height - slab], [outer, item.height - slab], [outer, item.height], [r, item.height], [r, item.height - slab]], sides, tile));
        const parapet = Math.min(1.0, item.projection * 1.4), wall = Math.min(0.12, item.projection * 0.25);
        const ringAt = (y0: number, y1: number) => lathe([[outer - wall, y0], [outer, y0], [outer, y1], [outer - wall, y1], [outer - wall, y0]], sides, tile);
        parts.add("body", ringAt(item.height, item.height + wall * 0.8));
        parts.add("body", ringAt(item.height + parapet - wall * 0.8, item.height + parapet));
        const posts = Math.max(8, Math.round(2 * Math.PI * outer / 0.32));
        for (let k = 0; k < posts; k++) {
          const a = 2 * Math.PI * k / posts, rp = outer - wall / 2;
          parts.add("body", box(wall * 0.7, parapet, wall * 0.7, tile), at(rp * Math.cos(a), item.height + parapet / 2, -rp * Math.sin(a)));
        }
      }
      const totalCap = spec.cap === "none" ? 0 : spec.capHeight ?? spec.topRadius * 1.6;
      // A domed cap stands on an open lantern of slender columns under a projecting eave, as a minaret's
      // crowning pavilion does; the lantern takes half the cap's height, so the tower's height is unchanged.
      const lantern = (spec.cap === "dome" || spec.cap === "onion") && spec.topRadius >= 0.25 ? totalCap * 0.5 : 0;
      const capHeight = totalCap - lantern, base = spec.height + lantern;
      const r = spec.topRadius * (spec.cap === "flat" ? 1.12 : 1.05);
      if (lantern) {
        const columns = 8, rc = spec.topRadius * 0.82, rr = Math.max(0.03, spec.topRadius * 0.08), eave = Math.max(0.08, lantern * 0.12);
        parts.add("body", lathe([[0, spec.height], [r, spec.height], [r, spec.height + eave * 0.6], [0, spec.height + eave * 0.6]], sides, tile));
        for (let k = 0; k < columns; k++) {
          const a = 2 * Math.PI * (k + 0.5) / columns;
          parts.add("body", new T.CylinderGeometry(rr, rr * 1.1, lantern - eave * 1.6, 10).translate(0, spec.height + eave * 0.6 + (lantern - eave * 1.6) / 2, 0), at(rc * Math.cos(a), 0, -rc * Math.sin(a)));
        }
        parts.add("accent", lathe([[0, base - eave], [r * 1.45, base - eave * 1.6], [r * 1.45, base - eave * 1.1], [r * 1.05, base], [0, base]], sides, tile));
      }
      if (spec.cap === "flat") parts.add("body", lathe([[0, spec.height], [r, spec.height], [r, spec.height + capHeight], [0, spec.height + capHeight]], sides, tile));
      else if (spec.cap === "cone" || spec.cap === "pointed") {
        const profile: Profile = spec.cap === "cone" ? [[r, 0], [0, capHeight]] : [[r, 0], [r * 0.82, capHeight * 0.45], [r * 0.4, capHeight * 0.85], [0, capHeight]];
        parts.add("body", lathe(profile.map(([x, y]) => [x, y + spec.height]), sides, tile), undefined, false);
      } else if (spec.cap !== "none") {
        parts.add("body", lathe(domeProfile(spec.cap === "onion" ? "onion" : "hemispherical", r, capHeight).map(([x, y]) => [x, y + base]), Math.max(sides, 24), tile), undefined, false);
      }
      if (spec.finial) parts.add("metal", lathe(finialProfile(spec.finial), 16, tile), at(0, (spec.cap === "flat" ? spec.height : base) + capHeight * 0.98, 0));
      break;
    }
    case "arcade": {
      const bay = (spec.length - spec.pierWidth) / spec.bays;
      const span = bay - spec.pierWidth;
      const start = -spec.length / 2 + spec.pierWidth / 2;
      for (let i = 0; i < spec.bays; i++) {
        const panel = extrude(archedBay(bay, spec.height, spec.arch, span, spec.springing, !spec.columns), spec.depth, tile);
        parts.add("body", panel, at(start + bay * (i + 0.5), 0, 0));
      }
      // Half piers at each end complete the end bays; with columns they become spandrel ends above the capitals.
      for (const side of [-1, 1]) {
        const from = spec.columns ? spec.springing : 0;
        parts.add("body", box(spec.pierWidth / 2, spec.height - from, spec.depth, tile), at(side * (spec.length / 2 - spec.pierWidth / 4), from + (spec.height - from) / 2, 0));
      }
      if (spec.columns) {
        const radius = spec.pierWidth * 0.38;
        const profile = columnProfile("tuscan", radius, spec.springing);
        for (let i = 0; i <= spec.bays; i++) parts.add("accent", lathe(profile, 20, tile), at(start + bay * i, 0, 0));
      }
      break;
    }
    case "gateway": {
      parts.add("body", extrude(archedBay(spec.width, spec.height, spec.arch, spec.span, spec.springing), spec.depth, tile));
      // Receding rings: each a smaller arch on the same springing line, starting further back, to the rear face.
      const layers = spec.layers ?? 0, step = spec.depth / (layers + 1);
      let span = spec.span;
      for (let k = 1; k <= layers; k++) {
        const inner = span * (1 - 0.16 / (1 + 0.15 * k));
        const deep = spec.depth - k * step;
        parts.add(k % 2 ? "accent" : "body", extrude(archRing(spec.arch, span, inner, spec.springing), deep, tile), at(0, 0, -spec.depth / 2 + deep / 2));
        span = inner;
      }
      if (spec.blind) {
        // The back of the niche: a doorway, and a smaller arched window above it where the niche is tall enough.
        const door = Math.min(span * 0.46, 3.2), doorSpring = Math.min(spec.springing * 0.55, door * 1.6);
        const crown = spec.springing + archRise(spec.arch, span), doorTop = doorSpring + archRise(spec.arch, door);
        const window = door * 0.62, windowSpring = doorTop + window * 0.35 + 0.2;
        const holes = windowSpring + window * 0.9 + archRise(spec.arch, window) < crown - 0.25
          ? [opening(spec.arch, window, window * 0.9).map(([x, y]): [number, number] => [x, y + windowSpring])] : [];
        parts.add("body", extrude(archRing(spec.arch, span, door, spec.springing, doorSpring), 0.16, tile, holes), at(0, 0, -spec.depth / 2 + 0.08));
        parts.add("glass", extrude(opening(spec.arch, door, doorSpring), 0.03, tile), at(0, 0, -spec.depth / 2 + 0.02), false);
        for (const hole of holes) parts.add("glass", extrude(hole, 0.03, tile), at(0, 0, -spec.depth / 2 + 0.02), false);
      }
      // A framing band around the arch: the pishtaq or portal surround, in the accent material.
      const band = Math.min(0.25, spec.width * 0.04);
      parts.add("accent", box(spec.width + band, band, spec.depth + band, tile), at(0, spec.height - band / 2, 0));
      for (const side of [-1, 1]) parts.add("accent", box(band, spec.height, spec.depth + band, tile), at(side * (spec.width / 2), spec.height / 2, 0));
      if (spec.framed) {
        // Alfiz: a rectangular border round the arch, its spandrels set slightly back, and a parapet with corner finials.
        const crown = spec.springing + archRise(spec.arch, spec.span), m = band * 1.6, strip = band * 0.7;
        const half = spec.span / 2 + archBulge(spec.arch, spec.span) + m, top = Math.min(spec.height - band * 1.5, crown + m);
        const z = spec.depth / 2 + strip / 2;
        parts.add("accent", box(half * 2 + strip, strip, strip, tile), at(0, top, z));
        for (const side of [-1, 1]) parts.add("accent", box(strip, top, strip, tile), at(side * half, top / 2, z));
        parts.add("body", box(spec.width + band, band * 2, spec.depth * 0.5, tile), at(0, spec.height + band, spec.depth / 4));
        for (const side of [-1, 1]) parts.add("accent", lathe(finialProfile(Math.max(0.8, spec.width * 0.1)), 12, tile), at(side * spec.width / 2, spec.height + band * 2, spec.depth / 2 - band));
      }
      break;
    }
    case "vault": {
      const arch: ArchShape = spec.shape === "pointed" ? "pointed" : "semicircular";
      const barrel = (span: number, length: number) => {
        const inner = archCurve(arch, span, 32);
        const outer = archCurve(arch, span + 2 * spec.thickness, 32);
        const outline: Profile = [...outer, ...inner.slice().reverse()];
        return extrude(outline, length, tile);
      };
      if (spec.shape === "cloister") {
        parts.add("body", cloister(spec.length / 2, spec.span / 2, spec.thickness, tile));
        break;
      }
      parts.add("body", barrel(spec.span, spec.length), new T.Matrix4().makeRotationY(Math.PI / 2));
      // Groin: an equal barrel crossing at the centre makes a square groined bay of the same rise.
      if (spec.shape === "groin" || spec.shape === "ribbed") parts.add("body", barrel(spec.span, spec.span));
      if (spec.shape === "ribbed") {
        // Diagonal ribs along the groins and transverse ribs framing the bay, just under the intrados.
        const h = spec.span / 2, curve = archCurve(arch, spec.span, 32);
        const crown = (d: number) => {
          for (let i = 1; i < curve.length; i++) {
            const [x0, y0] = curve[i - 1], [x1, y1] = curve[i];
            if ((d - x0) * (d - x1) <= 0) return x1 === x0 ? y1 : y0 + (y1 - y0) * (d - x0) / (x1 - x0);
          }
          return 0;
        };
        const rib = Math.max(0.08, spec.thickness * 1.4);
        const steps = 24;
        const runs: [number, number, number][][] = [
          Array.from({ length: steps + 1 }, (_, i): [number, number, number] => { const d = -h + 2 * h * i / steps; return [d, crown(d), d]; }),
          Array.from({ length: steps + 1 }, (_, i): [number, number, number] => { const d = -h + 2 * h * i / steps; return [d, crown(d), -d]; }),
          ...[-h, h].map((x) => Array.from({ length: steps + 1 }, (_, i): [number, number, number] => { const d = -h + 2 * h * i / steps; return [x, crown(d), d]; })),
        ];
        for (const run of runs) for (let i = 0; i + 1 < run.length; i++) {
          // Ribs hang just under the intrados and stand on the springing line, never below it.
          const drop = ([x, y, z]: [number, number, number]) => new T.Vector3(x, Math.max(rib / 2, y - rib * 0.35), z);
          const a = drop(run[i]), b = drop(run[i + 1]);
          const length = a.distanceTo(b);
          if (length < 1e-6) continue;
          const matrix = new T.Matrix4().lookAt(a, b, new T.Vector3(0, 1, 0));
          matrix.setPosition(a.clone().add(b).multiplyScalar(0.5));
          parts.add("accent", box(rib, rib, length * 1.02, tile), matrix);
        }
      }
      break;
    }
    case "plinth": {
      for (let i = 0; i < spec.steps; i++) {
        const w = spec.width - 2 * spec.inset * i, d = spec.depth - 2 * spec.inset * i, y = spec.stepHeight * (i + 0.5);
        if (spec.plan === "rectangle") parts.add("body", box(w, spec.stepHeight, d, tile), at(0, y, 0));
        else {
          const sides = spec.plan === "octagon" ? 8 : segmentsFor(w / 2);
          let step: T.BufferGeometry = new T.CylinderGeometry(w / 2, w / 2, spec.stepHeight, sides);
          if (spec.plan === "octagon") step = faceted(step.rotateY(Math.PI / 8));
          step.scale(1, 1, d / w);
          parts.add("body", uvMetres(step, Math.PI * w, spec.stepHeight, tile), at(0, y, 0));
        }
      }
      break;
    }
    case "colonnade": {
      const classicalOrder = ["tuscan", "doric", "ionic", "corinthian", "composite"].includes(spec.order);
      const fluted = Boolean(spec.fluted) && spec.order !== "plain" && spec.order !== "lotus";
      // A fluted column keeps the turned base and capital; its shaft is a channelled surface just outside a slimmer core.
      const profile = columnProfile(spec.order, spec.radius, spec.height, fluted ? 0.9 : 1);
      const shaftTop = spec.height - spec.radius * (spec.order === "corinthian" || spec.order === "composite" ? 2.2 : spec.order === "ionic" ? 0.55 : 0.7);
      const shaftFrom = spec.order === "doric" ? 0 : spec.radius * 0.5;
      const flutedShaft = fluted ? flutes(spec.radius, shaftFrom, shaftTop, spec.order === "doric" ? 20 : 24, tile) : null;
      const places: [number, number][] = spec.ring
        ? Array.from({ length: spec.count }, (_, i) => [spec.ring! * Math.cos(2 * Math.PI * i / spec.count), spec.ring! * Math.sin(2 * Math.PI * i / spec.count)])
        : Array.from({ length: spec.count }, (_, i) => [spec.count === 1 ? 0 : -spec.length / 2 + spec.length * i / (spec.count - 1), 0]);
      const classical = ["tuscan", "doric", "ionic", "corinthian", "composite"].includes(spec.order);
      for (const [x, y] of places) {
        parts.add("body", lathe(profile, 24, tile), at(x, 0, -y));
        if (flutedShaft) parts.add("body", flutedShaft.clone(), at(x, 0, -y), false);
        const turn = spec.ring ? Math.atan2(y, x) : 0;
        if (spec.order === "corinthian" || spec.order === "composite") {
          // Two tiers of eight acanthus leaves curling out from the bell: blocks, not carving.
          for (let tier = 0; tier < 2; tier++) for (let k = 0; k < 8; k++) {
            const a = (2 * Math.PI * (k + tier * 0.5)) / 8, r = spec.radius * (0.98 + tier * 0.06), yLeaf = spec.height - spec.radius * (1.75 - tier * 0.55);
            const leaf = box(spec.radius * 0.55, spec.radius * 0.7, spec.radius * 0.1, tile);
            parts.add("body", leaf, new T.Matrix4().makeRotationX(-0.28).premultiply(new T.Matrix4().makeTranslation(0, yLeaf, r))
              .premultiply(new T.Matrix4().makeRotationY(a + turn)).premultiply(at(x, 0, -y)));
          }
        }
        if (classical) parts.add("body", box(spec.radius * 2.7, spec.radius * 0.22, spec.radius * 2.7, tile),
          new T.Matrix4().makeRotationY(turn).premultiply(at(x, spec.height - spec.radius * 0.11, -y)));
        if (spec.order === "ionic" || spec.order === "composite") for (const side of [-1, 1]) {
          // Volutes as scroll drums at each side of the capital; their carving is surface detail.
          const scroll = new T.CylinderGeometry(spec.radius * 0.3, spec.radius * 0.3, spec.radius * 1.5, 16).rotateX(Math.PI / 2);
          parts.add("body", scroll, new T.Matrix4().makeTranslation(side * spec.radius * 1.05, spec.height - spec.radius * 0.5, 0)
            .premultiply(new T.Matrix4().makeRotationY(turn)).premultiply(at(x, 0, -y)));
        }
      }
      const e = spec.entablature ?? 0;
      if (e > 0) {
        const depth = spec.radius * 2.8;
        if (spec.ring) parts.add("body", lathe([[spec.ring - depth / 2, spec.height], [spec.ring + depth / 2, spec.height],
          [spec.ring + depth / 2, spec.height + e], [spec.ring - depth / 2, spec.height + e], [spec.ring - depth / 2, spec.height]], Math.max(48, spec.count * 4), tile));
        if (spec.ring && spec.order === "lotus") {
          // The chhajja: a thin sloping eave round the pavilion, on the beam over its columns.
          const reach = spec.ring * 0.28, t = Math.max(0.03, e * 0.35), top = spec.height + e, outerR = spec.ring + depth / 2 + reach;
          parts.add("accent", lathe([[spec.ring - depth / 2, top], [outerR, top - reach * 0.35], [outerR, top - reach * 0.35 - t], [spec.ring + depth / 2, top - t * 1.4], [spec.ring - depth / 2, top - t * 1.4], [spec.ring - depth / 2, top]], Math.max(48, spec.count * 4), tile));
        }
        else entablature(parts, { length: spec.length + depth, front: depth / 2, back: -(spec.depth ?? depth / 2), base: spec.height, height: e,
          order: classicalOrder ? spec.order : "plain", bays: places.map(([x]) => x), pediment: spec.pediment ?? 0, radius: spec.radius }, tile);
      }
      break;
    }
    case "spire": {
      const sides = spec.shape === "pyramid" ? spec.sides || 4 : spec.sides || segmentsFor(spec.radius);
      if (spec.shape === "crocketed") {
        // A Gothic pinnacle: a square shaft, a steep pyramid with crockets climbing its arrises, and a finial.
        const shaft = spec.height * 0.38, cone = spec.height * 0.5, r = spec.radius;
        parts.add("body", box(r * 1.5, shaft, r * 1.5, tile), at(0, shaft / 2, 0));
        parts.add("body", faceted(lathe([[0, shaft], [r * 1.06, shaft], [0, shaft + cone]], 4, tile).rotateY(Math.PI / 4)));
        const knobs = Math.max(2, Math.min(6, Math.round(cone / (r * 0.9))));
        for (let k = 0; k < 4; k++) for (let i = 1; i <= knobs; i++) {
          const t = i / (knobs + 1), a = Math.PI / 4 + (k * Math.PI) / 2, rr = r * 1.06 * (1 - t) + r * 0.12;
          parts.add("body", box(r * 0.22, r * 0.22, r * 0.22, tile), at(rr * Math.cos(a), shaft + cone * t, -rr * Math.sin(a)));
        }
        parts.add("body", lathe(finialProfile(spec.height - shaft - cone).map(([q, y]): [number, number] => [q * r * 3.5 / spec.height, y]), 12, tile), at(0, shaft + cone * 0.98, 0));
        break;
      }
      const profile: Profile = spec.shape === "finial" ? finialProfile(spec.height).map(([r, y]) => [r * spec.radius / (0.15 * spec.height), y])
        : spec.shape === "needle" ? [[0, 0], [spec.radius, 0], [spec.radius * 0.35, spec.height * 0.75], [0, spec.height]]
        : [[0, 0], [spec.radius, 0], [0, spec.height]];
      let geometry: T.BufferGeometry = lathe(profile, sides, tile);
      if (spec.shape === "pyramid") geometry = faceted(geometry.rotateY(Math.PI / sides));
      parts.add("body", geometry);
      break;
    }
    case "moulding": {
      const area = spec.outline.reduce((sum, [x, y], i) => { const [nx, ny] = spec.outline[(i + 1) % spec.outline.length]; return sum + x * ny - nx * y; }, 0);
      const ccw = area > 0;
      const n = spec.outline.length;
      // Outward unit normal of each edge and the mitred offset at each corner.
      const normals = spec.outline.map(([x, y], i) => {
        const [nx, ny] = spec.outline[(i + 1) % n];
        const len = Math.hypot(nx - x, ny - y) || 1;
        return ccw ? [(ny - y) / len, -(nx - x) / len] : [-(ny - y) / len, (nx - x) / len];
      });
      const mitre = spec.outline.map((_, i) => {
        const [ax, ay] = normals[(i + n - 1) % n], [bx, by] = normals[i];
        const mx = ax + bx, my = ay + by, len = Math.hypot(mx, my) || 1;
        const cos = Math.max(0.25, (mx * bx + my * by) / len);
        return [mx / len / cos, my / len / cos];
      });
      if (spec.profile === "crenellation") {
        // Merlons of the band's size, spaced along each edge with equal gaps.
        parts.add("body", ruledBand(spec.outline, mitre, [[0, 0], [spec.size * 0.4, 0], [spec.size * 0.4, spec.size * 0.6], [0, spec.size * 0.6]], tile));
        for (let i = 0; i < n; i++) {
          const [ax, ay] = spec.outline[i], [bx, by] = spec.outline[(i + 1) % n];
          const len = Math.hypot(bx - ax, by - ay), count = Math.max(1, Math.floor(len / (spec.size * 1.6)));
          for (let j = 0; j < count; j++) {
            const t = (j + 0.5) / count, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
            const [ox, oy] = normals[i];
            parts.add("body", box(spec.size * 0.8, spec.size, spec.size * 0.4, tile),
              new T.Matrix4().makeRotationY(Math.atan2(by - ay, bx - ax)).premultiply(at(x + ox * spec.size * 0.2, spec.size * 1.1, -(y + oy * spec.size * 0.2))));
          }
        }
        break;
      }
      parts.add("body", ruledBand(spec.outline, mitre, mouldingSection(spec.profile === "dentil" ? "cornice" : spec.profile, spec.size), tile));
      if (spec.profile === "dentil") {
        // A row of small blocks under the cornice's overhang, spaced about their own width apart along every edge.
        const d = spec.size * 0.14;
        for (let i = 0; i < n; i++) {
          const [ax, ay] = spec.outline[i], [bx, by] = spec.outline[(i + 1) % n];
          const len = Math.hypot(bx - ax, by - ay), count = Math.min(400, Math.max(1, Math.floor(len / (d * 2))));
          const [ox, oy] = normals[i];
          for (let j = 0; j < count; j++) {
            const t = (j + 0.5) / count, x = ax + (bx - ax) * t + ox * spec.size * 0.38, y = ay + (by - ay) * t + oy * spec.size * 0.38;
            parts.add("accent", box(d, d * 1.4, d * 1.4, tile), new T.Matrix4().makeRotationY(Math.atan2(by - ay, bx - ax)).premultiply(at(x, spec.size * 0.26, -y)));
          }
        }
      }
      break;
    }
    case "screen": {
      const arch = spec.arch && spec.arch !== "flat" ? spec.arch : null;
      const rise = arch ? archRise(arch, spec.width) : 0;
      const outline: Profile = arch
        ? [[-spec.width / 2, 0], [spec.width / 2, 0], ...archCurve(arch, spec.width).reverse().map(([x, y]): [number, number] => [x, y + spec.height - rise])]
        : [[-spec.width / 2, 0], [spec.width / 2, 0], [spec.width / 2, spec.height], [-spec.width / 2, spec.height]];
      const margin = Math.max(spec.cell * 0.35, 0.03);
      const holes = (spec.pattern === "tracery" ? traceryHoles(arch ?? "pointed", spec.cell, spec.width, spec.height, rise)
        : latticeHoles(spec.pattern, spec.cell, spec.width, spec.height))
        .filter((hole) => hole.every((p) => insideWithMargin(p, outline, spec.pattern === "tracery" ? spec.cell * 0.4 : margin)));
      parts.add("body", extrude(outline, spec.depth, tile, holes.slice(0, 900)));
      break;
    }
    case "buttress": {
      // Local +z is outward from the wall face at z = 0. Each stage steps back and is capped by a sloped weathering.
      const stand = spec.flying ?? 0;
      const stageHeight = spec.height / spec.stages;
      for (let i = 0; i < spec.stages; i++) {
        const depth = spec.depth * (1 - 0.22 * i), y0 = stageHeight * i;
        const top = i === spec.stages - 1 ? stageHeight - depth * 0.6 : stageHeight;
        parts.add("body", box(spec.width, top, depth, tile), at(0, y0 + top / 2, stand + depth / 2));
        const cap = extrude([[0, 0], [depth, 0], [0, depth * 0.6]], spec.width, tile);
        parts.add("body", cap, new T.Matrix4().makeRotationY(-Math.PI / 2).premultiply(at(0, y0 + top, stand)));
      }
      if (stand > 0) {
        // A half arch from the pier back to the wall, rising towards the wall it props.
        const yPier = spec.height * 0.72, yWall = spec.height * 0.92, thick = Math.max(0.2, spec.height * 0.05);
        const under = Array.from({ length: 13 }, (_, i): [number, number] => {
          const t = i / 12, z = stand * (1 - t);
          return [z, yPier - thick + (yWall - yPier) * t - stand * 0.35 * Math.sin(Math.PI * t)];
        });
        const outline: Profile = [[stand, yPier], [0, yWall], ...under.slice().reverse()];
        parts.add("body", extrude(outline, spec.width * 0.6, tile), new T.Matrix4().makeRotationY(-Math.PI / 2));
      }
      break;
    }
    case "truss": {
      const chord = Math.max(0.06, Math.min(0.28, spec.height * 0.12));
      const web = chord * 0.72;
      const strut = (a: [number, number, number], b: [number, number, number], size: number, slot: ComponentSlot = "metal") => {
        const va = new T.Vector3(...a), vb = new T.Vector3(...b);
        const len = va.distanceTo(vb);
        if (len < 1e-4) return;
        const m = new T.Matrix4().lookAt(va, vb, new T.Vector3(0, 1, 0));
        m.setPosition(va.clone().add(vb).multiplyScalar(0.5));
        parts.add(slot, box(size, size, len, tile), m);
      };
      if (spec.shape === "diagrid") {
        const x0 = -spec.length / 2, bay = spec.length / spec.bays;
        const member = Math.min(spec.depth ?? chord, bay * 0.18, spec.height * 0.12);
        for (let i = 0; i < spec.bays; i++) {
          const a = x0 + i * bay, b = a + bay;
          strut([a, 0, 0], [b, spec.height, 0], member);
          strut([b, 0, 0], [a, spec.height, 0], member);
        }
        for (const y of [0, spec.height]) strut([x0, y, 0], [-x0, y, 0], member, "accent");
        break;
      }
      if (spec.shape === "space-frame") {
        const d = spec.depth ?? spec.span;
        const baysX = spec.bays;
        const baysZ = Math.max(1, Math.round(baysX * (d / spec.length)));
        const dx = spec.length / baysX, dz = d / baysZ;
        const x0 = -spec.length / 2, z0 = -d / 2;
        for (let ix = 0; ix <= baysX; ix++) {
          strut([x0 + ix * dx, spec.height, z0], [x0 + ix * dx, spec.height, -z0], chord);
        }
        for (let iz = 0; iz <= baysZ; iz++) {
          strut([x0, spec.height, z0 + iz * dz], [-x0, spec.height, z0 + iz * dz], chord);
        }
        for (let ix = 0; ix < baysX; ix++) for (let iz = 0; iz < baysZ; iz++) {
          const cx = x0 + (ix + 0.5) * dx, cz = z0 + (iz + 0.5) * dz;
          for (const ox of [0, 1]) for (const oz of [0, 1]) {
            strut([cx, 0, cz], [x0 + (ix + ox) * dx, spec.height, z0 + (iz + oz) * dz], web);
          }
          if (ix + 1 < baysX) strut([cx, 0, cz], [cx + dx, 0, cz], chord, "accent");
          if (iz + 1 < baysZ) strut([cx, 0, cz], [cx, 0, cz + dz], chord, "accent");
        }
        break;
      }
      const x0 = -spec.length / 2, bayLen = spec.length / spec.bays;
      const topY = (u: number) => {
        if (spec.shape === "bowstring") return spec.height * (0.4 + 0.6 * Math.sin(Math.PI * u));
        if (spec.shape === "arched") return spec.height * (0.35 + 0.65 * Math.sin(Math.PI * u));
        return spec.height;
      };
      const botY = (u: number) => spec.shape === "arched" ? spec.height * 0.45 * Math.sin(Math.PI * u) : 0;
      const depthOffsets = spec.depth && spec.depth > chord * 2 ? [-spec.depth / 2, spec.depth / 2] : [0];
      for (const z of depthOffsets) {
        for (let i = 0; i < spec.bays; i++) {
          const u0 = i / spec.bays, u1 = (i + 1) / spec.bays;
          const ax = x0 + i * bayLen, bx = x0 + (i + 1) * bayLen;
          strut([ax, topY(u0), z], [bx, topY(u1), z], chord);
          strut([ax, botY(u0), z], [bx, botY(u1), z], chord);
          strut([ax, botY(u0), z], [ax, topY(u0), z], web);
          if (spec.shape === "pratt") {
            const leftHigh = i < spec.bays / 2;
            strut(leftHigh ? [ax, topY(u0), z] : [ax, botY(u0), z], leftHigh ? [bx, botY(u1), z] : [bx, topY(u1), z], web);
          } else {
            const even = i % 2 === 0;
            strut(even ? [ax, botY(u0), z] : [ax, topY(u0), z], even ? [bx, topY(u1), z] : [bx, botY(u1), z], web);
          }
        }
        strut([x0 + spec.length, botY(1), z], [x0 + spec.length, topY(1), z], web);
      }
      if (depthOffsets.length === 2) {
        for (let i = 0; i <= spec.bays; i++) {
          const x = x0 + i * bayLen, u = i / spec.bays;
          strut([x, topY(u), depthOffsets[0]], [x, topY(u), depthOffsets[1]], web, "accent");
          strut([x, botY(u), depthOffsets[0]], [x, botY(u), depthOffsets[1]], web, "accent");
        }
      }
      break;
    }
    case "canopy": {
      const slope = T.MathUtils.degToRad(spec.slopeDeg ?? 0);
      const roofMat = new T.Matrix4().makeRotationX(slope).premultiply(at(0, spec.height + spec.thickness / 2, 0));
      parts.add("body", box(spec.width, spec.thickness, spec.depth, tile), roofMat);
      const ribs = Math.max(2, spec.count ?? 4);
      const ribH = Math.max(0.08, spec.thickness * 0.7);
      for (let i = 0; i < ribs; i++) {
        const x = ribs === 1 ? 0 : -spec.width * 0.46 + (spec.width * 0.92 * i) / (ribs - 1);
        const ribMat = new T.Matrix4().makeRotationX(slope).premultiply(at(x, spec.height - ribH / 2, 0));
        parts.add("accent", box(Math.max(0.08, spec.width * 0.025), ribH, spec.depth * 0.94, tile), ribMat);
      }
      if (spec.columns !== false) {
        const cols = Math.max(2, Math.min(6, spec.count ?? 2));
        const r = Math.max(0.09, Math.min(0.28, spec.height * 0.045));
        const colZ = -spec.depth * 0.28;
        for (let i = 0; i < cols; i++) {
          const x = -spec.width * 0.4 + (spec.width * 0.8 * i) / Math.max(1, cols - 1);
          const colH = Math.max(0.5, spec.height - Math.tan(slope) * colZ);
          parts.add("metal", new T.CylinderGeometry(r, r * 1.15, colH, 12).translate(0, colH / 2, 0), at(x, 0, colZ));
        }
      }
      break;
    }
    case "louver": {
      const frame = Math.max(0.04, Math.min(0.12, Math.min(spec.width, spec.height) * 0.04));
      for (const side of [-1, 1]) {
        parts.add("metal", box(frame, spec.height, spec.depth, tile), at(side * (spec.width / 2 - frame / 2), spec.height / 2, 0));
        parts.add("metal", box(spec.width, frame, spec.depth, tile), at(0, side < 0 ? frame / 2 : spec.height - frame / 2, 0));
      }
      const tilt = T.MathUtils.degToRad(spec.tiltDeg ?? 25);
      const bladeT = Math.max(0.02, spec.depth * 0.12);
      const addHorizontal = () => {
        for (let i = 0; i < spec.count; i++) {
          const y = frame + ((spec.height - 2 * frame) * (i + 0.5)) / spec.count;
          parts.add("body", box(spec.width - 2 * frame, bladeT, spec.depth * 0.92, tile),
            new T.Matrix4().makeRotationX(tilt).premultiply(at(0, y, 0)));
        }
      };
      const addVertical = () => {
        for (let i = 0; i < spec.count; i++) {
          const x = -spec.width / 2 + frame + ((spec.width - 2 * frame) * (i + 0.5)) / spec.count;
          parts.add("body", box(bladeT, spec.height - 2 * frame, spec.depth * 0.92, tile),
            new T.Matrix4().makeRotationY(tilt).premultiply(at(x, spec.height / 2, 0)));
        }
      };
      if (spec.shape === "horizontal") addHorizontal();
      else if (spec.shape === "vertical") addVertical();
      else { addHorizontal(); addVertical(); }
      break;
    }
    case "balcony": {
      parts.add("body", box(spec.width, spec.thickness, spec.depth, tile), at(0, spec.thickness / 2, 0));
      const railY = spec.thickness;
      if (spec.shape === "solid") {
        const w = 0.14;
        parts.add("body", box(spec.width, spec.height, w, tile), at(0, railY + spec.height / 2, spec.depth / 2 - w / 2));
        for (const side of [-1, 1]) {
          parts.add("body", box(w, spec.height, spec.depth, tile), at(side * (spec.width / 2 - w / 2), railY + spec.height / 2, 0));
        }
        parts.add("accent", box(spec.width + 0.04, 0.06, w + 0.04, tile), at(0, railY + spec.height + 0.03, spec.depth / 2 - w / 2));
      } else {
        const post = 0.05;
        const cap = 0.05;
        parts.add("metal", box(spec.width, cap, cap, tile), at(0, railY + spec.height - cap / 2, spec.depth / 2 - cap / 2));
        for (const side of [-1, 1]) {
          parts.add("metal", box(cap, cap, spec.depth, tile), at(side * (spec.width / 2 - cap / 2), railY + spec.height - cap / 2, 0));
        }
        const frontPosts = Math.max(2, Math.round(spec.width / 0.9) + 1);
        for (let i = 0; i < frontPosts; i++) {
          const x = -spec.width / 2 + cap / 2 + ((spec.width - cap) * i) / (frontPosts - 1);
          parts.add("metal", box(post, spec.height, post, tile), at(x, railY + spec.height / 2, spec.depth / 2 - cap / 2));
        }
        if (spec.shape === "glass") {
          parts.add("glass", box(spec.width - cap * 2, spec.height - cap * 1.4, 0.02, tile), at(0, railY + (spec.height - cap) / 2, spec.depth / 2 - cap / 2), false);
          for (const side of [-1, 1]) {
            parts.add("glass", box(0.02, spec.height - cap * 1.4, spec.depth - cap, tile), at(side * (spec.width / 2 - cap / 2), railY + (spec.height - cap) / 2, 0), false);
          }
        } else {
          parts.add("metal", box(spec.width, 0.03, 0.03, tile), at(0, railY + spec.height * 0.5, spec.depth / 2 - cap / 2));
        }
      }
      break;
    }
    case "skylight": {
      const curb = Math.min(0.25, spec.height * 0.25);
      const mullion = 0.06;
      const hw = spec.width / 2, hl = spec.length / 2;
      // Perimeter curb
      for (const side of [-1, 1]) {
        parts.add("body", box(spec.width, curb, 0.14, tile), at(0, curb / 2, side * (hl - 0.07)));
        parts.add("body", box(0.14, curb, spec.length, tile), at(side * (hw - 0.07), curb / 2, 0));
      }
      const roofH = Math.max(0.2, spec.height - curb);
      if (spec.shape === "pyramid") {
        const apex: [number, number, number] = [0, spec.height, 0];
        const corners: [number, number, number][] = [[-hw, curb, -hl], [hw, curb, -hl], [hw, curb, hl], [-hw, curb, hl]];
        const pos: number[] = [];
        for (let i = 0; i < 4; i++) pos.push(...corners[i], ...corners[(i + 1) % 4], ...apex);
        const g = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        parts.add("glass", g, undefined, false);
        for (const c of corners) {
          const va = new T.Vector3(...c), vb = new T.Vector3(...apex);
          const m = new T.Matrix4().lookAt(va, vb, new T.Vector3(0, 1, 0)).setPosition(va.clone().add(vb).multiplyScalar(0.5));
          parts.add("metal", box(mullion, mullion, va.distanceTo(vb), tile), m);
        }
      } else if (spec.shape === "barrel") {
        const segs = 16;
        const glassCurve = archCurve("semicircular", spec.width, segs).map(([x, y]): [number, number] => [x, curb + (y / hw) * roofH]);
        const outerCurve = archCurve("semicircular", spec.width + 0.04, segs).map(([x, y]): [number, number] => [x, curb + (y / hw) * (roofH + 0.02)]);
        parts.add("glass", extrude([...outerCurve, ...glassCurve.slice().reverse()], spec.length, tile), undefined, false);
        for (let i = 0; i <= spec.bays; i++) {
          const z = -hl + (spec.length * i) / spec.bays;
          parts.add("metal", extrude([...outerCurve, ...glassCurve.slice().reverse()], mullion, tile), at(0, 0, z));
        }
      } else {
        // Gable or monitor
        const slopeLen = Math.hypot(hw, roofH), angle = Math.atan2(roofH, hw);
        for (const side of [-1, 1]) {
          const pane = box(slopeLen, 0.025, spec.length, tile);
          parts.add("glass", pane, new T.Matrix4().makeRotationZ(-side * angle).premultiply(at(side * hw / 2, curb + roofH / 2, 0)), false);
          for (let i = 0; i <= spec.bays; i++) {
            const z = -hl + (spec.length * i) / spec.bays;
            parts.add("metal", box(slopeLen, mullion, mullion, tile), new T.Matrix4().makeRotationZ(-side * angle).premultiply(at(side * hw / 2, curb + roofH / 2, z)));
          }
        }
        parts.add("metal", box(mullion, mullion, spec.length, tile), at(0, spec.height, 0));
      }
      break;
    }
    case "staircase": {
      const steps = Math.max(4, Math.min(48, Math.round(spec.height / 0.175)));
      const riser = spec.height / steps;
      if (spec.shape === "spiral") {
        const radius = Math.max(0.8, spec.width);
        const postR = Math.max(0.12, radius * 0.14);
        parts.add("metal", new T.CylinderGeometry(postR, postR, spec.height + (spec.railing ? 1 : 0), 16).translate(0, (spec.height + (spec.railing ? 1 : 0)) / 2, 0));
        for (let i = 0; i < steps; i++) {
          const angle = (2 * Math.PI * i) / Math.max(12, steps);
          const y = (i + 0.5) * riser;
          const tread = box(radius - postR * 0.8, 0.06, (2 * Math.PI * radius) / Math.max(12, steps) * 1.05, tile);
          parts.add("accent", tread, new T.Matrix4().makeTranslation((radius + postR * 0.6) / 2, y, 0).premultiply(new T.Matrix4().makeRotationY(angle)));
          if (spec.railing) {
            const px = Math.cos(angle) * (radius - 0.06), pz = -Math.sin(angle) * (radius - 0.06);
            parts.add("metal", box(0.04, 0.95, 0.04, tile), at(px, y + 0.48, pz));
          }
        }
        break;
      }
      const addFlight = (start: [number, number, number], heading: number, runLen: number, riseLen: number, flightSteps: number) => {
        const treadRun = runLen / flightSteps, stepRise = riseLen / flightSteps;
        const rot = new T.Matrix4().makeRotationY(heading);
        const move = (lx: number, ly: number, lz: number) => new T.Matrix4().makeTranslation(lx, ly, lz).premultiply(rot).premultiply(at(start[0], start[1], start[2]));
        for (let i = 0; i < flightSteps; i++) {
          const h = stepRise * (i + 1);
          parts.add("body", box(spec.width, stepRise, treadRun * 1.04, tile), move(0, h - stepRise / 2, -(i + 0.5) * treadRun));
        }
        const diag = Math.hypot(runLen, riseLen), pitch = Math.atan2(riseLen, runLen);
        parts.add("body", box(spec.width * 0.92, 0.16, diag, tile),
          new T.Matrix4().makeRotationX(pitch).premultiply(move(0, riseLen / 2 - 0.08, -runLen / 2)));
        if (spec.railing) {
          for (const side of [-1, 1]) {
            const rx = side * (spec.width / 2 - 0.04);
            parts.add("metal", box(0.04, 0.05, diag, tile), new T.Matrix4().makeRotationX(pitch).premultiply(move(rx, riseLen / 2 + 0.92, -runLen / 2)));
            for (const end of [0.05, 0.5, 0.95]) {
              parts.add("metal", box(0.04, 0.94, 0.04, tile), move(rx, riseLen * end + 0.47, -runLen * end));
            }
          }
        }
      };
      if (spec.shape === "straight") {
        addFlight([0, 0, spec.length / 2], 0, spec.length, spec.height, steps);
      } else if (spec.shape === "l-shaped") {
        const halfSteps = Math.max(2, Math.floor(steps / 2));
        const run1 = Math.max(1, spec.length * 0.55), run2 = Math.max(1, spec.length * 0.55);
        addFlight([0, 0, run1 / 2], 0, run1, spec.height * 0.5, halfSteps);
        parts.add("body", box(spec.width, 0.2, spec.width, tile), at(0, spec.height * 0.5 - 0.1, -run1 / 2 - spec.width / 2));
        addFlight([spec.width / 2, spec.height * 0.5, -run1 / 2 - spec.width / 2], -Math.PI / 2, run2, spec.height * 0.5, steps - halfSteps);
      } else {
        const halfSteps = Math.max(2, Math.floor(steps / 2));
        const run = Math.max(1, spec.length - spec.width);
        const gap = spec.width * 0.15;
        addFlight([-(spec.width / 2 + gap / 2), 0, spec.length / 2], 0, run, spec.height * 0.5, halfSteps);
        parts.add("body", box(spec.width * 2 + gap, 0.2, spec.width, tile), at(0, spec.height * 0.5 - 0.1, spec.length / 2 - run - spec.width / 2));
        addFlight([spec.width / 2 + gap / 2, spec.height * 0.5, spec.length / 2 - run], Math.PI, run, spec.height * 0.5, steps - halfSteps);
      }
      break;
    }
    case "ramp": {
      const diag = Math.hypot(spec.length, spec.height), pitch = Math.atan2(spec.height, spec.length);
      const thick = Math.min(0.22, spec.height * 0.5);
      const toe = Math.min(spec.length * 0.25, thick / Math.max(0.05, spec.height / spec.length));
      const slab = extrude([[-spec.length / 2, 0], [-spec.length / 2 + toe, 0], [spec.length / 2, Math.max(0.02, spec.height - thick)], [spec.length / 2, spec.height], [-spec.length / 2, 0.02]], spec.width, tile);
      parts.add("body", slab, new T.Matrix4().makeRotationY(-Math.PI / 2));
      for (const side of [-1, 1]) {
        const rx = side * (spec.width / 2 - 0.05);
        parts.add("accent", box(0.08, 0.12, diag, tile), new T.Matrix4().makeRotationX(pitch).premultiply(at(rx, spec.height / 2 + 0.06, 0)));
        if (spec.railing !== false) {
          parts.add("metal", box(0.045, 0.045, diag, tile), new T.Matrix4().makeRotationX(pitch).premultiply(at(rx, spec.height / 2 + 0.92, 0)));
          const posts = Math.max(2, Math.round(spec.length / 1.8) + 1);
          for (let i = 0; i < posts; i++) {
            const t = i / (posts - 1);
            parts.add("metal", box(0.04, 0.92, 0.04, tile), at(rx, spec.height * t + 0.46, spec.length / 2 - spec.length * t));
          }
        }
      }
      break;
    }
    case "furniture": {
      const count = spec.count ?? 1;
      const stride = spec.width * 1.15;
      const xStart = -((count - 1) * stride) / 2;
      for (let i = 0; i < count; i++) {
        const cx = xStart + i * stride;
        const w = spec.width, d = spec.depth, h = spec.height;
        if (spec.shape === "lounge-chair") {
          const cushion = (width: number, height: number, depth: number) => detail >= 3
            ? new RoundedBoxGeometry(width, height, depth, 2, Math.min(width, height, depth) * 0.22)
            : box(width, height, depth, tile);
          parts.add("accent", cushion(w * 0.84, h * 0.2, d * 0.78), at(cx, h * 0.4, d * 0.1));
          parts.add("accent", cushion(w * 0.88, h * 0.67, d * 0.18).rotateX(-0.13), at(cx, h * 0.66, -d * 0.32));
          for (const side of [-1, 1]) {
            parts.add("body", box(w * 0.08, h * 0.08, d * 0.83, tile), at(cx + side * w * 0.43, h * 0.59, 0));
            for (const end of [-1, 1]) parts.add("body", box(w * 0.06, h * 0.56, d * 0.065, tile),
              at(cx + side * w * 0.43, h * 0.28, end * d * 0.31));
          }
        } else if (spec.shape === "kitchen-run") {
          const bays = 4;
          const height = h * 0.94;
          for (let bay = 0; bay < bays; bay++) {
            const x = cx + w * ((bay + 0.5) / bays - 0.5);
            parts.add("body", box(w / bays * 0.98, height * 0.87, d * 0.92, tile), at(x, height * 0.54, 0));
            parts.add("metal", box(w / bays * 0.36, 0.018, 0.025, tile), at(x, height * 0.83, d * 0.47));
          }
          // Four worktop pieces frame the recessed sink basin.
          parts.add("accent", box(w * 0.63, h - height, d, tile), at(cx + w * 0.185, (h + height) / 2, 0));
          parts.add("accent", box(w * 0.15, h - height, d, tile), at(cx - w * 0.425, (h + height) / 2, 0));
          for (const side of [-1, 1]) parts.add("accent", box(w * 0.22, h - height, d * 0.2, tile), at(cx - w * 0.24, (h + height) / 2, side * d * 0.4));
          parts.add("metal", box(w * 0.22, 0.026, d * 0.6, tile), at(cx - w * 0.24, height + 0.016, 0));
          parts.add("metal", box(0.028, 0.18, 0.028, tile), at(cx - w * 0.24, h + 0.06, -d * 0.36));
          parts.add("metal", box(w * 0.24, 0.018, d * 0.68, tile), at(cx + w * 0.3, h, 0));
          for (const side of [-1, 1]) for (const front of [-1, 1]) {
            const radius = Math.min(w * 0.045, d * 0.11);
            parts.add("accent", new T.CylinderGeometry(radius, radius, 0.012, 12), at(cx + w * (0.3 + side * 0.061), h + 0.014, front * d * 0.15));
          }
        } else if (spec.shape === "wc" || spec.shape === "washbasin") {
          const toilet = spec.shape === "wc";
          const bowlBottom = toilet ? h * 0.38 : h * 0.83;
          const bowlTop = toilet ? h * 0.54 : h * 0.97;
          const bowl = lathe([[0.1, bowlBottom], [0.64, bowlBottom], [0.98, bowlTop], [0.84, bowlTop],
            [0.44, bowlBottom + (bowlTop - bowlBottom) * 0.24], [0.08, bowlBottom + (bowlTop - bowlBottom) * 0.24]],
          detail >= 3 ? 24 : 12, tile).scale(w / 2, 1, d * (toilet ? 0.36 : 0.44));
          const bowlZ = toilet ? d * 0.10 : 0;
          parts.add("body", bowl, at(cx, 0, bowlZ));
          parts.add("body", box(w * 0.42, bowlBottom, d * 0.42, tile), at(cx, bowlBottom / 2, bowlZ - d * 0.07));
          if (toilet) {
            parts.add("body", box(w * 0.88, h * 0.65, d * 0.23, tile), at(cx, h * 0.675, -d * 0.38));
          } else {
            parts.add("metal", box(0.024, h * 0.13, 0.024, tile), at(cx, h * 0.93, -d * 0.38));
            parts.add("metal", box(0.024, 0.022, d * 0.18, tile), at(cx, h * 0.99, -d * 0.30));
          }
        } else if (spec.shape === "bench") {
          parts.add("body", box(w, 0.06, d, tile), at(cx, h * 0.48, 0));
          for (const sx of [-1, 1]) parts.add("metal", box(0.06, h * 0.45, d * 0.8, tile), at(cx + sx * (w * 0.4), h * 0.225, 0));
        } else if (spec.shape === "bookshelf") {
          const shelves = T.MathUtils.clamp(Math.round(h / 0.38), 2, 24);
          const board = Math.min(0.035, w * 0.12, d * 0.12, h / (shelves * 5));
          const spacing = (h - board) / shelves;
          for (const sx of [-1, 1]) parts.add("body", box(board, h, d, tile), at(cx + sx * (w - board) / 2, h / 2, 0));
          parts.add("body", box(w - 2 * board, h, board, tile), at(cx, h / 2, -(d - board) / 2));
          for (let s = 0; s <= shelves; s++) {
            parts.add("body", box(w - 2 * board, board, d - board, tile), at(cx, spacing * s + board / 2, board / 2));
            if (detail < 3 || s === shelves) continue;
            const books = T.MathUtils.clamp(Math.floor((w - 2 * board) / 0.036), 2, 32);
            const stride = (w - 2 * board) / books;
            for (let b = 0; b < books; b++) {
              const variation = (s * 7 + b * 3 + i) % 11;
              if (variation > 8) continue;
              const bookH = Math.min(0.34, (spacing - board) * (0.55 + variation * 0.044));
              const bookD = Math.min(0.27, (d - board) * (0.60 + variation * 0.027));
              parts.add(variation % 3 ? "accent" : "body", box(stride * (0.67 + 0.032 * variation), bookH, bookD, tile),
                at(cx - w / 2 + board + stride * (b + 0.5), spacing * s + board + bookH / 2, d / 2 - bookD * 0.6));
            }
          }
        } else if (spec.shape === "reception-counter") {
          parts.add("body", box(w, h * 0.72, d, tile), at(cx, h * 0.36, 0));
          parts.add("accent", box(w * 1.04, 0.06, d * 0.45, tile), at(cx, h - 0.03, d * 0.25));
          parts.add("body", box(w, h * 0.28, 0.08, tile), at(cx, h * 0.86, d * 0.35));
        } else if (spec.shape === "bed") {
          parts.add("body", box(w, h * 0.4, d, tile), at(cx, h * 0.2, 0));
          const headboard = Math.min(0.08, d * 0.12);
          parts.add("accent", detail >= 3 ? new RoundedBoxGeometry(w * 0.94, h * 0.32, d * 0.90, 2, 0.045)
            : box(w * 0.94, h * 0.32, d * 0.90, tile), at(cx, h * 0.56, d * 0.045));
          parts.add("body", box(w, h, headboard, tile), at(cx, h / 2, -(d - headboard) / 2));
          if (detail >= 3) for (const side of [-1, 1]) {
            parts.add("accent", new RoundedBoxGeometry(w * 0.40, h * 0.17, d * 0.22, 2, 0.055),
              at(cx + side * w * 0.22, h * 0.80, -d * 0.245));
          }
        } else if (spec.shape === "exhibition-plinth") {
          parts.add("body", box(w, h * 0.55, d, tile), at(cx, h * 0.275, 0));
          parts.add("glass", box(w * 0.94, h * 0.45, d * 0.94, tile), at(cx, h * 0.775, 0), false);
        } else {
          // desk-chair, table-group, workstation
          const top = Math.min(0.05, h * 0.12);
          const leg = Math.min(0.05, w * 0.12, d * 0.12);
          parts.add("body", detail >= 3 ? new RoundedBoxGeometry(w, top, d, 1, 0.012) : box(w, top, d, tile), at(cx, h - top / 2, 0));
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            parts.add("metal", box(leg, h - top, leg, tile), at(cx + sx * (w / 2 - leg), (h - top) / 2, sz * (d / 2 - leg)));
          }
          const chairH = Math.min(0.92, h * 1.22);
          const chairW = Math.min(0.46, w * 0.9);
          const chairD = Math.min(0.46, d * 0.85);
          for (const side of spec.shape === "table-group" ? [-1, 1] : [1]) {
            const pose = at(cx, 0, side * (d / 2 + chairD * 0.58), side === 1 ? Math.PI : 0);
            parts.add("accent", chairGeometry(chairW, chairD, chairH, tile, detail >= 2), pose);
            if (detail >= 2) parts.add("metal", chairFrame(chairW, chairD, chairH, tile), pose);
          }
        }
      }
      break;
    }
    case "fixture": {
      const count = spec.count ?? 1;
      const stride = fixtureSpacing(spec.width);
      const xStart = -((count - 1) * stride) / 2;
      for (let i = 0; i < count; i++) {
        const cx = xStart + i * stride;
        const w = spec.width, d = spec.depth, h = spec.height;
        if (spec.shape === "screen") {
          parts.add("metal", box(w + 0.16, h + 0.16, Math.max(0.08, d * 0.4), tile), at(cx, h / 2 + 0.08, 0));
          parts.add("body", box(w, h, Math.max(0.04, d * 0.2), tile), at(cx, h / 2 + 0.08, d * 0.15));
        } else if (spec.shape === "acoustic-baffle") {
          const blades = Math.max(3, count > 1 ? 4 : 8);
          for (let b = 0; b < blades; b++) {
            const z = -d / 2 + (d * (b + 0.5)) / blades;
            parts.add("body", box(w, h, 0.06, tile), at(cx, h / 2, z));
          }
          break;
        } else if (spec.shape === "pendant-light") {
          const r = Math.min(w, d) * 0.45;
          parts.add("metal", new T.CylinderGeometry(0.025, 0.025, h * 0.65, 8).translate(0, h * 0.675, 0), at(cx, 0, 0));
          const rim = Math.min(0.012, h * 0.035);
          parts.add("accent", new T.CylinderGeometry(r * 0.45, r, h * 0.35 - rim, 24).translate(0, (h * 0.35 + rim) / 2, 0), at(cx, 0, 0));
          parts.add("diffuser", new T.CylinderGeometry(r * 0.92, r * 0.92, rim, 24).translate(0, rim / 2, 0), at(cx, 0, 0));
        } else if (spec.shape === "check-in-island") {
          parts.add("body", box(w, h * 0.8, d, tile), at(cx, h * 0.4, 0));
          parts.add("accent", box(w * 0.96, 0.06, d * 1.05, tile), at(cx, h * 0.83, 0));
          parts.add("metal", box(w * 0.6, h * 0.22, 0.08, tile), at(cx, h * 0.95, 0));
        } else if (spec.shape === "sanitary-pod") {
          const seat = new T.CylinderGeometry(1, 0.62, h * 0.26, 16).scale(w * 0.17, 1, d * 0.31);
          parts.add("body", seat, at(cx - w * 0.28, h * 0.43, d * 0.13));
          parts.add("body", box(w * 0.31, h * 0.43, d * 0.27, tile), at(cx - w * 0.28, h * 0.785, -d * 0.34));
          parts.add("body", box(w * 0.18, h * 0.31, d * 0.28, tile), at(cx - w * 0.28, h * 0.155, d * 0.06));
          parts.add("body", box(w * 0.38, h * 0.12, d * 0.61, tile), at(cx + w * 0.28, h * 0.9, -d * 0.14));
          parts.add("metal", box(w * 0.03, h * 0.09, d * 0.06, tile), at(cx + w * 0.28, h * 0.955, -d * 0.38));
        } else {
          // lectern / kiosk
          parts.add("body", box(w, h * 0.85, d, tile), at(cx, h * 0.425, 0));
          parts.add("accent", box(w * 1.06, 0.06, d * 1.08, tile), at(cx, h * 0.9, 0));
        }
      }
      break;
    }
    case "landscape": {
      const count = spec.count ?? 1;
      const w = spec.width ?? (spec.radius ? spec.radius * 2 : 2.5);
      const d = spec.depth ?? w;
      const stride = Math.max(w, d) * 1.35;
      const xStart = -((count - 1) * stride) / 2;
      for (let i = 0; i < count; i++) {
        const cx = xStart + i * stride;
        if (spec.shape === "tree") {
          const r = spec.radius ?? Math.max(1.1, w * 0.45);
          const trunkR = Math.max(0.065, r * 0.075);
          const trunkH = spec.height * 0.45;
          parts.add("body", new T.CylinderGeometry(trunkR * 0.72, trunkR * 1.15, trunkH, 10).translate(0, trunkH / 2, 0), at(cx, 0, 0));
          const canopyH = spec.height - trunkH;
          if (detail < 3) {
            parts.add("accent", new T.DodecahedronGeometry(r, 1).scale(1, canopyH / (2 * r), 1), at(cx, trunkH + canopyH * 0.48, 0));
          } else {
            const addCrown = (radius: number, height: number, x: number, y: number, z: number, seed: number) => {
              const canopy = new T.IcosahedronGeometry(1, 1).scale(radius, height, radius);
              if (detail >= 4) {
                // A sparse inner mass keeps the crown readable at distance. Offset sprays break the silhouette.
                canopy.scale(0.38, 0.46, 0.38);
                const sprays = count > 12 ? 3 : 7;
                for (let j = 0; j < sprays; j++) {
                  const yaw = seed * 0.83 + j * 2.4;
                  const lift = (j / (sprays - 1) - 0.5) * 0.91;
                  const spread = radius * (0.53 - Math.abs(lift) * 0.44);
                  parts.add(j % 3 === 0 ? "accent" : "leaf",
                    leafCluster(radius * 0.53, height * 0.52, radius * 0.53, seed * 13 + j, count > 12 ? 18 : 68),
                    at(x + Math.cos(yaw) * spread, y + lift * height, z + Math.sin(yaw) * spread), false);
                }
              }
              parts.add("accent", canopy, at(x, y, z), false);
            };
            addCrown(r * 0.53, canopyH * 0.41, cx, trunkH + canopyH * 0.58, 0, i * 13 + 1);
            const start = new T.Vector3(0, trunkH * 0.76, 0);
            for (let branch = 0; branch < 6; branch++) {
              const angle = branch * Math.PI / 3 + i * 0.57;
              const spread = r * (0.40 + (branch % 3) * 0.07);
              const end = new T.Vector3(Math.cos(angle) * spread, trunkH + canopyH * (0.31 + 0.09 * (branch % 3)), Math.sin(angle) * spread);
              const direction = end.clone().sub(start);
              const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction.clone().normalize());
              const midpoint = start.clone().lerp(end, 0.5);
              parts.add("body", new T.CylinderGeometry(trunkR * 0.19, trunkR * 0.44, direction.length(), 7)
                .applyQuaternion(rotation).translate(midpoint.x, midpoint.y, midpoint.z), at(cx, 0, 0));
              addCrown(r * (0.42 - 0.045 * (branch % 3)), canopyH * 0.28, cx + end.x, end.y + canopyH * 0.09, end.z, i * 13 + branch + 2);
            }
          }
        } else if (spec.shape === "shrub") {
          const shrubDetail = detail >= 3 ? 1 : 0;
          const core = detail >= 4 ? 0.48 : 1;
          parts.add("accent", new T.IcosahedronGeometry(1, shrubDetail).scale(w * 0.37 * core, spec.height * 0.5 * core, d * 0.48 * core), at(cx - w * 0.1, spec.height / 2, 0), false);
          parts.add("accent", new T.IcosahedronGeometry(1, shrubDetail).scale(w * 0.26 * core, spec.height * 0.36 * core, d * 0.35 * core), at(cx + w * 0.24, spec.height * 0.36, d * 0.08), false);
          if (detail >= 4) {
            parts.add("leaf", leafCluster(w * 0.37, spec.height * 0.46, d * 0.48, i * 7 + 1, 78), at(cx - w * 0.1, spec.height / 2, 0), false);
            parts.add("accent", leafCluster(w * 0.26, spec.height * 0.33, d * 0.35, i * 7 + 2, 50), at(cx + w * 0.24, spec.height * 0.36, d * 0.08), false);
          }
        } else if (spec.shape === "water-basin") {
          const rim = Math.min(0.35, Math.min(w, d) * 0.08);
          for (const side of [-1, 1]) {
            parts.add("body", box(w, spec.height, rim, tile), at(cx, spec.height / 2, side * (d / 2 - rim / 2)));
            parts.add("body", box(rim, spec.height, d - 2 * rim, tile), at(cx + side * (w / 2 - rim / 2), spec.height / 2, 0));
          }
          parts.add("glass", box(w - 2 * rim, Math.max(0.05, spec.height * 0.72), d - 2 * rim, tile), at(cx, spec.height * 0.38, 0), false);
        } else if (spec.shape === "planter") {
          parts.add("body", box(w, spec.height * 0.65, d, tile), at(cx, spec.height * 0.325, 0));
          parts.add("accent", box(w * 0.88, spec.height * 0.4, d * 0.88, tile), at(cx, spec.height * 0.75, 0));
        } else if (spec.shape === "stepped-terrace") {
          const tiers = 3;
          for (let t = 0; t < tiers; t++) {
            const k = 1 - t * 0.22;
            const th = spec.height / tiers;
            parts.add("body", box(w * k, th, d * k, tile), at(cx, th * (t + 0.5), 0));
          }
        } else if (spec.shape === "bollard-row") {
          const posts = Math.max(2, count);
          const span = Math.max(w, 2);
          for (let p = 0; p < posts; p++) {
            const px = -span / 2 + (span * p) / (posts - 1);
            parts.add("metal", new T.CylinderGeometry(0.08, 0.09, spec.height, 10).translate(0, spec.height / 2, 0), at(px, 0, 0));
          }
          break;
        } else {
          // paved-plaza
          parts.add("body", box(w, spec.height, d, tile), at(cx, spec.height / 2, 0));
        }
      }
      break;
    }
  }
  return parts;
}

/** An arch ring between an outer opening and a smaller inner one on the same (or a lower) springing line, as one simple polygon. */
function archRing(arch: ArchShape, outer: number, inner: number, springing: number, innerSpringing = springing): Profile {
  const o = archCurve(arch, outer).map(([x, y]): [number, number] => [x, y + springing]);
  const i = archCurve(arch, inner).map(([x, y]): [number, number] => [x, y + innerSpringing]);
  return [[-outer / 2, 0], [-inner / 2, 0], ...i, [inner / 2, 0], [outer / 2, 0], ...o.slice().reverse()];
}

/** A fluted shaft: concave channels round a tapering column, as rings of a ruled surface. */
function flutes(r: number, from: number, to: number, count: number, tile: number) {
  const around = count * 6, rows = 6;
  const rings = Array.from({ length: rows + 1 }, (_, j) => {
    const t = j / rows, y = from + (to - from) * t;
    const radius = r * (t < 0.33 ? 1 - 0.03 * t : 0.99 - 0.09 * (t - 0.33) / 0.67);
    return Array.from({ length: around }, (_, i): [number, number, number] => {
      const a = (2 * Math.PI * i) / around, channel = 0.5 - 0.5 * Math.cos(2 * Math.PI * ((i % 6) / 6));
      const rr = radius * (1 - 0.055 * channel);
      return [rr * Math.sin(a), y, rr * Math.cos(a)];
    });
  });
  return ruledSurface(rings, false, tile);
}

/**
 * A classical entablature over a row of columns: architrave in two fasciae, frieze (with triglyphs over a Doric
 * order), and a projecting cornice (with dentils over Ionic, Corinthian and Composite), optionally under a
 * pediment whose gable faces local +z. `front` and `back` are its z extent; it runs back over a portico's depth.
 */
function entablature(parts: Parts, e: { length: number; front: number; back: number; base: number; height: number; order: string; bays: number[]; pediment: number; radius: number }, tile: number) {
  const depth = e.front - e.back, zc = (e.front + e.back) / 2, h = e.height;
  const a1 = h * 0.14, a2 = h * 0.16, f = h * 0.32, c = h * 0.38, over = Math.min(h * 0.35, 0.5);
  parts.add("body", box(e.length, a1, depth, tile), at(0, e.base + a1 / 2, zc));
  parts.add("body", box(e.length + h * 0.04, a2, depth + h * 0.02, tile), at(0, e.base + a1 + a2 / 2, zc + h * 0.01));
  const fy = e.base + a1 + a2;
  parts.add("body", box(e.length - h * 0.02, f, depth - h * 0.02, tile), at(0, fy + f / 2, zc - h * 0.01));
  if (e.order === "doric") {
    // Triglyphs over each column and over each intercolumniation's centre.
    const xs = e.bays.flatMap((x, i) => (i ? [(x + e.bays[i - 1]) / 2, x] : [x]));
    for (const x of xs) parts.add("accent", box(e.radius * 0.9, f * 0.98, h * 0.06, tile), at(x, fy + f / 2, e.front + h * 0.02));
  }
  const cy = fy + f;
  parts.add("body", box(e.length + over * 2, c, depth + over, tile), at(0, cy + c / 2, zc + over / 2));
  if (["ionic", "corinthian", "composite"].includes(e.order)) {
    const d = h * 0.07, count = Math.min(300, Math.floor((e.length + over) / (d * 2)));
    for (let i = 0; i < count; i++) parts.add("accent", box(d, d * 1.4, d * 1.4, tile), at(-(e.length + over) / 2 + (i + 0.5) * (e.length + over) / count, cy - d * 0.2, e.front + d * 0.5));
  }
  if (e.pediment > 0) {
    const w = e.length + over * 2, top = cy + c, p = e.pediment;
    // Tympanum set back a little within the raking cornices, the whole gable carried back over the portico.
    parts.add("body", extrude([[-w / 2, 0], [w / 2, 0], [0, p]], depth, tile), at(0, top, zc - over * 0.1));
    const rake = Math.hypot(w / 2, p), angle = Math.atan2(p, w / 2), t = c * 0.7;
    for (const side of [-1, 1]) {
      parts.add("body", box(rake + t, t, depth + over * 1.4, tile), new T.Matrix4().makeRotationZ(-side * angle)
        .premultiply(at(side * w / 4, top + p / 2 + t * 0.35, zc + over * 0.3)));
    }
  }
}

/** Sweep a closed cross-section around a closed plan outline with mitred corners. */
function ruledBand(outline: Profile, mitre: number[][], section: Profile, tile: number) {
  const rings = outline.map(([x, y], i) => section.map(([out, up]): [number, number, number] => [
    x + mitre[i][0] * out, up, -(y + mitre[i][1] * out),
  ]));
  return ruledSurface(rings, true, tile);
}

/** A cloister (domical) vault over a rectangle: four curved cells rising from every side, meeting along the diagonals. */
function cloister(a: number, b: number, t: number, tile: number) {
  const n = 40;
  const grid = (A: number, B: number, R: number, flip: boolean) => {
    const at = (u: number, v: number): [number, number, number] => {
      const d = Math.max(Math.abs(u), Math.abs(v));
      return [A * u, R * Math.sqrt(Math.max(0, 1 - d * d)), -B * v];
    };
    const ease = (k: number) => Math.sin((Math.PI / 2) * (2 * k / n - 1));
    const out: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const p = [at(ease(i), ease(j)), at(ease(i + 1), ease(j)), at(ease(i + 1), ease(j + 1)), at(ease(i), ease(j + 1))];
      const quad = flip ? [p[0], p[2], p[1], p[0], p[3], p[2]] : [p[0], p[1], p[2], p[0], p[2], p[3]];
      for (const v of quad) out.push(...v);
    }
    return out;
  };
  const rise = Math.min(a, b);
  const positions = [...grid(a + t, b + t, rise + t, true), ...grid(a, b, rise, false)];
  // The springing rim between the outer and inner surfaces, on the ground plane, sampled as the surfaces are.
  const ease = (k: number) => Math.sin((Math.PI / 2) * (2 * k / n - 1));
  const loop: [number, number][] = [];
  for (let k = 0; k < n; k++) loop.push([ease(k), -1]);
  for (let k = 0; k < n; k++) loop.push([1, ease(k)]);
  for (let k = n; k > 0; k--) loop.push([ease(k), 1]);
  for (let k = n; k > 0; k--) loop.push([-1, ease(k)]);
  const ring = (A: number, B: number) => loop.map(([u, v]): [number, number, number] => [A * u, 0, -B * v]);
  const outer = ring(a + t, b + t), inner = ring(a, b);
  for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length;
    positions.push(...outer[i], ...inner[j], ...outer[j], ...outer[i], ...inner[i], ...inner[j]);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  const uv: number[] = [];
  for (let i = 0; i < positions.length; i += 3) uv.push(positions[i] / tile, (positions[i + 2] + positions[i + 1]) / tile);
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** Two lancet lights under an oculus, as in a Gothic window head; mullions are `cell` wide. */
function traceryHoles(arch: ArchShape, cell: number, width: number, height: number, rise: number): Profile[] {
  const m = cell, light = (width - 3 * m) / 2;
  if (light <= 0.1) return [];
  const springing = Math.max(m, height - rise - archRise("lancet", light) - m * 0.5);
  const lightTop = m + springing + archRise("lancet", light);
  const holes = [-1, 1].map((side) => opening("lancet", light, springing).map(([x, y]): [number, number] => [x + side * (m / 2 + light / 2), y + m]));
  const top = height - m, radius = Math.min(light * 0.55, (top - lightTop) / 2 - m * 0.3);
  if (radius > 0.05) holes.push(Array.from({ length: 24 }, (_, i): [number, number] =>
    [radius * Math.cos(2 * Math.PI * i / 24), lightTop + m * 0.3 + radius + radius * Math.sin(2 * Math.PI * i / 24)]));
  void arch;
  return holes;
}

export function latticeHoles(pattern: string, cell: number, width: number, height: number): Profile[] {
  const holes: Profile[] = [];
  const polygon = (cx: number, cy: number, radius: number, sides: number, turn = 0, inner?: number): Profile =>
    Array.from({ length: sides * (inner ? 2 : 1) }, (_, i) => {
      const r = inner && i % 2 ? inner : radius;
      const a = turn + Math.PI * 2 * i / (sides * (inner ? 2 : 1));
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  const rows = Math.ceil(height / cell) + 1, cols = Math.ceil(width / cell) + 1;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = -width / 2 + cell * (i + 0.5), y = cell * (j + 0.5);
    if (pattern === "balusters") {
      if (j === 0) {
        const rail = Math.max(cell * 0.4, height * 0.12);
        const w = cell * 0.55;
        holes.push([[x - w / 2, rail], [x + w / 2, rail], [x + w / 2, height - rail], [x - w / 2, height - rail]]);
      }
    } else if (pattern === "grid") holes.push(polygon(x, y, cell * 0.36, 4, Math.PI / 4));
    else if (pattern === "diagonal") holes.push(polygon(x + (j % 2 ? cell / 2 : 0), y, cell * 0.38, 4));
    else if (pattern === "hex") holes.push(polygon(x + (j % 2 ? cell / 2 : 0), y * 0.88, cell * 0.38, 6, Math.PI / 6));
    else if (pattern === "star-cross") {
      // Star and cross: an eight-pointed star on every lattice point, a cross between each four stars; the solid
      // left between them is the interlaced strapwork band. Spacing keeps every hole clear of its neighbours.
      const sx = -width / 2 + cell * i, sy = cell * j;
      holes.push(polygon(sx, sy, cell * 0.4, 8, 0, cell * 0.4 * Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8)));
      const L = cell * 0.4, t = cell * 0.085, cx = sx + cell / 2, cy = sy + cell / 2;
      holes.push([[cx + t, cy + t], [cx + L, cy + t * 0.6], [cx + L, cy - t * 0.6], [cx + t, cy - t], [cx + t * 0.6, cy - L], [cx - t * 0.6, cy - L],
        [cx - t, cy - t], [cx - L, cy - t * 0.6], [cx - L, cy + t * 0.6], [cx - t, cy + t], [cx - t * 0.6, cy + L], [cx + t * 0.6, cy + L]]);
    }
    else holes.push(polygon(x, y, cell * 0.42, 8, Math.PI / 8, cell * 0.24));
  }
  return holes;
}

export function insideWithMargin([x, y]: [number, number], outline: Profile, margin: number) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  if (!inside) return false;
  for (let i = 0; i < outline.length; i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[(i + 1) % outline.length];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < margin) return false;
  }
  return true;
}

/** Meshes of a placed component: plan (x, y) becomes scene (x, -y), rotation is anticlockwise in plan. */
export function buildComponentMeshes(spec: ComponentSpec, place: { center: [number, number]; base: number; rotation: number },
  materials: (slot: ComponentSlot) => T.Material, tile: number, id: string, role: string, detail = 4,
  chairs?: Map<string, T.BufferGeometry>): T.Group {
  const group = new T.Group();
  const parts = spec.type === "seating" ? buildSeating(spec, materials, tile, id, detail, chairs)
    : buildComponent(spec, tile, detail).build(materials, id, role);
  group.add(...parts);
  group.position.set(place.center[0], place.base, -place.center[1]);
  group.rotation.y = T.MathUtils.degToRad(place.rotation);
  return group;
}

function chairGeometry(width: number, depth: number, height: number, tile: number, detailed: boolean) {
  const seat = box(width, height * 0.12, depth, tile).translate(0, height * 0.48, 0);
  const backrest = box(width, height * 0.51, depth * 0.14, tile)
    .rotateX(-0.13).translate(0, height * 0.745, -depth * 0.39);
  const base = box(width * 0.38, height * 0.44, depth * 0.54, tile).translate(0, height * 0.22, 0);
  const geometry = mergeGeometries(detailed ? [seat, backrest] : [seat, backrest, base])!;
  seat.dispose(); backrest.dispose(); base.dispose();
  return geometry;
}

function chairFrame(width: number, depth: number, height: number, tile: number) {
  const radius = Math.min(width, depth, height) * 0.045;
  const parts: T.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * width * 0.38;
    for (const end of [-1, 1]) {
      const leg = new T.CylinderGeometry(radius, radius * 0.82, height * 0.46, 6);
      parts.push(leg.translate(x, height * 0.23, end * depth * 0.29));
    }
    parts.push(box(radius * 2.8, height * 0.035, depth * 0.72, tile).translate(x, height * 0.43, 0));
    parts.push(new T.CylinderGeometry(radius, radius, height * 0.50, 6)
      .rotateX(-0.13).translate(x, height * 0.66, -depth * 0.36));
    parts.push(new T.CylinderGeometry(radius, radius, height * 0.25, 6)
      .translate(x, height * 0.55, depth * 0.24));
    parts.push(box(radius * 3.4, height * 0.048, depth * 0.68, tile).translate(x, height * 0.68, -depth * 0.04));
  }
  const frame = mergeGeometries(parts)!;
  parts.forEach((part) => part.dispose());
  return frame;
}

function buildSeating(spec: SeatingSpec, materials: (slot: ComponentSlot) => T.Material, tile: number, id: string, detail: number,
  sharedChairs?: Map<string, T.BufferGeometry>) {
  const { rows, rowSpacing, stepHeight, thickness, seatWidth, seatDepth, seatHeight } = spec;
  const run = rows * rowSpacing;
  const back = (rows - 1) * stepHeight;
  const profile: Profile = [[0, 0]];
  if (rows > 2 && stepHeight > 0) profile.push([rowSpacing, 0]);
  profile.push([run, Math.max(0, back - stepHeight)]);
  for (let row = rows - 1; row >= 0; row--) {
    const elevation = row * stepHeight + thickness;
    profile.push([(row + 1) * rowSpacing, elevation], [row * rowSpacing, elevation]);
    if (stepHeight === 0) break;
  }
  if (stepHeight === 0) profile[profile.length - 1][0] = 0;

  const sweep = (spec.sweep ?? 0) * Math.PI / 180, ring = spec.ring ?? 0;
  const outer = ring + run;
  const segments = sweep ? Math.max(2, Math.min(160,
    Math.ceil(sweep / (2 * Math.acos(Math.max(-1, 1 - 0.004 / outer)))))) : 1;
  const treadRings = Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments;
    const angle = (t - 0.5) * sweep;
    return profile.map(([depth, height]): [number, number, number] => sweep
      ? [(ring + depth) * Math.sin(angle), height, -(ring + depth) * Math.cos(angle)]
      : [(t - 0.5) * (spec.width ?? 0), height, -depth]);
  });
  const treads = new T.Mesh(ruledSurface(treadRings, false, tile), materials("body"));
  treads.userData = { id, kind: "seating", sectionSolid: true, slot: "body" };
  treads.castShadow = treads.receiveShadow = true;
  if (detail < 2) return [treads];

  const detailed = detail >= 4;
  const key = [seatWidth, seatDepth, seatHeight, tile, detailed].join("/");
  let chair = sharedChairs?.get(key);
  if (!chair) {
    chair = chairGeometry(seatWidth, seatDepth, seatHeight, tile, detailed);
    sharedChairs?.set(key, chair);
  }
  const layout = Array.from({ length: rows }, (_, row) => seatsInRow(spec, row));
  const count = layout.reduce((total, row) => total + row.count, 0);
  const chairs = new T.InstancedMesh(chair, materials("accent"), count);
  let supports: T.InstancedMesh | undefined;
  if (detailed) {
    const frameKey = `${key}/frame`;
    const frame = sharedChairs?.get(frameKey) ?? chairFrame(seatWidth, seatDepth, seatHeight, tile);
    sharedChairs?.set(frameKey, frame);
    supports = new T.InstancedMesh(frame, materials("metal"), count);
  }
  const rowStarts: number[] = [];
  let index = 0;
  for (const [row, { radius, count, spacing }] of layout.entries()) {
    rowStarts.push(index);
    for (let seat = 0; seat < count; seat++) {
      const station = (seat - (count - 1) / 2) * spacing;
      const angle = sweep ? station / radius : 0;
      const x = sweep ? radius * Math.sin(angle) : station;
      const z = sweep ? -radius * Math.cos(angle) : -radius;
      const transform = at(x, thickness + row * stepHeight, z, -angle);
      chairs.setMatrixAt(index, transform);
      supports?.setMatrixAt(index, transform);
      index++;
    }
  }
  chairs.computeBoundingBox();
  chairs.computeBoundingSphere();
  chairs.castShadow = chairs.receiveShadow = true;
  chairs.userData = { id, kind: "seat", section: false, slot: "accent", rowStarts };
  if (!supports) return [treads, chairs];
  supports.computeBoundingBox();
  supports.computeBoundingSphere();
  supports.castShadow = supports.receiveShadow = true;
  supports.userData = { ...chairs.userData, slot: "metal" };
  return [treads, chairs, supports];
}
