"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  buildArchitecturalBuildingGroup,
  deriveArchitecturalModel,
  type ArchitecturalModel,
} from "@/lib/3d-engine/architectural-model";
import { buildAssemblyFromScenePlan } from "@/lib/3d-engine/assembly-dispatcher";
import { ScenePlan, scenePlanFromGeometry } from "@/lib/3d-engine/scene-plan";
import {
  UNIFIED_CAMERA_PRESETS,
  UnifiedWebGLRenderer,
  UnsupportedWebGLError,
} from "@/lib/3d-engine/unified-renderer";
import { SceneManifest } from "@/lib/scene/manifest";
import { Geometry } from "@/lib/vision/schemas";

export type PresentationViewMode = "3D" | "Front" | "Side" | "Plan" | "Section";

export interface Artifact3DViewportProps {
  artifactId?: string;
  payload: unknown;
  serverArchModel?: ArchitecturalModel | null;
  viewMode?: PresentationViewMode;
  activeFloor?: number;
  sectionOffset?: number;
  onSectionOffsetChange?: (offset: number) => void;
  onActiveFloorChange?: (floor: number) => void;
}

type ViewerStatus = "ready" | "empty" | "error" | "context-lost";

function isArchitecturalCategory(category: string): boolean {
  return category === "residential-architecture" || category === "architectural-interior";
}

