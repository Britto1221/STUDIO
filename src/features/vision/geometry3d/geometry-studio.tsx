"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import * as THREE from "three";
import Image from "next/image";
import { Download, Save } from "lucide-react";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { Button } from "@/components/ui/button";
import {
  createReferenceCamera, createSectionPlane, interiorStation, isReferenceView, referenceViews, sceneViewOptions, sizeReferenceCamera, viewAspect, fitProjectedModel,
  type Orientation, type ReferenceView, type SectionPlane,
} from "@/lib/geometry/camera-views";
import { renderQuality, type QualityTier, type RenderQuality } from "@/lib/geometry/lighting";
import { buildReferenceScene, buildSectionFaces, SCENE_DETAILS, type SceneDetail } from "@/lib/geometry/reference-scene";
import { applyPresentation, MODEL_PRESENTATIONS, type ModelPresentation } from "@/lib/geometry/presentation";
import { detectSoftwareGpu, scheduleDeferredEnvironment, stageArchitectureScene } from "@/lib/geometry/stage-scene";
import type { StillRenderLighting, StillRenderProgress, StillRenderSamples, StillRenderSize } from "@/lib/geometry/still-render";
import { convertGeometry, METRES_PER } from "@/lib/geometry/units";
import { validateGeometry } from "@/lib/geometry/validate";
import { applyOperations } from "@/lib/model/operations";
import { Form as FormSchema, isRoofReplacement } from "@/lib/geometry/form-schema";
import {
  ARCH_SHAPES, BALCONY_GUARDS, COLUMN_ORDERS, DOME_PROFILES, FIXTURE_SHAPES, FURNITURE_SHAPES,
  LANDSCAPE_SHAPES, LOUVER_SHAPES, MOULDING_PROFILES, PLINTH_PLANS, SCREEN_PATTERNS, SKYLIGHT_SHAPES,
  SPIRE_SHAPES, STAIRCASE_SHAPES, TOWER_CAPS, TRUSS_SHAPES, VAULT_SHAPES,
} from "@/lib/geometry/component-schema";
import { Geometry as GeometrySchema, type Geometry } from "@/lib/vision/schemas";
import { downloadFile } from "../browser";
import { ReferencePreview, useVisionAsset } from "../reference-preview";
import type { VisionAsset } from "../session";

type Props = {
  geometry: Geometry;
  recommendedView?: ReferenceView;
  recommendationKey?: string;
  onChange(geometry: Geometry): void;
  onCapture(blob: Blob): void;
  savedRenders?: VisionAsset[];
  comparisons?: { asset: VisionAsset; source: number; view?: ReferenceView }[];
  selectedFormId?: string;
  onSelectElement?(id?: string, extend?: boolean, point?: [number, number, number]): void;
  onSaveRender?(blob: Blob): Promise<void>;
};
type ViewSettings = { context: string; view?: ReferenceView; orientation?: Orientation; sectionEnabled?: boolean; eyeHeight?: string };
type Viewport = Pick<ReturnType<typeof buildReferenceScene>, "object" | "ceiling" | "roof"> & {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  bounds: THREE.Box3;
  sectionSurface: THREE.Mesh;
  quality: RenderQuality;
  draw?: () => void;
};

/** The device's own quality, read once in the browser. A choice in the viewer overrides it. */
function deviceQuality(choice: QualityTier | "auto"): RenderQuality {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const detected = renderQuality({
    width: window.innerWidth, devicePixelRatio: window.devicePixelRatio || 1, cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory, coarsePointer: window.matchMedia("(pointer: coarse)").matches, saveData: nav.connection?.saveData,
    softwareGpu: detectSoftwareGpu(),
  });
  if (choice === "auto") return detected;
  const forced = { low: { cores: 2, memoryGb: 2 }, medium: { cores: 4, memoryGb: 4 }, high: { cores: 8, memoryGb: 8 } }[choice];
  return renderQuality({ width: 1440, devicePixelRatio: window.devicePixelRatio || 1, coarsePointer: false, ...forced });
}
const field = "rounded-md border border-line bg-raised px-2 py-1.5 text-sm";

function FormDimensions({ geometry, form, onChange }: {
  geometry: Geometry;
  form: NonNullable<Geometry["forms"]>[number];
  onChange(geometry: Geometry): void;
}) {
  const [message, setMessage] = useState("");
  if (form.kind === "component") return <ComponentDimensions geometry={geometry} form={form} onChange={onChange} />;
  const fields = form.kind === "sweep" ? [
    { key: "width", label: "Start width", value: form.width },
    { key: "height", label: "Start height", value: form.height },
    { key: "endWidth", label: "End width", value: form.endWidth ?? form.width },
    { key: "endHeight", label: "End height", value: form.endHeight ?? form.height },
  ] as const : form.kind === "revolve" ? [{ key: "angle", label: "Revolution (degrees)", value: form.angle }] as const
    : form.kind === "extrude" ? [
      { key: "height", label: "Height", value: form.height },
      ...(form.taper !== undefined ? [{ key: "taper" as const, label: "Taper", value: form.taper }] : []),
      ...(form.twist !== undefined ? [{ key: "twist" as const, label: "Twist (deg)", value: form.twist }] : []),
    ] as const
    : form.kind === "mesh" ? [{ key: "base", label: "Base elevation", value: form.base }] as const
    : form.profiles.map((profile, index) => ({
      key: "profile_elevation" as const, label: `Profile ${index + 1} height`, value: profile.elevation,
    }));
  return <form className="grid gap-2" onSubmit={(event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const operations = fields.flatMap(({ key, value }, index) => {
      const input = Number(values.get(String(index)));
      return input === value ? [] : [{
        kind: "set_form_parameter" as const, formId: form.id, parameter: key, value: input, acknowledge: true,
        ...(key === "profile_elevation" ? { profileIndex: index } : {}),
      }];
    });
    if (!operations.length) return;
    // Loft heights remain ordered during each individual parameter edit. Move upper profiles up first
    // and lower profiles down first so a valid final revision does not fail on an intermediate overlap.
    if (form.kind === "loft") operations.sort((a, b) => {
      const order = (item: (typeof operations)[number]) => {
        const index = item.profileIndex ?? 0;
        return item.value > form.profiles[index].elevation ? -index - 1 : index + 1;
      };
      return order(a) - order(b);
    });
    const edit = applyOperations(geometry, operations, { selection: [form.id] });
    if (!edit.ok) { setMessage(edit.refusals[0]?.message ?? "Check the form dimensions."); return; }
    setMessage("");
    onChange(edit.model);
  }}>
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {fields.map(({ label, key, value }, index) => <label key={index} className="grid min-w-0 gap-1 text-xs">
        {label}{key !== "angle" ? ` (${geometry.units})` : ""}
        <input name={String(index)} className={`${field} min-w-0 max-w-full sm:w-32`} type="number" step="any" required defaultValue={value} />
      </label>)}
    </div>
    <Button type="submit" size="sm" variant="secondary" className="justify-self-start">Update form dimensions</Button>
    {message ? <p className="text-xs text-danger" role="alert">{message}</p> : null}
  </form>;
}

