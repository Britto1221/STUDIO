import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createReferenceCamera, defaultOrientation, interiorStation, referenceViews, sceneViewOptions, sizeReferenceCamera, type ReferenceView } from "@/lib/geometry/camera-views";
import { roomFromDimensions } from "@/lib/geometry/room";
import { roomBoundary } from "@/lib/geometry/room-boundary";

// Every view is cut from the same building bounds, so they describe one model from different positions.
// Scene axes: x across, y up, z toward the viewer (plan y is -z).

const bounds = new THREE.Box3(new THREE.Vector3(0, 0, -4), new THREE.Vector3(6, 3, 0));
const centre = bounds.getCenter(new THREE.Vector3());
const section = { axis: "z" as const, position: 50, flipped: false };
const REQUIRED: ReferenceView[] = ["top", "bottom", "front", "rear", "left", "right", "isometric", "axonometric", "aerial", "human-eye", "interior", "section"];

const cameraFor = (view: ReferenceView) => createReferenceCamera(bounds, view, defaultOrientation(view, section));

describe("the required architectural views", () => {
  it("are all defined", () => {
    for (const view of REQUIRED) expect(referenceViews[view], view).toBeDefined();
  });

  it("each produces a camera with a finite position", () => {
    for (const view of REQUIRED) {
      const { camera, target } = cameraFor(view);
      expect(Number.isFinite(camera.position.length()), view).toBe(true);
      expect(Number.isFinite(target.length()), view).toBe(true);
    }
  });
});

describe("camera consistency", () => {
  it("fits a wide and a tall model with room to spare on the first sizing and preserves orbit on resize", () => {
    for (const [box, aspect] of [
      [new THREE.Box3(new THREE.Vector3(-20, 0, -8), new THREE.Vector3(20, 6, 8)), 16 / 9],
      [new THREE.Box3(new THREE.Vector3(-3, 0, -4), new THREE.Vector3(3, 48, 4)), 0.7],
    ] as const) {
      const { camera, target, halfFrame } = createReferenceCamera(box, "perspective", { azimuth: 40, elevation: 27 });
      sizeReferenceCamera(camera, aspect, halfFrame);
      let outermost = 0;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const corner = new THREE.Vector3(x, y, z).project(camera);
        outermost = Math.max(outermost, Math.abs(corner.x), Math.abs(corner.y));
        expect(Math.abs(corner.z)).toBeLessThan(1);
      }
      expect(outermost).toBeCloseTo(0.88, 6);
      camera.position.lerp(target, 0.1);
      const changed = camera.position.clone();
      sizeReferenceCamera(camera, 1.2, halfFrame);
      expect(camera.position.equals(changed)).toBe(true);
    }
  });

  it("uses authored orthographic angles only for the preferred presentation view", () => {
    const cameraComposition = { azimuthDeg: 52, elevationDeg: 31, eyeHeightMetres: 2 };
    const settings = { preferredView: "orthographic", cameraComposition };
    expect(sceneViewOptions(settings, "orthographic", section)).toEqual({ orientation: { azimuth: 52, elevation: 31 }, eyeHeight: null, fov: undefined });
    expect(sceneViewOptions({ ...settings, preferredView: "front" }, "front", section).orientation).toEqual({ azimuth: 0, elevation: 0 });
  });
  it("retains a saved composition across resizes without altering technical projections", () => {
    const settings = { preferredView: "human-eye", cameraComposition: { azimuthDeg: 90, eyeHeightMetres: 1.8, verticalFovDeg: 32 } };
    const { orientation, eyeHeight, fov } = sceneViewOptions(settings, "human-eye", section);
    const { camera, target, halfFrame } = createReferenceCamera(bounds, "human-eye", orientation, eyeHeight, null, fov);
    expect(camera).toBeInstanceOf(THREE.PerspectiveCamera);
    if (!(camera instanceof THREE.PerspectiveCamera)) throw new Error("Expected a perspective camera.");
    expect(camera.position.y - bounds.min.y).toBeCloseTo(1.8);
    expect(camera.position.x).toBeGreaterThan(target.x);
    sizeReferenceCamera(camera, 0.6, halfFrame);
    expect(camera.fov).toBeGreaterThan(32);
    sizeReferenceCamera(camera, 1.5, halfFrame);
    expect(camera.fov).toBeCloseTo(32);
    expect(sceneViewOptions(settings, "front", section)).toEqual({ orientation: { azimuth: 0, elevation: 0 }, eyeHeight: null, fov: undefined });
  });
  it("views other than the interior look at the same building centre", () => {
    for (const view of REQUIRED.filter((name) => name !== "interior" && name !== "section" && name !== "human-eye")) {
      const { target } = cameraFor(view);
      expect(target.distanceTo(centre), view).toBeLessThan(1e-6);
    }
  });

  it("top looks down and bottom looks up", () => {
    expect(cameraFor("top").camera.position.y).toBeGreaterThan(centre.y);
    expect(cameraFor("bottom").camera.position.y).toBeLessThan(centre.y);
  });

  it("front, rear, left and right stand on their own sides", () => {
    expect(cameraFor("front").camera.position.z).toBeGreaterThan(centre.z);
    expect(cameraFor("rear").camera.position.z).toBeLessThan(centre.z);
    expect(cameraFor("left").camera.position.x).toBeLessThan(centre.x);
    expect(cameraFor("right").camera.position.x).toBeGreaterThan(centre.x);
  });

  it("isometric, axonometric and aerial are above and off-axis", () => {
    for (const view of ["isometric", "axonometric", "aerial"] as const) {
      const { camera } = cameraFor(view);
      expect(camera.position.y, view).toBeGreaterThan(centre.y);
      expect(Math.abs(camera.position.x - centre.x) + Math.abs(camera.position.z - centre.z), view).toBeGreaterThan(0.5);
    }
  });

  it("the axonometric view is a different projection angle from the isometric view", () => {
    expect(referenceViews.axonometric.elevation).not.toBe(referenceViews.isometric.elevation);
  });

  it("orthographic views carry a fitted extent, so the whole building is framed", () => {
    for (const view of REQUIRED.filter((name) => referenceViews[name].projection === "orthographic")) {
      const { extent } = cameraFor(view);
      expect(extent, view).toBeDefined();
      expect(extent!.x).toBeGreaterThan(0);
      expect(extent!.y).toBeGreaterThan(0);
    }
  });
});

