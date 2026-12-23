import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import polygon, { type Polygon } from "polygon-clipping";
import type { Geometry } from "@/lib/vision/schemas";
import { scaleUv, surfaceFactory, surfaceKind, tileSize, worldScaleBoxUv, type SurfaceKind } from "./pbr";
import { convertGeometry } from "./units";
import { wallPath } from "./wall-path";
import { buildFormMesh } from "./parametric-form";
import { isRoofCover, isRoofReplacement } from "./form-schema";
import type { ComponentSlot } from "./components";
import { buildFacadeWall, type FacadeDetail } from "./facade";
import { facadeFor } from "./facade-schema";
import { exteriorSide } from "./exterior-side";
import { distanceToSegment } from "./validate";
import { sceneAssets } from "./studio-assets";

/** A colour darkened (factor < 1) or lightened (factor > 1), for accents in the same material. */
function shade(hex: string, factor: number) {
  return `#${new THREE.Color(hex).multiplyScalar(factor).getHexString()}`;
}

// The Three.js scene of the canonical model: physically based surfaces with procedural textures, glass in
// windows and glazed walls, frames, and shadow flags. Every mesh says what it is in userData.kind, so tests and
// the section tool can check scene content, not only camera placement.

const FRAME = "#3d3a36";
const GLASS = "#cfe3ea";

/**
 * Detail levels of the one model: 1 massing, 2 walls with framed openings and glass, 3 the façade grammar's
 * articulation, 4 its fine detail (keystones, voussoirs, dentils, brackets, merlons, rustication, joints).
 */
export type SceneDetail = 1 | 2 | 3 | 4;
export const SCENE_DETAILS: Record<SceneDetail, string> = {
  1: "Conceptual massing", 2: "Functional architectural layout",
  3: "Developed architectural model", 4: "High-fidelity visualisation",
};

/**
 * Where components stand against a wall's face (portals, alcoves, porticoes, arcades), as zones in the wall's frame,
 * so the façade grammar composes around them instead of over them.
 */
function occupiedZones(wall: Geometry["walls"][number], forms: NonNullable<Geometry["forms"]>, length: number, base: number) {
  const zones: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const [ax, ay] = wall.a, ux = (wall.b[0] - ax) / length, uy = (wall.b[1] - ay) / length;
  for (const form of forms) {
    if (form.kind !== "component" || !["gateway", "portico", "arcade", "colonnade"].includes(form.component.type)) continue;
    const spec = form.component as { width?: number; length?: number; depth?: number; height?: number };
    const along = (form.center[0] - ax) * ux + (form.center[1] - ay) * uy;
    const across = Math.abs(-(form.center[0] - ax) * uy + (form.center[1] - ay) * ux);
    const half = (spec.width ?? spec.length ?? 0) / 2, depth = spec.depth ?? 1;
    if (!half || across > wall.thickness / 2 + depth + 0.5 || along + half < 0 || along - half > length) continue;
    // Only a component facing along this wall (its width runs with the wall) composes its face.
    const turn = THREE.MathUtils.degToRad(form.rotation ?? 0), wallAngle = Math.atan2(uy, ux);
    if (Math.abs(Math.sin(turn - wallAngle)) > 0.3) continue;
    zones.push({ x0: along - half, x1: along + half, y0: form.base - base, y1: form.base - base + (spec.height ?? wall.height) });
  }
  return zones;
}

