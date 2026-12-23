import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { archCurve, archRise, type ArchShape } from "./component-schema";
import { insideWithMargin, latticeHoles } from "./components";
import type { Facade } from "./facade-schema";
import { worldScaleBoxUv } from "./pbr";
import type { PaneGrid } from "../vision/construction-schema";

// The façade grammar: an exterior straight wall built as an articulated façade instead of a box with rectangular
// holes. Openings are cut with their true heads; glass sits at a reveal behind the outer face; each opening gets
// a style-dependent assembly (band, architrave, alfiz, hood, aedicule, frame or archivolt, sill, keystone or
// voussoirs, glazing bars, tracery, lattice or louvres); the wall gets a base course, string course or cornice,
// pilasters, blind niches in wide solid stretches (two tiers on tall walls), rustication or panel joints and fins.
// Every element is derived from the wall, its openings and the grammar: nothing is a template of a building.
//
// Techniques: bay splitting with fixed and flexible sizes, corbelled cornices of stepped bands and arch rings of
// voussoirs follow the shape-grammar approach of ShapeML (read only; GPL, no code used); arch heads as profile
// functions follow arch_generator's idea (read only; GPL). The implementation is Studio's own.
//
// Local frame: x along the wall from its start, y up from its base, z across with the outer face at
// z = out * thickness / 2.

type P = [number, number];
type Opening = { id: string; kind: "door" | "window" | "passage"; offset: number; width: number; height: number; sill: number;
  assembly?: "open" | "glazed" | "solid"; paneGrid?: PaneGrid };

export type FacadeWall = {
  id: string; length: number; height: number; thickness: number; glazed: boolean;
  openings: Opening[];
  /** +1 when local +z is the exterior side, -1 when it is -z. */
  out: 1 | -1;
  /** Storey index from the ground (0) and the number of storeys. */
  storey: number; storeys: number;
  /** No wall stands on this one: it carries the cornice. */
  top: boolean;
  /** The roof over this wall is pitched: no parapet. */
  pitched: boolean;
  /**
   * Zones of the wall's face that a component already composes (a portal, an alcove, a portico), in the wall's
   * frame (x along the wall, y up from its base). The grammar adds no niches there and frames no opening there a
   * second time: two arch systems on one bay read as a mistake, not as richness.
   */
  occupied?: { x0: number; x1: number; y0: number; y1: number }[];
};

export type FacadeMaterials = { body: THREE.Material; accent: THREE.Material; frame: THREE.Material; glass: THREE.Material; leaf: THREE.Material; tile: number };

/** Detail level 3 builds façade articulation; level 4 adds keystones, voussoirs, dentils, brackets, merlons, rustication and joints. */
export type FacadeDetail = 3 | 4;

type Cut = { id: string; kind: Opening["kind"] | "niche"; x0: number; w: number; sill: number; top: number; head: ArchShape;
  springing: number; rise: number; assembly?: Opening["assembly"]; paneGrid?: PaneGrid; index: number };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** A curve offset outward (to the left of travel) by d, keeping its point count. */
function offsetCurve(curve: P[], d: number): P[] {
  return curve.map(([x, y], i) => {
    const [ax, ay] = curve[Math.max(0, i - 1)], [bx, by] = curve[Math.min(curve.length - 1, i + 1)];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    return [x - (by - ay) / len * d, y + (bx - ax) / len * d];
  });
}

/** Extrados of an opening of span w, `b` beyond its intrados, as a curve from the left springing to the right. */
function extrados(head: ArchShape, w: number, b: number, segments = 24): P[] {
  if (head === "flat") return [[-w / 2 - b, b], [w / 2 + b, b]];
  // A cusped arch sits inside a smooth round or pointed extrados.
  if (head === "multifoil" || head === "trefoil") return archCurve("semicircular", w + 2 * b, segments);
  return offsetCurve(archCurve(head, w, segments), b);
}

/** Opening outline from y0 up the jambs, over the head and down: x centred on the opening, y absolute. */
function outlineOf(cut: Cut, y0 = cut.sill, segments = 24): P[] {
  const curve = archCurve(cut.head, cut.w, segments).map(([x, y]): P => [x, y + cut.springing]);
  return [[-cut.w / 2, y0], ...curve, [cut.w / 2, y0]];
}

/** A band of width b round the jambs and head, from y0 (open at the bottom). */
function uBand(cut: Cut, inner: number, outer: number, y0: number): P[] {
  const rise = (curve: P[]) => curve.map(([x, y]): P => [x, y + cut.springing]);
  const a = inner === 0 ? archCurve(cut.head, cut.w, 24).map(([x, y]): P => [x, y]) : extrados(cut.head, cut.w, inner);
  const b = extrados(cut.head, cut.w, outer);
  const ia = rise(a), ob = rise(b);
  const left = (inner === 0 ? cut.w / 2 : cut.w / 2 + inner), right = cut.w / 2 + outer;
  return [[-right, y0], ...ob, [right, y0], [left, y0], ...ia.slice().reverse(), [-left, y0]];
}

