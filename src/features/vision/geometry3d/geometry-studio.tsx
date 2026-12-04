"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { Button } from "@/components/ui/button";
import {
  createReferenceCamera, createSectionPlane, defaultOrientation, referenceViews, sizeReferenceCamera,
  type Orientation, type ReferenceView, type SectionPlane,
} from "@/lib/geometry/camera-views";
import { buildLighting, renderQuality, type QualityTier, type RenderQuality } from "@/lib/geometry/lighting";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";
import { convertGeometry, METRES_PER } from "@/lib/geometry/units";
import { validateGeometry } from "@/lib/geometry/validate";
import { Geometry as GeometrySchema, type Geometry } from "@/lib/vision/schemas";

type Props = {
  geometry: Geometry;
  recommendedView?: ReferenceView;
  recommendationKey?: string;
  onChange(geometry: Geometry): void;
  onCapture(blob: Blob): void;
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
  });
  if (choice === "auto") return detected;
  const forced = { low: { cores: 2, memoryGb: 2 }, medium: { cores: 4, memoryGb: 4 }, high: { cores: 8, memoryGb: 8 } }[choice];
  return renderQuality({ width: 1440, devicePixelRatio: window.devicePixelRatio || 1, coarsePointer: false, ...forced });
}
const field = "rounded-md border border-line bg-raised px-2 py-1.5 text-sm";

/** Shows the parts of a model that start below a height (metres); the section surface is left alone. */
function showBelow(object: THREE.Object3D, keep: THREE.Object3D, cutoff: number) {
  const box = new THREE.Box3();
  for (const child of object.children) if (child !== keep) child.visible = box.setFromObject(child).min.y < cutoff;
}

/** Canonical fields this viewer does not draw yet, named so they are never dropped silently. */
function notDrawnFields(geometry: Geometry): string[] {
  const out: string[] = [];
  if (geometry.facades?.length) out.push(`${geometry.facades.length} façade description${geometry.facades.length > 1 ? "s" : ""}`);
  // Walls take their element colour here; any other element's material is named, not drawn.
  const wallIds = new Set(geometry.walls.map((wall) => wall.id));
  const undrawnMaterials = geometry.elementMaterials?.filter((item) => !wallIds.has(item.elementId)).length ?? 0;
  if (undrawnMaterials) out.push(`${undrawnMaterials} element material${undrawnMaterials > 1 ? "s" : ""}`);
  return out;
}

