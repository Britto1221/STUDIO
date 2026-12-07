import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { createReferenceCamera, defaultOrientation, interiorStation, sizeReferenceCamera, type ReferenceView } from "@/lib/geometry/camera-views";
import { buildLighting, renderQuality } from "@/lib/geometry/lighting";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";
import { pointInPolygon } from "@/lib/geometry/validate";
import { isFurnitureForm } from "@/lib/geometry/form-schema";
import { decodeHdrEnvironment, ENVIRONMENT_INTENSITY, ENVIRONMENTS, type EnvironmentName } from "@/lib/geometry/hdr-environment";
import { applyPresentation, MODEL_PRESENTATIONS, type ModelPresentation } from "@/lib/geometry/presentation";
import { compileConstruction } from "@/lib/vision/construction";
import { applyOperations, type ModelOperation } from "@/lib/model/operations";
import { exportModelGlb } from "@/features/vision/export/model";
import { drawingSetPdf } from "@/features/vision/sheets/drawing-set";
import { modelEvolutionSeriesSvg, modelSketchSvg } from "@/features/vision/sheets/vector-sketch";
import type { Geometry } from "@/lib/vision/schemas";
import { benchmarks as historical } from "../fixtures/architecture/benchmarks";
import { completionBenchmarks } from "../fixtures/architecture/completion";
import { compositionBenchmarks } from "../fixtures/architecture/composition";
import { compositionExploration } from "../fixtures/architecture/composition-exploration";
import { exteriorFinalGate } from "../fixtures/architecture/exterior-final-gate";
import { stressBenchmarks } from "../fixtures/architecture/stress";
import { heldOutGeneralisationCases } from "../fixtures/architecture/generalisation";
import { furnishedResidence, furnishedLibrary } from "../fixtures/architecture/furnished";
import { courthouseStudy, developedStudy } from "../fixtures/architecture/developed-studies";
import { inspectModel } from "@/lib/architecture/inspect";
import { aatFor, CONCEPTS } from "@/lib/architecture/knowledge";
import { EXTERIOR_ACCEPTANCE_STUDIES, exteriorAcceptancePlan } from "../fixtures/architecture/exterior-acceptance";

const sourceBenchmarks = [
  ...historical,
  ...completionBenchmarks,
  ...compositionBenchmarks,
  ...compositionExploration,
  ...exteriorFinalGate,
  furnishedResidence, furnishedLibrary, courthouseStudy,
  ...stressBenchmarks.map((b) => ({ id: b.id, name: b.label, sources: 0, plan: b.plan })),
  ...heldOutGeneralisationCases.map((b) => ({ id: b.id, name: b.label, sources: 0, plan: b.plan })),
];
const exteriorAcceptanceBenchmarks = EXTERIOR_ACCEPTANCE_STUDIES.map(({ id, name, sourceId }) => {
  const source = sourceBenchmarks.find((item) => item.id === sourceId);
  if (!source) throw new Error(`Exterior acceptance study ${id} has no offline source benchmark ${sourceId}.`);
  return { id, name, sources: source.sources, plan: exteriorAcceptancePlan(id, source.plan) };
});
const benchmarks = [...sourceBenchmarks, ...exteriorAcceptanceBenchmarks];

// Offline render harness: the product's own scene, lighting and camera code on benchmark models, so geometry
// can be inspected without the app, an account or any network. Not shipped.

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const environments = new Map<EnvironmentName, THREE.Texture>();
/** The bundled HDRIs, prefiltered once. Without them (files missing) the neutral room is used. */
async function loadEnvironments() {
  if (environments.size) return;
  for (const [name, { url }] of Object.entries(ENVIRONMENTS) as [EnvironmentName, { url: string }][]) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const equirect = decodeHdrEnvironment(await response.arrayBuffer(), 4096);
      environments.set(name, pmrem.fromEquirectangular(equirect).texture);
      equirect.dispose();
    } catch (error) { console.error("environment", name, error); }
  }
}

/** The viewer's material library, so sheets show the same surfaces as the 3D studio. */
const LIBRARY = "/materials";

