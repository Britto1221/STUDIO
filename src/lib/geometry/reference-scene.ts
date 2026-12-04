import * as THREE from "three";
import type { Geometry } from "@/lib/vision/schemas";
import { scaleUv, surfaceFactory, surfaceKind, tileSize, worldScaleBoxUv, type SurfaceKind } from "./pbr";
import { convertGeometry } from "./units";

// The Three.js scene of the canonical model: physically based surfaces with procedural textures, glass in
// windows and glazed walls, frames, and shadow flags. Every mesh says what it is in userData.kind, so tests and
// the section tool can check scene content, not only camera placement.

const FRAME = "#3d3a36";
const GLASS = "#cfe3ea";

export function buildReferenceScene(input: Geometry, options: { textures?: boolean } = {}) {
  const geometry = convertGeometry(input, "m");
  const object = new THREE.Group();
  const surfaces = surfaceFactory({ textures: options.textures });
  const wallMaterial = surfaces.get("plaster", geometry.materials.walls);
  const floorMaterial = surfaces.get("tile", geometry.materials.floor);
  const ceilingMaterial = surfaces.get("plaster", geometry.materials.ceiling);
  const roofMaterial = surfaces.get("roof", geometry.materials.roof);
  const frameMaterial = surfaces.get("frame", FRAME);
  const glassMaterial = surfaces.get("glass", GLASS);
  const contour = geometry.floor.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(contour);
  const cap = new THREE.ShapeGeometry(shape);
  cap.rotateX(-Math.PI / 2);
  // A building from drawings has a slab per space instead of one floor outline.
  if (!geometry.slabs?.length) {
    const floor = new THREE.Mesh(scaleUv(cap.clone(), tileSize("tile")), floorMaterial);
    floor.receiveShadow = true;
    floor.userData = { kind: "floor" };
    object.add(floor);
  }

  // A wall with its own material in the canonical model is drawn in that material; the rest share the building's.
  const own = new Map((geometry.elementMaterials ?? []).map((item) => [item.elementId, item]));
  const surfaceOf = (id: string): { material: THREE.Material; kind: SurfaceKind } => {
    const item = own.get(id);
    if (!item) return { material: wallMaterial, kind: "plaster" };
    const kind = surfaceKind(item.material);
    return { material: surfaces.get(kind, item.color), kind };
  };
  const solid = (mesh: THREE.Mesh, kind: string, id?: string) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { kind, ...(id ? { id } : {}) };
    return mesh;
  };

  for (const wall of geometry.walls) {
    const [x, y] = wall.a;
    const dx = wall.b[0] - x;
    const dy = wall.b[1] - y;
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const assembly = new THREE.Group();
    assembly.position.set(x, wall.base ?? 0, -y);
    assembly.rotation.y = angle;
    object.add(assembly);

    const surface = surfaceOf(wall.id);
    const glazed = wall.glazed || surface.kind === "glass";
    function panel(from: number, to: number, bottom: number, top: number) {
      if (to - from <= 1e-8 || top - bottom <= 1e-8) return;
      if (glazed) return glazing(from, to, bottom, top);
      const box = worldScaleBoxUv(new THREE.BoxGeometry(to - from, top - bottom, wall.thickness), tileSize(surface.kind));
      const mesh = solid(new THREE.Mesh(box, surface.material), "wall", wall.id);
      mesh.position.set((from + to) / 2, (bottom + top) / 2, 0);
      assembly.add(mesh);
    }
    /** A thin member of a frame or mullion; not cut in section, because it is not part of the wall's solid. */
    function member(cx: number, cy: number, w: number, h: number, depth: number) {
      const mesh = solid(new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), frameMaterial), "frame", wall.id);
      mesh.position.set(cx, cy, 0);
      mesh.userData.section = false;
      assembly.add(mesh);
    }
    function pane(from: number, to: number, bottom: number, top: number) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(to - from, top - bottom, 0.02), glassMaterial);
      mesh.position.set((from + to) / 2, (bottom + top) / 2, 0);
      mesh.receiveShadow = true;
      mesh.userData = { kind: "glass", id: wall.id, section: false };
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
    const openings = geometry.openings.filter(({ wallId }) => wallId === wall.id).sort((a, b) => a.offset - b.offset);
    let start = 0;
    for (const { offset, width, height, sill, kind } of openings) {
      panel(start, offset, 0, wall.height);
      panel(offset, offset + width, 0, sill);
      panel(offset, offset + width, sill + height, wall.height);
      start = offset + width;
      if (glazed) continue;
      // Frames: jambs and head for doors, a full frame and glass for windows. The doorway itself stays open.
      const depth = Math.max(0.06, wall.thickness * 0.5);
      member(offset + 0.025, sill + height / 2, 0.05, height, depth);
      member(offset + width - 0.025, sill + height / 2, 0.05, height, depth);
      member(offset + width / 2, sill + height - 0.025, width, 0.05, depth);
      if (kind === "window") {
        member(offset + width / 2, sill + 0.025, width, 0.05, depth);
        pane(offset + 0.05, offset + width - 0.05, sill + 0.05, sill + height - 0.05);
      }
    }
    panel(start, length, 0, wall.height);
  }

  for (const furniture of geometry.furniture) {
    const mesh = solid(new THREE.Mesh(new THREE.BoxGeometry(furniture.w, furniture.h, furniture.d), surfaces.get("timber", furniture.color)), "furniture", furniture.id);
    mesh.position.set(furniture.x, furniture.h / 2, -furniture.y);
    mesh.rotation.y = THREE.MathUtils.degToRad(furniture.rotation);
    object.add(mesh);
  }

  addBuildingParts(object, geometry, { floor: floorMaterial, wall: surfaces.get("concrete", geometry.materials.walls), roof: surfaces.get("timber", geometry.materials.roof) });

  const wallTop = Math.max(0, ...geometry.walls.map(({ height, base }) => (base ?? 0) + height));
  const ceiling = new THREE.Mesh(cap, ceilingMaterial);
  ceiling.position.y = wallTop;
  ceiling.userData = { kind: "ceiling" };
  ceiling.receiveShadow = true;
  const roof = new THREE.Group();
  if (geometry.ceiling && wallTop > 0) object.add(ceiling);
  if (geometry.roof.kind !== "none" && wallTop > 0) {
    const height = wallTop + 0.07;
    if (geometry.roof.kind === "flat") {
      const mesh = solid(new THREE.Mesh(scaleUv(cap.clone(), tileSize("roof")), roofMaterial), "roof");
      mesh.position.y = height;
      roof.add(mesh);
    } else {
      const ys = geometry.floor.map(([, y]) => y);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const faces = geometry.roof.kind === "gable"
        ? splitAtRidge(contour, (minY + maxY) / 2)
        : [contour];
      const pitch = Math.tan(THREE.MathUtils.degToRad(geometry.roof.pitchDeg));
      for (const face of faces) {
        const vertices: number[] = [];
        const heights = (y: number) => height + pitch *
          (geometry.roof.kind === "gable" ? Math.min(y - minY, maxY - y) : y - minY);
        for (const triangle of THREE.ShapeUtils.triangulateShape(face, []))
          for (const index of triangle) vertices.push(face[index].x, heights(face[index].y), -face[index].y);
        const mesh = new THREE.BufferGeometry();
        mesh.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        mesh.setAttribute("uv", new THREE.Float32BufferAttribute(vertices.flatMap((value, i) => (i % 3 === 1 ? [] : [value / tileSize("roof")])), 2));
        mesh.computeVertexNormals();
        roof.add(solid(new THREE.Mesh(mesh, roofMaterial), "roof"));
      }
    }
    object.add(roof);
  }

  return { object, ceiling, roof, wallTop, materials: surfaces.materials, textures: surfaces.textures };
}

