"use client";

// Pascal's own viewer on the canonical model. The scene is built from the same Geometry the Three.js view
// draws, so both views show one model. Pascal needs WebGPU or WebGL2; when it cannot start, the caller
// keeps the Three.js view, and this component says so instead of showing an empty frame.

import { acquireSceneReadOnlyLease, type AnyNode, type AnyNodeId, loadPlugin, sceneRegistry, useScene } from "@pascal-app/core";
import { renderPlugin } from "@pascal-app/nodes/render";
import { SceneEnvironment, useViewer, Viewer } from "@pascal-app/viewer";
import { OrbitControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { Box3, Group, Mesh, PerspectiveCamera, Sphere, Vector3 } from "three";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { pascalSceneFromGeometry, type PascalScene } from "@/lib/pascal/scene";
import type { Geometry } from "@/lib/vision/schemas";

// Frames the building once Pascal has built its meshes: the camera looks at the bounding box from above.
// Pascal builds walls and slabs over a few frames, so this waits until the box is not empty.
export function FrameScene({ buildingId }: { buildingId: string }) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const aspect = useThree((state) => state.size.width / Math.max(1, state.size.height));
  const controls = useThree((state) => state.controls) as { target: Vector3; update(): void } | null;
  useEffect(() => {
    let frame = 0;
    let cancelled = false;
    const tryFrame = () => {
      if (cancelled) return;
      // Only the building's own meshes: the scene also holds the sky, ground and sun helpers.
      const target = sceneRegistry.nodes.get(buildingId as AnyNodeId);
      const box = target ? new Box3().setFromObject(target) : new Box3();
      if (box.isEmpty() && frame++ < 240) return void requestAnimationFrame(tryFrame);
      if (box.isEmpty() || !(camera instanceof PerspectiveCamera)) return;
      const { center: centre, radius } = box.getBoundingSphere(new Sphere());
      const halfVertical = (camera.fov * Math.PI) / 360;
      const halfHorizontal = Math.atan(Math.tan(halfVertical) * Math.max(aspect, 0.1));
      const distance = Math.max(1, radius) * 1.06 / Math.sin(Math.min(halfVertical, halfHorizontal));
      camera.near = 0.1;
      camera.far = Math.max(1000, distance * 20);
      camera.position.copy(new Vector3(0.6, 0.8, 0.6).normalize()).multiplyScalar(distance).add(centre);
      camera.lookAt(centre);
      camera.updateProjectionMatrix();
      if (controls) {
        controls.target.copy(centre);
        controls.update();
      }
    };
    requestAnimationFrame(tryFrame);
    return () => {
      cancelled = true;
    };
  }, [buildingId, scene, camera, controls, aspect]);
  return null;
}

/** Kinds Pascal has no native node for. Studio draws them from the same model inside Pascal's view. */
const EXTENSION_KINDS = new Set(["form", "stair", "pergola"]);

/**
 * Parametric forms and components, drawn stairs and pergolas, built by the shared Three.js scene builder and added to
 * Pascal's canvas, so the Pascal view shows the whole model rather than omitting what Pascal cannot represent.
 */
export function ExtensionLayer({ geometry }: { geometry: Geometry }) {
  const layer = useMemo(() => {
    // Plain colours, as Pascal draws its own nodes without textures.
    const { object, materials, textures } = buildReferenceScene(geometry, { textures: false });
    const group = new Group();
    group.name = "Studio extensions";
    const facadeWalls = new Set(geometry.walls.filter(({ facade }) => facade).map(({ id }) => id));
    for (const child of [...object.children]) {
      if (EXTENSION_KINDS.has(child.userData.kind) || facadeWalls.has(child.name)) group.add(child);
    }
    object.traverse((node) => { if (node instanceof Mesh && !group.getObjectById(node.id)) node.geometry.dispose(); });
    return { group, materials, textures };
  }, [geometry]);
  useEffect(() => () => {
    layer.group.traverse((node) => { if (node instanceof Mesh) node.geometry.dispose(); });
    for (const material of layer.materials) material.dispose();
    for (const texture of layer.textures) texture.dispose();
  }, [layer]);
  return layer.group.children.length ? <primitive object={layer.group} /> : null;
}

/** Pascal's viewer on one canonical model. Reports `onError` when the viewer cannot start, so the caller can fall back. */
export function PascalPreview({ geometry, onError }: { geometry: Geometry; onError?(message: string): void }) {
  const [ready, setReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const scene = useMemo<PascalScene>(() => pascalSceneFromGeometry(geometry), [geometry]);
  const levelId = Object.values(scene.nodes).find((node) => node.type === "level")?.id;
  const buildingId = Object.values(scene.nodes).find((node) => node.type === "building")?.id;

  useEffect(() => {
    let release: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        await loadPlugin(renderPlugin);
        if (cancelled) return;
        release = acquireSceneReadOnlyLease();
        useScene.getState().setScene(scene.nodes as Record<AnyNodeId, AnyNode>, scene.rootNodeIds as AnyNodeId[]);
        if (levelId && buildingId) useViewer.getState().setSelection({ buildingId, levelId, selectedIds: [] });
        setReady(true);
      } catch (cause) {
        if (!cancelled) onError?.(cause instanceof Error ? cause.message : "Pascal's viewer could not start on this device.");
      }
    })();
    return () => {
      cancelled = true;
      release?.();
    };
  }, [scene, levelId, buildingId, onError]);

  if (!ready || !buildingId) return <p className="text-sm text-ink-muted" role="status">Starting Pascal&apos;s viewer…</p>;
  return (
    <div className="grid gap-2">
      <div className="relative h-[60vh] min-h-80 overflow-hidden rounded-lg border border-line bg-raised" data-pascal-viewer>
        <div className="absolute inset-0">
          <Viewer
            // Pascal's material textures load from its own CDN (editor.pascal.app), which the CSP does not allow and the
            // app does not depend on. Materials keep their colours; the 3D studio draws its own surface textures.
            defaultRender={{ shading: "rendered", textures: false }}
            onSceneReadyChange={setSceneReady}
            sceneReadyMaxWaitMs={15_000}
            renderContext="viewer"
            sceneReadyKey={`pascal-${geometry.revision ?? 0}`}
            selectionManager="custom"
            useBvh={false}
            onRenderError={(cause) => onError?.(cause instanceof Error ? cause.message : "Pascal's viewer could not render the model.")}
          >
            <SceneEnvironment />
            <ExtensionLayer geometry={geometry} />
            <OrbitControls makeDefault />
            <FrameScene buildingId={buildingId} />
          </Viewer>
        </div>
      </div>
      <p className="text-xs text-ink-muted" data-testid="pascal-preview-status">{sceneReady ? "Scene ready." : "Scene not ready yet."}</p>
      {scene.unsupported.length ? (
        <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted" aria-label="Drawn by Studio inside the Pascal view">
          {scene.unsupported.map((item) => <li key={`${item.kind}-${item.id}`}>{item.kind}: {item.reason}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
