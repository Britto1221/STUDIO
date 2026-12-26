import { z } from "zod";
import { formBounds } from "@/lib/architecture/inspect";
import { convertGeometry } from "@/lib/geometry/units";
import { wallPath } from "@/lib/geometry/wall-path";
import { Geometry } from "@/lib/vision/schemas";

/**
 * Representation-aware scene contract for Studio.
 *
 * Coordinate & Transform Contract:
 * - Handedness: Right-handed Cartesian coordinate system (`right-handed-y-up`).
 * - Up axis: `+Y` is vertical up; `+X` is right; `+Z` is toward the viewer
 *   (plan `[x, y]` maps to `[x, 0, -y]`, matching Three.js).
 * - Position units: Metres (`"m"`).
 * - Rotation: Degrees (`"deg"`), intrinsic `"XYZ"` Euler order (`Rx * Ry * Rz`).
 * - Composition order: Scale -> Rotate -> Translate (`T * R * S`).
 * - Reference frame: Because Phase 1 manifests use a flat `assets` array without a parent-child
 *   tree, `transform` is currently local-to-world (asset local origin to scene world metres).
 *   Unresolved/deferred: parent-child hierarchy composition (`T_world = T_parent * T_local`) is
 *   not yet defined and will be specified if/when a scene node hierarchy is introduced.
 * - Bounds space:
 *   - `WorldBounds` are world-space axis-aligned bounding boxes in metres (`"m"`).
 *   - `NormalizedBounds` are dimensionless local-space AABBs (no single `[-1,1]` or `[0,1]`
 *     normalization range is imposed by the schema; never interpret as world metres).
 * - Source units: Assets with differing native units (e.g. `Geometry.units = "mm" | "ft"`)
 *   retain their original payload unchanged and record `assetMetadata.sourceUnits` explicitly.
 */
export const SCENE_COORDINATE_SYSTEM = "right-handed-y-up" as const;
export const SCENE_COORDINATE_UNITS = "m" as const;

export const REPRESENTATION_KINDS = [
  "canonical-geometry",
  "glb-mesh",
  "procedural-terrain",
  "gaussian-splat",
  "point-cloud",
] as const;

export const RepresentationKind = z.enum(REPRESENTATION_KINDS);
export type RepresentationKind = z.infer<typeof RepresentationKind>;

/**
 * Representations with verified runtime loader/renderer support.
 * `glb-mesh`, `procedural-terrain`, `gaussian-splat`, and `point-cloud` are recognized
 * manifest representations only and must fail closed when runtime support is required
 * until their runtime loaders and lifecycle tests are implemented.
 */
export const RUNTIME_SUPPORTED_REPRESENTATIONS: ReadonlySet<RepresentationKind> = new Set<RepresentationKind>([
  "canonical-geometry",
]);

export function isSupportedRepresentation(kind: RepresentationKind): boolean {
  return RUNTIME_SUPPORTED_REPRESENTATIONS.has(kind);
}

export class UnsupportedRepresentationError extends Error {
  constructor(public readonly representation: RepresentationKind) {
    super(`Representation "${representation}" is recognized in the manifest schema but is not supported at runtime.`);
    this.name = "UnsupportedRepresentationError";
  }
}

export function assertSupportedRepresentation(kind: RepresentationKind): void {
  if (!isSupportedRepresentation(kind)) {
    throw new UnsupportedRepresentationError(kind);
  }
}

const FiniteNumber = z.number().finite();
export const Vector3Tuple = z.tuple([FiniteNumber, FiniteNumber, FiniteNumber]);
export type Vector3Tuple = z.infer<typeof Vector3Tuple>;

export const PositiveScaleTuple = z.tuple([
  z.number().finite().positive(),
  z.number().finite().positive(),
  z.number().finite().positive(),
]);

/**
 * Local-to-world scene transform in right-handed Y-up metres (`T * R * S`).
 * Rotation uses intrinsic XYZ Euler angles in degrees.
 */
export const SceneTransform = z.object({
  position: Vector3Tuple,
  rotation: z.object({
    order: z.literal("XYZ").default("XYZ"),
    unit: z.literal("deg").default("deg"),
    euler: Vector3Tuple,
  }),
  scale: PositiveScaleTuple,
});
export type SceneTransform = z.infer<typeof SceneTransform>;

export const IDENTITY_TRANSFORM: SceneTransform = {
  position: [0, 0, 0],
  rotation: { order: "XYZ", unit: "deg", euler: [0, 0, 0] },
  scale: [1, 1, 1],
};