type Materials = { floor: THREE.Material; wall: THREE.Material; roof: THREE.Material };

/** Slabs, stairs, pergolas and columns of a building reconstructed from drawings. */
function addBuildingParts(object: THREE.Group, geometry: Geometry, materials: Materials) {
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

  for (const slab of geometry.slabs ?? []) {
    const shape = new THREE.Shape(slab.outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const mesh = new THREE.Mesh(scaleUv(new THREE.ExtrudeGeometry(shape, { depth: slab.thickness, bevelEnabled: false }), 1.2), materials.floor);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = slab.base - slab.thickness;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The outline is kept so a section can cut the slab exactly.
    mesh.userData = { kind: "slab", id: slab.spaceId, outline: slab.outline, base: slab.base, thickness: slab.thickness };
    object.add(mesh);
  }

  for (const stair of geometry.stairs ?? []) {
    const rise = stair.top - stair.base;
    const steps = Math.max(3, Math.min(40, Math.round(rise / 0.17)));
    const run = along(stair.path, 0).total / steps;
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
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (node instanceof THREE.Mesh && node.userData.kind === "slab" && plane.normal.y === 0) {
      slabSection(node, plane, offset, positions);
      return;
    }
    // Walls, stairs and furniture are solid boxes. Glass and frames are not cut; roof and ceiling have no thickness.
    if (!(node instanceof THREE.Mesh) || !(node.geometry instanceof THREE.BoxGeometry) || node.userData.section === false) return;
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

/**
 * A vertical cut through a floor slab: where the plane crosses the slab's outline, one rectangle per crossing,
 * the slab's thickness deep. Plan (x, y) is scene (x, -z).
 */
function slabSection(mesh: THREE.Mesh, plane: THREE.Plane, offset: number, positions: number[]) {
  const { outline, base, thickness } = mesh.userData as { outline: [number, number][]; base: number; thickness: number };
  const alongX = plane.normal.x !== 0;
  // Scene coordinate fixed by the plane, and the plan coordinate that corresponds to it.
  const fixed = -plane.constant / (alongX ? plane.normal.x : plane.normal.z);
  const planFixed = alongX ? fixed : -fixed;
  const crossings: number[] = [];
  for (let i = 0; i < outline.length; i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[(i + 1) % outline.length];
    const [ua, ub, va, vb] = alongX ? [ax, bx, ay, by] : [ay, by, ax, bx];
    if ((ua > planFixed) === (ub > planFixed)) continue;
    crossings.push(va + ((planFixed - ua) / (ub - ua)) * (vb - va));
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

// Clip each floor triangle before raising its vertices. This also handles
// concave floor polygons whose intersection with one roof slope is disconnected.
function splitAtRidge(contour: THREE.Vector2[], ridge: number) {
  function clip(points: THREE.Vector2[], above: boolean) {
    const result: THREE.Vector2[] = [];
    const inside = ({ y }: THREE.Vector2) => above ? y >= ridge : y <= ridge;
    for (let i = 0; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length], b = points[i];
      if (inside(a) !== inside(b) && a.y !== ridge && b.y !== ridge) {
        result.push(new THREE.Vector2(a.x + (b.x - a.x) * (ridge - a.y) / (b.y - a.y), ridge));
      }
      if (inside(b)) result.push(b);
    }
    return result;
  }
  return THREE.ShapeUtils.triangulateShape(contour, []).flatMap((triangle) => {
    const vertices = triangle.map((index) => contour[index]);
    return [clip(vertices, true), clip(vertices, false)].filter((polygon) => polygon.length >= 3);
  });
}