export function buildReferenceScene(input: Geometry, options: { textures?: boolean; relief?: boolean; detail?: SceneDetail; assets?: boolean; exportTransmission?: boolean; /** Base URL of the photographed material library (public/materials). */ library?: string } = {}) {
  const geometry = convertGeometry(input, "m");
  const object = new THREE.Group();
  const surfaces = surfaceFactory(options);
  const finishes = geometry.surfaceMaterials;
  const wallSurfaceKind = surfaceKind(finishes?.walls);
  const floorSurfaceKind = surfaceKind(finishes?.floor, "floor");
  const ceilingSurfaceKind = surfaceKind(finishes?.ceiling, "ceiling");
  const wallMaterial = surfaces.get(wallSurfaceKind, geometry.materials.walls);
  const floorMaterial = surfaces.get(floorSurfaceKind, geometry.materials.floor);
  const ceilingMaterial = surfaces.get(ceilingSurfaceKind, geometry.materials.ceiling);
  const roofFinish = finishes?.roof ?? geometry.roof.material;
  const roofSurfaceKind: SurfaceKind = roofFinish ? surfaceKind(roofFinish, "roof")
    : geometry.roof.kind === "flat" || geometry.roof.kind === "none" ? "concrete" : "roof";
  const roofMaterial = surfaces.get(roofSurfaceKind, geometry.materials.roof);
  const frameMaterial = surfaces.get("frame", FRAME);
  const glassMaterial = surfaces.get("glass", GLASS);
  const contour = geometry.floor.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(contour);
  const cap = new THREE.ShapeGeometry(shape);
  cap.rotateX(-Math.PI / 2);
  // A building from drawings has a slab per space instead of one floor outline.
  if (!geometry.slabs?.length) {
    const floor = new THREE.Mesh(scaleUv(cap.clone(), tileSize(floorSurfaceKind)), floorMaterial);
    floor.receiveShadow = true;
    floor.userData = { kind: "floor" };
    object.add(floor);
  }

  // A wall with its own material in the canonical model is drawn in that material; the rest share the building's.
  const own = new Map((geometry.elementMaterials ?? []).map((item) => [item.elementId, item]));
  const surfaceOf = (id: string): { material: THREE.Material; kind: SurfaceKind } => {
    const item = own.get(id);
    if (!item) return { material: wallMaterial, kind: wallSurfaceKind };
    const kind = surfaceKind(item.material);
    return { material: surfaces.get(kind, item.color), kind };
  };
  const solid = (mesh: THREE.Mesh, kind: string, id?: string) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { kind, ...(id ? { id } : {}) };
    return mesh;
  };

  const detail = options.detail ?? 4;
  const assets = sceneAssets(options.assets ?? Boolean(options.library), detail);
  const styles = geometry.design?.styles ?? [];
  const defaultFacade = geometry.facade || styles.length ? facadeFor(styles, geometry.facade ?? {}) : null;
  const levelBases = [...new Set(geometry.walls.map(({ base }) => Math.round((base ?? 0) * 100) / 100))].sort((a, b) => a - b);
  for (const wall of geometry.walls) {
    const [x, y] = wall.a;
    const dx = wall.b[0] - x;
    const dy = wall.b[1] - y;
    const path = wallPath(wall);
    const length = path.length;
    const angle = Math.atan2(dy, dx);
    const assembly = new THREE.Group();
    assembly.name = wall.id;
    if (!path.arc) {
      assembly.position.set(x, wall.base ?? 0, -y);
      assembly.rotation.y = angle;
    }
    object.add(assembly);

    const surface = surfaceOf(wall.id);
    const isGlazingFinish = surface.kind === "glass" || surface.kind === "frosted-glass";
    const glazed = detail >= 2 && (wall.glazed || isGlazingFinish);
    const wallGlazing = isGlazingFinish ? surface.material : glassMaterial;
    const wallOpenings = geometry.openings.filter(({ wallId }) => wallId === wall.id).sort((a, b) => a.offset - b.offset);
    const facade = wall.facade ? facadeFor(styles, { ...geometry.facade, ...wall.facade }) : defaultFacade;
    const out = detail >= 3 ? exteriorSide(wall, geometry) : 0;
    if (detail >= 3 && !glazed && !path.arc && geometry.rooms?.some((room) => room.wallIds?.includes(wall.id))) {
      const trim = surfaces.get("timber", shade(geometry.materials.walls, 0.79));
      const sides = out ? [-out] : [-1, 1];
      let start = 0;
      for (const opening of [...wallOpenings.filter(({ sill }) => sill < 0.10), { offset: length, width: 0 }]) {
        const end = opening.offset;
        if (end - start > 0.05) for (const side of sides) {
          const strip = solid(new THREE.Mesh(new THREE.BoxGeometry(end - start - 0.03, 0.10, 0.019), trim), "skirting", wall.id);
          strip.position.set((start + end) / 2, 0.055, side * (wall.thickness / 2 + 0.009));
          strip.castShadow = false;
          strip.userData.section = false;
          assembly.add(strip);
        }
        start = opening.offset + opening.width;
      }
    }
    if (facade && out && !path.arc) {
      const base = wall.base ?? 0, top = base + wall.height;
      const above = geometry.walls.some((other) => Math.abs((other.base ?? 0) - top) < 0.05
        && distanceToSegment([(other.a[0] + other.b[0]) / 2, (other.a[1] + other.b[1]) / 2], wall.a, wall.b) < Math.max(wall.thickness, other.thickness));
      const color = own.get(wall.id)?.color ?? geometry.materials.walls;
      const meshes = buildFacadeWall({
        id: wall.id, length, height: wall.height, thickness: wall.thickness, glazed, out,
        openings: wallOpenings,
        storey: Math.max(0, levelBases.indexOf(Math.round(base * 100) / 100)), storeys: levelBases.length,
        top: !above, pitched: geometry.roof.kind === "gable" || geometry.roof.kind === "shed",
        occupied: occupiedZones(wall, geometry.forms ?? [], length, base),
      }, facade, {
        body: surface.material, accent: surfaces.get(surface.kind, shade(color, 0.86)), frame: frameMaterial, glass: wallGlazing,
        leaf: surfaces.get("timber", "#574236"), tile: tileSize(surface.kind),
      }, detail as FacadeDetail);
      for (const mesh of meshes) {
        // Fine trim is visible in the colour pass. Its dense, shallow relief adds hundreds of
        // shadow submissions without a meaningful silhouette change, especially on software GPUs.
        if (mesh.userData.lod === 4) mesh.castShadow = false;
        assembly.add(mesh);
      }
      continue;
    }
    function ribbon(from: number, to: number, bottom: number, top: number, depth: number, material: THREE.Material, kind: string, inset = 0) {
      if (to - from <= 1e-8 || top - bottom <= 1e-8) return;
      const sectionBase = (wall.base ?? 0) + top;
      const segments = Math.max(1, Math.ceil(Math.abs(path.arc!.delta) * (to - from) / length / (Math.PI / 48)));
      const centres = Array.from({ length: segments + 1 }, (_, i) => path.frame((from + (to - from) * i / segments) / length));
      const edge = (side: number) => centres.map(({ point, normal }): [number, number] => [
        point[0] + normal.x * (inset + depth * side / 2), point[1] + normal.y * (inset + depth * side / 2),
      ]);
      const outline = [...edge(1), ...edge(-1).reverse()];
      const shape = new THREE.Shape(outline.map(([px, py]) => new THREE.Vector2(px, py)));
      const mesh = solid(new THREE.Mesh(scaleUv(new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false }), tileSize(surface.kind)), material), kind, wall.id);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = sectionBase - (top - bottom);
      mesh.castShadow = kind !== "glass";
      mesh.userData = { ...mesh.userData, outline, holes: [], base: sectionBase, thickness: top - bottom, section: kind === "wall" };
      assembly.add(mesh);
    }
    function panel(from: number, to: number, bottom: number, top: number) {
      if (to - from <= 1e-8 || top - bottom <= 1e-8) return;
      if (glazed) return glazing(from, to, bottom, top);
      if (path.arc) return ribbon(from, to, bottom, top, wall.thickness, surface.material, "wall");
      const box = worldScaleBoxUv(new THREE.BoxGeometry(to - from, top - bottom, wall.thickness), tileSize(surface.kind));
      const mesh = solid(new THREE.Mesh(box, surface.material), "wall", wall.id);
      mesh.position.set((from + to) / 2, (bottom + top) / 2, 0);
      assembly.add(mesh);
    }
    /** A thin member of a frame or mullion; not cut in section, because it is not part of the wall's solid. */
    function member(cx: number, cy: number, w: number, h: number, depth: number, inset = 0) {
      if (path.arc && w > 0.10) return ribbon(Math.max(0, cx - w / 2), Math.min(length, cx + w / 2), cy - h / 2, cy + h / 2, depth, frameMaterial, "frame", inset);
      const mesh = solid(new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), frameMaterial), "frame", wall.id);
      if (path.arc) {
        const { point, tangent, normal } = path.frame(cx / length);
        mesh.position.set(point[0] + normal.x * inset, (wall.base ?? 0) + cy, -point[1] - normal.y * inset);
        mesh.rotation.y = Math.atan2(tangent.y, tangent.x);
      } else mesh.position.set(cx, cy, -inset);
      mesh.userData.section = false;
      assembly.add(mesh);
    }
    function pane(from: number, to: number, bottom: number, top: number, inset = 0, opaque = false) {
      if (to - from <= 1e-8 || top - bottom <= 1e-8) return;
      const depth = opaque ? 0.045 : 0.02;
      const material = opaque ? surfaces.get("timber", "#574236") : wallGlazing;
      const kind = opaque ? "door-leaf" : "glass";
      if (path.arc) return ribbon(from, to, bottom, top, depth, material, kind, inset);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(to - from, top - bottom, depth), material);
      mesh.position.set((from + to) / 2, (bottom + top) / 2, -inset);
      mesh.castShadow = opaque;
      mesh.receiveShadow = true;
      mesh.userData = { kind, id: wall.id, section: false };
      assembly.add(mesh);
    }
    /** A glazed wall: full-height glass between mullions at most 1.5 m apart, with a head and a base rail. */
    function glazing(from: number, to: number, bottom: number, top: number) {
      pane(from, to, bottom, top);
      const bays = Math.max(1, Math.ceil((to - from) / 1.5));
      const depth = Math.max(0.06, wall.thickness);
      for (let i = 0; i <= bays; i++) member(from + ((to - from) * i) / bays, (bottom + top) / 2, 0.05, top - bottom, depth);
      member((from + to) / 2, top - 0.03, to - from, 0.06, depth);
      member((from + to) / 2, bottom + 0.03, to - from, 0.06, depth);
    }
    const openings = detail >= 2 ? wallOpenings : [];
    let start = 0;
    for (const { id, offset, width, height, sill, kind, assembly: openingAssembly, recess, paneGrid } of openings) {
      panel(start, offset, 0, wall.height);
      panel(offset, offset + width, 0, sill);
      panel(offset, offset + width, sill + height, wall.height);
      start = offset + width;
      if (glazed && openingAssembly === undefined) continue;
      const depth = Math.max(0.06, wall.thickness * 0.5);
      const inset = THREE.MathUtils.clamp(recess ?? (out && !glazed ? out * wall.thickness * 0.12 : 0), -(wall.thickness - depth) / 2, (wall.thickness - depth) / 2);
      const frame = Math.min(0.05, width / 5, height / 5);
      member(offset + frame / 2, sill + height / 2, frame, height, depth, inset);
      member(offset + width - frame / 2, sill + height / 2, frame, height, depth, inset);
      member(offset + width / 2, sill + height - frame / 2, width, frame, depth, inset);
      if (kind === "window") {
        member(offset + width / 2, sill + frame / 2, width, frame, depth, inset);
        if (detail >= 3 && out && !glazed && sill > 0.08) {
          if (path.arc) {
            ribbon(Math.max(0, offset - 0.03), Math.min(length, offset + width + 0.03), sill - 0.0135, sill + 0.0415,
              wall.thickness + 0.085, surfaces.get("limestone", shade(geometry.materials.walls, 0.87)), "window-sill", -out * 0.034);
          } else {
            const ledge = solid(new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.055, wall.thickness + 0.085),
              surfaces.get("limestone", shade(geometry.materials.walls, 0.87))), "window-sill", wall.id);
            ledge.position.set(offset + width / 2, sill + 0.014, out * 0.034);
            ledge.userData.openingId = id;
            ledge.userData.section = false;
            assembly.add(ledge);
          }
        }
      }
      if (detail >= 4 && out && !path.arc && !glazed && openingAssembly !== "open" && kind !== "passage" && width > 0.12 && height > 0.12) {
        // A projecting head with a drip edge, and a narrow outer stop around the recessed leaf.
        const head = sill + height;
        if (head + 0.095 < wall.height && offset >= 0.05 && start <= length - 0.05) {
          const lintel = solid(new THREE.Mesh(new THREE.BoxGeometry(width + 0.10, 0.085, 0.065),
            surfaces.get(surface.kind, shade(geometry.materials.walls, 0.88))), "opening-head", wall.id);
          lintel.position.set(offset + width / 2, head + 0.043, out * (wall.thickness / 2 + 0.031));
          lintel.userData.section = false;
          assembly.add(lintel);
        }
        const stop = -out * (wall.thickness / 2 - 0.012);
        for (const x of [offset + 0.012, offset + width - 0.012]) member(x, sill + height / 2, 0.024, height, 0.028, stop);
        member(offset + width / 2, head - 0.012, width - 0.048, 0.024, 0.028, stop);
      }
      const filled = openingAssembly === "solid" || openingAssembly === "glazed" || (kind === "window" && openingAssembly !== "open");
      if (filled) pane(offset + frame, offset + width - frame, sill + (kind === "window" ? frame : 0.018),
        sill + height - frame, inset, openingAssembly === "solid");
      if (paneGrid && kind === "window" && filled && openingAssembly !== "solid") {
        const clearWidth = width - 2 * frame, clearHeight = height - 2 * frame;
        const bar = Math.min(frame, clearWidth / (paneGrid.columns * 2), clearHeight / (paneGrid.rows * 2));
        for (let col = 1; col < paneGrid.columns; col++) {
          member(offset + frame + clearWidth * col / paneGrid.columns, sill + height / 2, bar, clearHeight, depth, inset);
        }
        for (let row = 1; row < paneGrid.rows; row++) {
          member(offset + width / 2, sill + frame + clearHeight * row / paneGrid.rows, clearWidth, bar, depth, inset);
        }
      }
    }
    panel(start, length, 0, wall.height);
    // Frame and infill boxes share the wall's selection ID and never participate in section
    // solids. Combine them by material and shadow behaviour while leaving structural panels
    // separate so section cuts and individual wall selection retain their existing meaning.
    if (!path.arc) {
      const batches = new Map<string, THREE.Mesh[]>();
      for (const child of assembly.children) {
        if (!(child instanceof THREE.Mesh) || child.userData.section !== false || !(child.geometry instanceof THREE.BoxGeometry)) continue;
        const material = child.material;
        if (Array.isArray(material)) continue;
        const key = `${material.uuid}|${child.userData.kind}|${child.castShadow}`;
        const list = batches.get(key) ?? [];
        list.push(child);
        batches.set(key, list);
      }
      for (const list of batches.values()) {
        if (list.length < 2) continue;
        const parts = list.map((mesh) => {
          mesh.updateMatrix();
          return mesh.geometry.clone().applyMatrix4(mesh.matrix);
        });
        const merged = mergeGeometries(parts, false);
        parts.forEach((part) => part.dispose());
        if (!merged) continue;
        const first = list[0];
        const batch = new THREE.Mesh(merged, first.material);
        batch.castShadow = first.castShadow;
        batch.receiveShadow = first.receiveShadow;
        batch.userData = { ...first.userData };
        for (const mesh of list) {
          assembly.remove(mesh);
          mesh.geometry.dispose();
        }
        assembly.add(batch);
      }
    }
  }

  for (const furniture of detail >= 2 ? geometry.furniture : []) {
    const mesh = solid(new THREE.Mesh(new THREE.BoxGeometry(furniture.w, furniture.h, furniture.d), surfaces.get("timber", furniture.color)), "furniture", furniture.id);
    mesh.position.set(furniture.x, furniture.h / 2, -furniture.y);
    mesh.rotation.y = THREE.MathUtils.degToRad(furniture.rotation);
    object.add(mesh);
  }

  addBuildingParts(object, geometry, {
    ceiling: ceilingMaterial, wall: surfaces.get("concrete", geometry.materials.walls), roof: surfaces.get("timber", geometry.materials.roof),
    trim: surfaces.get("metal", "#4f5253"),
  }, (slab) => {
    if (own.has(slab.id)) return surfaceOf(slab.id).material;
    if (slab.role === "roof") return roofMaterial;
    if (slab.role === "site") return surfaces.get("stone", geometry.materials.floor);
    if (finishes?.floor) return floorMaterial;
    if (geometry.rooms?.some((room) => room.slabId === slab.id && /living|bedroom|reading|library|classroom/i.test(room.label))) {
      return surfaces.get("timber", geometry.materials.floor);
    }
    return floorMaterial;
  }, detail);

  const formRoof = geometry.forms?.some(isRoofReplacement);
  const chairs = new Map<string, THREE.BufferGeometry>();
  let diffuser: THREE.MeshStandardMaterial | undefined;
  for (const form of geometry.forms ?? []) {
    if (detail === 1 && ["fixture", "landscape", "rail", "ornament"].includes(form.role)) continue;
    const custom = own.get(form.id);
    const comp = form.kind === "component" ? form.component : null;
    const component = comp !== null;
    const seating = comp?.type === "seating";
    const compType = comp ? comp.type : null;
    const ceramic = comp?.type === "furniture" && (comp.shape === "wc" || comp.shape === "washbasin");
    const isTree = comp?.type === "landscape" && comp.shape === "tree";
    const isWater = comp?.type === "landscape" && comp.shape === "water-basin";
    const kind: SurfaceKind = custom ? surfaceKind(custom.material) : compType === "truss" || compType === "louver" ? "metal"
      : compType === "furniture" ? ceramic ? "tile" : "timber"
      : compType === "fixture" ? "render"
      : compType === "skylight" || compType === "balcony" || compType === "staircase" || compType === "ramp" ? "concrete"
      : isTree ? "timber"
      : component ? "stone"
      : form.role === "screen" || form.role === "rail" || form.role === "fixture" ? "frame"
      : form.role === "truss" ? "metal"
      : form.role === "atrium" ? "glass"
      : form.role === "landscape" ? "stone"
      : form.role === "balcony" || form.role === "shell" || form.role === "bridge" || form.role === "core" ? "concrete" : "roof";
    const defaultCompColor = compType === "truss" ? "#565d64"
      : compType === "louver" ? "#9d7c58"
      : compType === "furniture" ? ceramic ? "#efede4" : "#b08a5a"
      : compType === "fixture" ? "#dad5cc"
      : isTree ? "#7a5c3e"
      : isWater ? "#c4beb2"
      : compType === "landscape" ? "#c9c2b5"
      : (form.role === "dome" && compType === "dome") || form.role === "spire" ? geometry.materials.roof : geometry.materials.walls;
    const color = custom?.color ?? (component ? defaultCompColor
      : form.role === "balcony" || form.role === "shell" ? geometry.materials.walls : geometry.materials.roof);
    const body = surfaces.get(kind, color);
    const slots = (slot: ComponentSlot) => seating ? slot === "body" ? surfaces.get("concrete", geometry.materials.floor)
      : slot === "metal" ? surfaces.get("metal", "#353b40")
      : surfaces.get(custom ? kind : "frame", custom?.color ?? "#506779")
      : slot === "leaf" ? surfaces.get("foliage", isTree ? "#86954c" : "#839644")
      : isTree && slot === "accent" ? surfaces.get("foliage", "#485f32")
      : comp?.type === "landscape" && comp.shape === "shrub" && slot === "accent" ? surfaces.get("foliage", "#627949")
      : compType === "landscape" && slot === "accent" ? surfaces.get("plaster", "#65824f")
      : isWater && slot === "glass" ? surfaces.get("water", "#6fa1ad")
      : compType === "furniture" && slot === "accent" ? surfaces.get("render", "#5f6e78")
      : compType === "fixture" && slot === "accent" ? surfaces.get("metal", "#3b4046")
      : slot === "diffuser" ? (diffuser ??= new THREE.MeshStandardMaterial({
        color: "#fff4de", emissive: "#ffe3ad", emissiveIntensity: 0.34, roughness: 0.7,
      }))
      : slot === "glass" ? glassMaterial : slot === "metal" ? surfaces.get("metal", compType === "truss" || compType === "staircase" || compType === "ramp" || compType === "balcony" || compType === "skylight" ? "#454b52" : "#b8955a")
      : slot === "accent" ? (kind === "curtain-wall" ? surfaces.get("metal", "#9da9af") : kind === "glass" ? frameMaterial : surfaces.get(kind, shade(color, 0.86))) : body;
    const group = buildFormMesh(form, body, form.role === "landscape" || form.role === "plinth" ? Math.max(tileSize(kind), 4.5) : tileSize(kind), slots, detail, chairs);
    group.userData = { kind: "form", id: form.id, role: form.role, levelId: form.levelId, provenance: form.provenance,
      roofCover: isRoofCover(form) };
    object.add(group);
    assets.add(form, group);
  }

  const wallTop = Math.max(0, ...geometry.walls.map(({ height, base }) => (base ?? 0) + height));
  const ceiling = new THREE.Mesh(scaleUv(cap, tileSize(ceilingSurfaceKind)), ceilingMaterial);
  ceiling.position.y = wallTop;
  ceiling.userData = { kind: "ceiling" };
  ceiling.receiveShadow = true;
  const roof = new THREE.Group();
  if (geometry.ceiling && wallTop > 0) object.add(ceiling);
  const plateRoof = geometry.slabs?.some((slab) => slab.role === "roof" && slab.spaceId === "roof");
  if (geometry.roof.kind !== "none" && wallTop > 0 && !formRoof && !plateRoof) {
    const roofContour = geometry.roof.outline?.map(([x, y]) => new THREE.Vector2(x, y)) ?? contour;
    if (geometry.roof.kind === "flat") {
      const cap = new THREE.Shape(roofContour);
      cap.holes = (geometry.roof.holes ?? []).map((ring) => new THREE.Path(ring.map(([x, y]) => new THREE.Vector2(x, y))));
      const roofCap = new THREE.ExtrudeGeometry(cap, { depth: 0.12, bevelEnabled: false }).rotateX(-Math.PI / 2);
      const mesh = solid(new THREE.Mesh(scaleUv(roofCap, tileSize(roofSurfaceKind)), roofMaterial), "roof");
      mesh.userData.sectionSolid = true;
      mesh.position.y = wallTop;
      roof.add(mesh);
    } else {
      const axis = geometry.roof.slopeAxis ?? "y";
      const stations = roofContour.map((point) => point[axis]);
      const min = Math.min(...stations), max = Math.max(...stations);
      const ridge = (min + max) / 2;
      const gable = geometry.roof.kind === "gable";
      const outline: Polygon = [roofContour.map(({ x, y }) => [x, y]), ...(geometry.roof.holes ?? [])];
      const faces = gable ? splitAtRidge(outline, ridge, axis) : [outline];
      const pitch = Math.tan(THREE.MathUtils.degToRad(geometry.roof.pitchDeg));
      const height = (v: THREE.Vector2) => wallTop + pitch * (gable ? Math.min(v[axis] - min, max - v[axis]) : v[axis] - min);
      for (const [ring, ...inner] of faces) {
        const face = ring.map(([x, y]) => new THREE.Vector2(x, y));
        const holes = inner.map((hole) => hole.map(([x, y]) => new THREE.Vector2(x, y)));
        const triangles = THREE.ShapeUtils.triangulateShape(face, holes);
        const points = face.concat(...holes);
        const vertices: number[] = [];
        for (const triangle of triangles)
          for (const index of triangle) vertices.push(points[index].x, height(points[index]), -points[index].y);
        const mesh = new THREE.BufferGeometry();
        mesh.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        const slopeScale = Math.hypot(1, pitch);
        mesh.setAttribute("uv", new THREE.Float32BufferAttribute(vertices.flatMap((value, i) =>
          (i % 3 === 1 ? [] : [value * ((axis === "x" ? i % 3 === 0 : i % 3 === 2) ? slopeScale : 1) / tileSize(roofSurfaceKind)])), 2));
        mesh.computeVertexNormals();
        roof.add(solid(new THREE.Mesh(mesh, roofMaterial), "roof"));
      }
      const infill = roofInfill(roofContour, wallTop, height, gable ? { station: ridge, axis } : undefined);
      if (infill) roof.add(solid(new THREE.Mesh(infill, wallMaterial), "roof-infill"));
      if (detail >= 3) for (const [ring] of faces) {
        for (const [[ax, ay], [bx, by]] of ring.map((a, i) => [a, ring[(i + 1) % ring.length]])) {
          if (gable && Math.abs((axis === "x" ? ax : ay) - ridge) < 1e-6 && Math.abs((axis === "x" ? bx : by) - ridge) < 1e-6) continue;
          const a = new THREE.Vector3(ax, height(new THREE.Vector2(ax, ay)) - 0.085, -ay);
          const b = new THREE.Vector3(bx, height(new THREE.Vector2(bx, by)) - 0.085, -by);
          if (a.distanceTo(b) < 0.02) continue;
          const fascia = solid(new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b), 0.17, 0.045),
            surfaces.get("timber", geometry.materials.roof)), "roof-fascia");
          fascia.position.copy(a).lerp(b, 0.5);
          fascia.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.sub(a).normalize());
          fascia.userData.section = false;
          roof.add(fascia);
        }
      }
      if (detail >= 3 && roofSurfaceKind === "metal") for (const [ring, ...holes] of faces) {
        const cross = axis === "x" ? 1 : 0, along = 1 - cross;
        const coordinates = ring.map((point) => point[cross]);
        const low = Math.min(...coordinates), high = Math.max(...coordinates);
        const seams = Math.min(180, Math.ceil((high - low) / 0.52));
        for (let i = 1; i < seams; i++) {
          const station = low + (high - low) * i / seams;
          const hits = [ring, ...holes].flatMap((loop) => loop.flatMap((a, j) => {
            const b = loop[(j + 1) % loop.length];
            if ((a[cross] > station) === (b[cross] > station)) return [];
            const t = (station - a[cross]) / (b[cross] - a[cross]);
            return [a[along] + (b[along] - a[along]) * t];
          })).sort((a, b) => a - b);
          for (let k = 0; k + 1 < hits.length; k += 2) {
            const point = (position: number) => {
              const v = new THREE.Vector2(...(axis === "x" ? [position, station] as const : [station, position] as const));
              return new THREE.Vector3(v.x, height(v) + 0.012, -v.y);
            };
            const a = point(hits[k]), b = point(hits[k + 1]);
            const seam = solid(new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b), 0.025, 0.026), roofMaterial), "roof-seam");
            seam.position.copy(a).lerp(b, 0.5);
            seam.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), b.sub(a).normalize());
            seam.castShadow = seam.userData.section = false;
            roof.add(seam);
          }
        }
      }
    }
    object.add(roof);
  }

  const materials = [...surfaces.materials, ...(diffuser ? [diffuser] : [])];
  const textures = surfaces.textures;
  return { object, ceiling, roof, wallTop, materials, textures, releaseAssets: assets.release,
    ready: async () => { await Promise.all([surfaces.ready(), assets.ready(materials, textures)]); } };
}

