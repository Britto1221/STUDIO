"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Camera, Download, Maximize2, RotateCcw, Sun, X } from "lucide-react";
import {
  createReferenceCamera,
  interiorStation,
  isReferenceView,
  referenceViews,
  sceneViewOptions,
  sizeReferenceCamera,
  type ReferenceView,
} from "@/lib/geometry/camera-views";
import { renderQuality } from "@/lib/geometry/lighting";
import { applyPresentation, type ModelPresentation } from "@/lib/geometry/presentation";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { detectSoftwareGpu, scheduleDeferredEnvironment, stageArchitectureScene } from "@/lib/geometry/stage-scene";
import { validateGeometry } from "@/lib/geometry/validate";
import { exportModelGlb } from "@/features/vision/export/model";
import type { Geometry, LightingPreset } from "@/lib/vision/schemas";
import { cn } from "@/lib/utils";

type DisplayMode = ModelPresentation | "wireframe";

const CAMERA_PRESETS: { id: ReferenceView; label: string }[] = [
  { id: "perspective", label: "3D" },
  { id: "front", label: "Front" },
  { id: "rear", label: "Rear" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "top", label: "Top" },
  { id: "aerial", label: "Aerial" },
  { id: "isometric", label: "Iso" },
];

const DISPLAY_MODES: { id: DisplayMode; label: string }[] = [
  { id: "realistic", label: "Original" },
  { id: "clay", label: "Clay" },
  { id: "miniature", label: "Mono" },
  { id: "technical", label: "Draft" },
  { id: "wireframe", label: "Wire" },
];

const LIGHTING_PRESET_BUTTONS: { id: LightingPreset; label: string }[] = [
  { id: "daylight", label: "Daylight" },
  { id: "golden-hour", label: "Golden" },
  { id: "overcast", label: "Overcast" },
  { id: "twilight", label: "Twilight" },
  { id: "studio", label: "Studio" },
];