async function stage(model: Geometry, presentation: ModelPresentation, detail: 1 | 2 | 3 | 4 = 4, mobile = false) {
  await loadEnvironments();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#dfe6ea");
  // Clay is lit in the architectural studio, materials outdoors: the same choice the 3D studio makes.
  scene.environment = (presentation === "realistic" ? environments.get("outdoor") : environments.get("studio")) ?? room;
  // The 3D studio's own exposure and environment strength, so a sheet shows what the student sees.
  scene.environmentIntensity = ENVIRONMENT_INTENSITY[presentation];
  renderer.toneMappingExposure = MODEL_PRESENTATIONS[presentation].exposure;
  const quality = renderQuality(mobile
    ? { width: 390, devicePixelRatio: 3, coarsePointer: true, cores: 6, memoryGb: 4 }
    : { width: 1440, devicePixelRatio: 1, coarsePointer: false, cores: 8, memoryGb: 8 });
  const { object, roof, ceiling, ready, materials, textures, releaseAssets } = buildReferenceScene(model, {
    textures: quality.textures, relief: quality.relief, detail, library: presentation === "realistic" ? LIBRARY : undefined,
  });
  await ready();
  if (presentation !== "realistic") scene.background = new THREE.Color(MODEL_PRESENTATIONS[presentation].background);
  else if (environments.get("outdoor")) { scene.background = environments.get("outdoor")!; scene.backgroundIntensity = 0.8; }
  if (presentation !== "realistic") applyPresentation(object, presentation);
  scene.add(object);
  const bounds = new THREE.Box3().setFromObject(object);
  const lighting = buildLighting(model, bounds, mobile ? quality : { ...quality, shadowMapSize: 4096 });
  scene.add(lighting.group);
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z, size.y);
  if (presentation === "realistic") scene.fog = new THREE.Fog("#d4dde4", span * 3.0, span * 10.5);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(span * 14, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#cfc9bd", roughness: 0.96 }));
  ground.position.y = bounds.min.y - 0.01;
  ground.receiveShadow = true;
  scene.add(ground);
  return { scene, bounds, roof, ceiling, object, dispose() {
    releaseAssets();
    const geometries = new Set<THREE.BufferGeometry>();
    const usedMaterials = new Set(materials);
    scene.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        geometries.add(node.geometry);
        (Array.isArray(node.material) ? node.material : [node.material]).forEach((material) => usedMaterials.add(material));
      }
      if (node instanceof THREE.InstancedMesh) node.dispose();
      if (node instanceof THREE.DirectionalLight) node.shadow.dispose();
    });
    geometries.forEach((geometry) => geometry.dispose());
    usedMaterials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
  } };
}

function shootScene(scene: THREE.Scene, camera: THREE.Camera, presentation: ModelPresentation, width: number, height: number) {
  const prevBg = scene.background;
  // Orthographic cameras cannot sample spherical HDR equirectangular backgrounds cleanly; use neutral daylight sky instead.
  if (camera instanceof THREE.OrthographicCamera && presentation === "realistic") {
    scene.background = new THREE.Color("#dbe3e8");
  }
  const canvas = shoot(scene, camera, width, height);
  scene.background = prevBg;
  return canvas;
}

async function view(model: Geometry, name: ReferenceView, width: number, height: number, presentation: ModelPresentation) {
  const { scene, bounds } = await stage(model, presentation);
  const section = { axis: "x" as const, position: 50, flipped: false };
  const { camera, halfFrame, extent } = createReferenceCamera(bounds, name, defaultOrientation(name, section), null,
    name === "interior" ? interiorStation(model) : null);
  sizeReferenceCamera(camera, width / height, halfFrame, extent);
  if (camera instanceof THREE.OrthographicCamera && presentation === "realistic") {
    scene.background = new THREE.Color("#dbe3e8");
  }
  renderer.setSize(width, height, false);
  renderer.render(scene, camera);
  return renderer.domElement;
}

const LABELS: Partial<Record<ReferenceView, string>> = {
  perspective: "Perspective", aerial: "Aerial", front: "Front", rear: "Rear", left: "Left", right: "Right", top: "Top",
  "human-eye": "Eye level", axonometric: "Axonometric",
};

