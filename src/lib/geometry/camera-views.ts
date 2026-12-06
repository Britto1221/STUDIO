import * as THREE from "three";
import type { Geometry } from "@/lib/vision/schemas";
import { insidePoint } from "./lighting";
import { convertGeometry } from "./units";
import { pointInPolygon, polygonArea } from "./validate";
import { roomBoundary } from "./room-boundary";

/** Where the interior view stands: a point in the scene (x, z, metres) and the direction it faces (yaw, radians). */
export type InteriorStation = { at: [number, number]; yaw: number; base: number };

/**
 * A place to stand inside the building: the largest room on the lowest storey, near one end of its long side,
 * facing along it, so the view looks across the room rather than into the wall in front of the building's centre.
 */
export function interiorStation(input: Geometry): InteriorStation | null {
  const geometry = convertGeometry(input, "m");
  const floors = (geometry.slabs ?? []).filter((slab) => !slab.role);
  const lowest = Math.min(...floors.map((slab) => slab.base));
  const namedRoomSlabs = new Set(geometry.rooms?.map((room) => room.slabId));
  const namedOutlines = (geometry.rooms ?? []).flatMap((room) => {
    const slab = floors.find(({ id, base }) => id === room.slabId && base === lowest);
    return room.outline && slab && roomBoundary(geometry, room.levelId, room.outline) ? [{ ...slab, outline: room.outline, holes: undefined }] : [];
  });
  const room = (namedOutlines.length ? namedOutlines : floors.filter((slab) => slab.base === lowest))
    .sort((a, b) => Number(namedRoomSlabs.has(b.id)) - Number(namedRoomSlabs.has(a.id)) ||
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
  return { at: [at[0], -at[1]], yaw, base: room.base };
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
} as const;

export type ReferenceView = keyof typeof referenceViews;
export type Orientation = { azimuth: number; elevation: number };
export type SectionPlane = { axis: "x" | "y" | "z"; position: number; flipped: boolean };
const perspectiveFov = 42;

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

/**
 * A camera inside the building at eye height. It stands at the station when there is one (inside a room), else at the
 * building's centre; the azimuth turns it from the station's own direction. Its target is the look point.
 */
function interiorCamera(bounds: THREE.Box3, azimuth: number, eyeHeight: number, halfFrame: number, station?: InteriorStation | null) {
  const centre = bounds.getCenter(new THREE.Vector3());
  const [x, z] = station?.at ?? [centre.x, centre.z];
  const eye = (station?.base ?? bounds.min.y) + eyeHeight;
  const yaw = (station?.yaw ?? 0) + THREE.MathUtils.degToRad(azimuth);
  const camera = new THREE.PerspectiveCamera(perspectiveFov, 1, 0.05, halfFrame * 50);
  camera.position.set(x, eye, z);
  const look = new THREE.Vector3(x + Math.sin(yaw) * halfFrame, eye, z + Math.cos(yaw) * halfFrame);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  return { camera, target: look, halfFrame, extent: undefined };
}

export function createReferenceCamera(bounds: THREE.Box3, view: ReferenceView, orientation: Orientation, eyeHeight: number | null = null, station?: InteriorStation | null) {
  const target = bounds.getCenter(new THREE.Vector3());
  const halfFrame = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, 0.25) * 1.12;
  if (view === "interior") return interiorCamera(bounds, orientation.azimuth, eyeHeight ?? 1.6, halfFrame, station);
  const distance = halfFrame / Math.sin(THREE.MathUtils.degToRad(perspectiveFov / 2));
  const perspective = referenceViews[view].projection === "perspective";
  const camera = perspective
    ? new THREE.PerspectiveCamera(perspectiveFov, 1, halfFrame / 1000, halfFrame * 50)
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
    extent = { x: Math.max(x, 0.25) * 1.08, y: Math.max(y, 0.25) * 1.08 };
  }
  return { camera, target, halfFrame, extent };
}

export function sizeReferenceCamera(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, aspect: number, halfFrame: number, extent?: { x: number; y: number }) {
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.aspect = aspect;
    const slope = Math.tan(THREE.MathUtils.degToRad(perspectiveFov / 2));
    const halfAngle = Math.atan(slope / Math.min(1, aspect));
    camera.fov = THREE.MathUtils.radToDeg(2 * halfAngle);
  } else {
    const vertical = extent ? Math.max(extent.y, extent.x / aspect) : halfFrame / Math.min(1, aspect);
    camera.top = vertical;
    camera.bottom = -vertical;
    camera.left = -vertical * aspect;
    camera.right = vertical * aspect;
  }
  camera.updateProjectionMatrix();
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
