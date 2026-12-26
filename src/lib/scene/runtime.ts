import * as THREE from "three";
import {
  SCENE_COORDINATE_UNITS,
  SceneManifest,
  type SceneAssetNode,
  type WorldBounds,
} from "./manifest";
import {
  RepresentationRegistry,
  createDefaultRegistry,
  type AdapterLoadOptions,
  type LoadedAssetHandle,
} from "./registry";

export type RuntimeAssetStatus = "loading" | "ready" | "error";

export type RuntimeAssetEntry = {
  id: string;
  representation: SceneAssetNode["representation"];
  status: RuntimeAssetStatus;
  visible: boolean;
  handle?: LoadedAssetHandle;
  bounds?: WorldBounds;
  errors: string[];
};

export type RuntimeLoadSummary = {
  ok: boolean;
  loadedIds: string[];
  failedIds: string[];
  errors: Record<string, string[]>;
};

/**
 * Minimal unified scene runtime for Phase 2B (canonical-geometry only).
 * Manages a single `THREE.Group` root, per-asset lifecycle/visibility/bounds,
 * failure isolation, and idempotent disposal.
 */
export class UnifiedSceneRuntime {
  readonly root: THREE.Group;
  private readonly registry: RepresentationRegistry;
  private readonly defaultOptions: AdapterLoadOptions;
  private readonly assets = new Map<string, RuntimeAssetEntry>();
  private readonly inflight = new Map<string, { token: symbol; controller: AbortController }>();
  private disposed = false;

  constructor(
    registry: RepresentationRegistry = createDefaultRegistry(),
    defaultOptions: AdapterLoadOptions = {},
  ) {
    this.registry = registry;
    this.defaultOptions = defaultOptions;
    this.root = new THREE.Group();
    this.root.name = "studio-unified-scene";
  }

  async loadManifest(manifest: SceneManifest): Promise<RuntimeLoadSummary> {
    if (this.disposed) {
      return { ok: false, loadedIds: [], failedIds: [], errors: { runtime: ["Runtime has been disposed."] } };
    }
    const parsed = SceneManifest.safeParse(manifest);
    if (!parsed.success) {
      return {
        ok: false,
        loadedIds: [],
        failedIds: [],
        errors: { manifest: parsed.error.issues.map((i) => `${i.path.join(".") || "manifest"}: ${i.message}`) },
      };
    }

    this.clearAssets();
    this.root.name = parsed.data.id;

    const results = await Promise.all(parsed.data.assets.map((node) => this.addAsset(node)));
    const loadedIds: string[] = [];
    const failedIds: string[] = [];
    const errors: Record<string, string[]> = {};

    for (const entry of results) {
      if (entry.status === "ready") {
        loadedIds.push(entry.id);
      } else {
        failedIds.push(entry.id);
        errors[entry.id] = entry.errors;
      }
    }

    return {
      ok: failedIds.length === 0,
      loadedIds,
      failedIds,
      errors,
    };
  }

  async addAsset(node: SceneAssetNode): Promise<RuntimeAssetEntry> {
    if (this.disposed) {
      return {
        id: node.id,
        representation: node.representation,
        status: "error",
        visible: false,
        errors: ["Runtime has been disposed."],
      };
    }
    if (this.assets.has(node.id)) {
      return {
        id: node.id,
        representation: node.representation,
        status: "error",
        visible: false,
        errors: [`Duplicate asset id '${node.id}' already exists in runtime.`],
      };
    }

    const token = Symbol(node.id);
    const controller = new AbortController();
    this.inflight.set(node.id, { token, controller });

    const loadingEntry: RuntimeAssetEntry = {
      id: node.id,
      representation: node.representation,
      status: "loading",
      visible: true,
      errors: [],
    };
    this.assets.set(node.id, loadingEntry);

    const result = await this.registry.loadAsset(node, {
      ...this.defaultOptions,
      signal: controller.signal,
    });

    const active = this.inflight.get(node.id);
    const isStale = this.disposed || !active || active.token !== token || controller.signal.aborted;
    if (isStale) {
      if (result.ok) result.handle.dispose();
      return this.assets.get(node.id) ?? {
        id: node.id,
        representation: node.representation,
        status: "error",
        visible: false,
        errors: ["Asset load was cancelled or superseded."],
      };
    }

    this.inflight.delete(node.id);
    const current = this.assets.get(node.id);
    const visible = current?.visible ?? true;

    if (!result.ok) {
      const errorEntry: RuntimeAssetEntry = {
        id: node.id,
        representation: node.representation,
        status: "error",
        visible,
        errors: result.errors,
      };
      this.assets.set(node.id, errorEntry);
      return errorEntry;
    }

    result.handle.group.visible = visible;
    this.root.add(result.handle.group);

    const readyEntry: RuntimeAssetEntry = {
      id: node.id,
      representation: node.representation,
      status: "ready",
      visible,
      handle: result.handle,
      bounds: result.handle.bounds,
      errors: [],
    };
    this.assets.set(node.id, readyEntry);
    return readyEntry;
  }

  removeAsset(assetId: string): boolean {
    const entry = this.assets.get(assetId);
    const pending = this.inflight.get(assetId);
    if (!entry && !pending) return false;

    if (pending) {
      pending.controller.abort();
      this.inflight.delete(assetId);
    }
    if (entry?.handle) {
      this.root.remove(entry.handle.group);
      entry.handle.dispose();
    }
    this.assets.delete(assetId);
    return true;
  }

  async replaceAsset(node: SceneAssetNode): Promise<RuntimeAssetEntry> {
    this.removeAsset(node.id);
    return this.addAsset(node);
  }

  setVisibility(assetId: string, visible: boolean): boolean {
    const entry = this.assets.get(assetId);
    if (!entry) return false;
    entry.visible = visible;
    if (entry.handle) {
      entry.handle.group.visible = visible;
    }
    return true;
  }

  getAsset(assetId: string): RuntimeAssetEntry | undefined {
    return this.assets.get(assetId);
  }

  getSceneBounds(): WorldBounds | null {
    const readyBounds = [...this.assets.values()]
      .filter((entry) => entry.status === "ready" && entry.bounds !== undefined)
      .map((entry) => entry.bounds!);

    if (readyBounds.length === 0) return null;

    const min: [number, number, number] = [
      Math.min(...readyBounds.map((b) => b.min[0])),
      Math.min(...readyBounds.map((b) => b.min[1])),
      Math.min(...readyBounds.map((b) => b.min[2])),
    ];
    const max: [number, number, number] = [
      Math.max(...readyBounds.map((b) => b.max[0])),
      Math.max(...readyBounds.map((b) => b.max[1])),
      Math.max(...readyBounds.map((b) => b.max[2])),
    ];

    return {
      mode: "world",
      unit: SCENE_COORDINATE_UNITS,
      min,
      max,
      size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    };
  }

  private clearAssets(): void {
    for (const pending of this.inflight.values()) {
      pending.controller.abort();
    }
    this.inflight.clear();
    for (const entry of this.assets.values()) {
      if (entry.handle) {
        this.root.remove(entry.handle.group);
        entry.handle.dispose();
      }
    }
    this.assets.clear();
    this.root.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearAssets();
  }
}
