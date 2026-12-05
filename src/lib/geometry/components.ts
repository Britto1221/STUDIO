import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  archCurve, archRise, drumSides, type ArchShape, type ComponentSpec,
} from "./component-schema";
import { ruledSurface } from "./ruled-surface";

// Deterministic builders for parametric architectural components. Each component is assembled in a local frame
// (x along the component, y up, z across) from profiles, revolutions, extrusions and repetition, then the parts
// of one material are merged into one static mesh: GLB export, the path tracer's BVH and section caps all see
// real triangles, and a repeated element costs one draw call instead of one per copy.

export type ComponentSlot = "body" | "accent" | "metal" | "glass";
type Profile = [number, number][];

class Parts {
  private items = new Map<string, T.BufferGeometry[]>();
  /** Add a geometry in local coordinates. `solid` parts are closed and can be cut in section. */
  add(slot: ComponentSlot, geometry: T.BufferGeometry, matrix?: T.Matrix4, solid = true) {
    if (matrix) geometry.applyMatrix4(matrix);
    const key = `${slot}|${solid ? 1 : 0}`;
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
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
      if (!merged) continue;
      const mesh = new T.Mesh(merged, materials(slot as ComponentSlot));
      mesh.castShadow = slot !== "glass";
      if (slot === "glass") mesh.userData.section = false;
      mesh.receiveShadow = true;
      mesh.userData = { kind: role, id, sectionSolid: solid === "1", slot };
      meshes.push(mesh);
    }
    return meshes;
  }
}

const at = (x: number, y: number, z: number, rotationY = 0) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rotationY), new T.Vector3(1, 1, 1));