class Pieces {
  private count = 0;
  /** `out`: the sign of the wall's outward local z. */
  constructor(private readonly out: 1 | -1 = 1) {}
  private groups = new Map<string, { material: THREE.Material; id: string; kind: string; lod: number; solid: boolean; list: THREE.BufferGeometry[] }>();
  add(material: THREE.Material, geometry: THREE.BufferGeometry, id: string, options: { kind?: string; lod?: number; solid?: boolean } = {}) {
    const kind = options.kind ?? "facade", lod = options.lod ?? 3, solid = options.solid ?? false;
    const key = `${material.uuid}|${id}|${kind}|${lod}|${solid}`;
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(flat.attributes)) if (!["position", "normal", "uv"].includes(name)) flat.deleteAttribute(name);
    if (!flat.getAttribute("normal")) flat.computeVertexNormals();
    if (!flat.getAttribute("uv")) flat.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(flat.getAttribute("position").count * 2), 2));
    // Pieces of different families (a surround, a plinth course, a sill, a merlon) are often built to the same
    // planes, and coplanar faces with different materials or UVs flicker (z-fighting). Each added piece is moved by
    // its own few millimetres, outward and up, so no two of them share a plane. The wall body itself stays exact.
    if (!solid) {
      const k = this.count++;
      flat.translate((((k * 7) % 3) - 1) * 0.0012, (((k * 5) % 7) + 1) * 0.0009, this.out * (((k * 7) % 11) + 1) * 0.0009);
    }
    if (!this.groups.has(key)) this.groups.set(key, { material, id, kind, lod, solid, list: [] });
    this.groups.get(key)!.list.push(flat);
  }
  meshes() {
    const meshes: THREE.Mesh[] = [];
    for (const { material, id, kind, lod, solid, list } of this.groups.values()) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      const glass = kind === "glass";
      mesh.castShadow = !glass;
      mesh.receiveShadow = true;
      mesh.userData = { kind, id, lod, ...(solid ? { sectionSolid: true } : { section: false }) };
      meshes.push(mesh);
    }
    return meshes;
  }
}

