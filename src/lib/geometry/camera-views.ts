import * as THREE from "three";
import type { Geometry } from "@/lib/vision/schemas";
import { insidePoint } from "./lighting";
import { convertGeometry } from "./units";
import { distanceToSegment, pointInPolygon, polygonArea } from "./validate";
import { roomBoundary } from "./room-boundary";
import { wallPath } from "./wall-path";
import { componentExtent } from "./component-schema";
import type { Form } from "./form-schema";
import type { ReferenceViewId } from "./scene-settings";

type InteriorForm = Extract<Form, { kind: "component" }>;

/** Where the interior view stands: a point in the scene (x, z, metres) and the direction it faces (yaw, radians). */
export type InteriorStation = { at: [number, number]; yaw: number; base: number; pitch?: number };

/**
 * A place to stand inside the building: the largest room on the lowest storey, near one end of its long side,
 * facing along it, so the view looks across the room rather than into the wall in front of the building's centre.
 */
export function interiorStation(input: Geometry): InteriorStation | null {
  const geometry = convertGeometry(input, "m");
  const floors = (geometry.slabs ?? []).filter((slab) => !slab.role);
  const lowest = Math.min(...floors.map((slab) => slab.base));
  const furniture = (geometry.forms ?? []).filter((form): form is InteriorForm => form.kind === "component" &&
    (form.component.type === "furniture" || form.component.type === "seating" || form.component.type === "fixture"));
  const namedRoomSlabs = new Set(geometry.rooms?.map((room) => room.slabId));
  const namedOutlines = (geometry.rooms ?? []).flatMap((room) => {
    const slab = floors.find(({ id }) => id === room.slabId);
    return room.outline && slab && roomBoundary(geometry, room.levelId, room.outline) ? [{ ...slab, outline: room.outline }] : [];
  });
  const openLandscape = (geometry.forms ?? []).flatMap((form) => {
    if (form.kind !== "extrude" || form.role !== "landscape" || form.height > 0.4 || Math.abs(form.base - lowest) > 0.5) return [];
    const focus = insidePoint(form.outline, form.holes);
    const voidedFloor = floors.some((slab) => slab.base === lowest && (slab.holes ?? []).some((hole) => pointInPolygon(focus, hole)));
    return voidedFloor ? [{ id: form.id, outline: form.outline, holes: form.holes, base: form.base + form.height }] : [];
  });
  const occupants = (outline: Geometry["floor"], base: number) => furniture.filter((form) =>
    Math.abs(form.base - base) < (form.component.type === "seating" ? 0.5 : 0.1) && pointInPolygon(form.center, outline));
  const room = (namedOutlines.length ? namedOutlines : openLandscape.length ? openLandscape : floors.filter((slab) => slab.base === lowest))
    .sort((a, b) => occupants(b.outline, b.base).length - occupants(a.outline, a.base).length || Number(namedRoomSlabs.has(b.id)) - Number(namedRoomSlabs.has(a.id)) ||
      Math.abs(polygonArea(b.outline)) - Math.abs(polygonArea(a.outline)))[0];
  if (!room) return null;
  const [cx, cy] = insidePoint(room.outline, room.holes);
  const xs = room.outline.map((p) => p[0]), ys = room.outline.map((p) => p[1]);
  const alongX = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  const span = alongX ? Math.max(...xs) - Math.min(...xs) : Math.max(...ys) - Math.min(...ys);
  const crossSpan = alongX ? Math.max(...ys) - Math.min(...ys) : Math.max(...xs) - Math.min(...xs);
  const crossOffset = Math.min(2, crossSpan * 0.12);
  // Step back from the inside point toward one end while staying inside the room, up to 40% of its length.
  let at: [number, number] = [cx, cy];
  for (let k = 0.4; k > 0; k -= 0.05) {
    const p: [number, number] = alongX ? [cx - span * k, cy - crossOffset] : [cx - crossOffset, cy - span * k];
    if (pointInPolygon(p, room.outline) && !room.holes?.some((hole) => pointInPolygon(p, hole))) { at = p; break; }
  }
  // Look diagonally across the floor instead of aligning with a centreline of columns.
  const yaw = at[0] === cx && at[1] === cy ? (alongX ? Math.PI / 2 : Math.PI) : Math.atan2(cx - at[0], at[1] - cy);
  const blockers = geometry.walls.filter((wall) => {
    const base = wall.base ?? 0;
    return base <= room.base + 1.6 && base + wall.height >= room.base + 1.6;
  }).flatMap((wall) => {
    const path = wallPath(wall);
    const points = path.points();
    const segmentLengths = points.slice(1).map((b, i) => Math.hypot(b[0] - points[i][0], b[1] - points[i][1]));
    const chordLength = segmentLengths.reduce((sum, length) => sum + length, 0);
    const scale = path.length > 0 ? chordLength / path.length : 1;
    const openings = geometry.openings.filter((opening) => opening.wallId === wall.id && opening.kind !== "window"
      && opening.height > 1.6 && opening.sill < 1.6)
      .map(({ offset, width }) => [offset * scale, (offset + width) * scale] as const)
      .sort(([a], [b]) => a - b);
    let along = 0;
    return segmentLengths.flatMap((length, index) => {
      const a = points[index], b = points[index + 1];
      const start = along, end = along + length;
      along = end;
      if (length < 1e-8) return [];
      const pieces: { a: [number, number]; b: [number, number]; radius: number }[] = [];
      let cursor = start;
      for (const [openingStart, openingEnd] of openings) {
        const cutStart = Math.max(start, openingStart), cutEnd = Math.min(end, openingEnd);
        if (cutEnd <= cutStart || cutEnd <= cursor) continue;
        const t0 = (cursor - start) / length, t1 = (cutStart - start) / length;
        if (t1 > t0) pieces.push({ a: [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0],
          b: [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1], radius: wall.thickness / 2 });
        cursor = Math.max(cursor, cutEnd);
      }
      if (cursor < end) {
        const t0 = (cursor - start) / length;
        pieces.push({ a: [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], b, radius: wall.thickness / 2 });
      }
      return pieces;
    });
  });
  const bounds = [room.outline, ...(room.holes ?? [])].flatMap((ring) =>
    ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length], radius: 0 })));
  const edges = [...blockers, ...bounds];
  const subjects = occupants(room.outline, room.base);
  function clearDepth([x, y]: [number, number], direction: number) {
    const dx = Math.sin(direction), dy = -Math.cos(direction);
    let depth = span;
    for (const { a, b, radius } of blockers) {
      const sx = b[0] - a[0], sy = b[1] - a[1];
      const cross = dx * sy - dy * sx;
      if (Math.abs(cross) < 1e-8) continue;
      const ox = a[0] - x, oy = a[1] - y;
      const where = (ox * dy - oy * dx) / cross;
      const distance = (ox * sy - oy * sx) / cross;
      if (distance > 0 && where >= 0 && where <= 1) depth = Math.min(depth, Math.max(0, distance - radius));
    }
    return depth;
  }
  const station = (point: [number, number], turn: number): InteriorStation =>
    ({ at: [point[0], -point[1]], yaw: turn, base: room.base, ...(subjects.length ? { pitch: -0.075 } : {}) });
  const clear = (point: [number, number]) => edges.every(({ a, b, radius }) => distanceToSegment(point, a, b) > radius + 0.35)
    && subjects.every((form) => Math.hypot(point[0] - form.center[0], point[1] - form.center[1]) > componentExtent(form.component).radius + 0.23);
  // Search clear stations and directions for the longest sightline, including useful views through doors.
  let best = station(at, yaw), score = -Infinity;
  const stations: [number, number][] = [at, [cx, cy]];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (const u of [0.12, 0.3, 0.5, 0.7, 0.88]) for (const v of [0.12, 0.3, 0.5, 0.7, 0.88]) {
    stations.push([THREE.MathUtils.lerp(x0, x1, u), THREE.MathUtils.lerp(y0, y1, v)]);
  }
  for (const point of stations) {
    if (!pointInPolygon(point, room.outline) || room.holes?.some((hole) => pointInPolygon(point, hole)) || !clear(point)) continue;
    for (let i = 0; i < 12; i++) {
      const turn = yaw + i * Math.PI / 6;
      const depth = clearDepth(point, turn);
      const width = Math.min(clearDepth(point, turn - 0.33), clearDepth(point, turn + 0.33));
      const framed = subjects.reduce((count, { center }) => {
        const dx = center[0] - point[0], dy = point[1] - center[1];
        const distance = Math.hypot(dx, dy);
        const direction = Math.atan2(dx, dy);
        const alignment = Math.cos(direction - turn);
        return alignment > 0.92 && distance > 1.2 && distance < Math.min(16, clearDepth(point, direction))
          ? count + 1 / (1 + distance * 0.13) : count;
      }, 0);
      const rank = Math.log1p(depth) + Math.log1p(width) * 1.4 + Math.min(4, framed) * 4;
      if (rank > score) {
        score = rank;
        best = station(point, turn);
      }
    }
  }
  return best;
}

