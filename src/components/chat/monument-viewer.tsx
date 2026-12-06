"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { loadMonumentScene, monumentPartAtHit, type MonumentScene } from "@/lib/architecture/monument-scene";
import { exportSceneGlb } from "@/features/vision/export/model";

export function MonumentViewer({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<MonumentScene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState("");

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
        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#ebece8");
        scene.add(monument.root, new THREE.HemisphereLight(0xffffff, 0x736653, 2));
        const sun = new THREE.DirectionalLight(0xffffff, 2);
        sun.position.set(100, 200, 150);
        scene.add(sun);
        const bounds = new THREE.Box3().setFromObject(monument.root);
        const center = bounds.getCenter(new THREE.Vector3());
        const extent = Math.max(bounds.getSize(new THREE.Vector3()).length(), 1);
        const camera = new THREE.PerspectiveCamera(45, Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1), extent / 10000, extent * 10);
        camera.position.copy(center).add(new THREE.Vector3(extent * 0.65, extent * 0.45, extent * 0.7));
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.target.copy(center);
        controls.enableDamping = true;
        controls.update();
        const resize = () => { camera.aspect = Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1); camera.updateProjectionMatrix(); renderer.setSize(container.clientWidth, container.clientHeight); };
        const observer = new ResizeObserver(resize);
        observer.observe(container);
        const click = (event: MouseEvent) => {
          const rect = renderer.domElement.getBoundingClientRect();
          const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
          const ray = new THREE.Raycaster();
          ray.setFromCamera(pointer, camera);
          const hit = ray.intersectObject(monument.root, true)[0];
          setSelected(hit ? monumentPartAtHit(monument, hit) ?? "Unlabelled source geometry" : "");
        };
        renderer.domElement.addEventListener("click", click);
        let frame = 0;
        const draw = () => { frame = requestAnimationFrame(draw); controls.update(); renderer.render(scene, camera); };
        draw();
        setReady(true);
        cleanup = () => { cancelAnimationFrame(frame); observer.disconnect(); renderer.domElement.removeEventListener("click", click); controls.dispose(); renderer.dispose(); renderer.domElement.remove(); sceneRef.current = null; rendererRef.current = null; };
      } catch (reason) {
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
    <footer className="flex flex-wrap justify-between gap-2 border-t border-line p-3 text-sm">
      <span>{selected || "Drag to orbit. Select a labelled part to inspect it."}</span>
      <a href="https://github.com/amananandrai/monuments-of-india/tree/367d134e375ae20100b2e9b9c0726a014dfe02b4" target="_blank" rel="noopener noreferrer" className="underline">Monuments of India · Aman Anand Rai · MIT</a>
    </footer>
  </div>;
}