export function Artifact3DViewport({
  artifactId,
  payload,
  serverArchModel = null,
  viewMode = "3D",
  activeFloor = 0,
  sectionOffset = 0.4,
  onSectionOffsetChange,
  onActiveFloorChange,
}: Artifact3DViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<UnifiedWebGLRenderer | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const perspCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const defaultCameraPosRef = useRef<THREE.Vector3>(new THREE.Vector3(14, 9, 14));
  const defaultTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 2, 0));
  const boundsRef = useRef<THREE.Box3 | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 640, height: 380 });

  const parsed = useMemo(() => {
    if (serverArchModel) {
      return {
        status: "ready" as const,
        error: null,
        scenePlan: null,
        paintHex: serverArchModel.materialPalette?.wallHex,
        geometry: null,
        archModel: serverArchModel,
      };
    }
    if (!payload || typeof payload !== "object") {
      return {
        status: "empty" as const,
        error: "No 3D scene payload was saved for this artifact.",
        scenePlan: null,
        paintHex: undefined,
        geometry: null,
        archModel: null as ArchitecturalModel | null,
      };
    }

    const record = payload as {
      scenePlan?: unknown;
      manifest?: unknown;
      paintHex?: unknown;
      geometry?: unknown;
      prompt?: unknown;
    };

    const geomCheck = record.geometry ? Geometry.safeParse(record.geometry) : null;
    const geometry = geomCheck?.success ? geomCheck.data : null;
    const planCheck = ScenePlan.safeParse(record.scenePlan);
    const scenePlan = planCheck.success
      ? planCheck.data
      : record.scenePlan === undefined && geometry
        ? scenePlanFromGeometry(geometry)
        : null;
    if (!scenePlan) {
      return {
        status: "error" as const,
        error: "Artifact payload does not contain a valid ScenePlan or saved Studio geometry.",
        scenePlan: null,
        paintHex: undefined,
        geometry: null,
        archModel: null as ArchitecturalModel | null,
      };
    }

    if (record.manifest !== undefined) {
      const manifestCheck = SceneManifest.safeParse(record.manifest);
      if (!manifestCheck.success) {
        return {
          status: "error" as const,
          error: "Artifact SceneManifest failed validation.",
          scenePlan: null,
          paintHex: undefined,
          geometry: null,
          archModel: null as ArchitecturalModel | null,
        };
      }
    }

    const paintHex = typeof record.paintHex === "string" ? record.paintHex : undefined;
    const archModel = isArchitecturalCategory(scenePlan.category)
      ? deriveArchitecturalModel(scenePlan, {
          paintHex,
          geometry,
          prompt: typeof record.prompt === "string" ? record.prompt : undefined,
        })
      : null;

    return {
      status: "ready" as const,
      error: null,
      scenePlan,
      paintHex,
      geometry,
      archModel,
    };
  }, [payload, serverArchModel]);

  const [runtimeStatus, setRuntimeStatus] = useState<"ready" | "error" | "context-lost">("ready");
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [cameraReadout, setCameraReadout] = useState<string>("perspective");
  const [rendered, setRendered] = useState(false);

  const status: ViewerStatus = parsed.scenePlan ? runtimeStatus : parsed.status;
  const errorMessage = parsed.scenePlan ? runtimeError : parsed.error;
  const activePaintHex = parsed.paintHex ?? "";

  const applyViewAndRender = useCallback(() => {
    const renderer = rendererRef.current;
    const group = groupRef.current;
    const persp = perspCameraRef.current;
    const ortho = orthoCameraRef.current;
    const controls = controlsRef.current;
    const box = boundsRef.current;
    if (!renderer || renderer.isDisposed() || !group || !persp || !ortho || !box) return;

    const { width, height } = sizeRef.current;
    const aspect = width / Math.max(1, height);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1);

    // Toggle roof/upper-floor visibility for Plan vs other views on the SAME shared group
    group.traverse((child) => {
      const role = child.userData?.archRole as string | undefined;
      const floor = child.userData?.floor as number | undefined;
      if (!role) return;

      if (viewMode === "Plan") {
        const hideUpper = (floor ?? 0) > activeFloor;
        const hideRoof = role === "roof" || role === "parapet";
        const hideUpperSlabOnCurrent =
          role === "slab" && child.name === "level-1-slab" && activeFloor === 0;
        child.visible = !hideUpper && !hideRoof && !hideUpperSlabOnCurrent;
      } else {
        child.visible = true;
      }
    });

    if (viewMode === "Section") {
      // Genuine WebGL clipping plane slicing along Z axis
      renderer.setClippingPlanes([new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionOffset)]);
      renderer.setGroundVisible(false);
    } else {
      renderer.setClippingPlanes([]);
      renderer.setGroundVisible(viewMode === "3D");
    }

    renderer.setBackground("#F7F6F0");

    if (viewMode === "3D") {
      if (controls) controls.enabled = true;
      persp.aspect = aspect;
      persp.updateProjectionMatrix();
      renderer.renderWithCamera(persp);
      return;
    }

    if (controls) controls.enabled = false;

    const halfH =
      viewMode === "Plan"
        ? Math.max(size.z * 0.68, (size.x * 0.68) / Math.max(0.5, aspect))
        : Math.max(size.y * 0.72, (maxDim * 0.62) / Math.max(0.5, aspect));
    const halfW = halfH * aspect;
    ortho.left = -halfW;
    ortho.right = halfW;
    ortho.top = halfH;
    ortho.bottom = -halfH;
    ortho.near = 0.1;
    ortho.far = 200;

    if (viewMode === "Front") {
      ortho.up.set(0, 1, 0);
      ortho.position.set(center.x, center.y, center.z + maxDim * 2);
      ortho.lookAt(center.x, center.y, center.z);
    } else if (viewMode === "Side") {
      ortho.up.set(0, 1, 0);
      ortho.position.set(center.x + maxDim * 2, center.y, center.z);
      ortho.lookAt(center.x, center.y, center.z);
    } else if (viewMode === "Plan") {
      ortho.up.set(0, 0, -1);
      ortho.position.set(center.x, center.y + maxDim * 2.2, center.z);
      ortho.lookAt(center.x, 0, center.z);
    } else if (viewMode === "Section") {
      ortho.up.set(0, 1, 0);
      ortho.position.set(center.x, center.y, center.z + maxDim * 2);
      ortho.lookAt(center.x, center.y, center.z);
    }

    ortho.updateProjectionMatrix();
    renderer.renderWithCamera(ortho);
  }, [activeFloor, sectionOffset, viewMode]);

  const applyViewRef = useRef(applyViewAndRender);
  useEffect(() => {
    applyViewRef.current = applyViewAndRender;
  }, [applyViewAndRender]);

  const fitToBounds = useCallback(() => {
    const cam = perspCameraRef.current;
    const ctrl = controlsRef.current;
    const box = boundsRef.current;
    if (!cam || !ctrl || !box || box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1);
    const dist = maxDim * 1.45;
    cam.position.set(center.x + dist * 0.72, center.y + dist * 0.45, center.z + dist * 0.78);
    ctrl.target.copy(center);
    ctrl.update();
    applyViewRef.current();
    setCameraReadout(
      `fit:${cam.position.x.toFixed(1)},${cam.position.y.toFixed(1)},${cam.position.z.toFixed(1)}`,
    );
  }, []);

  const resetCamera = useCallback(() => {
    const cam = perspCameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    cam.position.copy(defaultCameraPosRef.current);
    ctrl.target.copy(defaultTargetRef.current);
    ctrl.update();
    applyViewRef.current();
    setCameraReadout("reset");
  }, []);

  const zoomBy = useCallback((factor: number) => {
    const cam = perspCameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const offset = cam.position.clone().sub(ctrl.target).multiplyScalar(factor);
    cam.position.copy(ctrl.target.clone().add(offset));
    ctrl.update();
    applyViewRef.current();
    setCameraReadout(`zoom:${cam.position.length().toFixed(1)}`);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !parsed.scenePlan) return;

    const planData = parsed.scenePlan;
    const paintHex = parsed.paintHex;

    let renderer: UnifiedWebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let unmountObject: (() => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let disposed = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setRuntimeStatus("context-lost");
      setRuntimeError("WebGL rendering context was lost.");
    };
    const onContextRestored = () => {
      setRuntimeStatus("ready");
      setRuntimeError(null);
      applyViewRef.current();
      queueMicrotask(() => {
        if (!disposed) setRendered(true);
      });
    };

    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    try {
      const rect = container.getBoundingClientRect();
      const width = Math.max(280, Math.floor(rect.width || 640));
      const height = Math.max(280, Math.floor(rect.height || 400));
      sizeRef.current = { width, height };

      renderer = new UnifiedWebGLRenderer({
        canvas,
        width,
        height,
        backgroundHex: "#F7F6F0",
      });
      rendererRef.current = renderer;

      const group = parsed.archModel
        ? buildArchitecturalBuildingGroup(parsed.archModel, { paintHex, showEdges: true })
        : buildAssemblyFromScenePlan(planData, { paintHex });

      groupRef.current = group;
      const box = new THREE.Box3().setFromObject(group);
      boundsRef.current = box;

      unmountObject = renderer.mountInteractiveObject(group);

      const preset =
        planData.category === "vehicle"
          ? UNIFIED_CAMERA_PRESETS["front-three-quarter"]
          : UNIFIED_CAMERA_PRESETS.perspective;

      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 1);

      const perspCamera = new THREE.PerspectiveCamera(preset.fovDeg, width / height, 0.1, 200);
      if (parsed.archModel) {
        const dist = maxDim * 1.42;
        perspCamera.position.set(center.x + dist * 0.72, center.y + dist * 0.45, center.z + dist * 0.78);
        defaultTargetRef.current.copy(center);
      } else {
        perspCamera.position.set(...preset.position);
        defaultTargetRef.current.set(...preset.target);
      }
      defaultCameraPosRef.current.copy(perspCamera.position);
      perspCameraRef.current = perspCamera;

      const orthoCamera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
      orthoCameraRef.current = orthoCamera;

      controls = new OrbitControls(perspCamera, canvas);
      controls.target.copy(defaultTargetRef.current);
      controls.enableDamping = false;
      controls.enablePan = true;
      controls.enableZoom = true;
      controls.update();
      controlsRef.current = controls;

      controls.addEventListener("change", () => {
        applyViewRef.current();
      queueMicrotask(() => {
        if (!disposed) setRendered(true);
      });
      });
      applyViewRef.current();
      queueMicrotask(() => {
        if (!disposed) setRendered(true);
      });

      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || !renderer || renderer.isDisposed()) return;
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        const h = Math.max(280, Math.floor(entry.contentRect.height));
        sizeRef.current = { width: w, height: h };
        renderer.resize(w, h);
        applyViewRef.current();
      queueMicrotask(() => {
        if (!disposed) setRendered(true);
      });
      });
      resizeObserver.observe(container);
    } catch (err) {
      const msg =
        err instanceof UnsupportedWebGLError
          ? err.message
          : `Failed to render 3D artifact: ${err instanceof Error ? err.message : String(err)}`;
      queueMicrotask(() => {
        if (!disposed) {
          setRuntimeStatus("error");
          setRuntimeError(msg);
        }
      });
    }

    return () => {
      disposed = true;
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      resizeObserver?.disconnect();
      controls?.dispose();
      unmountObject?.();
      renderer?.dispose();
      rendererRef.current = null;
      groupRef.current = null;
    };
  }, [artifactId, parsed]);

  useEffect(() => {
    applyViewAndRender();
  }, [applyViewAndRender]);

  const arch = parsed.archModel;
  const currentFloorRooms = arch ? arch.rooms.filter((r) => r.floor === activeFloor) : [];
  const totalH = arch ? arch.overallDimensionsMetres[1].toFixed(2) : "6.00";
  const totalW = arch ? arch.overallDimensionsMetres[0].toFixed(2) : "12.00";
  const totalD = arch ? arch.overallDimensionsMetres[2].toFixed(2) : "8.00";

  return (
    <div className="relative flex flex-1 flex-col">
      <div
        ref={containerRef}
        data-testid="artifact-3d-viewport"
        data-status={status}
        data-rendered={rendered ? "true" : "false"}
        data-view-mode={viewMode}
        data-paint-hex={activePaintHex}
        data-camera-state={cameraReadout}
        data-section-offset={viewMode === "Section" ? sectionOffset.toFixed(2) : undefined}
        className="relative min-h-[calc(100dvh-5rem)] w-full flex-1 overflow-hidden bg-[#F7F6F0]"
      >
        <canvas
          ref={canvasRef}
          data-testid="artifact-3d-canvas"
          aria-label={`Architectural ${viewMode} viewport`}
          className={`block h-full w-full ${viewMode === "3D" ? "cursor-grab active:cursor-grabbing" : "cursor-default"}`}
        />

        {status === "ready" && viewMode === "3D" && (
          <div
            role="group"
            aria-label="3D camera controls"
            className="absolute right-3 top-14 flex items-center gap-1 rounded-xl border border-[#27352D]/15 bg-[#F7F6F0]/95 p-1 shadow-sm"
          >
            <button type="button" aria-label="Zoom In" title="Zoom In" onClick={() => zoomBy(0.82)} className="min-h-9 min-w-9 rounded-lg px-2 text-sm font-medium text-[#27352D] hover:bg-[#27352D]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#27352D]">+</button>
            <button type="button" aria-label="Zoom Out" title="Zoom Out" onClick={() => zoomBy(1.22)} className="min-h-9 min-w-9 rounded-lg px-2 text-sm font-medium text-[#27352D] hover:bg-[#27352D]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#27352D]">−</button>
            <button type="button" aria-label="Fit Model" title="Fit Model" onClick={fitToBounds} className="min-h-9 rounded-lg px-2 text-xs font-medium text-[#27352D] hover:bg-[#27352D]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#27352D]">Fit</button>
            <button type="button" aria-label="Reset Camera" title="Reset Camera" onClick={resetCamera} className="min-h-9 rounded-lg px-2 text-xs font-medium text-[#27352D] hover:bg-[#27352D]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#27352D]">Reset</button>
          </div>
        )}

        {/* Subtle architectural dimension annotations for orthographic views */}
        {status === "ready" && arch && (viewMode === "Front" || viewMode === "Side") && (
          <div
            data-testid="elevation-dimension-callout"
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-[#27352D]/20 bg-[#F7F6F0]/90 px-2 py-1 text-[11px] font-medium text-[#27352D]"
          >
            ↕ {totalH} m
          </div>
        )}

        {status === "ready" && arch && viewMode === "Section" && (
          <div
            data-testid="section-dimension-callout"
            className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded border border-[#27352D]/20 bg-[#F7F6F0]/90 px-2 py-1.5 text-[11px] font-medium text-[#27352D]"
          >
            <span>Total: {totalH} m</span>
            {arch.levels.map((lvl) => (
              <span key={lvl.floor} className="text-[10px] text-[#777B72]">
                {lvl.label}: {lvl.heightM.toFixed(2)} m
              </span>
            ))}
          </div>
        )}

        {status === "ready" && arch && viewMode === "Plan" && (
          <>
            <div
              data-testid="plan-dimension-callout"
              className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded border border-[#27352D]/20 bg-[#F7F6F0]/90 px-2.5 py-0.5 text-[11px] font-medium text-[#27352D]"
            >
              ↔ {totalW} m × {totalD} m
            </div>
            <div
              data-testid="plan-room-legend"
              className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap justify-center gap-1.5"
            >
              {currentFloorRooms.map((room) => (
                <span
                  key={room.id}
                  className="rounded border border-[#27352D]/20 bg-[#F7F6F0]/92 px-2 py-0.5 text-[10px] font-medium text-[#27352D]"
                >
                  {room.name} ({room.width.toFixed(1)}×{room.depth.toFixed(1)}m)
                </span>
              ))}
            </div>
          </>
        )}

        {(status === "empty" || status === "error" || status === "context-lost") && (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#F7F6F0]/95 p-6 text-center"
          >
            <span className="text-xs font-semibold uppercase tracking-wider text-[#27352D]">
              {status === "context-lost" ? "WebGL Context Lost" : "3D Preview Unavailable"}
            </span>
            <p className="max-w-md text-xs text-[#777B72]">{errorMessage}</p>
          </div>
        )}
      </div>

      {/* Contextual controls: Plan floor switcher or Section cut slider */}

      {viewMode === "Plan" && arch && arch.levels.length > 1 && onActiveFloorChange && (
        <div className="flex items-center justify-center gap-2 text-xs">
          {arch.levels.map((lvl) => (
            <button
              key={lvl.floor}
              type="button"
              onClick={() => onActiveFloorChange(lvl.floor)}
              className={`min-h-[32px] rounded-md border px-3 py-1 text-[11px] font-medium ${
                activeFloor === lvl.floor
                  ? "border-[#27352D] bg-[#27352D] text-[#F7F6F0]"
                  : "border-[#27352D]/20 bg-white/80 text-[#27352D]"
              }`}
            >
              {lvl.label}
            </button>
          ))}
        </div>
      )}

      {viewMode === "Section" && onSectionOffsetChange && (
        <div className="flex flex-wrap items-center justify-center gap-3 px-2 text-xs">
          <label htmlFor="section-cut-slider" className="text-[11px] font-medium text-[#27352D]">
            Section Cut Z: {sectionOffset.toFixed(2)} m
          </label>
          <input
            id="section-cut-slider"
            data-testid="section-cut-slider"
            type="range"
            min={-3.5}
            max={3.5}
            step={0.25}
            value={sectionOffset}
            onChange={(e) => onSectionOffsetChange(Number(e.target.value))}
            className="h-1.5 w-44 accent-[#27352D]"
          />
        </div>
      )}
    </div>
  );
}