const isometricElevation = THREE.MathUtils.radToDeg(Math.atan(1 / Math.SQRT2));

export const referenceViews = {
  perspective: { label: "Perspective", projection: "perspective", azimuth: 41, elevation: 27, orbit: true },
  orthographic: { label: "Orthographic", projection: "orthographic", azimuth: 41, elevation: 27, orbit: true },
  top: { label: "Top", projection: "orthographic", azimuth: 0, elevation: 90, orbit: false },
  bottom: { label: "Bottom", projection: "orthographic", azimuth: 0, elevation: -90, orbit: false },
  axonometric: { label: "Axonometric", projection: "orthographic", azimuth: 30, elevation: 30, orbit: false },
  interior: { label: "Interior", projection: "perspective", azimuth: 0, elevation: 0, orbit: false },
  front: { label: "Front elevation", projection: "orthographic", azimuth: 0, elevation: 0, orbit: false },
  rear: { label: "Rear elevation", projection: "orthographic", azimuth: 180, elevation: 0, orbit: false },
  left: { label: "Left elevation", projection: "orthographic", azimuth: -90, elevation: 0, orbit: false },
  right: { label: "Right elevation", projection: "orthographic", azimuth: 90, elevation: 0, orbit: false },
  isometric: { label: "Isometric", projection: "orthographic", azimuth: 45, elevation: isometricElevation, orbit: false },
  aerial: { label: "Aerial", projection: "perspective", azimuth: 45, elevation: 65, orbit: true },
  "human-eye": { label: "Human-eye perspective", projection: "perspective", azimuth: 30, elevation: 0, orbit: true },
  section: { label: "Section", projection: "orthographic", azimuth: 0, elevation: 0, orbit: false },
  "sectional-perspective": { label: "Sectional perspective", projection: "perspective", azimuth: 22, elevation: 16, orbit: true },
} as const satisfies Record<typeof ReferenceViewId.enum[keyof typeof ReferenceViewId.enum], { label: string; projection: string; azimuth: number; elevation: number; orbit: boolean }>;