function validateAabbBox(
  box: { min: Vector3Tuple; max: Vector3Tuple; size: Vector3Tuple },
  ctx: z.RefinementCtx,
) {
  for (let i = 0; i < 3; i++) {
    if (box.min[i] > box.max[i]) {
      ctx.addIssue({
        code: "custom",
        path: ["min", i],
        message: `Bounding box min[${i}] (${box.min[i]}) must be <= max[${i}] (${box.max[i]}).`,
      });
    }
    if (box.size[i] < 0) {
      ctx.addIssue({
        code: "custom",
        path: ["size", i],
        message: `Bounding box size[${i}] (${box.size[i]}) must be non-negative.`,
      });
    }
    const span = box.max[i] - box.min[i];
    const tol = Math.max(1e-6, 1e-6 * Math.max(Math.abs(span), Math.abs(box.size[i])));
    if (box.min[i] <= box.max[i] && Math.abs(span - box.size[i]) > tol) {
      ctx.addIssue({
        code: "custom",
        path: ["size", i],
        message: `Bounding box size[${i}] (${box.size[i]}) must match max[${i}] - min[${i}] (${span}).`,
      });
    }
  }
}

/** Dimensionless local-space normalized AABB; never interpret as world-space metres. */
export const NormalizedBounds = z.object({
  mode: z.literal("normalized"),
  min: Vector3Tuple,
  max: Vector3Tuple,
  size: Vector3Tuple,
}).superRefine(validateAabbBox);
export type NormalizedBounds = z.infer<typeof NormalizedBounds>;

/** World-space axis-aligned bounding box in metres (`"m"`). */
export const WorldBounds = z.object({
  mode: z.literal("world"),
  unit: z.literal(SCENE_COORDINATE_UNITS),
  min: Vector3Tuple,
  max: Vector3Tuple,
  size: Vector3Tuple,
}).superRefine(validateAabbBox);
export type WorldBounds = z.infer<typeof WorldBounds>;

export const AssetBounds = z.object({
  normalized: NormalizedBounds.optional(),
  world: WorldBounds.optional(),
}).refine(
  (bounds) => bounds.normalized !== undefined || bounds.world !== undefined,
  { message: "Asset bounds must provide at least one of 'normalized' or 'world' bounds." },
);
export type AssetBounds = z.infer<typeof AssetBounds>;

export const AssetProvenance = z.enum(["user", "canonical", "ai-generated", "procedural", "mock"]);
export type AssetProvenance = z.infer<typeof AssetProvenance>;

export const ValidationStatus = z.enum(["valid", "warning", "invalid", "unverified"]);
export type ValidationStatus = z.infer<typeof ValidationStatus>;

export const SourceLengthUnit = z.enum(["m", "mm", "cm", "in", "ft"]);
export type SourceLengthUnit = z.infer<typeof SourceLengthUnit>;

export const AssetMetadata = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  sourceUnits: SourceLengthUnit.optional(),
  revision: z.number().int().min(0).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(32).optional(),
  notes: z.string().max(500).optional(),
});
export type AssetMetadata = z.infer<typeof AssetMetadata>;

const NonEmptyId = z.string().trim().min(1).max(80);

function isIdentityTransform(t: SceneTransform): boolean {
  return (
    t.position[0] === 0 && t.position[1] === 0 && t.position[2] === 0 &&
    t.rotation.euler[0] === 0 && t.rotation.euler[1] === 0 && t.rotation.euler[2] === 0 &&
    t.scale[0] === 1 && t.scale[1] === 1 && t.scale[2] === 1
  );
}

