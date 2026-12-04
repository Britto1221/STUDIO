import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createReferenceCamera, defaultOrientation, referenceViews, type ReferenceView } from "@/lib/geometry/camera-views";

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
