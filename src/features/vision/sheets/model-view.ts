import * as THREE from "three";
import { createReferenceCamera, createSectionPlane, interiorStation, sceneViewOptions, sizeReferenceCamera, type ReferenceView, type SectionPlane } from "@/lib/geometry/camera-views";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";
import { METRES_PER } from "@/lib/geometry/units";
import { roomBoundary } from "@/lib/geometry/room-boundary";
import { polygonArea } from "@/lib/geometry/validate";
import { wallPath } from "@/lib/geometry/wall-path";
import type { Geometry } from "@/lib/vision/schemas";

async function floorDrawing(model: Geometry, levelId: string): Promise<Blob | undefined> {
  const rooms = model.rooms?.filter((room) => room.levelId === levelId && room.outline && roomBoundary(model, room.levelId, room.outline)) ?? [];
  if (!rooms.length) return undefined;
  const walls = model.walls.filter((wall) => wall.levelId === levelId);
  if (!walls.length) return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 960;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const terraces = model.slabs?.filter((slab) => slab.role === "site" && slab.levelId === levelId && slab.base > 0) ?? [];
  const points = [...walls.flatMap((wall) => wallPath(wall, model.units).points()), ...terraces.flatMap(({ outline }) => outline)];
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min(1100 / Math.max(maxX - minX, 1), 720 / Math.max(maxY - minY, 1));
  const at = ([x, y]: [number, number]): [number, number] => [640 + (x - (minX + maxX) / 2) * scale, 450 - (y - (minY + maxY) / 2) * scale];
  ctx.fillStyle = "#faf8f2";
  ctx.fillRect(0, 0, 1280, 960);
  const unitsToMetres = METRES_PER[model.units];
  const spaces = [...rooms.map((room) => ({ ...room, fill: "#eae5db" })), ...terraces.map((site) => ({ ...site, fill: "#dce6d8" }))];
  for (const { outline, label, fill } of spaces) {
    if (!outline) continue;
    ctx.beginPath();
    outline.forEach((point, i) => i ? ctx.lineTo(...at(point)) : ctx.moveTo(...at(point)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    const mid = outline.reduce<[number, number]>(([x, y], p) => [x + p[0] / outline.length, y + p[1] / outline.length], [0, 0]);
    const [x, y] = at(mid);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#282b29";
    ctx.textAlign = "center";
    ctx.font = "600 26px sans-serif";
    ctx.fillText(label, x, y);
    ctx.font = "22px sans-serif";
    ctx.fillText(`${(Math.abs(polygonArea(outline)) * unitsToMetres ** 2).toFixed(1)} m²`, x, y + 29);
    ctx.restore();
  }
  for (const wall of walls) {
    const path = wallPath(wall, model.units);
    const openings = model.openings.filter(({ wallId }) => wallId === wall.id).sort((a, b) => a.offset - b.offset);
    const stroke = (start: number, end: number, colour: string, width: number) => {
      if (end <= start) return;
      ctx.beginPath();
      const steps = path.arc ? 24 : 1;
      for (let step = 0; step <= steps; step++) {
        const coords = at(path.frame((start + (end - start) * step / steps) / path.length).point);
        if (step) ctx.lineTo(...coords); else ctx.moveTo(...coords);
      }
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    let start = 0;
    for (const opening of openings) {
      stroke(start, opening.offset, "#343733", Math.max(3, wall.thickness * scale));
      if (opening.kind === "window") stroke(opening.offset, opening.offset + opening.width, "#426a75", 3);
      start = opening.offset + opening.width;
    }
    stroke(start, path.length, "#343733", Math.max(3, wall.thickness * scale));
  }
  const groundId = model.levels?.toSorted((a, b) => a.base - b.base)[0]?.id;
  ctx.fillStyle = "#a59b85";
  for (const item of model.furniture) {
    if (levelId !== groundId) break;
    ctx.save();
    ctx.translate(...at([item.x, item.y]));
    ctx.rotate(-item.rotation * Math.PI / 180);
    ctx.fillRect(-item.w * scale / 2, -item.d * scale / 2, item.w * scale, item.d * scale);
    ctx.restore();
  }
  const barMetres = [10, 5, 2, 1, 0.5].find((length) => length / unitsToMetres * scale <= 340) ?? 0.25;
  const barWidth = barMetres / unitsToMetres * scale;
  ctx.fillStyle = "#282b29";
  ctx.fillRect(80, 871, barWidth, 5);
  ctx.font = "24px sans-serif";
  ctx.fillText(`${barMetres} m`, 80, 912);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? undefined), "image/png"));
}

type ModelCapture = (view: ReferenceView, cut?: SectionPlane) => Promise<{ image: Blob; widthM?: number }>;

function frameSection(camera: THREE.PerspectiveCamera, target: THREE.Vector3, bounds: THREE.Box3, plane: THREE.Plane, axis: SectionPlane["axis"]) {
  const inverse = camera.quaternion.clone().invert();
  const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // Keep the viewpoint on the removed side, even when the retained part is very deep and narrow.
  let distance = (plane.distanceToPoint(target) + camera.near) / -plane.normal.dot(direction);
  const point = new THREE.Vector3();
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    point.set(x, y, z);
    if (plane.distanceToPoint(point) < 0) point[axis] = -plane.constant / plane.normal[axis];
    point.sub(target).applyQuaternion(inverse);
    const span = Math.max(Math.abs(point.y), Math.abs(point.x) / camera.aspect);
    distance = Math.max(distance, point.z + Math.max(camera.near * 2, 1.12 * span / slope));
  }
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.updateMatrixWorld();
}