const COMPONENT_LABELS: Record<string, string> = {
  radius: "Radius", topRadius: "Top radius", height: "Height", rise: "Rise", width: "Width", length: "Length", depth: "Depth",
  span: "Clear span", thickness: "Thickness", springing: "Springing height", pierWidth: "Pier width", stepHeight: "Step height",
  inset: "Step inset", size: "Size", cell: "Pattern cell", entablature: "Entablature", ring: "Ring radius",
  openingWidth: "Opening width", openingHeight: "Opening height", capHeight: "Cap height", finial: "Finial height",
  bays: "Bays", openings: "Openings", steps: "Steps", count: "Number", sides: "Sides", ribs: "Ribs", bands: "Bands",
  slopeDeg: "Slope (deg)", tiltDeg: "Blade tilt (deg)",
};
const COMPONENT_COUNTS = new Set(["bays", "openings", "steps", "count", "sides", "ribs", "bands"]);
const COMPONENT_OPTIONS: Record<string, readonly string[]> = {
  profile: [...DOME_PROFILES, ...MOULDING_PROFILES], arch: ARCH_SHAPES,
  shape: [...VAULT_SHAPES, ...SPIRE_SHAPES, ...TRUSS_SHAPES, ...LOUVER_SHAPES, ...BALCONY_GUARDS, ...SKYLIGHT_SHAPES, ...STAIRCASE_SHAPES, ...FURNITURE_SHAPES, ...FIXTURE_SHAPES, ...LANDSCAPE_SHAPES],
  plan: PLINTH_PLANS, cap: TOWER_CAPS, order: COLUMN_ORDERS, pattern: SCREEN_PATTERNS,
};