/** One contact sheet per benchmark: a grid of views with labels. */
async function sheet(id: string, views: ReferenceView[], cell: [number, number], presentation: ModelPresentation = "realistic") {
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
  for (const [index, name] of views.entries()) {
    const x = (index % columns) * cell[0], y = 44 + Math.floor(index / columns) * cell[1];
    context.drawImage(await view(result.geometry!, name, cell[0], cell[1], presentation), x, y);
    context.fillStyle = "rgba(20,18,16,0.72)";
    context.fillRect(x + 8, y + 8, 120, 24);
    context.fillStyle = "#fff";
    context.font = "500 14px system-ui, sans-serif";
    context.fillText(LABELS[name] ?? name, x + 14, y + 25);
  }
  let triangles = 0;
  buildReferenceScene(result.geometry, { textures: false }).object.traverse((node) => {
    if (node instanceof THREE.Mesh) triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position").count) / 3;
  });
  return { image: canvas.toDataURL("image/jpeg", 0.86), milliseconds: Math.round(performance.now() - started), triangles: Math.round(triangles),
    forms: result.geometry.forms?.length ?? 0, walls: result.geometry.walls.length, openings: result.geometry.openings.length };
}

Object.assign(window, { studioSheet: sheet, studioBenchmarks: benchmarks.map(({ id }) => id) });

// ------------------------------------------------------------------ close inspection sheets
/** A frame of the scene with ambient occlusion (GTAO), so recesses and joints read as they would in a model photograph. */
function shoot(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) {
  renderer.setSize(width, height, false);
  const composer = new EffectComposer(renderer);
  composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, width, height);
  ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1, thickness: 1, scale: 1.2, samples: 16 });
  composer.addPass(ao);
  const output = new OutputPass();
  composer.addPass(output);
  composer.render();
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  out.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
  ao.dispose();
  output.dispose();
  composer.dispose();
  return out;
}

/** The front wall: the ground-storey wall facing the drawing's front (plan -y). */
function frontWall(model: Geometry) {
  return model.walls.filter(({ base }) => (base ?? 0) < 0.05)
    .map((wall) => ({ wall, my: (wall.a[1] + wall.b[1]) / 2 })).sort((a, b) => a.my - b.my)[0]?.wall;
}

type Shot = { label: string; presentation: ModelPresentation; camera: (model: Geometry, bounds: THREE.Box3, aspect: number) => THREE.Camera };
const close = (along: number, side: number, frame: number, lift = 0.45, focusEntrance = false): Shot["camera"] => (model, bounds, aspect) => {
  const wall = frontWall(model)!;
  const [ax, ay] = wall.a, [bx, by] = wall.b;
  const left = ax <= bx ? [ax, ay] : [bx, by], right = ax <= bx ? [bx, by] : [ax, ay];
  const doors = focusEntrance ? model.openings.filter(({ wallId, kind }) => wallId === wall.id && kind !== "window") : [];
  const door = doors.toSorted((a, b) => b.width - a.width)[0];
  const t = door ? (door.offset + door.width / 2) / Math.hypot(bx - ax, by - ay) : along;
  const x = door ? ax + (bx - ax) * t : left[0] + (right[0] - left[0]) * t;
  const y = door ? ay + (by - ay) * t : left[1] + (right[1] - left[1]) * t;
  const height = Math.min(wall.height, 14);
  const target = new THREE.Vector3(x, height * lift, -y + wall.thickness / 2);
  const camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 4000);
  const width = Math.max(frame, height * 1.15);
  const distance = width / 2 / Math.tan(Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) * aspect));
  const direction = new THREE.Vector3(side, 0.08, 1).normalize();
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.position.y = Math.max(1.6, camera.position.y);
  camera.lookAt(target);
  void bounds;
  return camera;
};
/** A product reference camera; `zoom` below 1 walks a perspective camera towards its target so the building fills the frame. */
const reference = (name: ReferenceView, zoom = 1): Shot["camera"] => (model, bounds, aspect) => {
  const { camera, halfFrame, extent, target } = createReferenceCamera(bounds, name,
    defaultOrientation(name, { axis: "x", position: 50, flipped: false }), null, name === "interior" ? interiorStation(model) : null);
  sizeReferenceCamera(camera, aspect, halfFrame, extent);
  if (zoom !== 1 && camera instanceof THREE.PerspectiveCamera) {
    camera.position.sub(target).multiplyScalar(zoom).add(target);
    camera.position.y = Math.max(camera.position.y, 1.6);
    camera.lookAt(target);
  }
  return camera;
};
const DETAIL_SHOTS: Shot[] = [
  { label: "Clay perspective", presentation: "clay", camera: reference("perspective", 0.72) },
  { label: "Clay eye level", presentation: "clay", camera: reference("human-eye", 0.65) },
  { label: "Clay rear", presentation: "clay", camera: reference("rear") },
  { label: "Clay façade close-up", presentation: "clay", camera: close(0.22, 0.12, 9) },
  { label: "Material close-up", presentation: "realistic", camera: close(0.22, 0.12, 9) },
  { label: "Material corner", presentation: "realistic", camera: close(0.02, -0.9, 12, 0.4) },
];