/** The articulated façade of one exterior wall, as meshes in the wall's local frame. */
export function buildFacadeWall(wall: FacadeWall, facade: Facade, materials: FacadeMaterials, detail: FacadeDetail = 4): THREE.Mesh[] {
  const { length: L, height: H, thickness: T, out } = wall;
  const tile = materials.tile;
  const pieces = new Pieces(out);
  const fine = detail >= 4;
  const face = T / 2;
  /** z range from p0 to p1 beyond the outer face (negative values reach into the wall). */
  const zr = (p0: number, p1: number): [number, number] => out > 0 ? [face + p0, face + p1] : [-face - p1, -face - p0];
  const prism = (outline: P[], cx: number, [z0, z1]: [number, number], holes: P[][] = []) => {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x + cx, y)));
    shape.holes = holes.map((hole) => new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x + cx, y))));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-4, z1 - z0), bevelEnabled: false, curveSegments: 1 });
    geometry.translate(0, 0, z0);
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    return geometry;
  };
  const block = (x0: number, x1: number, y0: number, y1: number, [z0, z1]: [number, number]) => {
    const geometry = worldScaleBoxUv(new THREE.BoxGeometry(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0)), tile);
    geometry.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return geometry;
  };
  const wallBox = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 <= 1e-6 || y1 - y0 <= 1e-6) return;
    pieces.add(materials.body, block(x0, x1, y0, y1, [-face, face]), wall.id, { kind: "wall", lod: 1, solid: true });
  };

  if (wall.glazed) return glazedWall();

  // ---------------------------------------------------------------- cuts: openings, then blind niches
  const cuts: Cut[] = [];
  const shapeCut = (cut: Omit<Cut, "springing" | "rise" | "head">, wanted: ArchShape): Cut => {
    let head: ArchShape = wanted === "horseshoe" ? "pointed" : wanted;
    let rise = archRise(head, cut.w);
    if (rise > (cut.top - cut.sill) * 0.6) { head = "segmental"; rise = archRise(head, cut.w); }
    if (rise > (cut.top - cut.sill) * 0.6) { head = "flat"; rise = 0; }
    return { ...cut, head, rise, springing: cut.top - rise };
  };
  [...wall.openings].sort((a, b) => a.offset - b.offset).forEach((opening, index) => cuts.push(shapeCut({
    id: opening.id, kind: opening.kind, x0: opening.offset, w: opening.width, sill: opening.sill,
    top: Math.min(H - 0.05, opening.sill + opening.height), assembly: opening.assembly, paneGrid: opening.paneGrid, index,
  }, opening.kind === "window" ? facade.head : facade.doorHead)));
  const windows = cuts.filter(({ kind }) => kind === "window");
  const typical = (windows.length ? windows : cuts).slice().sort((a, b) => a.w - b.w)[Math.floor((windows.length || cuts.length) / 2)];
  const corniceDepth = wall.top ? ({ none: 0, band: 0.35, corbelled: 0.6, classical: 1, chhajja: 0.9, parapet: 0.3, crenellated: 0.3 })[facade.cornice] * clamp(H / 6, 0.6, 1.6)
    : facade.stringCourse ? 0.22 : 0;
  const taken = (x0: number, x1: number, y0: number, y1: number) => (wall.occupied ?? [])
    .some((zone) => x0 < zone.x1 + 0.3 && x1 > zone.x0 - 0.3 && y0 < zone.y1 + 0.3 && y1 > zone.y0 - 0.3);
  if (facade.niches !== "none" && typical && cuts.length) {
    const w = typical.w, m = Math.max(0.5, w * 0.3);
    const sill = typical.kind === "window" ? typical.sill : Math.min(1, H * 0.1), top = typical.kind === "window" ? typical.top : sill + Math.min(typical.top - typical.sill, H * 0.4);
    const solid: [number, number][] = [];
    let at = 0;
    for (const cut of cuts) { solid.push([at, cut.x0]); at = cut.x0 + cut.w; }
    solid.push([at, L]);
    for (const [a, b] of solid) {
      const edge = (a === 0 ? m * 1.5 : m) + (b === L ? m * 1.5 : m);
      const n = Math.floor((b - a - edge + m) / (w + m));
      if (n < 1) continue;
      const spare = b - a - n * w, gap = spare / (n + 1);
      for (let i = 0; i < n; i++) {
        const x0 = a + gap + i * (w + gap);
        if (!taken(x0, x0 + w, sill, top)) cuts.push(shapeCut({ id: wall.id, kind: "niche", x0, w, sill, top, index: cuts.length }, facade.head));
      }
    }
    // Two tiers on a tall wall: a blind niche over every bay, on one datum line.
    const tier = cuts.filter(({ kind }) => kind !== "door" && kind !== "passage");
    const datum = Math.max(...tier.map(({ top: t }) => t)) + Math.max(0.9, w * 0.45);
    const upper = Math.min(top - sill, H - corniceDepth - datum - 0.6);
    if (H >= 2.1 * top && upper >= 1.2) {
      for (const cut of [...cuts]) {
        if (cut.top + 0.6 > datum || taken(cut.x0, cut.x0 + cut.w, datum, datum + upper)) continue;
        cuts.push(shapeCut({ id: wall.id, kind: "niche", x0: cut.x0, w: cut.w, sill: datum, top: datum + upper, index: cuts.length }, facade.head));
      }
    }
  }

  // ---------------------------------------------------------------- wall body round the cuts
  const columns = new Map<string, Cut[]>();
  for (const cut of cuts) {
    const key = `${cut.x0.toFixed(3)}|${cut.w.toFixed(3)}`;
    columns.set(key, [...(columns.get(key) ?? []), cut]);
  }
  const ordered = [...columns.values()].map((stack) => stack.sort((a, b) => a.sill - b.sill)).sort((a, b) => a[0].x0 - b[0].x0);
  let start = 0;
  for (const stack of ordered) {
    const { x0, w } = stack[0];
    wallBox(start, x0, 0, H);
    start = Math.max(start, x0 + w);
    let y = 0;
    for (const cut of stack) {
      wallBox(x0, x0 + w, y, cut.sill);
      y = cut.springing;
      const next = stack[stack.indexOf(cut) + 1]?.sill ?? H;
      if (cut.head === "flat") wallBox(x0, x0 + w, cut.top, next);
      else if (next - cut.springing > 1e-3) {
        const curve = archCurve(cut.head, w, 24).map(([cx, cy]): P => [cx, cy + cut.springing]);
        const spandrel: P[] = [[-w / 2, cut.springing], ...curve, [w / 2, cut.springing], [w / 2, next], [-w / 2, next]];
        pieces.add(materials.body, prism(spandrel, x0 + w / 2, [-face, face]), wall.id, { kind: "wall", lod: 1, solid: true });
      }
      y = next;
      if (cut.kind === "niche") {
        // The niche's back wall, set into the wall by its depth.
        const depth = Math.min(0.6, T * 0.5, w * 0.25);
        pieces.add(materials.body, prism(outlineOf(cut), x0 + w / 2, zr(-T, -depth)), wall.id, { kind: "wall", lod: 1, solid: true });
      }
    }
  }
  wallBox(start, L, 0, H);

  // ---------------------------------------------------------------- opening assemblies
  const band = (cut: Cut) => clamp(cut.w * 0.12, 0.12, 0.45);
  const proj = (cut: Cut) => clamp(band(cut) * 0.5, 0.05, 0.22);
  const reveal = Math.min(facade.reveal, T - 0.06);
  for (const cut of cuts) {
    const cx = cut.x0 + cut.w / 2, b = band(cut), p = proj(cut);
    const id = cut.kind === "niche" ? wall.id : cut.id;
    const y0 = cut.kind === "window" || cut.kind === "niche" ? cut.sill : 0;
    const door = cut.kind === "door" || cut.kind === "passage";
    const framed = taken(cut.x0, cut.x0 + cut.w, y0, cut.top);
    const surround = framed ? "none" : door ? facade.doorSurround : cut.kind === "niche" ? (facade.surround === "none" ? "none" : "band")
      : facade.surround === "aedicule" && wall.storey !== Math.min(1, wall.storeys - 1) ? "architrave" : facade.surround;
    const add = (material: THREE.Material, outline: P[], z: [number, number], lod = 3, holes: P[][] = []) => {
      if (lod > detail) return;
      pieces.add(material, prism(outline, cx, z, holes), id, { lod });
    };
    const addBlock = (material: THREE.Material, x0: number, x1: number, ya: number, yb: number, z: [number, number], lod = 3) => {
      if (lod > detail) return;
      pieces.add(material, block(cx + x0, cx + x1, ya, yb, z), id, { lod });
    };

    // Fill: glass, a door leaf, a lattice or louvres at the reveal; a niche has none.
    if (cut.kind !== "niche") {
      const glassZ = zr(-reveal - 0.012, -reveal + 0.012);
      const outline = outlineOf(cut, y0);
      const f = 0.06;
      add(materials.frame, [...outline, ...outlineOf({ ...cut, w: cut.w - 2 * f, springing: cut.springing }, y0 + (cut.kind === "window" ? f : 0)).reverse()], zr(-reveal - 0.05, -reveal + 0.03));
      if (cut.kind === "window" && cut.assembly !== "open") add(materials.frame, [[-cut.w / 2, y0], [cut.w / 2, y0], [cut.w / 2, y0 + f], [-cut.w / 2, y0 + f]], zr(-reveal - 0.05, -reveal + 0.03));
      if (cut.assembly === "solid") add(materials.leaf, outline, zr(-reveal - 0.05, -reveal + 0.0));
      else if (cut.kind === "window" && cut.assembly !== "open" && facade.glazing === "lattice") {
        const cell = clamp(cut.w / 7, 0.22, 0.45), margin = cell * 0.3;
        const holes = latticeHoles("star-cross", cell, cut.w, cut.top - y0).map((hole) => hole.map(([x, y]): P => [x, y + y0]))
          .filter((hole) => hole.every((pt) => insideWithMargin(pt, outline, margin)));
        add(materials.accent, outline, zr(-reveal - 0.06, -reveal + 0.02), 3, holes.slice(0, 600));
      } else if (cut.assembly !== "open" && (cut.kind === "window" || cut.assembly === "glazed")) {
        pieces.add(materials.glass, prism(outline, cx, glassZ), id, { kind: "glass", lod: 2 });
        glazingBars(cut, cx, y0, id);
      }
    }

    // Surround.
    if (surround === "band" || surround === "architrave" || surround === "aedicule") {
      if (facade.voussoirs && cut.head !== "flat" && cut.head !== "multifoil" && cut.head !== "trefoil" && fine) voussoirs(cut, cx, y0, b, p, id);
      else add(materials.body, uBand(cut, 0, b, y0), zr(-0.02, p));
      if (surround !== "band") add(materials.body, uBand(cut, b, b * 1.3, y0), zr(-0.02, p * 1.6));
      if (surround === "aedicule") aedicule(cut, cx, y0, b, p, id);
      if (facade.keystone && fine && !facade.voussoirs) keystone(cut, cx, b, p, id);
    } else if (surround === "frame") {
      const outer: P[] = [[-cut.w / 2 - b, y0 - (door ? 0 : b)], [cut.w / 2 + b, y0 - (door ? 0 : b)], [cut.w / 2 + b, cut.top + b], [-cut.w / 2 - b, cut.top + b]];
      const deep = clamp(facade.reveal * 0.8, 0.12, 0.45);
      if (cut.head === "flat") add(materials.body, outer, zr(-0.02, deep), 3, [outlineOf(cut, y0)]);
      else add(materials.body, uBand(cut, 0, b, y0), zr(-0.02, deep));
    } else if (surround === "hood") {
      const t = b * 0.55;
      const lower = extrados(cut.head, cut.w, b * 0.25).map(([x, y]): P => [x, y + cut.springing]);
      const upper = extrados(cut.head, cut.w, b * 0.25 + t).map(([x, y]): P => [x, y + cut.springing]);
      add(materials.body, [...upper, ...lower.slice().reverse()], zr(-0.02, p * 1.6));
      const end = cut.w / 2 + b * 0.25 + t / 2, drop = Math.max(0.25, t * 1.6), yEnd = cut.head === "flat" ? cut.top + b * 0.25 : cut.springing;
      for (const s of [-1, 1]) addBlock(materials.body, s * end - t / 2, s * end + t / 2, yEnd - drop, yEnd + 0.02, zr(-0.02, p * 1.6), 4);
      add(materials.body, uBand(cut, 0, b * 0.25, y0), zr(-0.02, p * 0.6));
    } else if (surround === "alfiz") {
      const bb = b * 1.4, fb = b * 0.55, W = cut.w + 2 * bb, Y = Math.min(H - corniceDepth - 0.1, cut.springing + cut.rise + bb);
      if (Y > cut.springing + cut.rise + fb) {
        add(materials.body, [[-W / 2, y0], [-W / 2, Y], [W / 2, Y], [W / 2, y0], [W / 2 - fb, y0], [W / 2 - fb, Y - fb], [-W / 2 + fb, Y - fb], [-W / 2 + fb, y0]], zr(-0.02, p));
        const curve = archCurve(cut.head, cut.w, 24).map(([x, y]): P => [x, y + cut.springing]);
        const Wi = W - 2 * fb;
        add(materials.accent, [[-Wi / 2, y0], [-Wi / 2, Y - fb], [Wi / 2, Y - fb], [Wi / 2, y0], [cut.w / 2, y0], ...curve.slice().reverse(), [-cut.w / 2, y0]], zr(-0.02, p * 0.35));
      }
      add(materials.body, uBand(cut, 0, b * 0.3, y0), zr(-0.02, p * 0.7));
    } else if (surround === "archivolt") {
      for (let k = 0; k < 3; k++) add(materials.body, uBand(cut, k * b * 0.8, (k + 1) * b * 0.8, y0), zr(-0.02, p * (0.6 + k * 0.7)));
      // Nook shafts in the steps of the jambs, each with a capital block at the springing.
      if (fine) for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
        const x = s * (cut.w / 2 + (k + 0.5) * b * 0.8), r = b * 0.22, z = p * (0.6 + k * 0.7) + r * 0.6;
        addBlock(materials.body, x - r, x + r, y0, cut.springing - 0.12, zr(z - r * 2, z), 4);
        addBlock(materials.body, x - r * 1.6, x + r * 1.6, cut.springing - 0.14, cut.springing, zr(z - r * 2.4, z + 0.04), 4);
      }
    }

    // Sill.
    if (cut.kind === "window" && facade.sill !== "none") {
      const reach = Math.max(0.12, p + 0.08), half = cut.w / 2 + Math.min(0.14, b);
      addBlock(materials.body, -half, half, y0 - 0.09, y0, zr(-0.02, reach));
      if (facade.sill === "bracketed") for (const s of [-1, 1]) addBlock(materials.body, s * (half - 0.1) - 0.06, s * (half - 0.1) + 0.06, y0 - 0.32, y0 - 0.09, zr(-0.02, reach * 0.8), 4);
    }
  }

  function glazingBars(cut: Cut, cx: number, y0: number, id: string) {
    const bar = 0.045, z = zr(-reveal - 0.035, -reveal + 0.025);
    const rect = cut.springing;
    const intrados = (x: number) => {
      if (cut.head === "flat") return cut.top;
      const curve = archCurve(cut.head, cut.w, 48);
      let best = curve[0];
      for (const pt of curve) if (Math.abs(pt[0] - x) < Math.abs(best[0] - x)) best = pt;
      return cut.springing + best[1];
    };
    const mullion = (x: number, ya: number, yb: number) => yb > ya && pieces.add(materials.frame, block(cx + x - bar / 2, cx + x + bar / 2, ya, yb, z), id);
    const transom = (y: number) => pieces.add(materials.frame, block(cut.x0, cut.x0 + cut.w, y - bar / 2, y + bar / 2, z), id);
    if (cut.kind === "window" && cut.paneGrid) {
      const { columns, rows } = cut.paneGrid;
      for (let i = 1; i < columns; i++) {
        const x = cut.w * (i / columns - 0.5);
        mullion(x, y0, intrados(x));
      }
      for (let j = 1; j < rows; j++) transom(y0 + (rect - y0) * j / rows);
    } else if (facade.glazing === "cross") {
      mullion(0, y0, intrados(0));
      transom(cut.head === "flat" ? y0 + (cut.top - y0) * 0.68 : rect);
    } else if (facade.glazing === "grid") {
      const n = Math.max(1, Math.round(cut.w / 0.75));
      for (let i = 1; i < n; i++) { const x = -cut.w / 2 + cut.w * i / n; mullion(x, y0, intrados(x)); }
      const rows = Math.max(1, Math.round((rect - y0) / 1.0));
      for (let j = 1; j < rows; j++) transom(y0 + (rect - y0) * j / rows);
      if (cut.head !== "flat") transom(rect);
    } else if (facade.glazing === "louvred" && cut.kind === "window") {
      const slat = 0.16;
      for (let y = y0 + slat; y < rect - 0.05; y += slat) {
        const geometry = block(-cut.w / 2, cut.w / 2, -0.012, 0.012, [-0.07, 0.07]);
        geometry.rotateX(out * -0.45);
        geometry.translate(cx, y, out * (face - reveal + 0.08));
        pieces.add(materials.frame, geometry, id);
      }
    } else if (facade.glazing === "tracery" && cut.head !== "flat" && cut.w >= 0.9) {
      const f = 0.07, light = (cut.w - 3 * f) / 2;
      mullion(0, y0, cut.springing + archRise("lancet", light));
      for (const s of [-1, 1]) {
        const sub: Cut = { ...cut, w: light, head: "lancet", rise: archRise("lancet", light) };
        const ring = uBand(sub, 0, f, cut.springing - 0.02).map(([x, y]): P => [x + s * (light / 2 + f / 2), y]);
        pieces.add(materials.frame, prism(ring, cx, z), id);
      }
      const crown = cut.springing + archRise("lancet", light) + f;
      const r = Math.min(light * 0.5, (cut.springing + cut.rise - crown) / 2 - f);
      if (r > 0.08) {
        const circle = (radius: number) => Array.from({ length: 28 }, (_, i): P => [radius * Math.cos(2 * Math.PI * i / 28), crown + r + f / 2 + radius * Math.sin(2 * Math.PI * i / 28)]);
        pieces.add(materials.frame, prism(circle(r + f / 2), cx, z, [circle(r - f / 2)]), id);
      }
    } else if (facade.glazing === "plain" && cut.w > 1.6) mullion(0, y0, intrados(0));
  }

  function voussoirs(cut: Cut, cx: number, y0: number, b: number, p: number, id: string) {
    const n = Math.max(5, Math.min(15, Math.round((cut.w * 1.6 + 2 * cut.rise) / 0.45) | 1));
    const intr = archCurve(cut.head, cut.w, 4 * n).map(([x, y]): P => [x, y + cut.springing]);
    const extr = offsetCurve(archCurve(cut.head, cut.w, 4 * n), b).map(([x, y]): P => [x, y + cut.springing]);
    const step = (intr.length - 1) / n;
    for (let i = 0; i < n; i++) {
      const a = Math.round(i * step), e = Math.round((i + 1) * step);
      const polygon: P[] = [...intr.slice(a, e + 1), ...extr.slice(a, e + 1).reverse()];
      const [mx, my] = polygon.reduce(([sx, sy], [x, y]) => [sx + x / polygon.length, sy + y / polygon.length], [0, 0]);
      const key = i === (n - 1) / 2;
      const shrunk = polygon.map(([x, y]): P => [mx + (x - mx) * 0.96, my + (y - my) * 0.96 + (key ? (y - my) * 0.25 : 0)]);
      pieces.add(materials.body, prism(shrunk, cx, zr(-0.02, key ? p * 1.8 : i % 2 ? p * 0.8 : p)), id, { lod: 4 });
    }
    for (const s of [-1, 1]) pieces.add(materials.body, block(cx + s * (cut.w / 2 + b / 2) - b / 2, cx + s * (cut.w / 2 + b / 2) + b / 2, y0, cut.springing, zr(-0.02, p)), id, { lod: 4 });
  }

  function keystone(cut: Cut, cx: number, b: number, p: number, id: string) {
    const crown = cut.head === "flat" ? cut.top : cut.springing + cut.rise, kw = b * 0.9;
    pieces.add(materials.body, prism([[-kw / 2, crown - (cut.head === "flat" ? 0.02 : 0.05)], [kw / 2, crown - (cut.head === "flat" ? 0.02 : 0.05)], [kw * 0.75, crown + b * 1.35], [-kw * 0.75, crown + b * 1.35]], cx, zr(-0.02, p * 2)), id, { lod: 4 });
  }

  function aedicule(cut: Cut, cx: number, y0: number, b: number, p: number, id: string) {
    const crown = (cut.head === "flat" ? cut.top : cut.springing + cut.rise) + b * 1.3;
    const capW = cut.w + 2 * b * 1.3 + 0.24, e = clamp(cut.w * 0.16, 0.18, 0.5);
    if (crown + e + capW * 0.22 > H - corniceDepth) return;
    const pilaster = b * 0.6;
    for (const s of [-1, 1]) pieces.add(materials.body, block(cx + s * (cut.w / 2 + b * 1.3 + pilaster / 2) - pilaster / 2, cx + s * (cut.w / 2 + b * 1.3 + pilaster / 2) + pilaster / 2, y0, crown, zr(-0.02, p * 1.4)), id);
    pieces.add(materials.body, block(cx - capW / 2, cx + capW / 2, crown, crown + e, zr(-0.02, p * 2.2)), id);
    const rise = capW * 0.2;
    const pediment: P[] = cut.index % 2 === 0
      ? [[-capW / 2, crown + e], [capW / 2, crown + e], [0, crown + e + rise]]
      : [[-capW / 2, crown + e], [capW / 2, crown + e], ...Array.from({ length: 13 }, (_, i): P => {
        const t = Math.PI * (i + 1) / 14, r = (capW * capW / 4 + rise * rise) / (2 * rise);
        const x = capW / 2 * Math.cos(t);
        return [x, crown + e + Math.sqrt(Math.max(0, r * r - x * x)) - (r - rise)];
      })];
    pieces.add(materials.body, prism(pediment, cx, zr(-0.02, p * 2.2)), id);
  }

  // ---------------------------------------------------------------- along the wall
  const blocked = (ya: number, yb: number, margin: number) => cuts
    .filter((cut) => cut.sill - margin < yb && (cut.kind === "niche" || cut.kind === "window" ? cut.springing + cut.rise : cut.top) + margin * 2 > ya)
    .map((cut): [number, number] => [cut.x0 - margin, cut.x0 + cut.w + margin]).sort((a, b) => a[0] - b[0]);
  const free = (x0: number, x1: number, ya: number, yb: number, margin: number) => {
    const spans: [number, number][] = [];
    let at = x0;
    for (const [a, b] of blocked(ya, yb, margin)) { if (a > at) spans.push([at, Math.min(a, x1)]); at = Math.max(at, b); }
    if (at < x1) spans.push([at, x1]);
    return spans.filter(([a, b]) => b - a > 0.05);
  };
  const bandAlong = (ya: number, yb: number, p: number, material = materials.body, lod = 3, ends = p) => {
    if (lod > detail || yb <= ya) return;
    pieces.add(material, block(-ends, L + ends, ya, yb, zr(-0.02, p)), wall.id, { lod });
  };
  const plinth = wall.storey === 0 ? facade.plinth : 0;
  if (plinth > 0) for (const [a, b] of free(-0.15, L + 0.15, 0, 0.01, 0)) {
    pieces.add(materials.accent, block(a, b, 0, plinth, zr(-0.02, 0.14)), wall.id);
    pieces.add(materials.accent, block(a, b, plinth, plinth + 0.09, zr(-0.02, 0.08)), wall.id);
  }
  if (wall.top) cornice();
  else if (facade.stringCourse) bandAlong(H - 0.22, H, 0.08);

  function cornice() {
    const s = clamp(H / 6, 0.6, 1.6);
    switch (facade.cornice) {
      case "band": bandAlong(H - 0.35 * s, H, 0.1); break;
      case "corbelled":
        bandAlong(H - 0.6 * s, H - 0.4 * s, 0.08); bandAlong(H - 0.4 * s, H - 0.2 * s, 0.18); bandAlong(H - 0.2 * s, H, 0.3); break;
      case "classical": {
        bandAlong(H - 1.0 * s, H - 0.88 * s, 0.04); bandAlong(H - 0.88 * s, H - 0.75 * s, 0.07); bandAlong(H - 0.75 * s, H - 0.4 * s, 0.03);
        bandAlong(H - 0.4 * s, H - 0.3 * s, 0.14); bandAlong(H - 0.3 * s, H - 0.1 * s, 0.45 * s); bandAlong(H - 0.1 * s, H, 0.5 * s);
        if (fine) for (let x = 0.11; x < L - 0.05; x += 0.22 * s) pieces.add(materials.body, block(x - 0.06 * s, x + 0.06 * s, H - 0.38 * s, H - 0.3 * s, zr(-0.02, 0.24 * s)), wall.id, { lod: 4 });
        break;
      }
      case "chhajja": {
        const reach = 0.9 * s, y = H - 0.45 * s, t = 0.1 * s;
        const section: P[] = [[0, y], [reach, y - 0.28 * s], [reach, y - 0.28 * s - t], [0, y - t * 1.6]];
        const shape = new THREE.Shape(section.map(([z, yy]) => new THREE.Vector2(-(out * (face + z)) + 0, yy)));
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: L + 2 * reach, bevelEnabled: false });
        geometry.rotateY(Math.PI / 2);
        geometry.translate(-reach, 0, 0);
        pieces.add(materials.body, geometry, wall.id);
        bandAlong(y, H, 0.06);
        if (fine) for (let x = 0.6 * s; x < L; x += 1.4 * s) {
          pieces.add(materials.body, block(x - 0.09 * s, x + 0.09 * s, y - 0.55 * s, y - t * 1.6, zr(-0.02, reach * 0.45)), wall.id, { lod: 4 });
          pieces.add(materials.body, block(x - 0.09 * s, x + 0.09 * s, y - 0.3 * s, y - t * 1.6, zr(-0.02, reach * 0.75)), wall.id, { lod: 4 });
        }
        break;
      }
      case "parapet": case "crenellated": {
        bandAlong(H - 0.25 * s, H, 0.08);
        if (wall.pitched) break;
        const ph = (facade.cornice === "parapet" ? 0.9 : 0.5) * s, pt = Math.min(0.3, T);
        pieces.add(materials.body, block(0, L, H, H + ph, zr(-pt, 0)), wall.id);
        pieces.add(materials.body, block(-0.05, L + 0.05, H + ph, H + ph + 0.08, zr(-pt - 0.05, 0.06)), wall.id);
        if (facade.cornice === "crenellated" && fine) {
          const merlon = 0.6 * s, pitch = 1.1 * s, n = Math.max(1, Math.floor((L + pitch - merlon) / pitch));
          const offset = (L - (n - 1) * pitch - merlon) / 2;
          for (let i = 0; i < n; i++) pieces.add(materials.body, block(offset + i * pitch, offset + i * pitch + merlon, H + ph + 0.08, H + ph + 0.08 + merlon, zr(-pt, 0)), wall.id, { lod: 4 });
        }
        break;
      }
      case "none": break;
    }
  }

  // Pilasters between bays and at the ends.
  if (facade.pilasters !== "none") {
    const pw = clamp(H * 0.06, 0.35, 0.9), yb = plinth > 0 ? plinth + 0.09 : 0, yt = H - corniceDepth;
    const tier = cuts.filter(({ sill }) => sill < H * 0.45).sort((a, b) => a.x0 - b.x0);
    const xs: number[] = [];
    if (facade.pilasters === "bays") for (let i = 1; i < tier.length; i++) {
      const a = tier[i - 1].x0 + tier[i - 1].w, b = tier[i].x0;
      if (b - a >= pw + 0.4 + 2 * band(tier[i])) xs.push((a + b) / 2);
    }
    if (!tier.length || tier[0].x0 >= pw + 0.3) xs.push(pw / 2);
    if (!tier.length || L - (tier.at(-1)!.x0 + tier.at(-1)!.w) >= pw + 0.3) xs.push(L - pw / 2);
    for (const x of xs) {
      pieces.add(materials.body, block(x - pw / 2, x + pw / 2, yb, yt, zr(-0.02, 0.12)), wall.id);
      if (fine && yt - yb > 1) {
        pieces.add(materials.body, block(x - pw / 2 - 0.06, x + pw / 2 + 0.06, yb, yb + 0.28, zr(-0.02, 0.18)), wall.id, { lod: 4 });
        pieces.add(materials.body, block(x - pw / 2 - 0.06, x + pw / 2 + 0.06, yt - 0.3, yt, zr(-0.02, 0.18)), wall.id, { lod: 4 });
      }
    }
  }

  // Rustication on the ground storey, or cladding and formwork joints anywhere.
  const course = (ya: number, yb: number, module: number, stagger: number, margin: number) => {
    for (const [a, b] of free(0, L, ya, yb, margin)) {
      const n = Math.max(1, Math.round((b - a) / module));
      const shift = stagger % 2 ? 0.5 : 0;
      const edges = [a, ...Array.from({ length: n + 1 }, (_, i) => a + (b - a) * (i + shift) / n).filter((x) => x > a + 0.1 && x < b - 0.1), b];
      for (let i = 1; i < edges.length; i++) pieces.add(materials.body, block(edges[i - 1] + 0.012, edges[i] - 0.012, ya + 0.012, yb - 0.012, zr(-0.02, 0.03)), wall.id, { lod: 4 });
    }
  };
  if (fine && facade.rustication && wall.storey === 0) {
    const yb = plinth > 0 ? plinth + 0.09 : 0, yt = H - corniceDepth - 0.05, h = 0.45;
    const rows = Math.max(1, Math.floor((yt - yb) / h));
    for (let j = 0; j < rows; j++) course(yb + j * (yt - yb) / rows, yb + (j + 1) * (yt - yb) / rows, 1.2, j, 0.15);
  } else if (fine && facade.joints > 0) {
    const yb = plinth > 0 ? plinth + 0.09 : 0, yt = H - corniceDepth;
    const rows = Math.max(1, Math.round((yt - yb) / facade.joints));
    for (let j = 0; j < rows; j++) course(yb + j * (yt - yb) / rows, yb + (j + 1) * (yt - yb) / rows, facade.joints * 1.6, 0, 0.12);
  }

  // Vertical fins at the opening jambs, their depth varying along the façade.
  if (facade.fins > 0) for (const cut of cuts.filter(({ kind }) => kind !== "niche")) for (const x of [cut.x0 - 0.06, cut.x0 + cut.w + 0.06]) {
    const depth = facade.fins * (0.55 + 0.45 * Math.sin(Math.PI * clamp(x / L, 0, 1)));
    pieces.add(materials.accent, block(x - 0.05, x + 0.05, 0, H, zr(-0.02, depth)), wall.id);
  }

  return pieces.meshes();

  // ---------------------------------------------------------------- a curtain wall
  function glazedWall() {
    // One wall may span several storeys: each floor gets its spandrel, transom and slab edge.
    const floors = Math.max(1, Math.round(H / 3.6)), storey = H / floors;
    const bays = Math.max(1, Math.ceil(L / 1.5)), spandrel = facade.spandrels ? Math.min(0.95, storey * 0.28) : 0;
    pieces.add(materials.glass, block(0, L, 0, H, [-0.012, 0.012]), wall.id, { kind: "glass", lod: 2 });
    for (let f = 0; f < floors; f++) {
      const y0 = f * storey, y1 = y0 + storey;
      if (spandrel) pieces.add(materials.accent, block(0, L, y1 - spandrel, y1, zr(-T / 2 - 0.03, -T / 2 + 0.03)), wall.id, { lod: 2 });
      for (const y of [y0 + 0.03, y1 - spandrel, y1 - 0.03]) pieces.add(materials.frame, block(0, L, y - 0.03, y + 0.03, [-0.08, 0.08]), wall.id, { lod: 2 });
      if (storey - spandrel > 2.6) pieces.add(materials.frame, block(0, L, y0 + 2.3, y0 + 2.34, [-0.06, 0.06]), wall.id, { lod: 3 });
      // The slab edge read through the glass line: a thin projecting nose at each floor above the first.
      if (f > 0) pieces.add(materials.body, block(-0.05, L + 0.05, y0 - 0.12, y0 + 0.06, zr(-T / 2, -T / 2 + 0.28)), wall.id);
    }
    for (let i = 0; i <= bays; i++) {
      const x = L * i / bays;
      pieces.add(materials.frame, block(x - 0.03, x + 0.03, 0, H, [-0.08, 0.08]), wall.id, { lod: 2 });
      pieces.add(materials.frame, block(x - 0.025, x + 0.025, 0, H, zr(-T / 2, -T / 2 + 0.12)), wall.id, { lod: 3 });
      if (facade.fins > 0 && i % 2 === 0) {
        const depth = facade.fins * (0.55 + 0.45 * Math.sin(Math.PI * i / bays));
        pieces.add(materials.accent, block(x - 0.04, x + 0.04, 0, H, zr(-T / 2, -T / 2 + depth)), wall.id);
      }
    }
    return pieces.meshes();
  }
}