export type ReferenceView = keyof typeof referenceViews;
export function isReferenceView(value: unknown): value is ReferenceView {
  return typeof value === "string" && Object.hasOwn(referenceViews, value);
}
export type Orientation = { azimuth: number; elevation: number };
export type SectionPlane = { axis: "x" | "y" | "z"; position: number; flipped: boolean };
const perspectiveFov = 42;
const framingFov = new WeakMap<THREE.PerspectiveCamera, number>();
const pendingFit = new WeakMap<THREE.PerspectiveCamera, { bounds: THREE.Box3; target: THREE.Vector3 }>();

export function defaultOrientation(view: ReferenceView, section: SectionPlane): Orientation {
  if (view !== "section" && view !== "sectional-perspective") return referenceViews[view];

  const offset = section.flipped ? 180 : 0;
  if (section.axis === "y") {
    const pitch = view === "section" ? 90 : 65;
    return { azimuth: 0, elevation: section.flipped ? -pitch : pitch };
  }
  const base = referenceViews[view];
  const axisAzimuth = section.axis === "x" ? -90 : 0;
  const azimuth = THREE.MathUtils.euclideanModulo(base.azimuth + axisAzimuth + offset + 180, 360) - 180;
  return { azimuth, elevation: base.elevation };
}

export function sceneViewOptions(settings: Geometry["sceneSettings"], view: ReferenceView, section: SectionPlane) {
  const perspective = referenceViews[view].projection === "perspective";
  const acceptsComposition = view === (settings?.preferredView ?? "perspective")
    && ((perspective && view !== "sectional-perspective") || view === "orthographic" || view === "axonometric" || view === "isometric");
  const composition = acceptsComposition ? settings?.cameraComposition : undefined;
  const preset = defaultOrientation(view, section);
  return {
    orientation: {
      azimuth: composition?.azimuthDeg ?? preset.azimuth,
      elevation: view === "interior" ? preset.elevation : composition?.elevationDeg ?? preset.elevation,
    },
    eyeHeight: perspective ? composition?.eyeHeightMetres ?? null : null,
    fov: perspective ? composition?.verticalFovDeg : undefined,
  };
}