/** Lathe with UVs in metres: u around the circumference at the widest radius, v along the profile. */
function lathe(profile: Profile, segments: number, tile: number) {
  const geometry = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(Math.max(0, r), y)), segments);
  const circumference = 2 * Math.PI * Math.max(...profile.map(([r]) => r));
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
export function columnProfile(order: string, r: number, h: number): Profile {
  const shaft = (from: number, to: number): Profile => [[r, from], [r * 0.99, from + (to - from) * 0.33], [r * 0.9, to]];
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
export function buildComponent(spec: ComponentSpec, tile: number): Parts {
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
      const shell = lathe([...outer, ...inner, outer[0]], segments, tile);
      parts.add("body", facetedDome ? faceted(shell) : shell);
      if (spec.ribs && !facetedDome) {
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
      if (spec.finial) parts.add("metal", lathe(finialProfile(spec.finial), 16, tile), at(0, spec.rise * 0.985, 0));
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
        if (pierced) {
          const glass = extrude(opening(arch, span, springing), 0.02, tile);
          parts.add("glass", glass, new T.Matrix4().makeRotationY(Math.PI / 2 + angle)
            .premultiply(at((apothem - wall * 0.2) * Math.cos(angle), 0, -(apothem - wall * 0.2) * Math.sin(angle))), false);
        }
      }
      const r = spec.radius;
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
      for (let i = 1; i <= (spec.bands ?? 0); i++) {
        const y = spec.height * i / ((spec.bands ?? 0) + 1), r = radiusAt(y) + 0.05, h = Math.min(0.25, spec.height * 0.012);
        parts.add("accent", lathe([[r - 0.1, y], [r, y], [r, y + h], [r - 0.1, y + h], [r - 0.1, y]], sides, tile));
      }
      for (const item of spec.balconies ?? []) {
        const r = radiusAt(item.height), outer = r + item.projection, slab = Math.min(0.3, item.projection * 0.4);
        // Corbelled underside, the walking slab, and a parapet ring.
        parts.add("body", lathe([[r, item.height - item.projection * 0.9], [outer, item.height - slab], [outer, item.height],
          [r, item.height], [r, item.height - item.projection * 0.9]], sides, tile));
        const parapet = Math.min(1.0, item.projection * 1.4), wall = Math.min(0.12, item.projection * 0.25);
        parts.add("body", lathe([[outer - wall, item.height], [outer, item.height], [outer, item.height + parapet],
          [outer - wall, item.height + parapet], [outer - wall, item.height]], sides, tile));
      }
      const capHeight = spec.cap === "none" ? 0 : spec.capHeight ?? spec.topRadius * 1.6;
      const r = spec.topRadius * (spec.cap === "flat" ? 1.12 : 1.05);
      if (spec.cap === "flat") parts.add("body", lathe([[0, spec.height], [r, spec.height], [r, spec.height + capHeight], [0, spec.height + capHeight]], sides, tile));
      else if (spec.cap === "cone" || spec.cap === "pointed") {
        const profile: Profile = spec.cap === "cone" ? [[r, 0], [0, capHeight]] : [[r, 0], [r * 0.82, capHeight * 0.45], [r * 0.4, capHeight * 0.85], [0, capHeight]];
        parts.add("body", lathe(profile.map(([x, y]) => [x, y + spec.height]), sides, tile), undefined, false);
      } else if (spec.cap !== "none") {
        parts.add("body", lathe(domeProfile(spec.cap === "onion" ? "onion" : "hemispherical", r, capHeight).map(([x, y]) => [x, y + spec.height]), Math.max(sides, 24), tile), undefined, false);
      }
      if (spec.finial) parts.add("metal", lathe(finialProfile(spec.finial), 16, tile), at(0, spec.height + capHeight * 0.98, 0));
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
      if (spec.blind) parts.add("body", box(spec.width, spec.height, 0.12, tile), at(0, spec.height / 2, -spec.depth / 2 - 0.06));
      // A framing band around the arch: the pishtaq or portal surround, in the accent material.
      const band = Math.min(0.25, spec.width * 0.04);
      parts.add("accent", box(spec.width + band, band, spec.depth + band, tile), at(0, spec.height - band / 2, 0));
      for (const side of [-1, 1]) parts.add("accent", box(band, spec.height, spec.depth + band, tile), at(side * (spec.width / 2), spec.height / 2, 0));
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
      const profile = columnProfile(spec.order, spec.radius, spec.height);
      const places: [number, number][] = spec.ring
        ? Array.from({ length: spec.count }, (_, i) => [spec.ring! * Math.cos(2 * Math.PI * i / spec.count), spec.ring! * Math.sin(2 * Math.PI * i / spec.count)])
        : Array.from({ length: spec.count }, (_, i) => [spec.count === 1 ? 0 : -spec.length / 2 + spec.length * i / (spec.count - 1), 0]);
      const classical = ["tuscan", "doric", "ionic", "corinthian", "composite"].includes(spec.order);
      for (const [x, y] of places) {
        parts.add("body", lathe(profile, 24, tile), at(x, 0, -y));
        const turn = spec.ring ? Math.atan2(y, x) : 0;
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
        else parts.add("body", box(spec.length + depth, e, depth, tile), at(0, spec.height + e / 2, 0));
      }
      break;
    }
    case "spire": {
      const sides = spec.shape === "pyramid" ? spec.sides || 4 : spec.sides || segmentsFor(spec.radius);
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
      parts.add("body", ruledBand(spec.outline, mitre, mouldingSection(spec.profile, spec.size), tile));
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
  }
  return parts;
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

function latticeHoles(pattern: string, cell: number, width: number, height: number): Profile[] {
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
    else holes.push(polygon(x, y, cell * 0.42, 8, Math.PI / 8, cell * 0.24));
  }
  return holes;
}

function insideWithMargin([x, y]: [number, number], outline: Profile, margin: number) {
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
  materials: (slot: ComponentSlot) => T.Material, tile: number, id: string, role: string): T.Group {
  const group = new T.Group();
  for (const mesh of buildComponent(spec, tile).build(materials, id, role)) group.add(mesh);
  group.position.set(place.center[0], place.base, -place.center[1]);
  group.rotation.y = T.MathUtils.degToRad(place.rotation);
  return group;
}
