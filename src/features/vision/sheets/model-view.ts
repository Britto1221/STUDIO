import * as THREE from "three";
import { createReferenceCamera, defaultOrientation, sizeReferenceCamera } from "@/lib/geometry/camera-views";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import type { Geometry } from "@/lib/vision/schemas";

/** Render a bounded, model-derived exterior view for the presentation, without changing the editor camera. */
export async function presentationModelView(geometry: Geometry): Promise<Blob> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  const geometries = new Set<THREE.BufferGeometry>();
  let built: ReturnType<typeof buildReferenceScene> | undefined;
  try {
    built = buildReferenceScene(geometry, { textures: true, relief: true, library: "/materials", detail: 3 });
    built.object.traverse((node) => { if (node instanceof THREE.Mesh) geometries.add(node.geometry); });
    renderer.setPixelRatio(1);
    renderer.setSize(1280, 960, false);
    renderer.setClearColor(0xf2efe9);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    scene.add(built.object, new THREE.HemisphereLight(0xffffff, 0x776b5d, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(15, 25, 20);
    scene.add(sun);
    const bounds = new THREE.Box3().setFromObject(built.object);
    if (bounds.isEmpty()) throw new Error("The model has no visible geometry to capture.");
    const view = "perspective";
    const camera = createReferenceCamera(bounds, view, defaultOrientation(view, { axis: "x", position: 50, flipped: false }));
    sizeReferenceCamera(camera.camera, 4 / 3, camera.halfFrame, camera.extent);
    await built.ready();
    renderer.render(scene, camera.camera);
    return await new Promise<Blob>((resolve, reject) => renderer.domElement.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The model view could not be captured.")), "image/png"));
  } finally {
    geometries.forEach((item) => item.dispose());
    built?.materials.forEach((item) => item.dispose());
    built?.textures.forEach((item) => item.dispose());
    renderer.dispose();
  }
}