type Materials = { ceiling: THREE.Material; wall: THREE.Material; roof: THREE.Material; trim: THREE.Material };

/** Slabs, stairs, pergolas and columns of a building reconstructed from drawings. */
function addBuildingParts(object: THREE.Group, geometry: Geometry, materials: Materials,
  slabMaterial: (slab: NonNullable<Geometry["slabs"]>[number]) => THREE.Material, detail: SceneDetail) {
  const box = (w: number, h: number, d: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const along = (path: [number, number][], t: number) => {
    // Point and heading at fraction t of a polyline's length.
    const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
    const total = lengths.reduce((a, b) => a + b, 0) || 1;
    let distance = t * total;
    for (let i = 0; i < lengths.length; i++) {
      if (distance <= lengths[i] || i === lengths.length - 1) {
        const k = lengths[i] ? Math.min(1, distance / lengths[i]) : 0;
        const [ax, ay] = path[i], [bx, by] = path[i + 1];
        return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, angle: Math.atan2(by - ay, bx - ax), total };
      }
      distance -= lengths[i];
    }
    return { x: path[0][0], y: path[0][1], angle: 0, total };
  };

  const lowestFloor = Math.min(...(geometry.slabs ?? []).filter(({ role }) => !role).map(({ base }) => base));
  for (const slab of geometry.slabs ?? []) {
    // Upper outdoor areas describe the exposed part of an existing slab.
    if (slab.role === "site" && slab.levelId && slab.base > 0) continue;
    const shape = new THREE.Shape(slab.outline.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes = (slab.holes ?? []).map((ring) => new THREE.Path(ring.map(([x, y]) => new THREE.Vector2(x, y))));
    const finish = slabMaterial(slab);
    const finishKind = (finish.userData.surface as SurfaceKind | undefined) ?? "tile";
    const solid = scaleUv(new THREE.ExtrudeGeometry(shape, { depth: slab.thickness, bevelEnabled: false }), tileSize(finishKind));
    let material: THREE.Material | THREE.Material[] = finish;
    if ((!slab.role && slab.base > lowestFloor + 0.01) || slab.role === "roof") {
      // A single extruded shape groups the equal-size lower and upper caps together, followed by its edges.
      const [lids, edges] = solid.groups;
      if (lids && edges) {
        solid.clearGroups();
        solid.addGroup(lids.start, lids.count / 2, 1);
        solid.addGroup(lids.start + lids.count / 2, lids.count / 2, 0);
        solid.addGroup(edges.start, edges.count, 0);
        material = [finish, materials.ceiling];
      }
    }
    const mesh = new THREE.Mesh(solid, material);
    mesh.rotation.x = -Math.PI / 2;
    // A 10 mm floor finish above the structural datum, so the slab's top never shares a plane with the walls
    // below it or a platform it stands on; coplanar faces flicker.
    mesh.position.y = slab.base - slab.thickness + (geometry.footprints ? 0 : 0.01);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The outline is kept so a section can cut the slab exactly.
    mesh.name = slab.id;
    mesh.userData = { kind: "slab", id: slab.id, role: slab.role, outline: slab.outline, holes: slab.holes ?? [], base: slab.base, thickness: slab.thickness };
    object.add(mesh);
  }

  for (const stair of geometry.stairs ?? []) {
    const rise = stair.top - stair.base;
    const steps = Math.max(3, Math.min(40, Math.round(rise / 0.17)));
    const { total } = along(stair.path, 0);
    const run = total / steps;
    if (stair.path.length === 2 && run > 0 && rise > 0) {
      const [[x, y], [endX, endY]] = stair.path;
      const profile = new THREE.Shape().moveTo(0, 0);
      const waist = Math.min(0.22, rise);
      for (let i = 0; i < steps; i++) {
        const height = (rise * (i + 1)) / steps;
        profile.lineTo(i * run, height);
        profile.lineTo((i + 1) * run, height);
      }
      profile.lineTo(total, rise - waist);
      if (waist < rise) profile.lineTo(total * waist / rise, 0);
      profile.closePath();
      const geometry = new THREE.ExtrudeGeometry(profile, { depth: stair.width, bevelEnabled: false })
        .translate(0, 0, -stair.width / 2);
      const flight = new THREE.Mesh(scaleUv(geometry, tileSize("concrete")), materials.wall);
      flight.position.set(x, stair.base, -y);
      flight.rotation.y = Math.atan2(endY - y, endX - x);
      flight.castShadow = flight.receiveShadow = true;
      flight.userData = { kind: "stair", id: stair.id, sectionSolid: true };
      object.add(flight);
      if (detail >= 3 && rise > 0.6) {
        const parts = new THREE.Group();
        parts.position.copy(flight.position);
        parts.rotation.copy(flight.rotation);
        const stairPart = (w: number, h: number, d: number, px: number, py: number, pz: number, kind: string) => {
          const mesh = box(w, h, d, materials.trim);
          mesh.position.set(px, py, pz);
          mesh.userData = { kind, id: stair.id, section: false };
          parts.add(mesh);
          return mesh;
        };
        for (let i = 0; i < steps; i++) stairPart(0.035, 0.012, stair.width, i * run + 0.015, (i + 1) * rise / steps, 0, "stair-nosing");
        for (const side of [-1, 1]) {
          const z = side * (stair.width / 2 - 0.028);
          const first = Math.min(run * 0.5, total * 0.1);
          const last = total - first;
          const pitch = Math.atan2(rise, total);
          const railY = 0.95 + rise / steps * 0.5;
          stairPart((last - first) / Math.cos(pitch), 0.048, 0.045, total / 2, rise / 2 + railY, z, "handrail").rotation.z = pitch;
          const spans = Math.ceil((last - first) / 0.11);
          for (let i = 0; i <= spans; i++) {
            const at = first + (last - first) * i / spans;
            const tread = (Math.floor(at / run) + 1) * rise / steps;
            const top = at / total * rise + railY;
            stairPart(0.019, top - tread, 0.023, at, (top + tread) / 2, z, "stair-guard");
          }
        }
        object.add(parts);
      }
      continue;
    }
    for (let i = 0; i < steps; i++) {
      const { x, y, angle } = along(stair.path, (i + 0.5) / steps);
      const height = (rise * (i + 1)) / steps;
      const step = box(run * 1.02, height, stair.width, materials.wall);
      step.userData = { kind: "stair", id: stair.id };
      step.position.set(x, stair.base + height / 2, -y);
      step.rotation.y = angle;
      object.add(step);
    }
  }

  for (const pergola of geometry.pergolas ?? []) {
    const { total } = along(pergola.path, 0);
    const bays = Math.max(1, Math.round(total / 3));
    const post = 0.2, beam = 0.25;
    for (let i = 0; i <= bays; i++) {
      const { x, y, angle } = along(pergola.path, i / bays);
      const across = new THREE.Vector2(-Math.sin(angle), Math.cos(angle)).multiplyScalar(pergola.width / 2);
      for (const side of [-1, 1]) {
        const p = box(post, pergola.height, post, materials.roof);
        p.userData = { kind: "pergola", id: pergola.id };
        p.position.set(x + across.x * side, pergola.base + pergola.height / 2, -(y + across.y * side));
        object.add(p);
      }
      const cross = box(pergola.width + post, beam, beam, materials.roof);
      cross.userData = { kind: "pergola", id: pergola.id };
      cross.position.set(x, pergola.base + pergola.height + beam / 2, -y);
      cross.rotation.y = angle + Math.PI / 2;
      object.add(cross);
    }
    for (let i = 0; i < bays; i++) {
      const a = along(pergola.path, i / bays), b = along(pergola.path, (i + 1) / bays);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      for (const side of [-1, 1]) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const off = new THREE.Vector2(-Math.sin(angle), Math.cos(angle)).multiplyScalar((pergola.width / 2) * side);
        const rail = box(length, beam, beam, materials.roof);
        rail.userData = { kind: "pergola", id: pergola.id };
        rail.position.set((a.x + b.x) / 2 + off.x, pergola.base + pergola.height - beam / 2, -((a.y + b.y) / 2 + off.y));
        rail.rotation.y = angle;
        object.add(rail);
      }
    }
  }

  for (const column of geometry.columns ?? []) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(column.radius, column.radius, column.height, 20), materials.wall);
    mesh.position.set(column.at[0], column.base + column.height / 2, -column.at[1]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { kind: "column", id: column.id };
    object.add(mesh);
  }
}