const ELEVATION_SHOTS: Shot[] = [
  { label: "Front elevation", presentation: "clay", camera: reference("front") },
  { label: "Rear elevation", presentation: "clay", camera: reference("rear") },
  { label: "Aerial", presentation: "clay", camera: reference("aerial", 0.85) },
  { label: "Left elevation", presentation: "clay", camera: reference("left") },
  { label: "Right elevation", presentation: "clay", camera: reference("right") },
  { label: "Material perspective", presentation: "realistic", camera: reference("perspective", 0.72) },
];
const SHOT_SETS = { detail: DETAIL_SHOTS, elevations: ELEVATION_SHOTS };

function compiled(id: string, developed = false) {
  const benchmark = benchmarks.find((item) => item.id === id);
  if (!benchmark) throw new Error(`No benchmark ${id}`);
  const result = compileConstruction(developed ? developedStudy(id, benchmark.plan) : benchmark.plan, benchmark.sources);
  if (!result.geometry) throw new Error(result.issues.join("; "));
  const baseline = result.geometry;
  const operations = exteriorFinalGate.find((entry) => entry.id === id)?.operations;
  if (operations) {
    let model = baseline;
    const states = [{ model, title: "Baseline construction plan" }];
    for (const operation of operations) {
      const developed = applyOperations(model, [operation], { provenance: "proposed" });
      if (!developed.ok) throw new Error(developed.refusals.map(({ message }) => message).join("; "));
      model = developed.model;
      states.push({ model, title: developed.applied[0].summary });
    }
    return { benchmark, result: { ...result, geometry: model }, states, operations };
  }
  return { benchmark, result };
}

async function detailSheet(id: string, cell: [number, number], detail: 1 | 2 | 3 | 4 = 4, set: keyof typeof SHOT_SETS = "detail") {
  const { benchmark, result } = compiled(id);
  const canvas = document.createElement("canvas");
  canvas.width = cell[0] * 3;
  canvas.height = cell[1] * 2 + 44;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#f4f2ee";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#24211d";
  context.font = "600 22px system-ui, sans-serif";
  context.fillText(`${benchmark.id} · detail level ${detail} · ${set === "detail" ? "clay and close inspection" : "elevations, aerial and material"}`, 16, 30);
  for (const [index, shot] of SHOT_SETS[set].entries()) {
    const { scene, bounds } = await stage(result.geometry!, shot.presentation, detail);
    const camera = shot.camera(result.geometry!, bounds, cell[0] / cell[1]);
    const x = (index % 3) * cell[0], y = 44 + Math.floor(index / 3) * cell[1];
    context.drawImage(shoot(scene, camera, cell[0], cell[1]), x, y);
    context.fillStyle = "rgba(20,18,16,0.72)";
    context.fillRect(x + 8, y + 8, 190, 24);
    context.fillStyle = "#fff";
    context.font = "500 14px system-ui, sans-serif";
    context.fillText(shot.label, x + 14, y + 25);
  }
  return { image: canvas.toDataURL("image/jpeg", 0.88) };
}

/**
 * Point-and-edit evidence: one element is selected and changed through the same validated operations the change
 * assistant applies, with the selection enforced; then one façade choice is changed. Before and after are rendered
 * with the same cameras, and the operations' reported targets are printed so nothing else is claimed to move.
 */
