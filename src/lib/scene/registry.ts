import type * as THREE from "three";
import {
  UnsupportedRepresentationError,
  assertSupportedRepresentation,
  isSupportedRepresentation,
  type RepresentationKind,
  type SceneAssetNode,
  type WorldBounds,
} from "./manifest";
import { canonicalGeometryAdapter } from "./adapters/canonical-geometry";

export type AdapterLoadOptions = {
  textures?: boolean;
  relief?: boolean;
  detail?: 1 | 2 | 3 | 4;
  assets?: boolean;
  library?: string;
  signal?: AbortSignal;
};

export type LoadedAssetHandle = {
  assetId: string;
  representation: RepresentationKind;
  group: THREE.Group;
  bounds?: WorldBounds;
  dispose(): void;
};

export type AdapterLoadResult =
  | { ok: true; handle: LoadedAssetHandle }
  | { ok: false; assetId: string; representation: RepresentationKind; errors: string[] };

export interface RepresentationAdapter {
  readonly kind: RepresentationKind;
  readonly canExport: boolean;
  load(node: SceneAssetNode, options?: AdapterLoadOptions): Promise<AdapterLoadResult> | AdapterLoadResult;
}

/**
 * Maps `RepresentationKind` to runtime adapters while enforcing fail-closed
 * gating against `RUNTIME_SUPPORTED_REPRESENTATIONS`.
 */
export class RepresentationRegistry {
  private readonly adapters = new Map<RepresentationKind, RepresentationAdapter>();

  register(adapter: RepresentationAdapter, options: { allowUnsupported?: boolean } = {}): this {
    if (!options.allowUnsupported) {
      assertSupportedRepresentation(adapter.kind);
    }
    this.adapters.set(adapter.kind, adapter);
    return this;
  }

  has(kind: RepresentationKind): boolean {
    return isSupportedRepresentation(kind) && this.adapters.has(kind);
  }

  resolve(kind: RepresentationKind): RepresentationAdapter {
    assertSupportedRepresentation(kind);
    const adapter = this.adapters.get(kind);
    if (!adapter) {
      throw new UnsupportedRepresentationError(kind);
    }
    return adapter;
  }

  async loadAsset(node: SceneAssetNode, options?: AdapterLoadOptions): Promise<AdapterLoadResult> {
    if (!isSupportedRepresentation(node.representation)) {
      return {
        ok: false,
        assetId: node.id,
        representation: node.representation,
        errors: [`Representation '${node.representation}' is not supported at runtime.`],
      };
    }
    const adapter = this.adapters.get(node.representation);
    if (!adapter) {
      return {
        ok: false,
        assetId: node.id,
        representation: node.representation,
        errors: [`No runtime adapter is registered for '${node.representation}'.`],
      };
    }
    try {
      return await adapter.load(node, options);
    } catch (cause) {
      return {
        ok: false,
        assetId: node.id,
        representation: node.representation,
        errors: [cause instanceof Error ? cause.message : "Failed to load asset."],
      };
    }
  }
}

export function createDefaultRegistry(): RepresentationRegistry {
  return new RepresentationRegistry().register(canonicalGeometryAdapter);
}
