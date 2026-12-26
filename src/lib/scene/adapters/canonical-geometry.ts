import * as THREE from "three";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { validateGeometry } from "@/lib/geometry/validate";
import type { SceneAssetNode } from "../manifest";
import type { AdapterLoadOptions, AdapterLoadResult, RepresentationAdapter } from "../registry";

/**
 * Canonical architectural geometry adapter.
 * Delegates 100% of mesh/material construction to `buildReferenceScene()`
 * without duplicating geometry logic or modifying Pascal.
 */
export const canonicalGeometryAdapter: RepresentationAdapter = {
  kind: "canonical-geometry",
  canExport: true,

  load(node: SceneAssetNode, options: AdapterLoadOptions = {}): AdapterLoadResult {
    if (node.representation !== "canonical-geometry" || !node.canonicalGeometry) {
      return {
        ok: false,
        assetId: node.id,
        representation: node.representation,
        errors: ["Asset node does not contain a valid canonical-geometry payload."],
      };
    }

    const validation = validateGeometry(node.canonicalGeometry);
    if (!validation.ok) {
      return {
        ok: false,
        assetId: node.id,
        representation: node.representation,
        errors: validation.errors.map((e) => `${e.path}: ${e.message}`),
      };
    }

    const built = buildReferenceScene(node.canonicalGeometry, {
      textures: options.textures,
      relief: options.relief,
      detail: options.detail,
      assets: options.assets,
      library: options.library,
    });

    const group = new THREE.Group();
    group.name = node.id;
    group.userData = {
      assetId: node.id,
      representation: "canonical-geometry",
    };
    group.add(built.object);

    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      built.releaseAssets();
      built.object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
        }
      });
      for (const material of built.materials) material.dispose();
      for (const texture of built.textures) texture.dispose();
      group.clear();
    };

    return {
      ok: true,
      handle: {
        assetId: node.id,
        representation: "canonical-geometry",
        group,
        bounds: node.bounds.world,
        dispose,
      },
    };
  },
};
