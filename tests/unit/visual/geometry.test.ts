import { describe, expect, it } from "vitest";
import { Box3, OrthographicCamera, PerspectiveCamera, Raycaster, Vector3 } from "three";
import { roomFromDimensions } from "@/lib/geometry/room";
import {
  createReferenceCamera, createSectionPlane, defaultOrientation, sizeReferenceCamera,
  type ReferenceView, type SectionPlane,
} from "@/lib/geometry/camera-views";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";
import { convertGeometry, convertLength } from "@/lib/geometry/units";
import { isSelfIntersecting, validateGeometry } from "@/lib/geometry/validate";
import { Geometry } from "@/lib/vision/schemas";

const room = () => roomFromDimensions({
  length: 5, width: 4, height: 2.7, units: "m",
  doors: [{ wall: "s", width: 0.9, height: 2.1 }],
  windows: [{ wall: "n", width: 1.5, height: 1.2, sill: 0.9 }],
});

describe("roomFromDimensions", () => {
  it("builds a valid, schema-conformant rectangular room", () => {
    const g = room();
    expect(Geometry.safeParse(g).success).toBe(true);
    expect(g.walls.map((w) => w.id)).toEqual(["s", "e", "n", "w"]);
    expect(g.walls[0]).toMatchObject({ a: [0, 0], b: [5, 0], thickness: 0.2, height: 2.7 });
    expect(g.openings[0]).toMatchObject({ id: "d1", kind: "door", wallId: "s", sill: 0 });
    expect(g.openings[0].offset).toBeCloseTo(2.05);
    expect(g.openings[1]).toMatchObject({ kind: "window", sill: 0.9 });
    expect(validateGeometry(g)).toEqual({ ok: true, errors: [], warnings: [] });
  });

  it("uses unit-appropriate defaults in millimetres", () => {
    const g = roomFromDimensions({ length: 3000, width: 3000, height: 2400, units: "mm", windows: [{ wall: "e", width: 1000, height: 1000 }] });
    expect(g.walls[0].thickness).toBeCloseTo(200);
    expect(g.openings[0].sill).toBeCloseTo(900);
    expect(validateGeometry(g).ok).toBe(true);
  });
});