async function editSheet(id: string, cell: [number, number]) {
  const { benchmark, result } = compiled(id);
  const before = result.geometry!;
  const forms = before.forms ?? [];
  const tall = (form: (typeof forms)[number]) => form.kind === "component" && "height" in form.component && typeof form.component.height === "number";
  const component = forms.find((form) => tall(form) && form.kind === "component" && form.component.type === "tower") ?? forms.find(tall);
  const steps: { label: string; ops: ModelOperation[]; selection?: string[] }[] = [];
  if (component && component.kind === "component" && "height" in component.component && typeof component.component.height === "number") {
    steps.push({ label: `Selected ${component.label}: height ${component.component.height} → ${(component.component.height * 1.3).toFixed(1)} m`, selection: [component.id],
      ops: [{ kind: "set_component", formId: component.id, field: "height", value: Number((component.component.height * 1.3).toFixed(2)) }] });
  } else {
    const form = forms.find((item) => item.kind !== "component");
    const top = before.levels?.at(-1);
    if (form?.kind === "sweep") steps.push({ label: `Selected ${form.label}: height ${form.height} → ${(form.height * 1.6).toFixed(1)} m`, selection: [form.id],
      ops: [{ kind: "set_form_parameter", formId: form.id, parameter: "height", value: Number((form.height * 1.6).toFixed(2)) }] });
    else if (form?.kind === "loft") {
      const profileIndex = form.profiles.length - 1;
      steps.push({ label: `Selected ${form.label}: crown raised 0.6 m`, selection: [form.id],
        ops: [{ kind: "set_form_parameter", formId: form.id, parameter: "profile_elevation", profileIndex, value: form.profiles[profileIndex].elevation + 0.6 }] });
    } else if (form) steps.push({ label: `Selected ${form.label}: base raised 0.6 m`, selection: [form.id],
      ops: [{ kind: "set_form_parameter", formId: form.id, parameter: "base", value: form.base + 0.6 }] });
    else if (top) steps.push({ label: `Selected storey ${top.name}: height ${top.height} → ${top.height + 2} m`, selection: [top.id],
      ops: [{ kind: "set_level_height", levelId: top.id, height: top.height + 2 }] });
  }
  const facadeEdit: Record<string, ModelOperation> = {
    "I-mughal-front": { kind: "set_facade", facadeField: "head", option: "multifoil" },
    "R-contemporary-tower": { kind: "set_facade", facadeField: "fins", value: 0.9 },
    "D-organic": { kind: "set_facade", facadeField: "fins", value: 0.6 },
  };
  const selectedWall = id === "S-composed-institute" ? frontWall(before)?.id : undefined;
  const facadeOp: ModelOperation = facadeEdit[id] ?? { kind: "set_facade", facadeField: "surround", option: "archivolt", wallId: selectedWall };
  if (facadeOp.kind === "set_facade") steps.push({
    label: `Façade: ${facadeOp.facadeField} → ${facadeOp.option ?? facadeOp.value ?? facadeOp.flag}`,
    ops: [facadeOp], ...(selectedWall ? { selection: [selectedWall] } : {}),
  });
  let model = before;
  const notes: string[] = [];
  const models = [before];
  for (const step of steps) {
    const applied = applyOperations(model, step.ops, { selection: step.selection });
    if (!applied.ok) { notes.push(`${step.label}: refused (${applied.refusals[0]?.message})`); models.push(model); continue; }
    model = applied.model;
    models.push(model);
    notes.push(`${step.label} — targets: ${applied.applied.flatMap(({ targets }) => targets).join(", ")}`);
  }
  const canvas = document.createElement("canvas");
  canvas.width = cell[0] * 3;
  canvas.height = cell[1] * 2 + 44 + 26 * notes.length;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#f4f2ee";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#24211d";
  context.font = "600 22px system-ui, sans-serif";
  context.fillText(`${benchmark.id} · point and edit: before, after the selected element, after the façade change`, 16, 30);
  context.font = "500 15px system-ui, sans-serif";
  notes.forEach((note, index) => context.fillText(note.slice(0, 190), 16, 56 + index * 26));
  const top = 44 + 26 * notes.length;
  const cameras: [string, Shot["camera"]][] = [["Perspective", reference("perspective", 0.72)], ["Façade close-up", close(0.22, 0.12, 9)]];
  let originalBounds: THREE.Box3 | undefined;
  for (const [row, [name, cameraFor]] of cameras.entries()) for (const [column, item] of models.slice(0, 3).entries()) {
    const { scene, bounds } = await stage(item, "clay", 4);
    originalBounds ??= bounds;
    const camera = cameraFor(before, originalBounds, cell[0] / cell[1]);
    const x = column * cell[0], y = top + row * cell[1];
    context.drawImage(shoot(scene, camera, cell[0], cell[1]), x, y);
    context.fillStyle = "rgba(20,18,16,0.72)";
    context.fillRect(x + 8, y + 8, 240, 24);
    context.fillStyle = "#fff";
    context.font = "500 14px system-ui, sans-serif";
    context.fillText(`${name} · ${["before", "after element", "after façade"][column]}`, x + 14, y + 25);
  }
  return { image: canvas.toDataURL("image/jpeg", 0.88), notes };
}