/** Direct editing of a parametric component: its numbers and its named choices, through the same atomic operations. */
function ComponentDimensions({ geometry, form, onChange }: {
  geometry: Geometry;
  form: Extract<NonNullable<Geometry["forms"]>[number], { kind: "component" }>;
  onChange(geometry: Geometry): void;
}) {
  const [message, setMessage] = useState("");
  const spec = form.component as Record<string, unknown>;
  const numbers = Object.entries(spec).filter(([key, value]) => typeof value === "number" && key in COMPONENT_LABELS) as [string, number][];
  const choices = Object.entries(spec).filter(([key, value]) => typeof value === "string" && key in COMPONENT_OPTIONS && key !== "type") as [string, string][];
  const options = (key: string) => COMPONENT_OPTIONS[key].filter((option) => {
    const probe = FormSchema.safeParse({ ...form, component: { ...spec, [key]: option } });
    return probe.success;
  });
  return <form className="grid gap-2" onSubmit={(event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const operations = [
      ...numbers.flatMap(([key, value]) => {
        const input = Number(values.get(key));
        return input === value ? [] : [{ kind: "set_component" as const, formId: form.id, field: key as never, value: input, acknowledge: true }];
      }),
      ...choices.flatMap(([key, value]) => {
        const input = String(values.get(key));
        return input === value ? [] : [{ kind: "set_component" as const, formId: form.id, field: key as never, option: input, acknowledge: true }];
      }),
    ];
    if (!operations.length) return;
    const edit = applyOperations(geometry, operations, { selection: [form.id] });
    if (!edit.ok) { setMessage(edit.refusals[0]?.message ?? "Check the component dimensions."); return; }
    setMessage("");
    onChange(edit.model);
  }}>
    <p className="text-xs text-ink-muted">{form.component.type[0].toUpperCase() + form.component.type.slice(1)} · {form.provenance}</p>
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {numbers.map(([key, value]) => <label key={key} className="grid min-w-0 gap-1 text-xs">
        {COMPONENT_LABELS[key]}{COMPONENT_COUNTS.has(key) ? "" : ` (${geometry.units})`}
        <input name={key} className={`${field} num min-w-0 max-w-full sm:w-32`} type="number" step={COMPONENT_COUNTS.has(key) ? 1 : "any"} required defaultValue={value} />
      </label>)}
      {choices.map(([key, value]) => <label key={key} className="grid min-w-0 gap-1 text-xs">
        {key[0].toUpperCase() + key.slice(1)}
        <select name={key} className={`${field} min-w-0 max-w-full sm:w-36`} defaultValue={value}>
          {options(key).map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>)}
    </div>
    <Button type="submit" size="sm" variant="secondary" className="justify-self-start">Update component</Button>
    {message ? <p className="text-xs text-danger" role="alert">{message}</p> : null}
  </form>;
}

/** Shows the parts of a model that start below a height (metres); the section surface is left alone. */
function showBelow(active: Viewport, cutoff: number, showCover: boolean, hasCeiling: boolean) {
  const box = new THREE.Box3();
  for (const child of active.object.children) {
    if (child === active.sectionSurface) continue;
    const roof = child === active.roof || child.userData.role === "roof" || child.userData.roofCover;
    const cover = roof ? showCover : child === active.ceiling ? showCover && hasCeiling : true;
    child.visible = cover && box.setFromObject(child).min.y < cutoff;
  }
}

/** Canonical fields this viewer does not draw yet, named so they are never dropped silently. */
function notDrawnFields(geometry: Geometry): string[] {
  const out: string[] = [];
  if (geometry.facades?.length) out.push(`${geometry.facades.length} façade description${geometry.facades.length > 1 ? "s" : ""}`);
  // Walls take their element colour here; any other element's material is named, not drawn.
  const drawnIds = new Set([...geometry.walls, ...(geometry.forms ?? []), ...(geometry.slabs ?? [])].map(({ id }) => id));
  const undrawnMaterials = geometry.elementMaterials?.filter((item) => !drawnIds.has(item.elementId)).length ?? 0;
  if (undrawnMaterials) out.push(`${undrawnMaterials} element material${undrawnMaterials > 1 ? "s" : ""}`);
  return out;
}

export function GeometryStudio({ geometry, recommendedView = "perspective", recommendationKey, onChange, onCapture,
  savedRenders = [], comparisons = [], selectedFormId, onSelectElement, onSaveRender }: Props) {
  const notDrawn = notDrawnFields(geometry);
  const [settings, setSettings] = useState<ViewSettings>();
  const [comparisonId, setComparisonId] = useState("");
  const tap = useRef<{ id: number; x: number; y: number } | null>(null);
  const selectedForm = geometry.forms?.find((form) => form.id === selectedFormId);
  const comparison = comparisons.find(({ asset }) => asset.id === comparisonId);
  const comparisonPreview = useVisionAsset(comparison?.asset);
  const comparedCount = comparison ? new Set(geometry.sourceLinks?.filter((link) => link.source === comparison.source)
    .map((link) => link.elementId)).size : 0;
  const [showCoverOverride, setShowCoverOverride] = useState<boolean>();
  const [cameraRevision, setCameraRevision] = useState(0);
  const [section, setSection] = useState<SectionPlane>({ axis: "z", position: 50, flipped: false });
  const [rendererMessage, setRendererMessage] = useState("");
  const [qualityChoice, setQualityChoice] = useState<QualityTier | "auto">("auto");
  const [sceneDetail, setSceneDetail] = useState<SceneDetail | "auto">("auto");
  const [presentation, setPresentation] = useState<ModelPresentation>("realistic");
  const [activeTier, setActiveTier] = useState<QualityTier | null>(null);
  const [captureMessage, setCaptureMessage] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [stillLighting, setStillLighting] = useState<StillRenderLighting>("model");
  const [stillEnvironment, setStillEnvironment] = useState<{ file?: File; revision: number }>({ revision: 0 });
  const [denoiseStill, setDenoiseStill] = useState(false);
  const [stillSamples, setStillSamples] = useState<StillRenderSamples>(32);
  const [stillSize, setStillSize] = useState<StillRenderSize>("auto");
  const [stillProgress, setStillProgress] = useState<{ key: string; value: StillRenderProgress }>();
  const [stillResult, setStillResult] = useState<{ key: string; blob: Blob; url: string; width: number; height: number; samples: number; denoised: boolean }>();
  const [stillError, setStillError] = useState<{ key: string; message: string }>();
  const [stillCancelled, setStillCancelled] = useState<string>();
  const [stillRunning, setStillRunning] = useState(false);
  const [stillSaving, setStillSaving] = useState(false);
  const [stillSaved, setStillSaved] = useState(false);
  const stillOptions = useRef<{ lighting: StillRenderLighting; samples: StillRenderSamples; size: StillRenderSize; hdri?: File; denoise?: boolean }>({
    lighting: stillLighting, samples: stillSamples, size: stillSize,
  });
  const stillRunKey = useRef("");
  const holder = useRef<HTMLDivElement>(null);
  const stillHolder = useRef<HTMLDivElement>(null);
  const viewport = useRef<Viewport | null>(null);
  const renderContext = useRef<{ scene: THREE.Scene; camera: THREE.PerspectiveCamera | THREE.OrthographicCamera } | null>(null);
  const stillAbort = useRef<AbortController | null>(null);
  const stillUrl = useRef<string | undefined>(undefined);
  const [stillRun, setStillRun] = useState(0);
  const capture = useRef<(callback: (blob: Blob | null) => void, highResolution?: boolean) => void>(null);
  const geometryEditor = useRef<HTMLTextAreaElement>(null);
  const validation = useMemo(() => validateGeometry(geometry), [geometry]);
  const document = useMemo(() => JSON.stringify(geometry, null, 2), [geometry]);
  const [cameraPose, setCameraPose] = useState("");
  const [frameRatio, setFrameRatio] = useState(16 / 9);
  const stillCache = useRef(new Map<string, Omit<NonNullable<typeof stillResult>, "url">>());
  const savedView = geometry.sceneSettings?.preferredView;
  const context = JSON.stringify([recommendedView, recommendationKey, savedView]);
  const preferences = settings?.context === context ? settings : undefined;
  const view = preferences?.view ?? (isReferenceView(savedView) ? savedView : recommendedView);
  const cutView = view === "section" || view === "sectional-perspective";
  const sectionEnabled = preferences?.sectionEnabled ?? cutView;
  const composition = sceneViewOptions(geometry.sceneSettings, view, section);
  const { azimuth, elevation } = preferences?.orientation ?? composition.orientation;
  const orbit = referenceViews[view].orbit || Boolean(preferences?.orientation);
  const roofModeled = geometry.roof.kind !== "none" || geometry.forms?.some(isRoofReplacement)
    || geometry.slabs?.some((slab) => slab.role === "roof");
  const showCover = showCoverOverride ?? (cutView || ["front", "rear", "left", "right", "aerial", "isometric"].includes(view)
    || Boolean(roofModeled && (view === "perspective" || view === "human-eye" ||
      (view === savedView && (view === "orthographic" || view === "axonometric")))));
  const perspective = referenceViews[view].projection === "perspective";
  const eyeHeight = preferences?.eyeHeight ?? "";
  const heightInMetres = Number(eyeHeight) * METRES_PER[geometry.units];
  const preferredHeight = perspective && Math.abs(elevation) < 90 && Number.isFinite(heightInMetres) && heightInMetres > 0
    ? heightInMetres : composition.eyeHeight;
  const preferredFov = composition.fov;
  const { axis, position, flipped } = section;
  const levels = [...(geometry.levels ?? [])].sort((a, b) => a.base - b.base);
  const [shownLevels, setShownLevels] = useState(levels.length);
  const upTo = Math.min(shownLevels, levels.length);
  const proportional = geometry.basis?.kind === "proportional";
  const stillKey = useMemo(() => JSON.stringify([document, qualityChoice, presentation, sceneDetail, view, azimuth, elevation,
    preferredHeight, preferredFov, cameraRevision, cameraPose, frameRatio, showCover, sectionEnabled, axis, position, flipped,
    upTo, stillLighting, stillSamples, stillSize, stillEnvironment.revision, denoiseStill]),
    [document, qualityChoice, presentation, sceneDetail, view, azimuth, elevation, preferredHeight, preferredFov, cameraRevision,
      cameraPose, frameRatio, showCover, sectionEnabled, axis, position, flipped, upTo, stillLighting, stillSamples, stillSize,
      stillEnvironment.revision, denoiseStill]);
  const currentStillProgress = stillProgress?.key === stillKey ? stillProgress.value : undefined;
  const currentStillResult = stillResult?.key === stillKey ? stillResult : undefined;
  const currentStillError = stillError?.key === stillKey ? stillError.message : "";
  const currentStillCancelled = stillCancelled === stillKey;

  function updateSettings(patch: Partial<Omit<ViewSettings, "context">>) {
    setSettings((current) => ({ ...(current?.context === context ? current : undefined), ...patch, context }));
  }

  useEffect(() => {
    const container = holder.current;
    if (!container || !validateGeometry(geometry).ok) return;
    const quality = deviceQuality(qualityChoice);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality.antialias, preserveDrawingBuffer: true });
    } catch {
      queueMicrotask(() => setRendererMessage("3D preview is unavailable on this device. The 2D references remain available."));
      return;
    }
    queueMicrotask(() => {
      setRendererMessage("");
      setActiveTier(quality.tier);
    });
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.shadowMap.enabled = quality.shadows;
    // PCFSoftShadowMap is removed in this three.js; PCF with the sun's shadow radius gives the soft edge.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.setAttribute("aria-label", geometry.basis?.kind === "proportional"
      ? "Proportional 3D model from the drawing, not to scale" : "Architectural 3D reference model");
    renderer.domElement.setAttribute("role", "img");
    // The canvas follows its container through CSS, so it never holds a narrow layout open.
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
    container.replaceChildren(renderer.domElement);

    const { object, ceiling, roof, wallTop, materials, textures, ready, releaseAssets } = buildReferenceScene(geometry, {
      textures: quality.textures && presentation === "realistic", relief: quality.relief,
      // The photographed Poly Haven library (CC0) where textures are on; the procedural maps stay as the fallback.
      library: quality.textures && presentation === "realistic" ? "/materials" : undefined,
      // Fine detail (voussoirs, dentils, brackets, joints) only where the device can hold it.
      detail: sceneDetail === "auto" ? (quality.tier === "high" ? 4 : quality.tier === "medium" ? 3 : 2) : sceneDetail,
    });
    const display = applyPresentation(object, presentation);
    const scene = new THREE.Scene();
    scene.add(object);
    const bounds = new THREE.Box3().setFromObject(object);
    const sectionSurface = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: "#564e45", side: THREE.DoubleSide }));
    sectionSurface.visible = false;
    object.add(sectionSurface);
    const target = bounds.getCenter(new THREE.Vector3());
    target.y = wallTop * 0.35;
    const stage = stageArchitectureScene({
      scene,
      renderer,
      geometry,
      bounds,
      quality,
      presentation,
      groundMode: "shadow-only",
    });
    const deferredEnv = scheduleDeferredEnvironment({
      environment: quality.tier !== "low" && (qualityChoice !== "auto" || !detectSoftwareGpu()),
      renderer,
      scene,
      presentation,
      ready,
      onUpdated: () => viewport.current?.draw?.(),
    });
    viewport.current = { renderer, scene, bounds, object, ceiling, roof, sectionSurface, quality };
    return () => {
      viewport.current = null;
      const released = new Set<THREE.BufferGeometry>();
      const surfaces = new Set<THREE.Material>([...materials, ...display.materials]);
      object.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        if (node instanceof THREE.InstancedMesh) node.dispose();
        released.add(node.geometry);
        for (const surface of Array.isArray(node.material) ? node.material : [node.material]) surfaces.add(surface);
      });
      released.forEach((mesh) => mesh.dispose());
      display.lines.forEach((line) => line.geometry.dispose());
      surfaces.forEach((surface) => surface.dispose());
      releaseAssets();
      textures.forEach((texture) => texture.dispose());
      stage.dispose();
      deferredEnv.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [geometry, qualityChoice, presentation, sceneDetail]);

  useEffect(() => {
    const active = viewport.current;
    const container = holder.current;
    if (!active || !container) return;
    const { renderer, scene, bounds, quality } = active;
    const { camera, target, halfFrame, extent } = createReferenceCamera(bounds, view, { azimuth, elevation }, preferredHeight,
      view === "interior" ? interiorStation(geometry) : null, preferredFov);
    const ratio = viewAspect(bounds, view, extent);
    container.style.aspectRatio = String(ratio);
    renderContext.current = { scene, camera };
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(target);
    controls.enableRotate = orbit;
    controls.minDistance = halfFrame * 0.05;
    controls.maxDistance = Math.max(halfFrame * 30, camera.position.distanceTo(target));
    controls.update();

    // Ambient occlusion where the device can hold it: a screen-space pass over the rendered frame.
    let composer: EffectComposer | null = null;
    if (quality.ambientOcclusion) {
      try {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        const ao = new GTAOPass(scene, camera, Math.max(container.clientWidth, 1), Math.max(container.clientHeight, 1));
        ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1, thickness: 1, scale: 1 });
        composer.addPass(ao);
        composer.addPass(new OutputPass());
      } catch {
        composer?.dispose();
        composer = null;
      }
    }
    const draw = () => (composer ? composer.render() : renderer.render(scene, camera));
    active.draw = draw;
    const recordCamera = () => {
      setCameraPose(JSON.stringify([camera.position.toArray(), camera.quaternion.toArray(), camera.zoom, camera.projectionMatrix.elements]));
      setFrameRatio(ratio);
    };
    let initialFrame = true;
    function resize() {
      if (!container) return;
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      sizeReferenceCamera(camera, width / height, halfFrame, extent);
      if (initialFrame && camera instanceof THREE.PerspectiveCamera && (view === "aerial" || view === "sectional-perspective"))
        fitProjectedModel(camera, active!.object);
      initialFrame = false;
      renderer.setSize(width, height, false);
      composer?.setPixelRatio(quality.pixelRatio);
      composer?.setSize(width, height);
      recordCamera();
      draw();
    }
    // Adaptive display: while the camera moves, fine detail and ambient occlusion are dropped so the model
    // follows the pointer; both return when it stops. The meshes stay in the scene and stay selectable.
    const fine: THREE.Object3D[] = [];
    active.object.traverse((node) => { if (node.userData.lod === 4 && node.visible) fine.push(node); });
    let moving = false;
    const start = () => { moving = true; fine.forEach((node) => { node.visible = false; }); };
    const end = () => { recordCamera(); moving = false; fine.forEach((node) => { node.visible = true; }); draw(); };
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    controls.addEventListener("change", () => (moving ? renderer.render(scene, camera) : draw()));
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    capture.current = (callback, highResolution) => {
      const ratio = Math.min(quality.pixelRatio * 2, 4096 / Math.max(container.clientWidth, container.clientHeight, 1));
      if (highResolution) {
        renderer.setPixelRatio(ratio);
        composer?.setPixelRatio(ratio);
      }
      draw();
      renderer.domElement.toBlob(callback, "image/png");
      if (highResolution) {
        renderer.setPixelRatio(quality.pixelRatio);
        composer?.setPixelRatio(quality.pixelRatio);
        draw();
      }
    };
    return () => {
      active.draw = undefined;
      renderContext.current = null;
      capture.current = null;
      observer.disconnect();
      fine.forEach((node) => { node.visible = true; });
      controls.dispose();
      for (const pass of composer?.passes ?? []) pass.dispose();
      composer?.dispose();
    };
  }, [geometry, qualityChoice, presentation, sceneDetail, view, azimuth, elevation, orbit, preferredHeight, preferredFov, cameraRevision]);

  const clearStillResult = useCallback(() => {
    if (stillUrl.current) URL.revokeObjectURL(stillUrl.current);
    stillUrl.current = undefined;
    setStillResult(undefined);
    setStillSaved(false);
  }, []);

  useEffect(() => {
    stillAbort.current?.abort();
  }, [stillKey]);

  useEffect(() => {
    if (!stillRun) return;
    const renderKey = stillRunKey.current;
    const active = viewport.current;
    const context = renderContext.current;
    const container = stillHolder.current;
    if (!active || !context || !container) return;

    const controller = new AbortController();
    stillAbort.current = controller;
    let effectLive = true;
    const canvas = window.document.createElement("canvas");
    container.replaceChildren(canvas);
    const nav = navigator as Navigator & { deviceMemory?: number };
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const options = stillOptions.current;
    void (async () => {
      try {
        const { renderStillOnDevice } = await import("./still-renderer");
        if (controller.signal.aborted) return;
        const result = await renderStillOnDevice({
          sourceScene: context.scene,
          sourceCamera: context.camera,
          canvas,
          width: container.clientWidth,
          height: container.clientHeight,
          samples: options.samples,
          size: options.size,
          lighting: options.lighting,
          modelExposure: viewport.current?.renderer.toneMappingExposure,
          hdri: options.hdri,
          denoise: options.denoise,
          coarsePointer,
          memoryGb: nav.deviceMemory,
          signal: controller.signal,
          onProgress: (progress) => {
            if (!controller.signal.aborted) setStillProgress({ key: renderKey, value: progress });
          },
        });
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(result.blob);
        stillUrl.current = url;
        const cache = stillCache.current;
        cache.set(renderKey, { ...result, key: renderKey });
        if (cache.size > 2) cache.delete(cache.keys().next().value!);
        setStillResult({ ...result, url, key: renderKey });
      } catch (error) {
        if (effectLive && !controller.signal.aborted) setStillError({
          key: renderKey,
          message: error instanceof Error ? error.message : "Still rendering failed on this device.",
        });
      } finally {
        if (stillAbort.current === controller) stillAbort.current = null;
        if (effectLive) {
          setStillProgress(undefined);
          setStillRunning(false);
        }
      }
    })();
    return () => {
      effectLive = false;
      controller.abort();
      if (stillAbort.current === controller) stillAbort.current = null;
    };
  }, [stillRun]);

  useEffect(() => () => {
    stillAbort.current?.abort();
    if (stillUrl.current) URL.revokeObjectURL(stillUrl.current);
  }, []);

  function startStillRender() {
    if (sectionEnabled || stillAbort.current || stillRunning) return;
    const context = renderContext.current;
    if (!context) {
      setStillError({ key: stillKey, message: "The 3D model is still starting. Try again when the preview is ready." });
      return;
    }
    clearStillResult();
    setStillError(undefined);
    setStillCancelled(undefined);
    setStillSaved(false);
    const saved = stillCache.current.get(stillKey);
    if (saved) {
      const url = URL.createObjectURL(saved.blob);
      stillUrl.current = url;
      setStillResult({ ...saved, url });
      return;
    }
    stillOptions.current = { lighting: stillLighting, samples: stillSamples, size: stillSize, hdri: stillEnvironment.file, denoise: denoiseStill };
    stillRunKey.current = stillKey;
    setStillRunning(true);
    setStillProgress({ key: stillKey, value: { stage: "preparing", progress: null } });
    setStillRun((run) => run + 1);
  }

  function pickElement(event: PointerEvent<HTMLDivElement>) {
    const start = tap.current;
    tap.current = null;
    const active = viewport.current, camera = renderContext.current?.camera;
    if (!start || start.id !== event.pointerId || Math.hypot(start.x - event.clientX, start.y - event.clientY) > 8
      || !camera || !active || !onSelectElement || sectionEnabled) return;
    const rect = active.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, camera);
    const first = ray.intersectObject(active.object, true).find(({ object }) => {
      for (let part: THREE.Object3D | null = object; part; part = part.parent) if (!part.visible) return false;
      return true;
    });
    const known = [...geometry.walls, ...geometry.openings, ...(geometry.forms ?? []), ...(geometry.slabs ?? []),
      ...(geometry.columns ?? []), ...(geometry.stairs ?? []), ...(geometry.pergolas ?? [])];
    if (!first) return;
    for (let part: THREE.Object3D | null = first.object; part; part = part.parent) {
      const instanceId = first.instanceId !== undefined && Array.isArray(part.userData.instanceIds)
        ? String(part.userData.instanceIds[first.instanceId] ?? part.userData.id) : undefined;
      const id = instanceId ?? part.userData.id;
      const knownId = part.userData.id;
      if (typeof id === "string" && (known.some((item) => item.id === id) || (typeof knownId === "string" && known.some((item) => item.id === knownId)))) {
        const toModel = (value: number) => Number((value / METRES_PER[geometry.units]).toPrecision(6));
        onSelectElement(id, event.shiftKey, [toModel(first.point.x), toModel(-first.point.z), toModel(first.point.y)]);
        return;
      }
    }
  }

  function cancelStillRender() {
    stillAbort.current?.abort();
    setStillCancelled(stillRunKey.current);
  }

  async function saveStillRender() {
    if (!currentStillResult || !onSaveRender || stillSaving || stillSaved) return;
    setStillSaving(true);
    setStillError(undefined);
    try {
      await onSaveRender(currentStillResult.blob);
      setStillSaved(true);
    } catch (error) {
      setStillError({ key: currentStillResult.key, message: error instanceof Error ? error.message : "The still render could not be saved to this session." });
    } finally {
      setStillSaving(false);
    }
  }

  useEffect(() => {
    const active = viewport.current;
    if (!active) return;
    const plane = sectionEnabled ? createSectionPlane(active.bounds, { axis, position, flipped }) : null;
    active.sectionSurface.visible = sectionEnabled;
    // Two settings, both needed: the global plane clips the main render and the ambient-occlusion pass (its override
    // materials ignore per-material planes), and the materials' own planes with clipShadows clip the shadow pass,
    // which global planes do not reach. Without either, the removed half still darkens the drawing.
    active.renderer.clippingPlanes = plane ? [plane] : [];
    active.renderer.localClippingEnabled = Boolean(plane);
    active.object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        material.clippingPlanes = plane ? [plane] : null;
        material.clipShadows = Boolean(plane);
        material.needsUpdate = true;
      }
    });
    if (plane) {
      active.sectionSurface.geometry.dispose();
      const offset = active.bounds.getSize(new THREE.Vector3()).length() * 1e-6;
      active.sectionSurface.geometry = buildSectionFaces(active.object, plane, offset);
    }
    active.draw?.();
  }, [geometry, qualityChoice, presentation, sceneDetail, sectionEnabled, axis, position, flipped]);

  useEffect(() => {
    // Hide storeys above the chosen one so lower floors can be read from above.
    const active = viewport.current;
    const ordered = [...(geometry.levels ?? [])].sort((x, y) => x.base - y.base);
    if (!active) return;
    const next = ordered[upTo];
    const cutoff = next ? next.base * METRES_PER[geometry.units] - 0.2 : Infinity;
    showBelow(active, cutoff, showCover, geometry.roof.kind === "none");
    active.draw?.();
  }, [geometry, qualityChoice, presentation, sceneDetail, upTo, showCover]);

  function applyGeometry() {
    try {
      const parsed = GeometrySchema.safeParse(JSON.parse(geometryEditor.current?.value ?? ""));
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "Check the geometry fields.");
      const report = validateGeometry(parsed.data);
      if (!report.ok) throw new Error(report.errors[0].message);
      setEditMessage("");
      onChange(parsed.data);
    } catch (error) {
      setEditMessage(error instanceof Error ? error.message : "Could not read the geometry.");
    }
  }

  return (
    <section className="min-w-0 space-y-3" aria-label="3D reference">
      <div className="flex flex-wrap gap-2">
        <label className="text-sm">View{" "}
          <select aria-label="View" className={field} value={view}
            onChange={(event) => setSettings({ context, view: event.target.value as ReferenceView })}>
            {Object.entries(referenceViews).map(([id, preset]) => <option key={id} value={id}>{preset.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showCover} onChange={(event) => setShowCoverOverride(event.target.checked)} />
          Show roof or ceiling
        </label>
        <label className="grid min-w-0 max-w-full gap-1 text-sm">Quality
          <select aria-label="Render quality" className={`${field} min-w-0 max-w-full`} value={qualityChoice}
            onChange={(event) => setQualityChoice(event.target.value as QualityTier | "auto")}>
            <option value="auto">{activeTier && qualityChoice === "auto" ? `Auto (${activeTier})` : "Auto"}</option>
            <option value="low">Draft</option>
            <option value="medium">Preview</option>
            <option value="high">Detailed preview</option>
          </select>
        </label>
        <Button size="sm" disabled={!validation.ok || Boolean(rendererMessage)}
          onClick={() => capture.current?.((blob) => {
            setCaptureMessage(blob ? "" : "The 3D image could not be captured.");
            if (blob) onCapture(blob);
          }, true)}>Capture reference</Button>
        <label className="grid gap-1 text-sm">Model detail
          <select className={field} value={sceneDetail} onChange={(event) =>
            setSceneDetail(event.target.value === "auto" ? "auto" : Number(event.target.value) as SceneDetail)}>
            <option value="auto">Automatic by device</option>
            {Object.entries(SCENE_DETAILS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Presentation
          <select className={field} value={presentation} onChange={(event) => setPresentation(event.target.value as ModelPresentation)}>
            {Object.entries(MODEL_PRESENTATIONS).map(([id, preset]) => <option key={id} value={id}>{preset.label}</option>)}
          </select>
        </label>
      </div>
      {geometry.basis ? <p className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink-muted">
        <span className="font-medium text-ink">{proportional ? "Proportional model, not to scale. " : "Approximate scale. "}</span>{geometry.basis.note}
      </p> : null}
      {levels.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Storeys shown">
        {levels.map((level, i) => <Button key={level.id} size="sm" variant={upTo === i + 1 ? "primary" : "secondary"} aria-pressed={upTo === i + 1}
          onClick={() => setShownLevels(i + 1)}>{i + 1 === levels.length ? "All storeys" : `Up to ${level.name}`}</Button>)}
      </div>}
      {comparisons.length > 0 ? <label className="grid gap-1 text-sm sm:w-fit">
        Compare with a reference
        <select className={`${field} min-w-0 max-w-full`} value={comparisonId} onChange={(event) => {
          const id = event.target.value;
          setComparisonId(id);
          const matched = comparisons.find(({ asset }) => asset.id === id);
          if (matched?.view) setSettings({ context, view: matched.view });
        }}>
          <option value="">Model only</option>
          {comparisons.map(({ asset, source }) => <option value={asset.id} key={asset.id}>Reference {source + 1} · {asset.name}</option>)}
        </select>
      </label> : null}
      <div className={`grid min-w-0 items-start gap-3 ${comparison ? "lg:grid-cols-2" : ""}`}>
        {validation.ok && <div ref={holder} className="aspect-video w-full overflow-hidden rounded-md border border-line bg-surface"
          onPointerDown={(event) => { tap.current = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null; }}
          onPointerMove={(event) => {
            if (tap.current && Math.hypot(tap.current.x - event.clientX, tap.current.y - event.clientY) > 8) tap.current = null;
          }}
          onPointerCancel={() => { tap.current = null; }} onPointerUp={pickElement} />}
        {comparison ? <figure className="grid min-w-0 gap-1">
          {comparisonPreview.reference ? <ReferencePreview asset={comparison.asset} url={comparisonPreview.reference.url} />
            : <p role="status">{comparisonPreview.failed ? "Reference image could not be opened." : "Loading reference image…"}</p>}
          <figcaption className="text-xs text-ink-muted">
            {comparedCount} model {comparedCount === 1 ? "element linked" : "elements linked"} to this reference. Compare the image and model visually.
          </figcaption>
        </figure> : null}
      </div>
      {selectedForm ? <div className="grid gap-2 rounded-lg border border-line bg-raised p-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span role="status">Selected for editing · {selectedForm.label}</span>
          <Button size="sm" variant="ghost" onClick={() => onSelectElement?.()}>Clear selection</Button>
        </div>
        <FormDimensions key={JSON.stringify(selectedForm)} geometry={geometry} form={selectedForm} onChange={onChange} />
      </div> : null}
      {(rendererMessage || captureMessage) && <p className="text-sm text-ink-muted" role="status">{rendererMessage || captureMessage}</p>}
      <section className="grid gap-3 rounded-lg border border-line bg-raised p-3" aria-label="Still render">
        <div className="flex flex-wrap items-end gap-2">
          <div className="mr-auto min-w-40">
            <h3 className="text-sm font-medium text-ink">Still render</h3>
            <p className="text-xs text-ink-muted">Presentation quality · progressive WebGPU path tracing</p>
          </div>
          <label className="grid gap-1 text-sm">Lighting
            <select aria-label="Still render lighting" className={field} value={stillLighting}
              onChange={(event) => setStillLighting(event.target.value as StillRenderLighting)}>
              <option value="model">Match the model</option>
              <option value="daylight">Daylight</option>
              <option value="overcast">Overcast</option>
              <option value="interior">Warm interior</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">Still quality
            <select aria-label="Still render quality" className={field} value={stillSamples}
              onChange={(event) => setStillSamples(Number(event.target.value) as StillRenderSamples)}>
              <option value={16}>Quick · 16 samples</option>
              <option value={32}>Balanced · 32 samples</option>
              <option value={64}>Detailed · 64 samples</option>
            </select>
          </label>
          <Button variant="primary" disabled={!validation.ok || stillRunning || sectionEnabled} onClick={startStillRender}>Render still</Button>
          <Button variant="secondary" disabled={!validation.ok || stillRunning || Boolean(rendererMessage)}
            onClick={() => capture.current?.((blob) => {
              setCaptureMessage(blob ? "" : "The 3D image could not be captured.");
              if (blob) downloadFile(blob, "architectural-preview.png");
            }, true)}>Download preview PNG</Button>
        </div>
        {sectionEnabled ? <p className="text-xs text-ink-muted">Visual cutaway of modelled elements. Use Download preview PNG for this cut. Turn off the section cut to render the full model.</p> : null}
        <details className="grid gap-2 text-sm">
          <summary className="cursor-pointer py-2">Advanced render settings</summary>
          <label className="grid gap-1">Still image size
            <select className={field} value={stillSize} disabled={stillRunning}
              onChange={(event) => setStillSize(event.target.value as StillRenderSize)}>
              <option value="auto">Automatic</option>
              <option value="compact">Compact · 1280 px longest edge</option>
            </select>
          </label>
          <label className="grid gap-1">
            HDR environment (.hdr)
            <input className={field} type="file" accept=".hdr,image/vnd.radiance" disabled={stillRunning}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                setStillEnvironment((previous) => ({ file, revision: previous.revision + 1 }));
                event.currentTarget.value = "";
              }} />
          </label>
          {stillEnvironment.file ? <div className="flex flex-wrap items-center gap-2">
            <span className="break-all">{stillEnvironment.file.name}</span>
            <Button size="sm" variant="ghost" disabled={stillRunning}
              onClick={() => setStillEnvironment((previous) => ({ revision: previous.revision + 1 }))}>Remove environment</Button>
          </div> : null}
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={denoiseStill} disabled={stillRunning} onChange={(event) => setDenoiseStill(event.target.checked)} />
            Reduce grain after rendering
          </label>
        </details>
        {currentStillProgress ? <div className="grid gap-2">
          <div className="flex min-h-10 items-center gap-3 text-sm text-ink-muted" role="status" aria-live="polite">
            <span className="min-w-0 flex-1">{currentStillCancelled ? "Cancelling render…" : currentStillProgress.stage === "preparing" ? "Starting WebGPU…"
              : currentStillProgress.stage === "building" ? "Preparing the model geometry…"
                : currentStillProgress.stage === "compiling" ? "Preparing the render pipeline…"
                  : currentStillProgress.stage === "denoising" ? "Reducing grain…"
                  : `Rendering samples${currentStillProgress.samples ? ` · ${currentStillProgress.samples}/${stillSamples}` : "…"}`}</span>
            <Button size="sm" variant="ghost" disabled={currentStillCancelled} onClick={cancelStillRender}>{currentStillCancelled ? "Cancelling…" : "Cancel"}</Button>
          </div>
          {currentStillProgress.progress != null ? <progress className="h-2 w-full accent-accent" max={1} value={currentStillProgress.progress} aria-label="Still render progress" /> : null}
          <div ref={stillHolder} style={{ aspectRatio: frameRatio }} className="aspect-video w-full overflow-hidden rounded-md border border-line bg-canvas" />
        </div> : null}
        {currentStillCancelled && !currentStillProgress ? <p className="text-sm text-ink-muted" role="status">Still render cancelled.</p> : null}
        {currentStillError ? <p className="text-sm text-danger" role="alert">{currentStillError} Use Download preview PNG for a raster image from the current viewport.</p> : null}
        {currentStillResult ? <figure className="grid gap-2">
          <div className="overflow-hidden rounded-md border border-line bg-canvas">
            <Image src={currentStillResult.url} alt="Path-traced architectural still render" width={currentStillResult.width} height={currentStillResult.height}
              unoptimized className="block h-auto max-h-[75vh] w-full object-contain" />
          </div>
          <figcaption className="text-xs text-ink-muted">{currentStillResult.width} × {currentStillResult.height} pixels · {currentStillResult.samples} samples
            {currentStillResult.denoised ? " · Grain reduced" : denoiseStill ? " · Grain reduction unavailable" : ""}</figcaption>
          <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Still render actions">
            <Button size="sm" onClick={() => downloadFile(currentStillResult.blob, "architectural-still.png")}><Download aria-hidden />Download PNG</Button>
            {onSaveRender ? <Button size="sm" variant="secondary" disabled={stillSaving || stillSaved} onClick={() => void saveStillRender()}>
              <Save aria-hidden />{stillSaving ? "Saving…" : stillSaved ? "Saved to session" : "Save to session"}
            </Button> : null}
          </div>
        </figure> : null}
        {savedRenders.length ? <details className="rounded-md border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">Saved still renders ({savedRenders.length})</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {[...savedRenders].reverse().map((asset) => <SavedStillRender key={asset.id} asset={asset} />)}
          </div>
        </details> : null}
      </section>
      {notDrawn.length ? <p className="text-sm text-ink-muted">Saved but not drawn in 3D yet: {notDrawn.join("; ")}.</p> : null}
      {[...validation.errors, ...validation.warnings].map(({ path, message }, i) => (
        <p className="text-sm text-ink-muted" key={`${path}-${i}`}>{message}</p>
      ))}
      <details className="rounded-md border border-line p-3">
        <summary className="cursor-pointer text-sm font-medium">Camera and section controls</summary>
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Azimuth ({Math.round(azimuth)}°)
              <input type="range" min="-180" max="180" value={azimuth} aria-valuetext={`${Math.round(azimuth)} degrees`}
                onChange={(event) => updateSettings({ orientation: { azimuth: event.target.valueAsNumber, elevation } })} />
            </label>
            <label className="grid gap-1 text-sm">Elevation ({Math.round(elevation)}°)
              <input type="range" min="-90" max="90" value={elevation} aria-valuetext={`${Math.round(elevation)} degrees`}
                onChange={(event) => updateSettings({ orientation: { azimuth, elevation: event.target.valueAsNumber }, eyeHeight: undefined })} />
            </label>
            {perspective && <label className="grid gap-1 text-sm">Eye height ({geometry.units})
              <input className={`${field} w-24`} type="number" step="any" min="0" disabled={Math.abs(elevation) === 90}
                value={eyeHeight} onChange={(event) => updateSettings({ eyeHeight: event.target.value })} />
            </label>}
            <Button size="sm" onClick={() => {
              updateSettings({ orientation: undefined, eyeHeight: undefined });
              setCameraRevision((revision) => revision + 1);
            }}>Reset camera</Button>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sectionEnabled} onChange={(event) => updateSettings({ sectionEnabled: event.target.checked })} />
            Section cut
          </label>
          {sectionEnabled && <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Cut direction
              <select aria-label="Cut direction" className={field} value={section.axis}
                onChange={(event) => setSection({ ...section, axis: event.target.value as SectionPlane["axis"] })}>
                <option value="z">Front to rear</option>
                <option value="x">Left to right</option>
                <option value="y">Top to bottom</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">Section position ({section.position}%)
              <input type="range" min="0" max="100" value={section.position} aria-valuetext={`${section.position} percent`}
                onChange={(event) => setSection({ ...section, position: event.target.valueAsNumber })} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={section.flipped}
                onChange={(event) => setSection({ ...section, flipped: event.target.checked })} />
              Reverse cut side
            </label>
          </div>}
        </div>
      </details>
      <details className="rounded-md border border-line p-3">
        <summary className="cursor-pointer text-sm font-medium">Edit dimensions and materials</summary>
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">Units{" "}
              <select aria-label="Units" className={field} value={geometry.units}
                onChange={(event) => {
                  updateSettings({ eyeHeight: undefined });
                  onChange(convertGeometry(geometry, event.target.value as Geometry["units"]));
                }}>
                <option value="m">m</option>
                <option value="mm">mm</option>
                <option value="ft">ft</option>
              </select>
            </label>
            {(Object.keys(geometry.materials) as (keyof Geometry["materials"])[]).map((material) => (
              <label className="flex items-center gap-2 text-sm capitalize" key={material}>{material}
                <input type="color" value={geometry.materials[material]}
                  onChange={(event) => onChange({ ...geometry, materials: { ...geometry.materials, [material]: event.target.value } })} />
              </label>
            ))}
          </div>
          <label className="block text-sm">Geometry coordinates and measurements
            <textarea key={document} ref={geometryEditor} className={`${field} mt-1 w-full font-mono`} rows={12} defaultValue={document} />
          </label>
          <Button size="sm" onClick={applyGeometry}>Apply geometry</Button>
          {editMessage && <p role="status" className="text-sm text-danger">{editMessage}</p>}
        </div>
      </details>
    </section>
  );
}

function SavedStillRender({ asset }: { asset: VisionAsset }) {
  const { reference, failed } = useVisionAsset(asset);
  return <article className="grid content-start gap-2 rounded-md border border-line bg-surface p-2">
    {reference ? <ReferencePreview asset={asset} url={reference.url} />
      : failed ? <p className="text-sm text-ink-muted" role="status">This saved image could not be loaded.</p>
        : <p className="text-sm text-ink-muted" role="status">Loading saved render…</p>}
    <p className="break-all text-xs text-ink-muted">{asset.name}</p>
    <Button size="sm" variant="secondary" className="justify-self-start" disabled={!reference}
      onClick={() => reference && downloadFile(reference.blob, asset.name)}><Download aria-hidden />Download PNG</Button>
  </article>;
}

export default GeometryStudio;