describe("validateGeometry", () => {
  const paths = (r: ReturnType<typeof validateGeometry>["errors"]) => r.map((e) => e.path);

  it("rejects self-intersecting and zero-area floors", () => {
    expect(isSelfIntersecting([[0, 0], [1, 1], [1, 0], [0, 1]])).toBe(true);
    expect(isSelfIntersecting([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(false);
    const bow = { ...room(), floor: [[0, 0], [5, 4], [5, 0], [0, 4]] as [number, number][] };
    expect(validateGeometry(bow).errors.some((e) => e.message.includes("crosses"))).toBe(true);
    const flat = { ...room(), floor: [[0, 0], [1, 0], [2, 0]] as [number, number][] };
    expect(validateGeometry(flat).errors.some((e) => e.message.includes("no area"))).toBe(true);
  });

  it("flags zero-length walls, bad sizes and duplicate ids", () => {
    const g = room();
    g.walls[1] = { ...g.walls[1], b: g.walls[1].a, thickness: 0 };
    g.walls[2] = { ...g.walls[2], id: "s" };
    const r = validateGeometry(g);
    expect(r.ok).toBe(false);
    expect(paths(r.errors)).toEqual(expect.arrayContaining(["walls[1].b", "walls[1].thickness", "walls[2].id"]));
  });

  it("checks openings fit their wall", () => {
    const g = room();
    g.openings.push({ id: "x", wallId: "e", kind: "window", offset: 3.5, width: 1, height: 1, sill: 2 });
    g.openings.push({ id: "y", wallId: "zz", kind: "window", offset: 0, width: 1, height: 1, sill: 1 });
    g.openings[0] = { ...g.openings[0], sill: 0.1 };
    const r = validateGeometry(g);
    expect(paths(r.errors)).toEqual(expect.arrayContaining(["openings[2].width", "openings[2].height", "openings[3].wallId", "openings[0].sill"]));
  });

  it("detects overlapping openings on one wall", () => {
    const g = room();
    g.openings.push({ id: "d2", wallId: "s", kind: "door", offset: 2.5, width: 0.9, height: 2, sill: 0 });
    expect(validateGeometry(g).errors.some((e) => e.message.includes("overlaps"))).toBe(true);
  });

  it("warns (not errors) for furniture outside the floor and stray wall endpoints", () => {
    const g = room();
    g.furniture.push({ id: "f1", label: "Sofa", x: 4.9, y: 2, w: 2, d: 0.9, h: 0.8, rotation: 0, color: "#777777" });
    g.walls.push({ id: "x", a: [10, 10], b: [12, 10], thickness: 0.1, height: 2 });
    const r = validateGeometry(g);
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.path)).toEqual(["walls[4]", "furniture[0]"]);
  });
});

describe("units", () => {
  it("converts lengths and whole geometries", () => {
    expect(convertLength(1, "ft", "mm")).toBeCloseTo(304.8);
    const g = convertGeometry(room(), "mm");
    expect(g.walls[0].b).toEqual([5000, 0]);
    expect(g.openings[1].sill).toBeCloseTo(900);
    expect(validateGeometry(g).ok).toBe(true);
  });
});

describe("3D reference", () => {
  it("cuts a real doorway into the dimensioned wall and keeps nearby wall panels", () => {
    const { object } = buildReferenceScene(room());
    object.updateMatrixWorld(true);
    function nearestWall(x: number) {
      return new Raycaster(new Vector3(x, 0.5, 1), new Vector3(0, 0, -1)).intersectObject(object)[0]?.distance;
    }
    expect(nearestWall(2.5)).toBeCloseTo(4.9);
    expect(nearestWall(0.5)).toBeCloseTo(0.9);
  });
});

describe("architectural cameras", () => {
  const section: SectionPlane = { axis: "z", position: 50, flipped: false };

  function cameraFor(view: ReferenceView, cut = section) {
    const roomScene = buildReferenceScene(room());
    const bounds = new Box3().setFromObject(roomScene.object);
    return { bounds, ...createReferenceCamera(bounds, view, defaultOrientation(view, cut)) };
  }

  it.each([
    ["front", [0, 0, -1]], ["rear", [0, 0, 1]], ["left", [1, 0, 0]],
    ["right", [-1, 0, 0]], ["top", [0, -1, 0]],
  ] as const)("faces the %s orthographic view square to the model", (view, direction) => {
    const { camera } = cameraFor(view);
    expect(camera).toBeInstanceOf(OrthographicCamera);
    expect(camera.getWorldDirection(new Vector3()).distanceTo(new Vector3(...direction))).toBeCloseTo(0, 10);
    if (view === "top") expect(new Vector3(0, 0, -1).project(camera).y).toBeGreaterThan(new Vector3().project(camera).y);
  });

  it("keeps dimension scale uniform across orthographic views and building depth", () => {
    const { camera: front, halfFrame } = cameraFor("front");
    const { camera: right } = cameraFor("right");
    const { camera: top } = cameraFor("top");
    const measured = (camera: typeof front, a: Vector3, b: Vector3) => Math.abs(a.project(camera).x - b.project(camera).x);
    for (const camera of [front, right, top]) sizeReferenceCamera(camera, 16 / 9, halfFrame);

    const frontWidth = measured(front, new Vector3(0, 0, 0), new Vector3(5, 0, 0));
    expect(frontWidth).toBeCloseTo(measured(front, new Vector3(0, 0, -4), new Vector3(5, 0, -4)));
    expect(frontWidth).toBeCloseTo(measured(top, new Vector3(0, 0, 0), new Vector3(5, 0, 0)));
    expect(frontWidth / 5).toBeCloseTo(measured(right, new Vector3(5, 0, 0), new Vector3(5, 0, -4)) / 4);
  });

  it("uses equal isometric angles and a ground-relative perspective eye height", () => {
    const { camera: iso } = cameraFor("isometric");
    const isoDirection = iso.getWorldDirection(new Vector3());
    expect(iso).toBeInstanceOf(OrthographicCamera);
    expect(isoDirection.x).toBeCloseTo(isoDirection.y);
    expect(isoDirection.z).toBeCloseTo(isoDirection.y);
    const { camera: eye, bounds } = cameraFor("human-eye");
    const { camera: aerial } = cameraFor("aerial");
    expect(eye).toBeInstanceOf(PerspectiveCamera);
    expect(aerial).toBeInstanceOf(PerspectiveCamera);
    expect(eye.position.y - bounds.min.y).toBeCloseTo(1.6);
    expect(aerial.position.y).toBeGreaterThan(bounds.max.y);
    const oriented = createReferenceCamera(bounds, "aerial", { azimuth: -30, elevation: 40 });
    const direction = oriented.camera.position.clone().sub(oriented.target).normalize();
    expect(direction.y).toBeCloseTo(Math.sin(40 * Math.PI / 180));
    expect(Math.atan2(direction.x, direction.z)).toBeCloseTo(-Math.PI / 6);
  });

  it("fits the same geometry in wide and portrait footprints", () => {
    for (const view of ["top", "perspective", "human-eye", "aerial"] as const) {
      const { bounds, camera, halfFrame } = cameraFor(view);
      for (const aspect of [16 / 9, 9 / 16]) {
        sizeReferenceCamera(camera, aspect, halfFrame);
        for (const x of [bounds.min.x, bounds.max.x]) {
          for (const y of [bounds.min.y, bounds.max.y]) {
            for (const z of [bounds.min.z, bounds.max.z]) {
              const corner = new Vector3(x, y, z).project(camera);
              expect(Math.max(Math.abs(corner.x), Math.abs(corner.y), Math.abs(corner.z))).toBeLessThan(1);
            }
          }
        }
      }
    }
  });

  it.each(["x", "y", "z"] as const)("slides and reverses the %s section plane without moving the cut", (axis) => {
    const cut = { ...section, position: 25, axis };
    const { bounds, camera } = cameraFor("section", cut);
    const plane = createSectionPlane(bounds, cut);
    const reversed = createSectionPlane(bounds, { ...cut, flipped: true });
    const retained = axis === "x" ? bounds.max : bounds.min;
    const clipped = axis === "x" ? bounds.min : bounds.max;
    expect(plane.distanceToPoint(clipped)).toBeLessThan(0);
    expect(plane.distanceToPoint(retained)).toBeGreaterThan(0);
    expect(reversed.distanceToPoint(retained)).toBeCloseTo(-plane.distanceToPoint(retained));
    expect(-plane.distanceToPoint(clipped)).toBeCloseTo(0.25 * (bounds.max[axis] - bounds.min[axis]));
    expect(camera.getWorldDirection(new Vector3()).distanceTo(plane.normal)).toBeCloseTo(0, 10);
    const perspective = cameraFor("sectional-perspective", cut).camera;
    expect(perspective).toBeInstanceOf(PerspectiveCamera);
    expect(perspective.getWorldDirection(new Vector3()).dot(plane.normal)).toBeGreaterThan(0.8);
  });

  it("draws cut faces through solid walls while keeping the door and window voids open", () => {
    const { object } = buildReferenceScene(room());
    const bounds = new Box3().setFromObject(object);
    const plane = createSectionPlane(bounds, { ...section, axis: "x" });
    const offset = 1e-5;
    const faces = buildSectionFaces(object, plane, offset).getAttribute("position");
    expect(faces.count).toBe(18);

    let area = 0;
    for (let index = 0; index < faces.count; index += 3) {
      const [a, b, c] = [0, 1, 2].map((point) => new Vector3().fromBufferAttribute(faces, index + point));
      for (const point of [a, b, c]) expect(plane.distanceToPoint(point)).toBeCloseTo(offset, 6);
      area += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    expect(area).toBeCloseTo(0.2 * ((2.7 - 2.1) + (2.7 - 1.2)), 6);
    expect(new Box3().setFromObject(object)).toEqual(bounds);
  });
});
