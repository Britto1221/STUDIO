"use client";

// Development lab: mounts Pascal's own viewer (WebGPU renderer, WebGL2 when WebGPU is missing) on the
// scene that pascalSceneFromGeometry builds from the same Geometry the Three.js fallback draws. The
// input is the school plan-a hand trace (tests/fixtures), used only to exercise the viewer; product
// code never reads it. The route is refused in production.

import { acquireSceneReadOnlyLease, type AnyNode, type AnyNodeId, loadPlugin, sceneRegistry, useScene } from "@pascal-app/core";
import { renderPlugin } from "@pascal-app/nodes/render";
import { SceneEnvironment, useViewer, Viewer } from "@pascal-app/viewer";
import { OrbitControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import { buildingFromSketch } from "@/lib/geometry/building";
import { pascalSceneFromGeometry, type PascalScene } from "@/lib/pascal/scene";
import { SketchModel } from "@/lib/vision/schemas";

// Frames the building once Pascal has built its meshes: the camera looks at the bounding box from above.
// Pascal builds walls and slabs over a few frames, so this waits until the box is not empty.
function FrameScene({ buildingId }: { buildingId: string }) {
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
    // Development only: lets the browser check see the scene and camera.
    if (process.env.NODE_ENV !== "production") Object.assign(window, { pascalLab: { scene, camera } });
    requestAnimationFrame(tryFrame);
    return () => {
      cancelled = true;
    };
  }, [buildingId, scene, camera, controls]);
  return null;
}

type Loaded = { scene: PascalScene; levelId: `level_${string}`; buildingId: `building_${string}` };

async function loadScene(): Promise<Loaded> {
  // Dynamic and dev-only: the production bundle never includes the fixture.
  if (process.env.NODE_ENV === "production") throw new Error("The architecture lab is development-only.");
  const trace = (await import("../../../tests/fixtures/sketches/school-plan-a.trace.json")).default;
  const model = SketchModel.parse(trace.model);
  const { geometry } = buildingFromSketch(model, [trace.aspect]);
  if (!geometry) throw new Error("The trace produced no geometry.");
  const scene = pascalSceneFromGeometry(geometry);
  const level = Object.values(scene.nodes).find((node) => node.type === "level");
  const building = Object.values(scene.nodes).find((node) => node.type === "building");
  if (!level || !building) throw new Error("Pascal scene has no level or building.");
  return { scene, levelId: level.id as `level_${string}`, buildingId: building.id as `building_${string}` };
}

export function PascalLab() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sceneReady, setSceneReady] = useState(false);

  useEffect(() => {
    let release: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        await loadPlugin(renderPlugin);
        if (cancelled) return;
        const next = await loadScene();
        release = acquireSceneReadOnlyLease();
        useScene.getState().setScene(next.scene.nodes as Record<AnyNodeId, AnyNode>, next.scene.rootNodeIds as AnyNodeId[]);
        useViewer.getState().setSelection({ buildingId: next.buildingId, levelId: next.levelId, selectedIds: [] });
        setLoaded(next);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Pascal viewer failed to start.");
      }
    })();
    return () => {
      cancelled = true;
      release?.();
    };
  }, []);

  const nodeCount = loaded ? Object.keys(loaded.scene.nodes).length : 0;
  const walls = loaded ? Object.values(loaded.scene.nodes).filter((node) => node.type === "wall").length : 0;

  return (
    <main className="grid gap-4 p-4 sm:p-6">
      <header className="grid gap-1">
        <h1 className="font-display text-2xl text-ink">Architecture lab</h1>
        <p className="text-sm text-ink-muted" data-testid="pascal-lab-status">
          {error ? `Could not start: ${error}` : loaded ? `Pascal scene: ${nodeCount} nodes, ${walls} walls, ${loaded.scene.unsupported.length} items shown by the fallback only.` : "Starting the Pascal viewer…"}
        </p>
      </header>
      <div className="relative h-[70vh] min-h-96 overflow-hidden rounded-lg border border-line bg-raised" data-pascal-viewer>
        {loaded ? (
          <div className="absolute inset-0">
            <Viewer
              defaultRender={{ shading: "rendered", textures: false }}
              onSceneReadyChange={setSceneReady}
              renderContext="viewer"
              sceneReadyKey="school-plan-a"
              selectionManager="custom"
              useBvh={false}
            >
              <SceneEnvironment />
              <OrbitControls makeDefault />
              <FrameScene buildingId={loaded.buildingId} />
            </Viewer>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-ink-muted" data-testid="pascal-lab-ready">{sceneReady ? "Scene ready." : "Scene not ready yet."}</p>
      {loaded ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted" aria-label="Not modelled by Pascal">
          {loaded.scene.unsupported.map((item) => <li key={item.id}>{item.kind}: {item.reason}</li>)}
        </ul>
      ) : null}
    </main>
  );
}