export const SceneAssetNode = z.object({
  id: NonEmptyId,
  category: z.string().trim().min(1).max(80),
  representation: RepresentationKind,
  transform: SceneTransform,
  bounds: AssetBounds,
  provenance: AssetProvenance,
  exportable: z.boolean(),
  assetMetadata: AssetMetadata.default({}),
  validationStatus: ValidationStatus,
  canonicalGeometry: Geometry.optional(),
  assetUri: z.string().trim().min(1).max(2048).optional(),
}).superRefine((node, ctx) => {
  if (node.representation === "canonical-geometry") {
    if (!node.canonicalGeometry) {
      ctx.addIssue({
        code: "custom",
        path: ["canonicalGeometry"],
        message: "Assets with representation 'canonical-geometry' must include 'canonicalGeometry'.",
      });
    }
    if (node.assetUri !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["assetUri"],
        message: "Assets with representation 'canonical-geometry' must not include 'assetUri'.",
      });
    }
    if (!isIdentityTransform(node.transform)) {
      ctx.addIssue({
        code: "custom",
        path: ["transform"],
        message: "Assets with representation 'canonical-geometry' must use the identity transform so world bounds remain consistent with geometry.",
      });
    }
  } else if (node.representation === "glb-mesh") {
    if (!node.assetUri) {
      ctx.addIssue({
        code: "custom",
        path: ["assetUri"],
        message: "Assets with representation 'glb-mesh' must include 'assetUri'.",
      });
    }
    if (node.canonicalGeometry !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["canonicalGeometry"],
        message: "Assets with representation 'glb-mesh' must not include 'canonicalGeometry'.",
      });
    }
  } else if (node.canonicalGeometry !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["canonicalGeometry"],
      message: `Assets with representation '${node.representation}' must not include 'canonicalGeometry'.`,
    });
  }
});
export type SceneAssetNode = z.infer<typeof SceneAssetNode>;

/**
 * Directed relationship: `fromAssetId` is the subject/dependent and `toAssetId` is the anchor/target
 * (e.g. `fromAssetId` is `"supported-by"` `toAssetId`).
 */
export const SceneRelationship = z.object({
  id: NonEmptyId,
  fromAssetId: NonEmptyId,
  toAssetId: NonEmptyId,
  kind: z.enum(["supported-by", "attached-to", "adjacent-to", "contains", "aligned-with"]),
});
export type SceneRelationship = z.infer<typeof SceneRelationship>;

export const SceneDependency = z.object({
  assetId: NonEmptyId,
  dependsOnAssetId: NonEmptyId,
  reason: z.string().trim().max(240).optional(),
});
export type SceneDependency = z.infer<typeof SceneDependency>;

export const SceneEnvironment = z.object({
  lightingPreset: z.string().trim().min(1).max(60).optional(),
  backgroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  groundPlane: z.boolean().optional(),
});
export type SceneEnvironment = z.infer<typeof SceneEnvironment>;

export const SceneValidationInfo = z.object({
  status: ValidationStatus,
  issues: z.array(z.string().max(400)).max(200).default([]),
});
export type SceneValidationInfo = z.infer<typeof SceneValidationInfo>;