describe("interior view", () => {
  it("uses a named occupied floor and keeps eye height above it when the scene extends below", () => {
    const model = roomFromDimensions({ length: 6, width: 4, height: 3, units: "m" });
    const outline: [number, number][] = [[0, 0], [6, 0], [6, 4], [0, 4]];
    const floor = { id: "reading-floor", spaceId: "reading", label: "Reading room", outline,
      base: 2, thickness: 0.2, provenance: "proposed" as const };
    model.slabs = [{ ...floor, id: "lower-roof", role: "roof", base: 0 }, floor];
    model.rooms = [{ id: "reading", label: "Reading room", levelId: "upper", slabId: floor.id, wallIds: [], provenance: "proposed" }];
    const station = interiorStation(model);
    expect(station?.base).toBe(2);
    const { camera } = createReferenceCamera(bounds, "interior", { azimuth: 0, elevation: 0 }, null, station);
    expect(camera.position.y).toBeCloseTo(3.6);
  });
  it("chooses an occupied named upper-floor room over an empty ground-floor plate", () => {
    const model = roomFromDimensions({ length: 6, width: 4, height: 3, units: "m" });
    const outline: [number, number][] = [[0, 0], [6, 0], [6, 4], [0, 4]];
    model.walls = model.walls.map((wall) => ({ ...wall, levelId: "ground", base: 0 }));
    model.slabs = [
      { id: "ground-floor", spaceId: "ground", label: "Ground floor", outline, base: 0, thickness: 0.2, levelId: "ground", provenance: "proposed" },
      { id: "upper-floor", spaceId: "reading", label: "Reading room", outline, base: 2, thickness: 0.2, levelId: "upper", provenance: "proposed" },
    ];
    model.walls.push(...model.walls.map((wall) => ({ ...wall, id: `upper-${wall.id}`, levelId: "upper", base: 2 })));
    model.rooms = [{ id: "reading", label: "Reading room", levelId: "upper", slabId: "upper-floor", outline, wallIds: [], provenance: "proposed" }];
    model.forms = [
      { id: "upper-seating", label: "Reading seats", kind: "component", role: "seating", base: 2.35, levelId: "upper", provenance: "proposed",
        center: [2, 2], rotation: 0, component: { type: "seating", width: 2.4, rows: 1, rowSpacing: 0.8,
          stepHeight: 0.05, seatSpacing: 0.6, seatWidth: 0.5, seatDepth: 0.5, seatHeight: 0.45, thickness: 0.1, aisleWidth: 0.8 } },
    ];
    expect(roomBoundary(model, "upper", outline)).not.toBeNull();
    const station = interiorStation(model);
    expect(station?.base).toBe(2);
    expect(station?.pitch).toBeDefined();
    const seatYaw = Math.atan2(2 - station!.at[0], -2 - station!.at[1]);
    const yawError = Math.atan2(Math.sin(station!.yaw - seatYaw), Math.cos(station!.yaw - seatYaw));
    expect(Math.abs(yawError)).toBeLessThan(Math.PI / 3);
  });
  it("turns an empty interior view toward a clear full-height doorway", () => {
    const model = roomFromDimensions({ length: 6, width: 4, height: 3, units: "m",
      doors: [{ wall: "n", width: 2, height: 2.2, offset: 4.4 }] });
    const outline: [number, number][] = [[0, 0], [6, 0], [6, 4], [0, 4]];
    model.walls = model.walls.map((wall) => ({ ...wall, levelId: "ground", base: 0 }));
    model.slabs = [{ id: "ground-floor", spaceId: "ground", label: "Ground floor", outline, base: 0, thickness: 0.2, levelId: "ground", provenance: "proposed" }];
    model.rooms = [{ id: "ground-room", label: "Gallery", levelId: "ground", slabId: "ground-floor", outline, wallIds: [], provenance: "proposed" }];
    const station = interiorStation(model);
    expect(station).not.toBeNull();
    expect(Math.cos(station!.yaw)).toBeLessThan(-0.85);
  });
  it("uses a modeled landscape floor inside a slab opening for an unpartitioned interior", () => {
    const model = roomFromDimensions({ length: 20, width: 20, height: 6, units: "m" });
    const outline: [number, number][] = [[0, 0], [20, 0], [20, 20], [0, 20]];
    const opening: [number, number][] = [[6, 6], [14, 6], [14, 14], [6, 14]];
    model.rooms = [];
    model.slabs = [{ id: "stadium-ring", spaceId: "stadium", label: "Stadium deck", outline,
      holes: [opening], base: 0, thickness: 0.4, provenance: "proposed" }];
    model.forms = [{ id: "playing-field", label: "Playing field", kind: "extrude", role: "landscape", base: 0.02,
      provenance: "proposed", outline: [[7, 7], [13, 7], [13, 13], [7, 13]], height: 0.2 }];
    expect(interiorStation(model)?.base).toBeCloseTo(0.22);
  });
  it("places the camera inside the building at eye height", () => {
    const { camera } = cameraFor("interior");
    expect(camera).toBeInstanceOf(THREE.PerspectiveCamera);
    expect(camera.position.x).toBeGreaterThanOrEqual(bounds.min.x);
    expect(camera.position.x).toBeLessThanOrEqual(bounds.max.x);
    expect(camera.position.z).toBeGreaterThanOrEqual(bounds.min.z);
    expect(camera.position.z).toBeLessThanOrEqual(bounds.max.z);
    expect(camera.position.y).toBeCloseTo(bounds.min.y + 1.6, 6);
  });

  it("looks horizontally, not up or down", () => {
    const { camera, target } = cameraFor("interior");
    expect(target.y).toBeCloseTo(camera.position.y, 6);
  });
});