export function buildSectionFaces(model: THREE.Group, plane: THREE.Plane, offset: number) {
  const positions: number[] = [];
  const u = plane.normal.x === 0 ? "x" : "z";
  const v = plane.normal.y === 0 ? "y" : "z";
  const worldBox = new THREE.Box3();
  const instance = new THREE.Matrix4();
  const cutMesh = (geometry: THREE.BufferGeometry, transform: THREE.Matrix4) => {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (plane.intersectsBox(worldBox.copy(geometry.boundingBox!).applyMatrix4(transform))) {
      meshSection(geometry, transform, plane, offset, positions);
    }
  };
  model.updateMatrixWorld(true);
  model.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh) || node.userData.section === false) return;
    if (node instanceof THREE.InstancedMesh) {
      if (!node.userData.sectionSolid) return;
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, instance);
        cutMesh(node.geometry, instance.premultiply(node.matrixWorld));
      }
      return;
    }
    if (node.userData.outline && (node.userData.kind === "slab" || node.userData.kind === "wall") && plane.normal.y === 0) {
      outlineSection(node, plane, offset, positions);
      return;
    }
    if (node.userData.sectionSolid && !(node.geometry instanceof THREE.BoxGeometry)) {
      cutMesh(node.geometry, node.matrixWorld);
      return;
    }
    // Walls, stairs and furniture are solid boxes. Glass and frames are not cut; roof and ceiling have no thickness.
    if (!(node.geometry instanceof THREE.BoxGeometry)) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox!;
    const corners = Array.from({ length: 8 }, (_, index) => new THREE.Vector3(
      (index & 1 ? box.max : box.min).x,
      (index & 2 ? box.max : box.min).y,
      (index & 4 ? box.max : box.min).z,
    ).applyMatrix4(node.matrixWorld));
    const distances = corners.map((corner) => plane.distanceToPoint(corner));
    if (Math.min(...distances) >= 0 || Math.max(...distances) <= 0) return;

    const points = corners.filter((_, index) => distances[index] === 0);
    for (const [index, start] of corners.entries()) {
      for (const direction of [1, 2, 4]) {
        if (index & direction) continue;
        const next = index | direction;
        const a = distances[index];
        const b = distances[next];
        if (a * b < 0) points.push(start.clone().lerp(corners[next], a / (a - b)));
      }
    }
    const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(points.length);
    const angle = (point: THREE.Vector3) => Math.atan2(point[v] - center[v], point[u] - center[u]);
    points.sort((a, b) => angle(a) - angle(b));
    points.forEach((point) => point.addScaledVector(plane.normal, offset));
    for (let index = 1; index < points.length - 1; index++) {
      for (const point of [points[0], points[index], points[index + 1]]) positions.push(point.x, point.y, point.z);
    }
  });
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
}