export const SceneManifest = z.object({
  id: NonEmptyId,
  version: z.literal(1),
  coordinateSystem: z.literal(SCENE_COORDINATE_SYSTEM),
  units: z.literal(SCENE_COORDINATE_UNITS),
  assets: z.array(SceneAssetNode).max(500),
  relationships: z.array(SceneRelationship).max(1000).default([]),
  environment: SceneEnvironment.default({}),
  dependencies: z.array(SceneDependency).max(1000).default([]),
  validation: SceneValidationInfo.default({ status: "unverified", issues: [] }),
}).superRefine((manifest, ctx) => {
  const assetIds = new Set<string>();
  manifest.assets.forEach((asset, index) => {
    if (assetIds.has(asset.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["assets", index, "id"],
        message: `Duplicate asset id '${asset.id}'.`,
      });
    }
    assetIds.add(asset.id);
  });

  const relIds = new Set<string>();
  manifest.relationships.forEach((rel, index) => {
    if (relIds.has(rel.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["relationships", index, "id"],
        message: `Duplicate relationship id '${rel.id}'.`,
      });
    }
    relIds.add(rel.id);
    if (!assetIds.has(rel.fromAssetId)) {
      ctx.addIssue({
        code: "custom",
        path: ["relationships", index, "fromAssetId"],
        message: `Relationship references unknown asset '${rel.fromAssetId}'.`,
      });
    }
    if (!assetIds.has(rel.toAssetId)) {
      ctx.addIssue({
        code: "custom",
        path: ["relationships", index, "toAssetId"],
        message: `Relationship references unknown asset '${rel.toAssetId}'.`,
      });
    }
    if (rel.fromAssetId === rel.toAssetId) {
      ctx.addIssue({
        code: "custom",
        path: ["relationships", index, "toAssetId"],
        message: `Relationship '${rel.id}' cannot reference the same asset '${rel.fromAssetId}' as both source and target.`,
      });
    }
  });

  const depEdges = new Set<string>();
  const adjacency = new Map<string, string[]>();
  manifest.dependencies.forEach((dep, index) => {
    if (!assetIds.has(dep.assetId)) {
      ctx.addIssue({
        code: "custom",
        path: ["dependencies", index, "assetId"],
        message: `Dependency references unknown asset '${dep.assetId}'.`,
      });
    }
    if (!assetIds.has(dep.dependsOnAssetId)) {
      ctx.addIssue({
        code: "custom",
        path: ["dependencies", index, "dependsOnAssetId"],
        message: `Dependency references unknown target asset '${dep.dependsOnAssetId}'.`,
      });
    }
    if (dep.assetId === dep.dependsOnAssetId) {
      ctx.addIssue({
        code: "custom",
        path: ["dependencies", index, "dependsOnAssetId"],
        message: `Asset '${dep.assetId}' cannot depend on itself.`,
      });
    }
    const edgeKey = JSON.stringify([dep.assetId, dep.dependsOnAssetId]);
    if (depEdges.has(edgeKey)) {
      ctx.addIssue({
        code: "custom",
        path: ["dependencies", index],
        message: `Duplicate dependency from '${dep.assetId}' to '${dep.dependsOnAssetId}'.`,
      });
    }
    depEdges.add(edgeKey);
    if (dep.assetId !== dep.dependsOnAssetId && assetIds.has(dep.assetId) && assetIds.has(dep.dependsOnAssetId)) {
      adjacency.set(dep.assetId, [...(adjacency.get(dep.assetId) ?? []), dep.dependsOnAssetId]);
    }
  });

  // Iterative 3-color DFS to detect direct and indirect dependency cycles without recursion.
  const state = new Map<string, "visiting" | "visited">();
  for (const start of adjacency.keys()) {
    if (state.has(start)) continue;
    const stack: { node: string; nextIdx: number }[] = [{ node: start, nextIdx: 0 }];
    state.set(start, "visiting");
    let cycleFound = false;
    while (stack.length > 0 && !cycleFound) {
      const top = stack[stack.length - 1];
      const neighbors = adjacency.get(top.node) ?? [];
      if (top.nextIdx < neighbors.length) {
        const next = neighbors[top.nextIdx++];
        const nextState = state.get(next);
        if (nextState === "visiting") {
          ctx.addIssue({
            code: "custom",
            path: ["dependencies"],
            message: `Dependency cycle detected involving '${top.node}' -> '${next}'.`,
          });
          cycleFound = true;
          break;
        }
        if (!nextState) {
          state.set(next, "visiting");
          stack.push({ node: next, nextIdx: 0 });
        }
      } else {
        state.set(top.node, "visited");
        stack.pop();
      }
    }
    if (cycleFound) break;
  }
});
export type SceneManifest = z.infer<typeof SceneManifest>;

export type ManifestValidationResult =
  | { ok: true; manifest: SceneManifest }
  | { ok: false; errors: string[] };

/**
 * Validates a manifest against the Zod contract and, when `requireRuntimeSupport` is true,
 * fails closed if any asset uses a representation not yet supported at runtime.
 */