/** The product's own GLB export of a benchmark, with what it holds. */
async function glb(id: string) {
  const { result } = compiled(id);
  const blob = await exportModelGlb(result.geometry!, { materialLibrary: "/materials" });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const header = new DataView(bytes.buffer);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2
    || header.getUint32(8, true) !== bytes.length || header.getUint32(16, true) !== 0x4e4f534a) throw new Error("Invalid GLB header.");
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + header.getUint32(12, true)))) as {
    nodes: { name?: string; mesh?: number; extras?: { id?: string } }[];
    meshes: { primitives: { indices?: number; attributes: { POSITION: number; TEXCOORD_0?: number }; material?: number }[] }[];
    accessors: { count: number }[];
    images?: { bufferView?: number }[];
    materials?: { pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: { extensions?: Record<string, unknown> } };
      normalTexture?: unknown }[];
  };
  const exported = new Set(json.nodes.flatMap(({ name, extras }) => [name, extras?.id]));
  const missing = [...(result.geometry!.forms ?? []), ...(result.geometry!.slabs ?? [])].filter(({ id }) => !exported.has(id));
  if (missing.length) throw new Error(`GLB missing geometry for ${missing.map(({ id }) => id).join(", ")}.`);
  const materials = json.materials ?? [];
  const textured = new Set(materials.flatMap((material, i) => material.pbrMetallicRoughness?.baseColorTexture ? [i] : []));
  const scaledMaps = materials.filter((material) => material.pbrMetallicRoughness?.baseColorTexture?.extensions?.KHR_texture_transform).length;
  const embeddedImages = (json.images ?? []).filter(({ bufferView }) => bufferView !== undefined).length;
  if (!textured.size || !embeddedImages || !scaledMaps || !materials.some((material) => material.normalTexture))
    throw new Error("GLB is missing embedded material maps or their UV scale.");
  if (materials.some((material) => material.pbrMetallicRoughness?.baseColorFactor?.some((value) => value < 0 || value > 1 + 1e-7)))
    throw new Error("GLB contains a base color factor outside the glTF range.");
  for (const { primitives } of json.meshes) for (const primitive of primitives) {
    if (primitive.material !== undefined && textured.has(primitive.material) && primitive.attributes.TEXCOORD_0 === undefined)
      throw new Error("A textured GLB primitive has no texture coordinates.");
  }
  const triangles = json.nodes.reduce((sum, { mesh }) => mesh === undefined ? sum : sum
    + json.meshes[mesh].primitives.reduce((total, primitive) => total + json.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3, 0), 0);
  return { data: btoa(binary), bytes: bytes.length, meshes: json.meshes.length, triangles, embeddedImages, scaledMaps };
}

/**
 * Two-point architectural perspective: the camera looks level, so verticals stay vertical, and the frame is moved
 * with a lens shift (a view offset) until the building fills it with a margin. `azimuth` is measured from the front
 * (scene +z) towards the right; `height` is the eye height in metres.
 */
