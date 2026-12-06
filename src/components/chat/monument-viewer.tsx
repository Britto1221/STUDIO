"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { fitMonumentPerspective, loadMonumentScene, monumentPartAtHit, monumentPartBounds, type MonumentScene } from "@/lib/architecture/monument-scene";
import { createReferenceCamera, defaultOrientation, sizeReferenceCamera, type ReferenceView } from "@/lib/geometry/camera-views";
import { exportSceneGlb } from "@/features/vision/export/model";

export function MonumentViewer({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MonumentScene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<((view: ReferenceView, bounds?: THREE.Box3) => void) | null>(null);
  const selectedBounds = useRef<THREE.Box3 | null>(null);
  const renderRef = useRef<(() => void) | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState("");
  const [canFitSelected, setCanFitSelected] = useState(false);
  const [view, setView] = useState<ReferenceView | null>("perspective");

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let stopped = false;
    let cleanup = () => {};
    void (async () => {
      try {
        const monument = await loadMonumentScene(id, "high");
        if (stopped) return;
        const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.setSize(container.clientWidth, container.clientHeight);
        container.append(renderer.domElement);
        rendererRef.current = renderer;
        sceneRef.current = monument;
        cleanup = () => { renderer.dispose(); renderer.domElement.remove(); rendererRef.current = null; sceneRef.current = null; };
        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#ebece8");
        scene.add(monument.root, new THREE.HemisphereLight(0xffffff, 0x736653, 2));
        const sun = new THREE.DirectionalLight(0xffffff, 2);
        sun.position.set(100, 200, 150);
        scene.add(sun);
        const bounds = new THREE.Box3().setFromObject(monument.root);
        if (bounds.isEmpty()) throw new Error("The source builder returned no visible geometry.");
        const subject = monument.subjectBounds ?? bounds;
        const subjectOrientation = monument.subjectView ?? defaultOrientation("perspective", { axis: "x", position: 50, flipped: false });
        let setup = createReferenceCamera(subject, "perspective", subjectOrientation);
        let camera = setup.camera;
        sizeReferenceCamera(camera, Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1), setup.halfFrame, setup.extent);
        if (camera instanceof THREE.PerspectiveCamera) fitMonumentPerspective(camera, setup.target, subject);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.copy(setup.target);
        controls.enableDamping = true;
        controls.update();
        const clearPreset = () => setView(null);
        controls.addEventListener("start", clearPreset);
        let frame = 0;
        let disposed = false;
        renderRef.current = () => renderer.render(scene, camera);
        const draw = () => { frame = 0; if (disposed) return; controls.update(); renderer.render(scene, camera); };
        const requestDraw = () => { if (!disposed && !frame) frame = requestAnimationFrame(draw); };
        controls.addEventListener("change", requestDraw);
        cameraRef.current = (view, focus = subject) => {
          setup = createReferenceCamera(focus, view, view === "perspective" && focus === subject ? subjectOrientation : defaultOrientation(view, { axis: "x", position: 50, flipped: false }));
          camera = setup.camera;
          sizeReferenceCamera(camera, Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1), setup.halfFrame, setup.extent);
          if (camera instanceof THREE.PerspectiveCamera) fitMonumentPerspective(camera, setup.target, focus);
          controls.object = camera;
          controls.target.copy(setup.target);
          controls.update();
          requestDraw();
        };
        const resize = () => { sizeReferenceCamera(camera, Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1), setup.halfFrame, setup.extent); renderer.setSize(container.clientWidth, container.clientHeight); requestDraw(); };
        const observer = new ResizeObserver(resize);
        observer.observe(container);
        const click = (event: MouseEvent) => {
          const rect = renderer.domElement.getBoundingClientRect();
          const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
          const ray = new THREE.Raycaster();
          ray.setFromCamera(pointer, camera);
          const hit = ray.intersectObject(monument.root, true)[0];
          const part = hit ? monumentPartAtHit(monument, hit) : null;
          selectedBounds.current = part ? monumentPartBounds(monument, part) : null;
          setCanFitSelected(Boolean(selectedBounds.current));
          setSelected(hit ? part ?? "Unlabelled source geometry" : "");
        };
        renderer.domElement.addEventListener("click", click);
        const contextLost = (event: Event) => { event.preventDefault(); setReady(false); setError("The 3D graphics context was lost. Close and reopen the model to retry."); };
        renderer.domElement.addEventListener("webglcontextlost", contextLost);
        requestDraw();
        setReady(true);
        cleanup = () => { disposed = true; cancelAnimationFrame(frame); observer.disconnect(); renderer.domElement.removeEventListener("click", click); renderer.domElement.removeEventListener("webglcontextlost", contextLost); controls.removeEventListener("change", requestDraw); controls.removeEventListener("start", clearPreset); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); cameraRef.current = null; renderRef.current = null; selectedBounds.current = null; sceneRef.current = null; rendererRef.current = null; };
      } catch (reason) {
        cleanup();
        if (!stopped) setError(reason instanceof Error ? reason.message : "Could not open this monument.");
      }
    })();
    return () => { stopped = true; cleanup(); };
  }, [id]);

  async function download() {
    if (!sceneRef.current) return;
    try {
      const blob = await exportSceneGlb(sceneRef.current.root);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `${id}.glb`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not export this model."); }
  }
  function capture() {
    if (!rendererRef.current) return;
    renderRef.current?.();
    const link = document.createElement("a");
    link.href = rendererRef.current.domElement.toDataURL("image/png"); link.download = `${id}.png`; link.click();
  }

  return <div role="dialog" aria-modal="true" aria-label={`${title} 3D model viewer`} className="fixed inset-0 z-50 flex h-dvh flex-col bg-canvas text-ink">
    <header className="flex flex-wrap items-center gap-2 border-b border-line p-3">
      <h2 className="mr-auto font-medium">{title}</h2>
      <button type="button" disabled={!ready} onClick={capture} className="rounded border border-line px-3 py-2">Capture PNG</button>
      <button type="button" disabled={!ready} onClick={() => void download()} className="rounded border border-line px-3 py-2">Export GLB</button>
      <button type="button" onClick={onClose} className="rounded border border-line px-3 py-2">Close</button>
    </header>
    {error ? <p role="alert" className="p-3">{error}</p> : null}
    {!ready && !error ? <p role="status" className="p-3">Building source model…</p> : null}
    <div ref={host} className="min-h-0 flex-1" style={{ touchAction: "none" }} />
    <nav aria-label="Model views" className="flex gap-2 overflow-x-auto border-t border-line px-3 py-2">
      <button type="button" disabled={!ready} onClick={() => { if (sceneRef.current) cameraRef.current?.("perspective", new THREE.Box3().setFromObject(sceneRef.current.root)); setView("perspective"); }} className="min-h-11 shrink-0 rounded border border-line px-3">Fit site</button>
      <button type="button" disabled={!ready} onClick={() => { cameraRef.current?.("perspective"); setView("perspective"); }} className="min-h-11 shrink-0 rounded border border-line px-3">Fit monument</button>
      <button type="button" disabled={!ready || !canFitSelected} onClick={() => { if (selectedBounds.current) { cameraRef.current?.("perspective", selectedBounds.current); setView("perspective"); } }} className="min-h-11 shrink-0 rounded border border-line px-3">Fit selected</button>
      {([['perspective', '3D'], ['front', 'Front'], ['rear', 'Rear'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['isometric', 'Isometric'], ['aerial', 'Aerial']] as const).map(([preset, label]) =>
        <button key={preset} type="button" disabled={!ready} aria-pressed={view === preset} onClick={() => { cameraRef.current?.(preset); setView(preset); }} className="min-h-11 shrink-0 rounded border border-line px-3 aria-pressed:bg-raised">{label}</button>)}
    </nav>
    <footer className="flex flex-wrap justify-between gap-2 border-t border-line p-3 text-sm">
      <span>{selected || "Drag to orbit. Select a labelled part to inspect it."}</span>
      <a href="https://github.com/amananandrai/monuments-of-india/tree/367d134e375ae20100b2e9b9c0726a014dfe02b4" target="_blank" rel="noopener noreferrer" className="underline">Monuments of India · Aman Anand Rai · MIT</a>
    </footer>
  </div>;
}