export function FullScreenArtifactViewer({
  title,
  geometry,
  onClose,
  onAttachSnapshot,
}: {
  title: string;
  geometry: Geometry;
  onClose: () => void;
  onAttachSnapshot?: (dataUrl: string) => boolean | void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialPref = geometry.sceneSettings?.preferredView;
  const initialView: ReferenceView = isReferenceView(initialPref) && initialPref !== "section" && initialPref !== "sectional-perspective"
    ? initialPref : "perspective";
  const [view, setView] = useState<ReferenceView>(initialView);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("realistic");
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>(geometry.sceneSettings?.lightingPreset ?? "daylight");
  const [webglError, setWebglError] = useState<string>("");
  const [resetTick, setResetTick] = useState(0);
  const captureFnRef = useRef<(() => string | null) | null>(null);
  const cameraViewRef = useRef<ReferenceView>(initialView);
  const setCameraRef = useRef<((view: ReferenceView) => void) | null>(null);
  const validGeometry = validateGeometry(geometry).ok;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);

  useEffect(() => {
    const container = hostRef.current;
    if (!container || !validGeometry) return;
    const probe = (window as unknown as { __studioPerformanceProbe?: { phases: unknown[] } }).__studioPerformanceProbe;
    function measure<T>(name: string, operation: () => T): T {
      if (!probe) return operation();
      const start = performance.now();
      try { return operation(); }
      finally { probe.phases.push({ name, start: Math.round(start), ms: Math.round(performance.now() - start) }); }
    }
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    const softwareGpu = detectSoftwareGpu();
    const quality = renderQuality({
      width: window.innerWidth,
      devicePixelRatio: window.devicePixelRatio || 1,
      cores: navigator.hardwareConcurrency,
      memoryGb: nav.deviceMemory,
      coarsePointer: window.matchMedia("(pointer: coarse)").matches,
      saveData: nav.connection?.saveData,
      softwareGpu,
    });

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = measure("viewer.renderer", () => new THREE.WebGLRenderer({ antialias: quality.antialias, preserveDrawingBuffer: true }));
    } catch {
      queueMicrotask(() => setWebglError("WebGL is unavailable on this browser or device."));
      return;
    }

    queueMicrotask(() => setWebglError(""));
    const presentation: ModelPresentation = displayMode === "wireframe" ? "clay" : displayMode;
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.shadowMap.enabled = quality.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // The viewer rebuilds this scene when geometry or presentation changes.
    // Camera motion changes neither the casters nor the fixed directional light.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = quality.shadows;
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;";
    container.replaceChildren(renderer.domElement);

    const { object, materials, textures, ready } = measure("viewer.scene", () => buildReferenceScene(geometry, {
      textures: quality.textures && presentation === "realistic",
      relief: quality.relief && presentation === "realistic",
      library: quality.textures && presentation === "realistic" ? "/materials" : undefined,
      detail: quality.tier === "low" ? 3 : 4,
    }));
    const applied = measure("viewer.presentation", () => applyPresentation(object, presentation));
    if (displayMode === "wireframe") {
      object.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          const mat = node.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => {
              if ("wireframe" in m) (m as THREE.MeshStandardMaterial).wireframe = true;
            });
          } else if (mat && "wireframe" in mat) {
            (mat as THREE.MeshStandardMaterial).wireframe = true;
          }
        }
      });
    }

    const scene = new THREE.Scene();
    scene.add(object);

    const bounds = measure("viewer.bounds", () => new THREE.Box3().setFromObject(object));
    if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 3, 4));
    const stage = measure("viewer.stage", () => stageArchitectureScene({
      scene,
      renderer,
      geometry,
      bounds,
      quality,
      presentation,
      lightingPreset,
      groundMode: "apron",
    }));

    const framedView = (view: ReferenceView) => {
      const { orientation, eyeHeight, fov } = sceneViewOptions(geometry.sceneSettings, view, { axis: "x", position: 50, flipped: false });
      return createReferenceCamera(bounds, view, orientation, eyeHeight, view === "interior" ? interiorStation(geometry) : null, fov);
    };
    let camSetup = framedView(cameraViewRef.current);
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    sizeReferenceCamera(camSetup.camera, width / height, camSetup.halfFrame, camSetup.extent);
    renderer.setSize(width, height, false);

    const controls = new OrbitControls(camSetup.camera, renderer.domElement);
    controls.target.copy(camSetup.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();
    setCameraRef.current = (nextView) => {
      camSetup = framedView(nextView);
      sizeReferenceCamera(camSetup.camera, Math.max(container.clientWidth, 300) / Math.max(container.clientHeight, 300), camSetup.halfFrame, camSetup.extent);
      controls.object = camSetup.camera;
      controls.target.copy(camSetup.target);
      controls.update();
      requestRender();
    };

    let raf = 0;
    let disposed = false;
    const requestRender = () => {
      if (!disposed && !raf) raf = requestAnimationFrame(renderFrame);
    };
    const renderFrame = () => {
      raf = 0;
      if (disposed) return;
      controls.update();
      const shadowUpdate = renderer.shadowMap.needsUpdate;
      measure("viewer.render", () => renderer.render(scene, camSetup.camera));
      probe?.phases.push({ name: "viewer.workload", shadowUpdate, ...renderer.info.render });
    };
    controls.addEventListener("change", requestRender);
    const deferredEnv = scheduleDeferredEnvironment({
      renderer,
      scene,
      presentation,
      ready,
      environment: !softwareGpu && quality.tier !== "low",
      onUpdated: () => {
        if (disposed) return;
        renderer.shadowMap.needsUpdate = quality.shadows;
        requestRender();
      },
    });
    requestRender();

    captureFnRef.current = () => {
      renderer.render(scene, camSetup.camera);
      try {
        return renderer.domElement.toDataURL("image/png");
      } catch {
        return null;
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 300);
      sizeReferenceCamera(camSetup.camera, w / h, camSetup.halfFrame, camSetup.extent);
      renderer.setSize(w, h, false);
      requestRender();
    };
    window.addEventListener("resize", handleResize);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setWebglError("3D graphics context was paused by the device. Tap Reset to restore.");
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleResize);
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      captureFnRef.current = null;
      setCameraRef.current = null;
      controls.removeEventListener("change", requestRender);
      controls.dispose();
      const geometries = new Set<THREE.BufferGeometry>();
      object.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        if (node instanceof THREE.InstancedMesh) node.dispose();
        geometries.add(node.geometry);
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      applied.materials.forEach((m) => m.dispose());
      applied.lines.forEach((l) => l.geometry.dispose());
      stage.dispose();
      deferredEnv.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [geometry, validGeometry, displayMode, lightingPreset, resetTick]);

  useEffect(() => {
    cameraViewRef.current = view;
    setCameraRef.current?.(view);
  }, [view]);

  function closeViewer() {
    dialogRef.current?.close();
    onClose();
  }

  function handleSnapshot(attach: boolean) {
    const dataUrl = captureFnRef.current?.();
    if (!dataUrl) return;
    if (attach && onAttachSnapshot) {
      if (onAttachSnapshot(dataUrl) !== false) closeViewer();
      return;
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "studio-model"}.png`;
    a.click();
  }

  async function handleExportGlb() {
    const blob = await exportModelGlb(geometry);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "studio-model"}.glb`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => { event.preventDefault(); closeViewer(); }}
      aria-label={`${title} 3D model viewer`}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-canvas text-ink open:flex open:flex-col"
    >
      {/* Top Floating Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-canvas px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:px-5">
        <div className="min-w-0">
          <h2 className="truncate font-display text-[17px] font-medium text-ink">{title}</h2>
          <p className="text-[11px] text-ink-muted">
            {referenceViews[view].label} · Touch drag to orbit, pinch to zoom
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSnapshot(false)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-raised px-3 text-[12px] font-medium text-ink hover:bg-surface"
            aria-label="Capture PNG snapshot"
          >
            <Camera className="size-3.5" />
            <span className="hidden sm:inline">Capture</span>
          </button>
          {onAttachSnapshot ? (
            <button
              type="button"
              onClick={() => handleSnapshot(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-matcha px-3 text-[12px] font-medium text-ink hover:opacity-90"
            >
              <Maximize2 className="size-3.5" />
              <span>Attach view</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void handleExportGlb()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-raised px-3 text-[12px] font-medium text-ink hover:bg-surface"
            aria-label="Export 3D GLB file"
          >
            <Download className="size-3.5" />
            <span className="hidden sm:inline">GLB</span>
          </button>
          <button
            type="button"
            onClick={closeViewer}
            aria-label="Close 3D viewer"
            className="flex size-9 items-center justify-center rounded-full border border-line bg-raised text-ink hover:bg-surface"
          >
            <X className="size-4" />
          </button>
        </div>
      </header>

      {/* Main WebGL Surface */}
      <div className="relative flex-1 overflow-hidden bg-surface">
        {!validGeometry || webglError ? (
          <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="max-w-md text-[14px] text-ink-muted">
              {!validGeometry ? "Model geometry failed validation and could not open in 3D." : webglError}
            </p>
            <button
              type="button"
              onClick={() => setResetTick((t) => t + 1)}
              className="rounded-full bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink"
            >
              Reset 3D Viewport
            </button>
          </div>
        ) : (
          <div
            ref={hostRef}
            data-testid="mobile-3d-canvas-host"
            style={{ touchAction: "none" }}
            className="size-full"
          />
        )}
      </div>

      {/* Bottom Camera & Display Mode Controls */}
      <footer className="shrink-0 space-y-2 border-t border-line bg-canvas/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className="rail flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setResetTick((t) => t + 1)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-raised px-3 text-[12px] font-medium text-ink hover:bg-surface"
          >
            <RotateCcw className="size-3" />
            <span>Reset</span>
          </button>
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setView(preset.id)}
              className={cn(
                "h-8 shrink-0 rounded-full border px-3 text-[12px] font-medium transition-colors",
                view === preset.id
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line bg-raised text-ink hover:bg-surface",
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="rail flex items-center gap-1.5 overflow-x-auto">
          <span className="mr-1 text-[11px] font-medium text-ink-muted">Style:</span>
          {DISPLAY_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setDisplayMode(m.id)}
              className={cn(
                "h-7 shrink-0 rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                displayMode === m.id
                  ? "border-line-strong bg-butter text-ink"
                  : "border-line bg-surface text-ink-muted hover:text-ink",
              )}
            >
              {m.label}
            </button>
          ))}
          {displayMode === "realistic" ? (
            <>
              <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                <Sun className="size-3" />
                Light:
              </span>
              {LIGHTING_PRESET_BUTTONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLightingPreset(p.id)}
                  className={cn(
                    "h-7 shrink-0 rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                    lightingPreset === p.id
                      ? "border-accent bg-accent/15 text-ink"
                      : "border-line bg-surface text-ink-muted hover:text-ink",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </>
          ) : null}
        </div>
      </footer>
    </dialog>
  );
}
