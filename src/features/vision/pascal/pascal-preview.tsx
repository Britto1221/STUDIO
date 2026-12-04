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
import { Box3, PerspectiveCamera, Vector3 } from "three";
import { pascalSceneFromGeometry, type PascalScene } from "@/lib/pascal/scene";
import type { Geometry } from "@/lib/vision/schemas";

// Frames the building once Pascal has built its meshes: the camera looks at the bounding box from above.
// Pascal builds walls and slabs over a few frames, so this waits until the box is not empty.
export function FrameScene({ buildingId }: { buildingId: string }) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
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
      const centre = box.getCenter(new Vector3());
      const size = box.getSize(new Vector3());
      const span = Math.max(size.x, size.y, size.z, 1);
      const distance = (span / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.15;
      camera.near = 0.1;
      camera.far = Math.max(1000, distance * 20);
      camera.position.set(centre.x + distance * 0.6, centre.y + distance * 0.8, centre.z + distance * 0.6);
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
  }, [buildingId, scene, camera, controls]);
  return null;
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
            defaultRender={{ shading: "rendered", textures: false }}
            onSceneReadyChange={setSceneReady}
            renderContext="viewer"
            sceneReadyKey={`pascal-${geometry.revision ?? 0}`}
            selectionManager="custom"
            useBvh={false}
          >
            <SceneEnvironment />
            <OrbitControls makeDefault />
            <FrameScene buildingId={buildingId} />
          </Viewer>
        </div>
      </div>
      <p className="text-xs text-ink-muted" data-testid="pascal-preview-status">{sceneReady ? "Scene ready." : "Scene not ready yet."}</p>
      {scene.unsupported.length ? (
        <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted" aria-label="Not shown in Pascal">
          {scene.unsupported.map((item) => <li key={`${item.kind}-${item.id}`}>{item.kind}: {item.reason}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
