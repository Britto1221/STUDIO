import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { attachAutomotiveStudioRig, createPbrMaterial } from "./procedural-assembly";

export class UnsupportedWebGLError extends Error {
  constructor(message = "WebGL rendering context is unavailable in this environment.") {
    super(message);
    this.name = "UnsupportedWebGLError";
  }
}

export type UnifiedCameraPresetName =
  | "front-three-quarter"
  | "side-profile"
  | "rear-three-quarter"
  | "perspective"
  | "aerial"
  | "human-eye";

export interface UnifiedCameraConfig {
  position: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
}

export const UNIFIED_CAMERA_PRESETS: Record<UnifiedCameraPresetName, UnifiedCameraConfig> = {
  "front-three-quarter": { position: [4.1, 1.55, 4.5], target: [0, 0.55, 0], fovDeg: 34 },
  "side-profile": { position: [5.5, 0.95, 0], target: [0, 0.55, 0], fovDeg: 32 },
  "rear-three-quarter": { position: [-4.1, 1.55, -4.5], target: [0, 0.55, 0], fovDeg: 34 },
  perspective: { position: [14, 9, 14], target: [0, 2, 0], fovDeg: 40 },
  aerial: { position: [0, 28, 18], target: [0, 0, 0], fovDeg: 42 },
  "human-eye": { position: [8, 1.7, 10], target: [0, 1.5, 0], fovDeg: 45 },
};

export interface UnifiedRendererOptions {
  canvas?: HTMLCanvasElement;
  width?: number;
  height?: number;
  backgroundHex?: string;
  exposure?: number;
  antialias?: boolean;
  shadows?: boolean;
}

/**
 * Unified production Three.js WebGL renderer for both architectural and general-purpose `THREE.Object3D` scenes.
 * Reuses a single WebGL context across multiple camera renders and enforces explicit disposal.
 */
export class UnifiedWebGLRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly scene: THREE.Scene;
  private readonly groundPlane: THREE.Mesh;
  private disposed = false;

  constructor(options: UnifiedRendererOptions = {}) {
    if (typeof document === "undefined") {
      throw new UnsupportedWebGLError("DOM document is unavailable; WebGL requires a browser environment.");
    }

    const width = options.width ?? 1280;
    const height = options.height ?? 720;
    const canvas = options.canvas ?? document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: options.antialias ?? true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
    } catch (err) {
      throw new UnsupportedWebGLError(
        `Failed to initialize Three.js WebGLRenderer: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = options.exposure ?? 1.05;
    this.renderer.shadowMap.enabled = options.shadows ?? true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(options.backgroundHex ?? "#F8F6F0");
    this.scene.environment = this.envRT.texture;

    attachAutomotiveStudioRig(this.scene);

    this.groundPlane = new THREE.Mesh(
      new THREE.CircleGeometry(28, 64),
      createPbrMaterial("studio-ground", "#EAE6DC"),
    );
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.receiveShadow = true;
    this.scene.add(this.groundPlane);
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.renderer.setSize(w, h, false);
  }

  public mountInteractiveObject(object: THREE.Object3D): () => void {
    if (this.disposed) {
      throw new Error("UnifiedWebGLRenderer has already been disposed.");
    }
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    this.scene.add(object);
    return () => {
      if (!this.disposed) {
        this.scene.remove(object);
      }
    };
  }

  public setBackground(hex: string): void {
    if (this.disposed) return;
    this.scene.background = new THREE.Color(hex);
  }

  public setGroundVisible(visible: boolean): void {
    if (this.disposed) return;
    this.groundPlane.visible = visible;
  }

  public setClippingPlanes(planes: THREE.Plane[]): void {
    if (this.disposed) return;
    this.renderer.clippingPlanes = planes;
  }

  public renderWithCamera(camera: THREE.Camera): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, camera);
  }

  public renderObjectToDataUrl(
    object: THREE.Object3D,
    cameraConfig: UnifiedCameraConfig,
  ): string {
    if (this.disposed) {
      throw new Error("UnifiedWebGLRenderer has already been disposed.");
    }

    const size = this.renderer.getSize(new THREE.Vector2());
    const camera = new THREE.PerspectiveCamera(cameraConfig.fovDeg, size.x / size.y, 0.1, 200);
    camera.position.set(...cameraConfig.position);
    camera.lookAt(...cameraConfig.target);

    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    this.scene.add(object);
    this.renderer.render(this.scene, camera);
    const dataUrl = this.renderer.domElement.toDataURL("image/png");
    this.scene.remove(object);
    return dataUrl;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.groundPlane.geometry.dispose();
    if (Array.isArray(this.groundPlane.material)) {
      this.groundPlane.material.forEach((m) => m.dispose());
    } else {
      this.groundPlane.material.dispose();
    }
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.disposed = true;
  }
}