export function GeometryStudio({ geometry, recommendedView = "perspective", recommendationKey, onChange, onCapture }: Props) {
  const notDrawn = notDrawnFields(geometry);
  const [settings, setSettings] = useState<ViewSettings>();
  const [showCoverOverride, setShowCoverOverride] = useState<boolean>();
  const [cameraRevision, setCameraRevision] = useState(0);
  const [section, setSection] = useState<SectionPlane>({ axis: "z", position: 50, flipped: false });
  const [rendererMessage, setRendererMessage] = useState("");
  const [qualityChoice, setQualityChoice] = useState<QualityTier | "auto">("auto");
  const [activeTier, setActiveTier] = useState<QualityTier | null>(null);
  const [captureMessage, setCaptureMessage] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const holder = useRef<HTMLDivElement>(null);
  const viewport = useRef<Viewport | null>(null);
  const capture = useRef<(callback: (blob: Blob | null) => void) => void>(null);
  const geometryEditor = useRef<HTMLTextAreaElement>(null);
  const validation = validateGeometry(geometry);
  const document = JSON.stringify(geometry, null, 2);
  const context = JSON.stringify([recommendedView, recommendationKey]);
  const preferences = settings?.context === context ? settings : undefined;
  const view = preferences?.view ?? recommendedView;
  const cutView = view === "section" || view === "sectional-perspective";
  const sectionEnabled = preferences?.sectionEnabled ?? cutView;
  const { azimuth, elevation } = preferences?.orientation ?? defaultOrientation(view, section);
  const orbit = referenceViews[view].orbit || Boolean(preferences?.orientation);
  const showCover = showCoverOverride ?? (cutView || ["front", "rear", "left", "right", "aerial", "isometric"].includes(view));
  const perspective = referenceViews[view].projection === "perspective";
  const eyeHeight = preferences?.eyeHeight ?? "";
  const heightInMetres = Number(eyeHeight) * METRES_PER[geometry.units];
  const preferredHeight = perspective && Math.abs(elevation) < 90 && Number.isFinite(heightInMetres) && heightInMetres > 0 ? heightInMetres : null;
  const { axis, position, flipped } = section;
  const levels = [...(geometry.levels ?? [])].sort((a, b) => a.base - b.base);
  const [shownLevels, setShownLevels] = useState(levels.length);
  const upTo = Math.min(shownLevels, levels.length);
  const proportional = geometry.basis?.kind === "proportional";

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
    renderer.setClearColor("#ede9e1", 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = quality.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute("aria-label", geometry.basis?.kind === "proportional"
      ? "Proportional 3D model from the drawing, not to scale" : "Architectural 3D reference model");
    renderer.domElement.setAttribute("role", "img");
    // The canvas follows its container through CSS, so it never holds a narrow layout open.
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
    container.replaceChildren(renderer.domElement);

    const { object, ceiling, roof, wallTop, materials, textures } = buildReferenceScene(geometry, { textures: quality.textures });
    const scene = new THREE.Scene();
    scene.add(object);
    // Image-based light from a neutral studio room, so glass and smooth surfaces have something to reflect.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.45;
    const bounds = new THREE.Box3().setFromObject(object);
    const size = bounds.getSize(new THREE.Vector3());
    const sectionSurface = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: "#564e45", side: THREE.DoubleSide }));
    sectionSurface.visible = false;
    object.add(sectionSurface);
    const target = bounds.getCenter(new THREE.Vector3());
    target.y = wallTop * 0.35;
    const span = Math.max(size.x, size.y, size.z, 0.5);
    const lighting = buildLighting(geometry, bounds, quality);
    scene.add(lighting.group);
    // A ground that only takes shadows, so the building sits on something without a drawn site.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(span * 6, span * 6), new THREE.ShadowMaterial({ opacity: 0.22 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(target.x, bounds.min.y - 0.01, bounds.getCenter(new THREE.Vector3()).z);
    ground.receiveShadow = true;
    ground.visible = quality.shadows;
    scene.add(ground);
    viewport.current = { renderer, scene, bounds, object, ceiling, roof, sectionSurface, quality };
    return () => {
      viewport.current = null;
      const released = new Set<THREE.BufferGeometry>();
      const surfaces = new Set<THREE.Material>(materials);
      object.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        released.add(node.geometry);
        for (const surface of Array.isArray(node.material) ? node.material : [node.material]) surfaces.add(surface);
      });
      released.forEach((mesh) => mesh.dispose());
      surfaces.forEach((surface) => surface.dispose());
      textures.forEach((texture) => texture.dispose());
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [geometry, qualityChoice]);

  useEffect(() => {
    const active = viewport.current;
    const container = holder.current;
    if (!active || !container) return;
    const { renderer, scene, bounds, quality } = active;
    const { camera, target, halfFrame, extent } = createReferenceCamera(bounds, view, { azimuth, elevation }, preferredHeight);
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
    function resize() {
      if (!container) return;
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      sizeReferenceCamera(camera, width / height, halfFrame, extent);
      renderer.setSize(width, height, false);
      composer?.setPixelRatio(quality.pixelRatio);
      composer?.setSize(width, height);
      draw();
    }
    controls.addEventListener("change", draw);
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    capture.current = (callback) => {
      draw();
      renderer.domElement.toBlob(callback, "image/png");
    };
    return () => {
      active.draw = undefined;
      capture.current = null;
      observer.disconnect();
      controls.dispose();
      composer?.dispose();
    };
  }, [geometry, qualityChoice, view, azimuth, elevation, orbit, preferredHeight, cameraRevision]);

  useEffect(() => {
    const active = viewport.current;
    if (!active) return;
    active.roof.visible = showCover;
    active.ceiling.visible = showCover && geometry.roof.kind === "none";
    const plane = sectionEnabled ? createSectionPlane(active.bounds, { axis, position, flipped }) : null;
    active.sectionSurface.visible = sectionEnabled;
    active.renderer.clippingPlanes = plane ? [plane] : [];
    if (plane) {
      active.sectionSurface.geometry.dispose();
      const offset = active.bounds.getSize(new THREE.Vector3()).length() * 1e-6;
      active.sectionSurface.geometry = buildSectionFaces(active.object, plane, offset);
    }
    active.draw?.();
  }, [geometry, qualityChoice, showCover, sectionEnabled, axis, position, flipped]);

  useEffect(() => {
    // Hide storeys above the chosen one so lower floors can be read from above.
    const active = viewport.current;
    const ordered = [...(geometry.levels ?? [])].sort((x, y) => x.base - y.base);
    if (!active || !ordered.length) return;
    const next = ordered[upTo];
    const cutoff = next ? next.base * METRES_PER[geometry.units] - 0.2 : Infinity;
    showBelow(active.object, active.sectionSurface, cutoff);
    active.draw?.();
  }, [geometry, qualityChoice, upTo]);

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
        <label className="text-sm">Quality{" "}
          <select aria-label="Render quality" className={field} value={qualityChoice}
            onChange={(event) => setQualityChoice(event.target.value as QualityTier | "auto")}>
            <option value="auto">{activeTier && qualityChoice === "auto" ? `Auto (${activeTier})` : "Auto"}</option>
            <option value="low">Low: no shadows or textures</option>
            <option value="medium">Medium: shadows and textures</option>
            <option value="high">High: adds ambient occlusion</option>
          </select>
        </label>
        <Button size="sm" disabled={!validation.ok || Boolean(rendererMessage)}
          onClick={() => capture.current?.((blob) => {
            setCaptureMessage(blob ? "" : "The 3D image could not be captured.");
            if (blob) onCapture(blob);
          })}>Capture reference</Button>
      </div>
      {geometry.basis ? <p className="rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink-muted">
        <span className="font-medium text-ink">{proportional ? "Proportional model, not to scale. " : "Approximate scale. "}</span>{geometry.basis.note}
      </p> : null}
      {levels.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Storeys shown">
        {levels.map((level, i) => <Button key={level.id} size="sm" variant={upTo === i + 1 ? "primary" : "secondary"} aria-pressed={upTo === i + 1}
          onClick={() => setShownLevels(i + 1)}>{i + 1 === levels.length ? "All storeys" : `Up to ${level.name}`}</Button>)}
      </div>}
      {validation.ok && <div ref={holder} className="aspect-video w-full overflow-hidden rounded-md border border-line bg-surface" />}
      {(rendererMessage || captureMessage) && <p className="text-sm text-ink-muted" role="status">{rendererMessage || captureMessage}</p>}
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

export default GeometryStudio;