function perspectiveCamera(fov: number, near: number, far: number) {
  const camera = new THREE.PerspectiveCamera(fov, 1, near, far);
  framingFov.set(camera, fov);
  return camera;
}

/**
 * A camera inside the building at eye height. It stands at the station when there is one (inside a room), else at the
 * building's centre; the azimuth turns it from the station's own direction. Its target is the look point.
 */
function interiorCamera(bounds: THREE.Box3, azimuth: number, eyeHeight: number, halfFrame: number, fov: number, station?: InteriorStation | null) {
  const centre = bounds.getCenter(new THREE.Vector3());
  const [x, z] = station?.at ?? [centre.x, centre.z];
  const eye = (station?.base ?? bounds.min.y) + eyeHeight;
  const yaw = (station?.yaw ?? 0) + THREE.MathUtils.degToRad(azimuth);
  const camera = perspectiveCamera(fov, 0.05, halfFrame * 50);
  camera.position.set(x, eye, z);
  const look = new THREE.Vector3(x + Math.sin(yaw) * halfFrame, eye + Math.tan(station?.pitch ?? 0) * halfFrame, z + Math.cos(yaw) * halfFrame);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  return { camera, target: look, halfFrame, extent: undefined };
}

/** Presentation proportions for exported and interactive views. Elevations share a world scale. */
export function viewAspect(bounds: THREE.Box3, view: ReferenceView, extent?: { x: number; y: number }) {
  const span = bounds.getSize(new THREE.Vector3());
  if (["front", "rear", "left", "right", "section"].includes(view))
    return THREE.MathUtils.clamp(Math.max(span.x, span.z) / Math.max(0.1, span.y * 1.28), 0.75, 3.4);
  if (view === "top" || view === "bottom" || view === "isometric" || view === "axonometric")
    return THREE.MathUtils.clamp((extent?.x ?? 1) / Math.max(0.01, extent?.y ?? 1), 0.82, 2.3);
  if (view === "aerial") return 1.12;
  if (view === "sectional-perspective") return 2.1;
  return 16 / 9;
}

export function createReferenceCamera(bounds: THREE.Box3, view: ReferenceView, orientation: Orientation, eyeHeight: number | null = null, station?: InteriorStation | null,
  fov = perspectiveFov) {
  const target = bounds.getCenter(new THREE.Vector3());
  const halfFrame = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, 0.25) * 1.12;
  if (view === "interior") return interiorCamera(bounds, orientation.azimuth, eyeHeight ?? 1.6, halfFrame, fov, station);
  const distance = halfFrame / Math.sin(THREE.MathUtils.degToRad(fov / 2));
  const perspective = referenceViews[view].projection === "perspective";
  const camera = perspective
    ? perspectiveCamera(fov, halfFrame / 1000, halfFrame * 50)
    : new THREE.OrthographicCamera(-halfFrame, halfFrame, halfFrame, -halfFrame, halfFrame / 1000, halfFrame * 50);
  const yaw = THREE.MathUtils.degToRad(orientation.azimuth);
  const pitch = THREE.MathUtils.degToRad(orientation.elevation);
  const direction = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

  if (Math.abs(orientation.elevation) === 90) {
    const sign = Math.sign(pitch);
    camera.up.set(-sign * Math.sin(yaw), 0, -sign * Math.cos(yaw));
    direction.set(0, sign, 0);
  }
  camera.position.copy(target).addScaledVector(direction, distance);
  const defaultEyeHeight = view === "human-eye" && orientation.elevation === 0 ? 1.6 : null;
  const height = eyeHeight ?? defaultEyeHeight;
  if (perspective && height !== null && Math.abs(orientation.elevation) < 90) {
    camera.position.y = bounds.min.y + height;
    // Maintain a safe distance even for an eye height above or below the model.
    camera.far = Math.max(camera.far, camera.position.distanceTo(target) + 2 * halfFrame);
  }
  camera.lookAt(target);
  camera.updateMatrixWorld();
  if (camera instanceof THREE.PerspectiveCamera && height === null && (view === "perspective" || view === "aerial" || view === "sectional-perspective")) {
    pendingFit.set(camera, { bounds: bounds.clone(), target: target.clone() });
  }
  // Orthographic views fit the box as projected, so a wide, low building fills the frame.
  let extent: { x: number; y: number } | undefined;
  if (!perspective) {
    const inverse = camera.matrixWorldInverse;
    let x = 0, y = 0;
    for (const cx of [bounds.min.x, bounds.max.x]) for (const cy of [bounds.min.y, bounds.max.y]) for (const cz of [bounds.min.z, bounds.max.z]) {
      const p = new THREE.Vector3(cx, cy, cz).applyMatrix4(inverse);
      const c = target.clone().applyMatrix4(inverse);
      x = Math.max(x, Math.abs(p.x - c.x));
      y = Math.max(y, Math.abs(p.y - c.y));
    }
    if (["front", "rear", "left", "right"].includes(view)) {
      const size = bounds.getSize(new THREE.Vector3());
      x = Math.max(size.x, size.z) / 2;
    }
    extent = { x: Math.max(x, 0.25) * 1.055, y: Math.max(y, 0.25) * 1.055 };
  }
  return { camera, target, halfFrame, extent };
}