function architectural(bounds: THREE.Box3, aspect: number, azimuth: number, height: number, distance: number, margin = 1.1) {
  const centre = bounds.getCenter(new THREE.Vector3());
  const a = THREE.MathUtils.degToRad(azimuth);
  const camera = new THREE.PerspectiveCamera(50, aspect, 0.2, 6000);
  camera.position.set(centre.x + Math.sin(a) * distance, bounds.min.y + height, centre.z + Math.cos(a) * distance);
  camera.lookAt(centre.x, bounds.min.y + height, centre.z);
  camera.updateMatrixWorld(true);
  const inverse = camera.matrixWorldInverse;
  let sMin = Infinity, sMax = -Infinity, tMin = Infinity, tMax = -Infinity;
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(inverse);
    const depth = Math.max(-p.z, 0.5);
    sMin = Math.min(sMin, p.x / depth); sMax = Math.max(sMax, p.x / depth);
    tMin = Math.min(tMin, p.y / depth); tMax = Math.max(tMax, p.y / depth);
  }
  const w = 1000 * aspect, h = 1000;
  const s = Math.max((tMax - tMin) / h, (sMax - sMin) / w) * margin;
  const cx = (sMin + sMax) / 2, cy = (tMin + tMax) / 2;
  const T = Math.max(Math.abs(cy + (h * s) / 2), Math.abs(cy - (h * s) / 2));
  const S = Math.max(Math.abs(cx + (w * s) / 2), Math.abs(cx - (w * s) / 2));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(T));
  camera.aspect = S / T;
  camera.setViewOffset((2 * S) / s, (2 * T) / s, (cx - (w * s) / 2 + S) / s, (T - (cy + (h * s) / 2)) / s, w, h);
  camera.updateProjectionMatrix();
  return camera;
}

type Hero = "perspective" | "eye" | "detail" | "entrance" | "front" | "rear" | "left" | "right" | "aerial" | "interior" | "section" | "roof-off" | "plan" | "final";
/** One full-size presentation image with ambient occlusion: the student's render, not a contact-sheet cell. */
async function hero(id: string, kind: Hero, presentation: ModelPresentation, width = 2400, height = 1500, mobile = false, developed = false) {
  const start = performance.now();
  const { result } = compiled(id, developed);
  const model = result.geometry!;
  const { scene, bounds, roof, ceiling, object, dispose } = await stage(model, presentation, mobile ? 3 : 4, mobile);
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z);
  const centre = bounds.getCenter(new THREE.Vector3());
  if (kind === "roof-off") {
    roof.visible = false;
    ceiling.visible = false;
    scene.traverse((obj) => {
      if (obj.userData.role === "roof" || obj.userData.kind === "roof-infill") {
        obj.visible = false;
      }
    });
  }
  if (kind === "section" || kind === "plan") {
    if (developed) scene.background = new THREE.Color("#e7e9e7");
    renderer.localClippingEnabled = true;
    const floor = model.levels?.[0]?.base ?? 0;
    const plane = kind === "plan" ? new THREE.Plane(new THREE.Vector3(0, -1, 0), floor + 1.52)
      : new THREE.Plane(new THREE.Vector3(0, 0, -1), centre.z);
    renderer.clippingPlanes = [plane];
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) if (mat) { mat.clippingPlanes = [plane]; mat.clipShadows = true; mat.side = THREE.DoubleSide; }
      }
    });
    if (developed) {
      const cut = new THREE.Mesh(buildSectionFaces(object, plane, 0.001), new THREE.MeshBasicMaterial({ color: "#584f49", side: THREE.DoubleSide }));
      scene.add(cut);
    }
  }
  const camera = kind === "plan" ? reference("top")(model, bounds, width / height)
    : kind === "front" || kind === "rear" || kind === "left" || kind === "right" || kind === "aerial" || kind === "interior"
    ? reference(kind)(model, bounds, width / height)
    : kind === "roof-off" ? architectural(bounds, width / height, 38, Math.min(size.y * 1.15 + 14, 65), span * 1.05 + size.y * 0.5)
    : kind === "section" ? architectural(bounds, width / height, 18, Math.min(size.y * 0.42, 32), span * 1.1 + size.y * 0.5)
    : kind === "perspective" ? architectural(bounds, width / height, 38, Math.min(size.y * 0.45, 40), span * 1.15 + size.y * 0.6)
    : kind === "final" ? architectural(bounds, width / height, 31, Math.min(size.y * 0.32, 34), span * 1.1 + size.y * 0.58, 1.05)
    : kind === "eye" ? architectural(bounds, width / height, 24, 1.6, span * 0.95 + size.y * 0.35, 1.06)
      : kind === "entrance" ? close(0.5, 0.05, 16, 0.35)(model, bounds, width / height)
        : close(0.22, 0.25, 7, 0.42, developed)(model, bounds, width / height);
  let canvas: HTMLCanvasElement;
  if (mobile) {
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
    canvas = renderer.domElement;
  } else {
    canvas = shootScene(scene, camera, presentation, width, height);
  }
  renderer.localClippingEnabled = false;
  renderer.clippingPlanes = [];
  let triangles = 0;
  let licensedMeshes = 0;
  object.traverseVisible((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const vertices = node.geometry.index?.count ?? node.geometry.getAttribute("position").count;
    triangles += vertices / 3 * (node instanceof THREE.InstancedMesh ? node.count : 1);
    if (node.userData.asset) licensedMeshes += node instanceof THREE.InstancedMesh ? node.count : 1;
  });
  const image = canvas.toDataURL("image/jpeg", 0.9);
  dispose();
  return { image, milliseconds: Math.round(performance.now() - start), width, height, triangles, licensedMeshes, mobile };
}