/** Caps a section through a closed parametric mesh by tracing its triangle-plane intersection loops. */
function meshSection(geometry: THREE.BufferGeometry, transform: THREE.Matrix4, plane: THREE.Plane, offset: number, positions: number[]) {
  const position = geometry.getAttribute("position");
  if (!position || position.count < 3) return;
  const index = geometry.getIndex();
  const triangleCount = index ? index.count / 3 : position.count / 3;
  const tolerance = 1e-7;
  const snap = 1e-5;
  const keyOf = (point: THREE.Vector3) => `${Math.round(point.x / snap)},${Math.round(point.y / snap)},${Math.round(point.z / snap)}`;
  const points = new Map<string, THREE.Vector3>();
  const edges = new Set<string>();
  const edgeKey = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`;
  const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(transform);
  for (let tri = 0; tri < triangleCount; tri++) {
    const corners = [vertex(tri * 3), vertex(tri * 3 + 1), vertex(tri * 3 + 2)];
    const distances = corners.map((point) => plane.distanceToPoint(point));
    if (distances.every((distance) => Math.abs(distance) <= tolerance)) continue;
    const hits: THREE.Vector3[] = [];
    for (let edge = 0; edge < 3; edge++) {
      const next = (edge + 1) % 3;
      const [a, b] = [distances[edge], distances[next]];
      if (Math.abs(a) <= tolerance) hits.push(corners[edge]);
      if (a * b < -tolerance * tolerance) hits.push(corners[edge].clone().lerp(corners[next], a / (a - b)));
    }
    const unique = [...new Map(hits.map((point) => [keyOf(point), point])).values()];
    if (unique.length !== 2) continue;
    const a = keyOf(unique[0]), b = keyOf(unique[1]);
    if (a === b) continue;
    points.set(a, unique[0]);
    points.set(b, unique[1]);
    edges.add(edgeKey(a, b));
  }

  const neighbours = new Map<string, Set<string>>();
  const connect = (a: string, b: string) => {
    if (!neighbours.has(a)) neighbours.set(a, new Set());
    if (!neighbours.has(b)) neighbours.set(b, new Set());
    neighbours.get(a)!.add(b);
    neighbours.get(b)!.add(a);
  };
  for (const edge of edges) {
    const [a, b] = edge.split("|");
    if (!a || !b) continue;
    connect(a, b);
  }
  const components: string[][] = [];
  const visited = new Set<string>();
  for (const start of neighbours.keys()) {
    if (visited.has(start)) continue;
    const component: string[] = [], pending = [start];
    visited.add(start);
    while (pending.length) {
      const current = pending.pop()!;
      component.push(current);
      for (const next of neighbours.get(current) ?? []) if (!visited.has(next)) {
        visited.add(next);
        pending.push(next);
      }
    }
    if (component.length >= 3 && component.every((key) => neighbours.get(key)?.size === 2)) components.push(component);
  }

  const normal = plane.normal.clone().normalize();
  const axis = Math.abs(normal.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const u = axis.addScaledVector(normal, -axis.dot(normal)).normalize();
  const v = new THREE.Vector3().crossVectors(normal, u).normalize();
  const origin = plane.coplanarPoint(new THREE.Vector3());
  const project = (point: THREE.Vector3) => {
    const delta = point.clone().sub(origin);
    return new THREE.Vector2(delta.dot(u), delta.dot(v));
  };
  const inside = (point: THREE.Vector2, contour: THREE.Vector2[]) => {
    let result = false;
    for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
      const a = contour[i], b = contour[j];
      if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) result = !result;
    }
    return result;
  };
  const loops = components.map((component) => {
    const loop: string[] = [];
    let previous = "", current = component[0];
    do {
      loop.push(current);
      const next = [...(neighbours.get(current) ?? [])].find((key) => key !== previous);
      if (!next) break;
      previous = current;
      current = next;
    } while (current !== loop[0] && loop.length <= component.length);
    const world = loop.map((key) => points.get(key)!);
    return { world, projected: world.map(project), depth: 0 };
  }).filter((loop) => loop.world.length >= 3);
  for (const loop of loops) {
    const probe = loop.projected[0];
    loop.depth = loops.filter((other) => other !== loop && inside(probe, other.projected)).length;
  }
  for (const outer of loops.filter((loop) => loop.depth % 2 === 0)) {
    const holes = loops.filter((loop) => loop.depth === outer.depth + 1 && inside(loop.projected[0], outer.projected));
    const contours = [outer.projected, ...holes.map((hole) => hole.projected)];
    const world = [outer.world, ...holes.map((hole) => hole.world)].flat();
    for (const triangle of THREE.ShapeUtils.triangulateShape(contours[0], contours.slice(1))) {
      for (const i of triangle) {
        const point = world[i]?.clone();
        if (!point) continue;
        point.addScaledVector(normal, offset);
        positions.push(point.x, point.y, point.z);
      }
    }
  }
}

/**
 * A vertical cut through a slab or curved wall extrusion: where the plane crosses its plan outline, one rectangle per
 * crossing, spanning the extrusion height. Plan (x, y) is scene (x, -z).
 */
function outlineSection(mesh: THREE.Mesh, plane: THREE.Plane, offset: number, positions: number[]) {
  const { outline, holes, base, thickness } = mesh.userData as {
    outline: [number, number][]; holes: [number, number][][]; base: number; thickness: number;
  };
  const alongX = plane.normal.x !== 0;
  // Scene coordinate fixed by the plane, and the plan coordinate that corresponds to it.
  const fixed = -plane.constant / (alongX ? plane.normal.x : plane.normal.z);
  const planFixed = alongX ? fixed : -fixed;
  const crossings: number[] = [];
  for (const ring of [outline, ...holes]) {
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      const [ua, ub, va, vb] = alongX ? [ax, bx, ay, by] : [ay, by, ax, bx];
      if ((ua > planFixed) === (ub > planFixed)) continue;
      crossings.push(va + ((planFixed - ua) / (ub - ua)) * (vb - va));
    }
  }
  crossings.sort((a, b) => a - b);
  const top = base, bottom = base - thickness;
  const point = (v: number, y: number) => {
    const p = alongX ? new THREE.Vector3(fixed, y, -v) : new THREE.Vector3(v, y, fixed);
    return p.addScaledVector(plane.normal, offset);
  };
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const [a, b, c, d] = [point(crossings[i], bottom), point(crossings[i + 1], bottom), point(crossings[i + 1], top), point(crossings[i], top)];
    for (const p of [a, b, c, a, c, d]) positions.push(p.x, p.y, p.z);
  }
}

/** Split the footprint before triangulation so each connected slope has a continuous boundary. */
function splitAtRidge(outline: Polygon, ridge: number, axis: "x" | "y") {
  const bounds = new THREE.Box2().setFromPoints(outline[0].map(([x, y]) => new THREE.Vector2(x, y)));
  const half = (from: number, to: number): Polygon => {
    const x0 = axis === "x" ? from : bounds.min.x, x1 = axis === "x" ? to : bounds.max.x;
    const y0 = axis === "y" ? from : bounds.min.y, y1 = axis === "y" ? to : bounds.max.y;
    return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
  };
  return [...polygon.intersection(outline, half(bounds.min[axis], ridge)),
    ...polygon.intersection(outline, half(ridge, bounds.max[axis]))];
}

/** Close the envelope between pitched roof planes and the tops of the exterior walls. */
function roofInfill(contour: THREE.Vector2[], base: number, height: (point: THREE.Vector2) => number,
  ridge?: { station: number; axis: "x" | "y" }) {
  const vertices: number[] = [], uvs: number[] = [];
  const clockwise = THREE.ShapeUtils.isClockWise(contour);
  for (const [index, a] of contour.entries()) {
    const b = contour[(index + 1) % contour.length];
    const points = [a, b];
    if (ridge) {
      const { axis, station } = ridge;
      if ((a[axis] - station) * (b[axis] - station) < 0) {
        points.splice(1, 0, a.clone().lerp(b, (station - a[axis]) / (b[axis] - a[axis])));
      }
    }
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1], q = points[i], riseP = height(p) - base, riseQ = height(q) - base;
      const length = p.distanceTo(q);
      const triangle = (corners: [THREE.Vector2, number, number][]) => {
        for (const [point, rise, run] of clockwise ? [...corners].reverse() : corners) {
          vertices.push(point.x, base + rise, -point.y);
          uvs.push(run / tileSize("plaster"), rise / tileSize("plaster"));
        }
      };
      if (riseQ > 1e-7) triangle([[p, 0, 0], [q, 0, length], [q, riseQ, length]]);
      if (riseP > 1e-7) triangle([[p, 0, 0], [q, riseQ, length], [p, riseP, 0]]);
    }
  }
  if (!vertices.length) return null;
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  mesh.computeVertexNormals();
  return mesh;
}