export function sizeReferenceCamera(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, aspect: number, halfFrame: number, extent?: { x: number; y: number }) {
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.aspect = aspect;
    const slope = Math.tan(THREE.MathUtils.degToRad((framingFov.get(camera) ?? perspectiveFov) / 2));
    const halfAngle = Math.atan(slope / Math.min(1, aspect));
    camera.fov = THREE.MathUtils.radToDeg(2 * halfAngle);
    const fit = pendingFit.get(camera);
    if (fit) {
      pendingFit.delete(camera);
      const { bounds, target } = fit;
      const inverse = camera.matrixWorldInverse;
      const direction = camera.position.clone().sub(target);
      const originalDistance = direction.length();
      const halfHeight = Math.tan(halfAngle) * 0.88;
      const halfWidth = halfHeight * aspect;
      const corner = new THREE.Vector3();
      let distance = camera.near * 2;
      for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
        corner.set(x, y, z).applyMatrix4(inverse);
        const frontFromTarget = originalDistance + corner.z;
        distance = Math.max(distance, frontFromTarget + Math.max(Math.abs(corner.x) / halfWidth, Math.abs(corner.y) / halfHeight, camera.near * 2));
      }
      camera.position.copy(target).add(direction.setLength(distance));
      camera.updateMatrixWorld();
    }
  } else {
    const vertical = extent ? Math.max(extent.y, extent.x / aspect) : halfFrame / Math.min(1, aspect);
    camera.top = vertical;
    camera.bottom = -vertical;
    camera.left = -vertical * aspect;
    camera.right = vertical * aspect;
  }
  camera.updateProjectionMatrix();
}

/** Tighten an initial perspective using real vertex projections. Never crop a
 * distant instance or change a user's orbit. Large scenes keep the box fit. */
export function fitProjectedModel(camera: THREE.PerspectiveCamera, model: THREE.Object3D) {
  model.updateWorldMatrix(true, true);
  camera.updateMatrixWorld(true);
  const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const matrix = new THREE.Matrix4(), instance = new THREE.Matrix4(), p = new THREE.Vector3();
  let extent = 0, budget = 2_000_000;
  model.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || budget < 0) return;
    const positions = mesh.geometry.getAttribute("position");
    if (!positions) return;
    const count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    budget -= positions.count * count;
    if (budget < 0) return;
    for (let j = 0; j < count; j++) {
      matrix.multiplyMatrices(vp, mesh.matrixWorld);
      if (mesh instanceof THREE.InstancedMesh) {
        mesh.getMatrixAt(j, instance);
        matrix.multiply(instance);
      }
      for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i).applyMatrix4(matrix);
        extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y));
      }
    }
  });
  if (budget >= 0 && extent > 0 && extent < 0.93) {
    camera.zoom *= Math.min(1.8, 0.93 / extent);
    camera.updateProjectionMatrix();
  }
}

export function createSectionPlane(bounds: THREE.Box3, { axis, position, flipped }: SectionPlane) {
  // The plan x axis is left to right. Its y axis is the negative scene z axis.
  const from = axis === "x" ? bounds.min[axis] : bounds.max[axis];
  const to = axis === "x" ? bounds.max[axis] : bounds.min[axis];
  const coordinate = THREE.MathUtils.lerp(from, to, position / 100);
  const normal = new THREE.Vector3();
  normal[axis] = (axis === "x" ? 1 : -1) * (flipped ? -1 : 1);
  return new THREE.Plane(normal, -normal[axis] * coordinate);
}