/** Render bounded views from one revision without changing the editor camera. */
export async function withModelCapture<T>(
  geometry: Geometry,
  signal: AbortSignal | undefined,
  render: (capture: ModelCapture, bounds: THREE.Box3, hideRoof: () => void) => Promise<T>,
  technical = false,
): Promise<T> {
  signal?.throwIfAborted();
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  const geometries = new Set<THREE.BufferGeometry>();
  const cutMaterial = new THREE.MeshBasicMaterial({ color: 0x403933, side: THREE.DoubleSide });
  let built: ReturnType<typeof buildReferenceScene> | undefined;
  try {
    const model = buildReferenceScene(geometry, { textures: !technical, relief: !technical, library: "/materials", detail: technical ? 2 : 3 });
    built = model;
    renderer.setPixelRatio(1);
    renderer.setSize(1280, 960, false);
    renderer.setClearColor(0xf2efe9);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    scene.add(built.object, new THREE.HemisphereLight(0xffffff, 0x776b5d, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(15, 25, 20);
    scene.add(sun);
    const bounds = new THREE.Box3().setFromObject(built.object);
    if (bounds.isEmpty()) throw new Error("The model has no visible geometry to capture.");
    await built.ready();
    signal?.throwIfAborted();
    const capture: ModelCapture = async (view, requestedCut) => {
      signal?.throwIfAborted();
      const cut = requestedCut ?? { axis: "z", position: 50, flipped: false };
      const plane = requestedCut || view === "section" || view === "sectional-perspective" ? createSectionPlane(bounds, cut) : undefined;
      const frame = bounds.clone();
      if (plane && view === "sectional-perspective") {
        const coordinate = -plane.constant / plane.normal[cut.axis];
        if (plane.normal[cut.axis] > 0) frame.min[cut.axis] = coordinate;
        else frame.max[cut.axis] = coordinate;
      }
      const { orientation, eyeHeight, fov } = sceneViewOptions(geometry.sceneSettings, view, cut);
      const camera = createReferenceCamera(frame, view, orientation, eyeHeight, view === "interior" ? interiorStation(geometry) : null, fov);
      sizeReferenceCamera(camera.camera, 4 / 3, camera.halfFrame, camera.extent);
      let cutSurface: THREE.Mesh | undefined;
      if (plane) {
        if (view === "sectional-perspective" && camera.camera instanceof THREE.PerspectiveCamera) {
          frameSection(camera.camera, camera.target, bounds, plane, cut.axis);
        }
        const cap = buildSectionFaces(model.object, plane, bounds.getSize(new THREE.Vector3()).length() * 1e-6);
        cutSurface = new THREE.Mesh(cap, cutMaterial);
        scene.add(cutSurface);
        renderer.clippingPlanes = [plane];
      }
      try {
        renderer.render(scene, camera.camera);
        const image = await new Promise<Blob>((resolve, reject) => renderer.domElement.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The model view could not be captured.")), "image/png"));
        signal?.throwIfAborted();
        return { image, widthM: camera.camera instanceof THREE.OrthographicCamera ? camera.camera.right - camera.camera.left : undefined };
      } finally {
        renderer.clippingPlanes = [];
        if (cutSurface) {
          scene.remove(cutSurface);
          cutSurface.geometry.dispose();
        }
      }
    };
    return await render(capture, bounds, () => {
      model.roof.visible = false;
      model.ceiling.visible = false;
      for (const part of model.object.children) {
        if (part.userData.role === "roof" || part.userData.roofCover) part.visible = false;
      }
    });
  } finally {
    built?.releaseAssets();
    built?.object.traverse((node) => {
      if (node instanceof THREE.Mesh) geometries.add(node.geometry);
      if (node instanceof THREE.InstancedMesh) node.dispose();
    });
    geometries.forEach((item) => item.dispose());
    cutMaterial.dispose();
    built?.materials.forEach((item) => item.dispose());
    built?.textures.forEach((item) => item.dispose());
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export async function presentationModelViews(geometry: Geometry, signal?: AbortSignal) {
  return withModelCapture(geometry, signal, async (capture, _bounds, hideRoof) => {
    const exterior = (await capture("perspective")).image;
    const elevation = (await capture("front")).image;
    const interior = geometry.slabs?.some(({ role }) => !role) ? (await capture("interior")).image : undefined;
    const section = (await capture("section")).image;
    hideRoof();
    const [ground, upper] = geometry.levels?.toSorted((a, b) => a.base - b.base) ?? [];
    const plan = ground ? await floorDrawing(geometry, ground.id) : undefined;
    const upperDrawing = upper ? await floorDrawing(geometry, upper.id) : undefined;
    const overhead = plan ?? (await capture("top")).image;
    const cutaway = (await capture("axonometric")).image;
    return { exterior, elevation, overhead, section, cutaway, interior, hasGroundFloorPlan: Boolean(plan),
      upperPlan: upper && upperDrawing ? { image: upperDrawing, name: upper.name } : undefined };
  });
}