export function validateSceneManifest(
  input: unknown,
  options: { requireRuntimeSupport?: boolean } = {},
): ManifestValidationResult {
  const parsed = SceneManifest.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "manifest"}: ${issue.message}`),
    };
  }
  if (options.requireRuntimeSupport) {
    const unsupported = parsed.data.assets
      .filter((asset) => !isSupportedRepresentation(asset.representation))
      .map((asset) => `assets.${asset.id}: representation '${asset.representation}' is not supported at runtime.`);
    if (unsupported.length > 0) {
      return { ok: false, errors: unsupported };
    }
  }
  return { ok: true, manifest: parsed.data };
}

/**
 * Computes world-space building bounds in metres (`"m"`).
 *
 * Included Geometry elements:
 * - `floor`, `walls` (centerline padded by `thickness / 2`), `openings` (vertical span + `recess` on host wall)
 * - `furniture` (oriented rectangle in plan + height)
 * - `forms` (via `formBounds()`; when `form.instances` is present, instances replace the original form in `flushInstances()`, so only instance bounds are included)
 * - `footprints` (non-void outlines + `base..base+height`)
 * - `slabs`, `columns`, `stairs` (padded by `width / 2`), `pergolas` (padded by `width / 2`), `levels`
 * - `roof` (`outline`, `drainage`, and pitched `shed`/`gable` ridge rise above wall/level top)
 *
 * Intentionally excluded:
 * - `siteEvidence` (`boundary`, `paths`) represents surrounding site context, not the building asset envelope.
 */
export function computeCanonicalWorldBounds(geometryInMetres: Geometry): WorldBounds {
  const xs: number[] = [];
  const zs: number[] = [];
  const ys: number[] = [0];

  const pushPlanPoint = ([x, y]: readonly [number, number], pad = 0) => {
    if (pad > 0) {
      xs.push(x - pad, x + pad);
      zs.push(-y - pad, -y + pad);
    } else {
      xs.push(x);
      zs.push(-y);
    }
  };

  for (const pt of geometryInMetres.floor) pushPlanPoint(pt);

  const wallById = new Map<string, Geometry["walls"][number]>();
  let topBuildingY = 0;
  for (const wall of geometryInMetres.walls) {
    wallById.set(wall.id, wall);
    const halfT = wall.thickness / 2;
    for (const pt of wallPath(wall).points()) pushPlanPoint(pt, halfT);
    const base = wall.base ?? 0;
    const top = base + wall.height;
    topBuildingY = Math.max(topBuildingY, top);
    ys.push(base, top);
  }

  for (const opening of geometryInMetres.openings) {
    const host = wallById.get(opening.wallId);
    if (!host) continue;
    const hostBase = host.base ?? 0;
    ys.push(hostBase + opening.sill, hostBase + opening.sill + opening.height);
    if (opening.recess) {
      const path = wallPath(host);
      const t = path.length > 0 ? Math.min(1, Math.max(0, (opening.offset + opening.width / 2) / path.length)) : 0.5;
      const frame = path.frame(t);
      const halfW = opening.width / 2;
      const center: [number, number] = [
        frame.point[0] + frame.normal.x * opening.recess,
        frame.point[1] + frame.normal.y * opening.recess,
      ];
      pushPlanPoint(center, halfW);
    }
  }

  for (const item of geometryInMetres.furniture) {
    const rad = (item.rotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const halfX = (cos * item.w + sin * item.d) / 2;
    const halfY = (sin * item.w + cos * item.d) / 2;
    xs.push(item.x - halfX, item.x + halfX);
    zs.push(-item.y - halfY, -item.y + halfY);
    ys.push(0, item.h);
  }

  for (const form of geometryInMetres.forms ?? []) {
    const b = formBounds(form);
    if (form.instances?.length) {
      const localMinZ = b.minZ - form.base;
      const localMaxZ = b.maxZ - form.base;
      const corners: [number, number][] = [
        [b.minX, b.minY],
        [b.maxX, b.minY],
        [b.maxX, b.maxY],
        [b.minX, b.maxY],
      ];
      for (const inst of form.instances) {
        const k = inst.scale ?? 1;
        const rad = ((inst.rotation ?? 0) * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        for (const [cx, cy] of corners) {
          const sx = cx * k;
          const sy = cy * k;
          const rx = sx * cos - sy * sin + inst.at[0];
          const ry = sx * sin + sy * cos + inst.at[1];
          xs.push(rx);
          zs.push(-ry);
        }
        ys.push(form.base + inst.at[2] + localMinZ * k, form.base + inst.at[2] + localMaxZ * k);
      }
    } else {
      xs.push(b.minX, b.maxX);
      zs.push(-b.maxY, -b.minY);
      ys.push(b.minZ, b.maxZ);
    }
  }

  for (const fp of geometryInMetres.footprints ?? []) {
    if (fp.void) continue;
    for (const pt of fp.outline) pushPlanPoint(pt);
    ys.push(fp.base, fp.base + fp.height);
  }

  for (const slab of geometryInMetres.slabs ?? []) {
    for (const pt of slab.outline) pushPlanPoint(pt);
    ys.push(slab.base, slab.base + slab.thickness);
  }
  for (const col of geometryInMetres.columns ?? []) {
    xs.push(col.at[0] - col.radius, col.at[0] + col.radius);
    zs.push(-col.at[1] - col.radius, -col.at[1] + col.radius);
    ys.push(col.base, col.base + col.height);
  }
  for (const stair of geometryInMetres.stairs ?? []) {
    const halfW = stair.width / 2;
    for (const pt of stair.path) pushPlanPoint(pt, halfW);
    ys.push(stair.base, stair.top);
  }
  for (const pergola of geometryInMetres.pergolas ?? []) {
    const halfW = pergola.width / 2;
    for (const pt of pergola.path) pushPlanPoint(pt, halfW);
    ys.push(pergola.base, pergola.base + pergola.height);
  }
  for (const level of geometryInMetres.levels ?? []) {
    topBuildingY = Math.max(topBuildingY, level.base + level.height);
    ys.push(level.base, level.base + level.height);
  }

  for (const pt of geometryInMetres.roof.outline ?? []) pushPlanPoint(pt);
  for (const route of geometryInMetres.roof.drainage ?? []) {
    for (const pt of route.path) pushPlanPoint(pt);
  }
  if (geometryInMetres.roof.kind === "flat" && topBuildingY > 0) {
    // Flat roof cap extrudes 0.12m above wallTop in reference-scene.ts.
    ys.push(topBuildingY + 0.12);
  } else if ((geometryInMetres.roof.kind === "shed" || geometryInMetres.roof.kind === "gable") && geometryInMetres.roof.pitchDeg > 0 && topBuildingY > 0) {
    const roofRing = geometryInMetres.roof.outline ?? geometryInMetres.floor;
    if (roofRing.length > 0) {
      const axisIdx = geometryInMetres.roof.slopeAxis === "x" ? 0 : 1;
      const coords = roofRing.map((pt) => pt[axisIdx]);
      const span = Math.max(...coords) - Math.min(...coords);
      const run = geometryInMetres.roof.kind === "gable" ? span / 2 : span;
      const rise = run * Math.tan((geometryInMetres.roof.pitchDeg * Math.PI) / 180);
      ys.push(topBuildingY + rise);
    }
  }

  const minX = xs.length ? Math.min(...xs) : 0;
  const maxX = xs.length ? Math.max(...xs) : 0;
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const minZ = zs.length ? Math.min(...zs) : 0;
  const maxZ = zs.length ? Math.max(...zs) : 0;

  return {
    mode: "world",
    unit: SCENE_COORDINATE_UNITS,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}

export type SceneManifestFromGeometryOptions = {
  manifestId?: string;
  assetId?: string;
  category?: string;
  name?: string;
  provenance?: AssetProvenance;
  exportable?: boolean;
};

/**
 * Wraps an existing Studio canonical `Geometry` into a representation-aware `SceneManifest`
 * without mutating or losing any field of the original `Geometry`.
 */
export function sceneManifestFromGeometry(
  geometry: Geometry,
  options: SceneManifestFromGeometryOptions = {},
): SceneManifest {
  const parsed = Geometry.parse(geometry);
  const cloned = structuredClone(parsed);
  const inMetres = convertGeometry(cloned, "m");
  const worldBounds = computeCanonicalWorldBounds(inMetres);

  const asset: SceneAssetNode = {
    id: options.assetId ?? "canonical-building",
    category: options.category ?? "architecture",
    representation: "canonical-geometry",
    transform: structuredClone(IDENTITY_TRANSFORM),
    bounds: { world: worldBounds },
    provenance: options.provenance ?? "canonical",
    exportable: options.exportable ?? true,
    assetMetadata: {
      ...(options.name ? { name: options.name } : {}),
      sourceUnits: cloned.units,
      ...(cloned.revision !== undefined ? { revision: cloned.revision } : {}),
    },
    validationStatus: "valid",
    canonicalGeometry: cloned,
  };

  return SceneManifest.parse({
    id: options.manifestId ?? "studio-scene",
    version: 1,
    coordinateSystem: SCENE_COORDINATE_SYSTEM,
    units: SCENE_COORDINATE_UNITS,
    assets: [asset],
    relationships: [],
    environment: {
      ...(cloned.sceneSettings?.lightingPreset ? { lightingPreset: cloned.sceneSettings.lightingPreset } : {}),
      groundPlane: true,
    },
    dependencies: [],
    validation: { status: "valid", issues: [] },
  });
}

/**
 * Reconstructs a cloned canonical `Geometry` from a `SceneManifest` without mutating the manifest.
 */
export function geometryFromSceneManifest(manifest: SceneManifest, assetId?: string): Geometry | null {
  const target = assetId
    ? manifest.assets.find((asset) => asset.id === assetId)
    : manifest.assets.find((asset) => asset.representation === "canonical-geometry");
  if (!target || target.representation !== "canonical-geometry" || !target.canonicalGeometry) {
    return null;
  }
  return structuredClone(target.canonicalGeometry);
}