async function drawings(id: string, perspectives: boolean, exteriorStudies = false) {
  const { benchmark, result } = compiled(id, exteriorStudies);
  const blob = await drawingSetPdf(result.geometry!, benchmark.name, "A3", "landscape", new AbortController().signal,
    { style: exteriorStudies ? "technical" : "furnished", perspectives, exteriorStudies });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function audit(id: string) {
  const { result } = compiled(id, true);
  const model = result.geometry!;
  const furniture = (model.forms ?? []).filter(isFurnitureForm);
  return { walls: model.walls.length, openings: model.openings.length, slabs: model.slabs?.length, stairs: model.stairs?.length,
    levels: model.levels?.map(({ name, base, height }) => ({ name, base, height })), forms: model.forms?.length,
    rooms: model.rooms?.map(({ label, levelId, outline }) => ({ label, levelId, furniture:
      furniture.filter((form) => form.levelId === levelId && outline && pointInPolygon(form.center, outline)).map(({ center, rotation, component }) => ({ center, rotation, component })) })),
    station: interiorStation(model), issues: result.issues };
}

Object.assign(window, { studioDetailSheet: detailSheet, studioEditSheet: editSheet, studioGlb: glb, studioHero: hero, studioDrawings: drawings,
  studioKnowledgeCoverage: () => CONCEPTS.map(({ id, term, category, geometry, synonyms, related, relations, sources, parameters, placement, check, limits }) => ({
    id, term, category, synonyms, related, relations, sources, parameters, geometry, placement, check, limits,
    path: geometry?.kind ?? "advisory", aat: aatFor(id)?.aat,
  })),
  studioEditableEvidence: (id: string) => {
    const { benchmark, result, states, operations } = compiled(id, true);
    return { model: result.geometry!, svg: modelSketchSvg(result.geometry!, benchmark.name, "human-eye"),
      ...(states ? { operations, evolution: modelEvolutionSeriesSvg(states.length <= 6 ? states :
        Array.from({ length: 6 }, (_, i) => states[Math.round(i * (states.length - 1) / 5)])) } : {}) };
  },
  studioExteriorInspection: (id: string) => inspectModel(compiled(id, true).result.geometry!),
  studioExteriorFrame: (id: string, kind: Hero, mobile = false) => hero(id, kind, "realistic", mobile ? 480 : 960, mobile ? 300 : 600, mobile, true),
  studioDevelopedAudit: audit, studioDevelopedFrame: (id: string, kind: Hero) =>
    hero(id, kind, "realistic", kind === "final" ? 1680 : 840, kind === "final" ? 1050 : 525, false, true) });
