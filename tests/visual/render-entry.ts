import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createReferenceCamera, defaultOrientation, sizeReferenceCamera, type ReferenceView } from "@/lib/geometry/camera-views";
import { buildLighting, renderQuality } from "@/lib/geometry/lighting";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { applyPresentation, MODEL_PRESENTATIONS, type ModelPresentation } from "@/lib/geometry/presentation";
import { compileConstruction } from "@/lib/vision/construction";
import type { Geometry } from "@/lib/vision/schemas";
import { benchmarks as historical } from "../fixtures/architecture/benchmarks";
import { completionBenchmarks } from "../fixtures/architecture/completion";

const benchmarks = [...historical, ...completionBenchmarks];

// Offline render harness: the product's own scene, lighting and camera code on benchmark models, so geometry
// can be inspected without the app, an account or any network. Not shipped.

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

function stage(model: Geometry, presentation: ModelPresentation) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#dfe6ea");
  scene.environment = environment;
  // The 3D studio's own exposure and environment strength, so a sheet shows what the student sees.
  scene.environmentIntensity = 0.45;
  renderer.toneMappingExposure = MODEL_PRESENTATIONS[presentation].exposure;
  const { object } = buildReferenceScene(model, { textures: true });
  if (presentation !== "realistic") applyPresentation(object, presentation);
  scene.add(object);
  const bounds = new THREE.Box3().setFromObject(object);
  const quality = renderQuality({ width: 1440, devicePixelRatio: 1, coarsePointer: false, cores: 8, memoryGb: 8 });
  const lighting = buildLighting(model, bounds, { ...quality, shadowMapSize: 4096 });
  scene.add(lighting.group);
  const size = bounds.getSize(new THREE.Vector3());
  const ground = new THREE.Mesh(new THREE.CircleGeometry(Math.max(size.x, size.z) * 3, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#c9c4b8", roughness: 0.95 }));
  ground.position.y = bounds.min.y - 0.01;
  ground.receiveShadow = true;
  scene.add(ground);
  return { scene, bounds };
}

function view(model: Geometry, name: ReferenceView, width: number, height: number, presentation: ModelPresentation) {
  const { scene, bounds } = stage(model, presentation);
  const section = { axis: "x" as const, position: 50, flipped: false };
  const { camera, halfFrame, extent } = createReferenceCamera(bounds, name, defaultOrientation(name, section));
  sizeReferenceCamera(camera, width / height, halfFrame, extent);
  renderer.setSize(width, height, false);
  renderer.render(scene, camera);
  return renderer.domElement;
}

const LABELS: Partial<Record<ReferenceView, string>> = {
  perspective: "Perspective", aerial: "Aerial", front: "Front", rear: "Rear", left: "Left", right: "Right", top: "Top",
  "human-eye": "Eye level", axonometric: "Axonometric",
};

/** One contact sheet per benchmark: a grid of views with labels. */
function sheet(id: string, views: ReferenceView[], cell: [number, number], presentation: ModelPresentation = "realistic") {
  const benchmark = benchmarks.find((item) => item.id === id);
  if (!benchmark) throw new Error(`No benchmark ${id}`);
  const result = compileConstruction(benchmark.plan, benchmark.sources);
  if (!result.geometry) throw new Error(result.issues.join("; "));
  const columns = 3, rows = Math.ceil(views.length / columns);
  const canvas = document.createElement("canvas");
  canvas.width = cell[0] * columns;
  canvas.height = cell[1] * rows + 44;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#f4f2ee";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#24211d";
  context.font = "600 22px system-ui, sans-serif";
  context.fillText(`${benchmark.id} · ${benchmark.name}`, 16, 30);
  const started = performance.now();
  views.forEach((name, index) => {
    const x = (index % columns) * cell[0], y = 44 + Math.floor(index / columns) * cell[1];
    context.drawImage(view(result.geometry!, name, cell[0], cell[1], presentation), x, y);
    context.fillStyle = "rgba(20,18,16,0.72)";
    context.fillRect(x + 8, y + 8, 120, 24);
    context.fillStyle = "#fff";
    context.font = "500 14px system-ui, sans-serif";
    context.fillText(LABELS[name] ?? name, x + 14, y + 25);
  });
  let triangles = 0;
  buildReferenceScene(result.geometry, { textures: false }).object.traverse((node) => {
    if (node instanceof THREE.Mesh) triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count) / 3;
  });
  return { image: canvas.toDataURL("image/jpeg", 0.86), milliseconds: Math.round(performance.now() - started), triangles: Math.round(triangles),
    forms: result.geometry.forms?.length ?? 0, walls: result.geometry.walls.length, openings: result.geometry.openings.length };
}

Object.assign(window, { studioSheet: sheet, studioBenchmarks: benchmarks.map(({ id }) => id) });
