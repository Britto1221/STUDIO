import * as THREE from "three";
import { z } from "zod";
import type { BuildingV2Spec, BuildingV2ValidationReport } from "./interior-building-v2";

export type SceneStrategy = "deterministic-v2" | "bespoke-procedural";

const BESPOKE_INTENT_RE =
  /\b(taj\s*mahal|monument|mausoleum|dome|vault|minaret|pavilion|sculptural|parametric|bridge|reflecting\s*pool|atrium|museum|gallery|landmark|palace|cathedral|temple|opera|iconic|amphitheatre|amphitheater)\b/i;

const DETERMINISTIC_INTENT_RE =
  /\b(residence|house|villa|home|apartment|flat|school|campus|university|office|hospital|clinic|hotel|warehouse|factory|floor\s*plan|bedroom|bedrooms|storey|storeys|story|stories)\b/i;

/**
 * Classifies whether a prompt belongs on the deterministic BuildingV2 engine
 * or the complementary bespoke procedural Three.js scene engine.
 */
export function classifySceneStrategy(prompt: string): SceneStrategy {
  const lower = prompt.toLowerCase();
  if (BESPOKE_INTENT_RE.test(lower)) {
    // A museum/monument/sculptural tower or pavilion with domes/pools uses bespoke geometry
    if (
      /\b(taj\s*mahal|monument|mausoleum|dome|minaret|sculptural|parametric|pavilion|bridge|reflecting\s*pool|atrium|museum|palace|cathedral|temple|opera|landmark)\b/i.test(
        lower,
      )
    ) {
      return "bespoke-procedural";
    }
  }
  if (DETERMINISTIC_INTENT_RE.test(lower)) return "deterministic-v2";
  return "deterministic-v2";
}

export const SceneMaterialKindSchema = z.enum([
  "marble",
  "sandstone",
  "stone",
  "concrete",
  "timber",
  "metal",
  "glass",
  "water",
  "grass",
  "plaster",
]);

export const SceneMaterialSchema = z.object({
  id: z.string().min(1),
  kind: SceneMaterialKindSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1),
  opacity: z.number().min(0.05).max(1).default(1),
  transparent: z.boolean().default(false),
  emissive: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  emissiveIntensity: z.number().min(0).max(5).optional(),
});

export type SceneMaterial = z.infer<typeof SceneMaterialSchema>;

export const BespokePrimitiveKindSchema = z.enum([
  "box",
  "cylinder",
  "cone",
  "sphere",
  "dome",
  "arch",
  "pool",
  "tree",
  "minaret",
  "plinth",
  "torus",
]);

export const BespokeComponentSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  category: z.enum([
    "plinth",
    "massing",
    "dome",
    "tower",
    "minaret",
    "facade",
    "arch",
    "roof",
    "water",
    "landscape",
    "vegetation",
    "structure",
  ]),
  primitive: BespokePrimitiveKindSchema,
  materialId: z.string().min(1),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  rotationY: z.number().finite().default(0),
  dimensions: z.object({
    width: z.number().positive().max(400),
    height: z.number().positive().max(400),
    depth: z.number().positive().max(400),
    radiusTop: z.number().min(0).max(200).optional(),
    radiusBottom: z.number().positive().max(200).optional(),
    taper: z.number().min(0).max(1).optional(),
  }),
  symmetryGroup: z.string().optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});

export type BespokeComponent = z.infer<typeof BespokeComponentSchema>;

export const BespokeCameraPresetSchema = z.object({
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  target: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
});

export const BespokeSceneSpecSchema = z.object({
  schemaVersion: z.literal("1.0"),
  id: z.string().min(1),
  title: z.string().min(1),
  typology: z.enum(["monument", "museum", "sculptural_tower", "pavilion", "bridge", "landscape"]),
  prompt: z.string(),
  symmetryExpected: z.boolean().default(false),
  bounds: z.object({
    widthM: z.number().positive(),
    depthM: z.number().positive(),
    heightM: z.number().positive(),
  }),
  environment: z.object({
    defaultLighting: z.enum(["dawn", "noon", "night"]).default("dawn"),
    groundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#355232"),
    hasWater: z.boolean().default(false),
  }),
  cameras: z.object({
    front: BespokeCameraPresetSchema,
    side: BespokeCameraPresetSchema,
    aerial: BespokeCameraPresetSchema,
    perspective: BespokeCameraPresetSchema,
  }),
  materials: z.array(SceneMaterialSchema).min(1),
  components: z.array(BespokeComponentSchema).min(1),
  designNotes: z.array(z.string()).default([]),
});

export type BespokeSceneSpec = z.infer<typeof BespokeSceneSpecSchema>;

export interface BespokeSceneValidationReport {
  valid: boolean;
  checkedComponents: number;
  duplicateIds: string[];
  missingMaterials: string[];
  outOfBoundsComponents: string[];
  warnings: string[];
  errors: string[];
  computedBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    widthM: number;
    heightM: number;
    depthM: number;
  };
}

/**
 * Unified shared architectural scene representation supporting both
 * deterministic BuildingV2 buildings and bespoke procedural scenes.
 */
export interface ArchitecturalSceneDocument {
  strategy: SceneStrategy;
  id: string;
  title: string;
  typology: string;
  componentCount: number;
  worldBounds: { widthM: number; depthM: number; heightM: number };
  defaultLighting: "dawn" | "noon" | "night";
  deterministicValid: boolean;
  buildingV2?: BuildingV2Spec;
  v2Validation?: BuildingV2ValidationReport;
  bespokeScene?: BespokeSceneSpec;
  bespokeValidation?: BespokeSceneValidationReport;
  traceability: {
    source: "universal-architecture-engine";
    decisionNotes: string[];
  };
}

export function buildingV2ToSharedScene(
  buildingV2: BuildingV2Spec,
  validation: BuildingV2ValidationReport,
): ArchitecturalSceneDocument {
  const floors = buildingV2.floors ?? [];
  const totalHeight = floors.reduce((sum, f) => sum + (f.heightM ?? 3.2), 0);
  const firstFloor = floors[0];
  const widthM = firstFloor?.footprintWidthM ?? 14;
  const depthM = firstFloor?.footprintDepthM ?? 12;

  return {
    strategy: "deterministic-v2",
    id: buildingV2.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "building-v2",
    title: buildingV2.title ?? "Architectural Building",
    typology: buildingV2.typology,
    componentCount:
      validation.checkedRooms + validation.checkedPartitions + validation.checkedStairs,
    worldBounds: { widthM, depthM, heightM: totalHeight },
    defaultLighting: "dawn",
    deterministicValid: validation.valid,
    buildingV2,
    v2Validation: validation,
    traceability: {
      source: "universal-architecture-engine",
      decisionNotes: [
        `Deterministic BuildingV2 (${floors.length} floor(s), ${validation.checkedRooms} room(s))`,
      ],
    },
  };
}

export function bespokeToSharedScene(
  spec: BespokeSceneSpec,
  validation: BespokeSceneValidationReport,
): ArchitecturalSceneDocument {
  return {
    strategy: "bespoke-procedural",
    id: spec.id,
    title: spec.title,
    typology: spec.typology,
    componentCount: spec.components.length,
    worldBounds: {
      widthM: validation.computedBounds.widthM || spec.bounds.widthM,
      depthM: validation.computedBounds.depthM || spec.bounds.depthM,
      heightM: validation.computedBounds.heightM || spec.bounds.heightM,
    },
    defaultLighting: spec.environment.defaultLighting,
    deterministicValid: validation.valid,
    bespokeScene: spec,
    bespokeValidation: validation,
    traceability: {
      source: "universal-architecture-engine",
      decisionNotes: spec.designNotes,
    },
  };
}

const DEFAULT_MATERIALS: SceneMaterial[] = [
  { id: "marble", kind: "marble", color: "#f2ece1", roughness: 0.35, metalness: 0.08, opacity: 1, transparent: false },
  { id: "marble_trim", kind: "marble", color: "#d8cdb8", roughness: 0.42, metalness: 0.1, opacity: 1, transparent: false },
  { id: "sandstone", kind: "sandstone", color: "#a45340", roughness: 0.85, metalness: 0.02, opacity: 1, transparent: false },
  { id: "stone", kind: "stone", color: "#8f8b84", roughness: 0.82, metalness: 0.04, opacity: 1, transparent: false },
  { id: "concrete", kind: "concrete", color: "#cbc6be", roughness: 0.78, metalness: 0.04, opacity: 1, transparent: false },
  { id: "timber", kind: "timber", color: "#8c6239", roughness: 0.68, metalness: 0.03, opacity: 1, transparent: false },
  { id: "metal", kind: "metal", color: "#3d4650", roughness: 0.3, metalness: 0.78, opacity: 1, transparent: false },
  { id: "gold", kind: "metal", color: "#d4af37", roughness: 0.28, metalness: 0.85, opacity: 1, transparent: false },
  { id: "glass", kind: "glass", color: "#7aa8c2", roughness: 0.12, metalness: 0.35, opacity: 0.72, transparent: true },
  { id: "water", kind: "water", color: "#2d6a82", roughness: 0.08, metalness: 0.55, opacity: 0.86, transparent: true },
  { id: "grass", kind: "grass", color: "#355e34", roughness: 0.94, metalness: 0.0, opacity: 1, transparent: false },
  { id: "foliage", kind: "grass", color: "#274a28", roughness: 0.9, metalness: 0.0, opacity: 1, transparent: false },
];

/**
 * Deterministic builder for bespoke procedural architectural scenes.
 * Produces strictly typed, Zod-validated geometry specs with zero arbitrary JS.
 */
export function buildBespokeSceneSpec(
  prompt: string,
  titleOverride?: string,
): BespokeSceneSpec {
  const lower = prompt.toLowerCase();
  const isTaj = /\b(taj\s*mahal|mausoleum|minaret|mughal)\b/i.test(lower);
  const isMuseum = /\b(museum|gallery|atrium)\b/i.test(lower);
  const isTower = /\b(sculptural|twisting|parametric)\s*(tower|skyscraper)?\b/i.test(lower);

  if (isTaj) {
    const components: BespokeComponent[] = [
      { id: "garden_lawn", label: "Charbagh Garden Lawn", category: "landscape", primitive: "box", materialId: "grass", position: [0, -0.2, 18], rotationY: 0, dimensions: { width: 140, height: 0.4, depth: 180 } },
      { id: "reflecting_pool", label: "Central Reflecting Pool", category: "water", primitive: "pool", materialId: "water", position: [0, 0.05, 42], rotationY: 0, dimensions: { width: 12, height: 0.15, depth: 76 } },
      { id: "pool_edge_left", label: "Pool Marble Edge West", category: "landscape", primitive: "box", materialId: "marble", position: [-6.6, 0.12, 42], rotationY: 0, dimensions: { width: 1.2, height: 0.24, depth: 78 } },
      { id: "pool_edge_right", label: "Pool Marble Edge East", category: "landscape", primitive: "box", materialId: "marble", position: [6.6, 0.12, 42], rotationY: 0, dimensions: { width: 1.2, height: 0.24, depth: 78 } },
      { id: "red_plinth", label: "Lower Sandstone Plinth", category: "plinth", primitive: "plinth", materialId: "sandstone", position: [0, 0, 0], rotationY: 0, dimensions: { width: 88, height: 1.4, depth: 88 } },
      { id: "marble_plinth", label: "Main Marble Plinth", category: "plinth", primitive: "plinth", materialId: "marble", position: [0, 1.4, 0], rotationY: 0, dimensions: { width: 68, height: 4.4, depth: 68 } },
      { id: "main_body", label: "Mausoleum Sanctum", category: "massing", primitive: "box", materialId: "marble", position: [0, 5.8, 0], rotationY: 0, dimensions: { width: 38, height: 22, depth: 38 } },
      { id: "iwan_south", label: "South Pishtaq Arch", category: "arch", primitive: "arch", materialId: "marble_trim", position: [0, 5.8, 19.2], rotationY: 0, dimensions: { width: 14, height: 25, depth: 1.8 } },
      { id: "iwan_north", label: "North Pishtaq Arch", category: "arch", primitive: "arch", materialId: "marble_trim", position: [0, 5.8, -19.2], rotationY: Math.PI, dimensions: { width: 14, height: 25, depth: 1.8 } },
      { id: "iwan_east", label: "East Pishtaq Arch", category: "arch", primitive: "arch", materialId: "marble_trim", position: [19.2, 5.8, 0], rotationY: Math.PI / 2, dimensions: { width: 14, height: 25, depth: 1.8 } },
      { id: "iwan_west", label: "West Pishtaq Arch", category: "arch", primitive: "arch", materialId: "marble_trim", position: [-19.2, 5.8, 0], rotationY: -Math.PI / 2, dimensions: { width: 14, height: 25, depth: 1.8 } },
      { id: "drum", label: "Central Dome Drum", category: "dome", primitive: "cylinder", materialId: "marble", position: [0, 27.8, 0], rotationY: 0, dimensions: { width: 18, height: 6.5, depth: 18, radiusTop: 9, radiusBottom: 9.2 } },
      { id: "central_dome", label: "Central Onion Dome", category: "dome", primitive: "dome", materialId: "marble", position: [0, 34.3, 0], rotationY: 0, dimensions: { width: 20, height: 18, depth: 20, radiusBottom: 9.8 } },
      { id: "finial", label: "Golden Finial Spire", category: "dome", primitive: "cone", materialId: "gold", position: [0, 52.3, 0], rotationY: 0, dimensions: { width: 1.6, height: 6.5, depth: 1.6, radiusTop: 0.08, radiusBottom: 0.8 } },
    ];
    // 4 symmetrical chhatris around central dome
    for (const [sx, sz, tag] of [[-1, -1, "nw"], [1, -1, "ne"], [-1, 1, "sw"], [1, 1, "se"]] as const) {
      components.push({
        id: `chhatri_${tag}`,
        label: `Corner Chhatri ${tag.toUpperCase()}`,
        category: "roof",
        primitive: "dome",
        materialId: "marble_trim",
        position: [sx * 12.5, 27.8, sz * 12.5],
        rotationY: 0,
        dimensions: { width: 6.4, height: 6.2, depth: 6.4, radiusBottom: 3.1 },
        symmetryGroup: "chhatris",
      });
      components.push({
        id: `minaret_${tag}`,
        label: `Corner Minaret ${tag.toUpperCase()}`,
        category: "minaret",
        primitive: "minaret",
        materialId: "marble",
        position: [sx * 31, 5.8, sz * 31],
        rotationY: 0,
        dimensions: { width: 4.8, height: 32, depth: 4.8, radiusTop: 1.4, radiusBottom: 2.3 },
        symmetryGroup: "minarets",
      });
    }
    // Flanking cypress trees along reflecting pool
    for (const z of [22, 36, 50, 64]) {
      for (const sx of [-1, 1] as const) {
        components.push({
          id: `cypress_${sx < 0 ? "w" : "e"}_${z}`,
          label: `Cypress Tree`,
          category: "vegetation",
          primitive: "tree",
          materialId: "foliage",
          position: [sx * 12, 0.0, z],
          rotationY: 0,
          dimensions: { width: 3.2, height: 10.5, depth: 3.2, radiusBottom: 1.4 },
          symmetryGroup: "garden_trees",
        });
      }
    }

    return BespokeSceneSpecSchema.parse({
      schemaVersion: "1.0",
      id: "bespoke-taj-monument",
      title: titleOverride ?? "Taj Mahal-Inspired Monument",
      typology: "monument",
      prompt,
      symmetryExpected: true,
      bounds: { widthM: 140, depthM: 180, heightM: 60 },
      environment: { defaultLighting: "dawn", groundColor: "#355e34", hasWater: true },
      cameras: {
        front: { position: [0, 24, 118], target: [0, 18, 0] },
        side: { position: [110, 26, 0], target: [0, 18, 0] },
        aerial: { position: [65, 92, 95], target: [0, 10, 18] },
        perspective: { position: [56, 26, 98], target: [0, 18, 0] },
      },
      materials: DEFAULT_MATERIALS,
      components,
      designNotes: [
        "Symmetrical four-minaret marble plinth with central onion dome and four corner chhatris.",
        "Axial reflecting pool flanked by cypress trees leading to the south pishtaq arch.",
      ],
    });
  }

  if (isMuseum) {
    const components: BespokeComponent[] = [
      { id: "plaza", label: "Entry Plaza", category: "landscape", primitive: "box", materialId: "concrete", position: [0, -0.2, 0], rotationY: 0, dimensions: { width: 96, height: 0.4, depth: 82 } },
      { id: "entry_pool", label: "Forecourt Water Mirror", category: "water", primitive: "pool", materialId: "water", position: [0, 0.04, 26], rotationY: 0, dimensions: { width: 28, height: 0.12, depth: 12 } },
      { id: "west_wing", label: "West Gallery Wing", category: "massing", primitive: "box", materialId: "concrete", position: [-18, 0, 0], rotationY: 0, dimensions: { width: 24, height: 11, depth: 36 } },
      { id: "east_wing", label: "East Gallery Wing", category: "massing", primitive: "box", materialId: "concrete", position: [18, 0, 0], rotationY: 0, dimensions: { width: 24, height: 11, depth: 36 } },
      { id: "atrium_glass", label: "Central Glass Atrium", category: "facade", primitive: "cylinder", materialId: "glass", position: [0, 0, 0], rotationY: 0, dimensions: { width: 22, height: 16, depth: 22, radiusTop: 11, radiusBottom: 11 } },
      { id: "atrium_skylight", label: "Atrium Skylight Dome", category: "dome", primitive: "dome", materialId: "glass", position: [0, 16, 0], rotationY: 0, dimensions: { width: 22, height: 7.5, depth: 22, radiusBottom: 10.8 } },
      { id: "roof_ring", label: "Structural Roof Oculus Ring", category: "structure", primitive: "torus", materialId: "metal", position: [0, 16, 0], rotationY: 0, dimensions: { width: 23, height: 1.4, depth: 23, radiusBottom: 11 } },
      { id: "canopy", label: "Entry Cantilever Canopy", category: "roof", primitive: "box", materialId: "timber", position: [0, 5.2, 18], rotationY: 0, dimensions: { width: 20, height: 0.8, depth: 10 } },
    ];
    return BespokeSceneSpecSchema.parse({
      schemaVersion: "1.0",
      id: "bespoke-museum-atrium",
      title: titleOverride ?? "Contemporary Museum with Central Atrium",
      typology: "museum",
      prompt,
      symmetryExpected: true,
      bounds: { widthM: 96, depthM: 82, heightM: 26 },
      environment: { defaultLighting: "noon", groundColor: "#8b9286", hasWater: true },
      cameras: {
        front: { position: [0, 14, 62], target: [0, 8, 0] },
        side: { position: [62, 14, 0], target: [0, 8, 0] },
        aerial: { position: [38, 48, 48], target: [0, 6, 0] },
        perspective: { position: [36, 16, 52], target: [0, 8, 0] },
      },
      materials: DEFAULT_MATERIALS,
      components,
      designNotes: [
        "Symmetrical concrete gallery wings bridged by a glazed central drum atrium and skylight dome.",
      ],
    });
  }

  if (isTower) {
    const components: BespokeComponent[] = [
      { id: "podium", label: "Tower Podium", category: "plinth", primitive: "box", materialId: "stone", position: [0, 0, 0], rotationY: 0, dimensions: { width: 42, height: 6, depth: 42 } },
    ];
    const tiers = 8;
    const tierH = 12;
    for (let i = 0; i < tiers; i++) {
      const scale = 1 - i * 0.055;
      components.push({
        id: `tower_tier_${i + 1}`,
        label: `Sculptural Tier ${i + 1}`,
        category: "tower",
        primitive: "box",
        materialId: i % 2 === 0 ? "glass" : "concrete",
        position: [0, 6 + i * tierH, 0],
        rotationY: i * 0.14,
        dimensions: { width: 26 * scale, height: tierH - 0.5, depth: 20 * scale },
      });
    }
    components.push({
      id: "crown_spire",
      label: "Crown Finial",
      category: "roof",
      primitive: "cone",
      materialId: "metal",
      position: [0, 6 + tiers * tierH, 0],
      rotationY: 0,
      dimensions: { width: 6, height: 14, depth: 6, radiusTop: 0.2, radiusBottom: 3 },
    });

    return BespokeSceneSpecSchema.parse({
      schemaVersion: "1.0",
      id: "bespoke-sculptural-tower",
      title: titleOverride ?? "Sculptural Twisting Architectural Tower",
      typology: "sculptural_tower",
      prompt,
      symmetryExpected: false,
      bounds: { widthM: 60, depthM: 60, heightM: 120 },
      environment: { defaultLighting: "dawn", groundColor: "#464d52", hasWater: false },
      cameras: {
        front: { position: [0, 56, 132], target: [0, 48, 0] },
        side: { position: [132, 56, 0], target: [0, 48, 0] },
        aerial: { position: [78, 128, 86], target: [0, 38, 0] },
        perspective: { position: [76, 48, 118], target: [0, 48, 0] },
      },
      materials: DEFAULT_MATERIALS,
      components,
      designNotes: [
        "Eight gradually tapering and rotating structural tiers over a stone podium topped with a tapered metal crown.",
      ],
    });
  }

  // Default bespoke pavilion
  return BespokeSceneSpecSchema.parse({
    schemaVersion: "1.0",
    id: "bespoke-pavilion",
    title: titleOverride ?? "Parametric Architectural Pavilion",
    typology: "pavilion",
    prompt,
    symmetryExpected: true,
    bounds: { widthM: 48, depthM: 48, heightM: 14 },
    environment: { defaultLighting: "dawn", groundColor: "#3e5c3a", hasWater: true },
    cameras: {
      front: { position: [0, 9, 38], target: [0, 4, 0] },
      side: { position: [38, 9, 0], target: [0, 4, 0] },
      aerial: { position: [24, 32, 28], target: [0, 2, 0] },
      perspective: { position: [26, 10, 32], target: [0, 4, 0] },
    },
    materials: DEFAULT_MATERIALS,
    components: [
      { id: "deck", label: "Timber Deck", category: "plinth", primitive: "box", materialId: "timber", position: [0, 0, 0], rotationY: 0, dimensions: { width: 24, height: 0.6, depth: 18 } },
      { id: "pavilion_pool", label: "Adjacent Pool", category: "water", primitive: "pool", materialId: "water", position: [0, 0.05, 14], rotationY: 0, dimensions: { width: 24, height: 0.12, depth: 8 } },
      { id: "canopy_roof", label: "Floating Canopy", category: "roof", primitive: "box", materialId: "concrete", position: [0, 4.8, 0], rotationY: 0, dimensions: { width: 26, height: 0.7, depth: 20 } },
      { id: "col_nw", label: "Column NW", category: "structure", primitive: "cylinder", materialId: "metal", position: [-9, 0.6, -6], rotationY: 0, dimensions: { width: 0.8, height: 4.2, depth: 0.8, radiusTop: 0.4, radiusBottom: 0.4 } },
      { id: "col_ne", label: "Column NE", category: "structure", primitive: "cylinder", materialId: "metal", position: [9, 0.6, -6], rotationY: 0, dimensions: { width: 0.8, height: 4.2, depth: 0.8, radiusTop: 0.4, radiusBottom: 0.4 } },
      { id: "col_sw", label: "Column SW", category: "structure", primitive: "cylinder", materialId: "metal", position: [-9, 0.6, 6], rotationY: 0, dimensions: { width: 0.8, height: 4.2, depth: 0.8, radiusTop: 0.4, radiusBottom: 0.4 } },
      { id: "col_se", label: "Column SE", category: "structure", primitive: "cylinder", materialId: "metal", position: [9, 0.6, 6], rotationY: 0, dimensions: { width: 0.8, height: 4.2, depth: 0.8, radiusTop: 0.4, radiusBottom: 0.4 } },
    ],
    designNotes: ["Cantilevered concrete canopy on slender steel columns over a timber deck and reflecting pool."],
  });
}

export function validateBespokeScene(spec: BespokeSceneSpec): BespokeSceneValidationReport {
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const matIds = new Set(spec.materials.map((m) => m.id));
  const missingMaterials: string[] = [];
  const outOfBoundsComponents: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const c of spec.components) {
    if (seen.has(c.id)) duplicateIds.push(c.id);
    seen.add(c.id);
    if (!matIds.has(c.materialId)) missingMaterials.push(`${c.id}:${c.materialId}`);

    const hx = c.dimensions.width / 2;
    const hz = c.dimensions.depth / 2;
    const x0 = c.position[0] - hx;
    const x1 = c.position[0] + hx;
    const y0 = c.position[1];
    const y1 = c.position[1] + c.dimensions.height;
    const z0 = c.position[2] - hz;
    const z1 = c.position[2] + hz;

    minX = Math.min(minX, x0);
    maxX = Math.max(maxX, x1);
    minY = Math.min(minY, y0);
    maxY = Math.max(maxY, y1);
    minZ = Math.min(minZ, z0);
    maxZ = Math.max(maxZ, z1);

    if (Math.abs(x1) > 300 || Math.abs(z1) > 300 || y1 > 300) {
      outOfBoundsComponents.push(c.id);
    }
  }

  if (duplicateIds.length) errors.push(`Duplicate component IDs: ${duplicateIds.join(", ")}`);
  if (missingMaterials.length) errors.push(`Missing material references: ${missingMaterials.join(", ")}`);
  if (outOfBoundsComponents.length) warnings.push(`Components exceed 300m scene envelope: ${outOfBoundsComponents.join(", ")}`);

  const safe = (v: number) => (Number.isFinite(v) ? v : 0);
  const computedBounds = {
    minX: safe(minX),
    maxX: safe(maxX),
    minY: safe(minY),
    maxY: safe(maxY),
    minZ: safe(minZ),
    maxZ: safe(maxZ),
    widthM: safe(maxX - minX),
    heightM: safe(maxY - minY),
    depthM: safe(maxZ - minZ),
  };

  return {
    valid: errors.length === 0,
    checkedComponents: spec.components.length,
    duplicateIds,
    missingMaterials,
    outOfBoundsComponents,
    warnings,
    errors,
    computedBounds,
  };
}

/**
 * Compiles a validated BespokeSceneSpec into an actual Three.js Group.
 * No dynamic eval or arbitrary model code execution.
 */
export function compileBespokeSceneToThreeGroup(spec: BespokeSceneSpec): THREE.Group {
  const root = new THREE.Group();
  root.name = `bespoke-scene-${spec.id}`;

  const materialMap = new Map<string, THREE.MeshStandardMaterial>();
  for (const m of spec.materials) {
    materialMap.set(
      m.id,
      new THREE.MeshStandardMaterial({
        color: m.color,
        roughness: m.roughness,
        metalness: m.metalness,
        opacity: m.opacity,
        transparent: m.transparent,
        ...(m.emissive ? { emissive: m.emissive, emissiveIntensity: m.emissiveIntensity ?? 0 } : {}),
      }),
    );
  }
  const fallbackMat = new THREE.MeshStandardMaterial({ color: "#cccccc", roughness: 0.7 });

  for (const c of spec.components) {
    const mat = materialMap.get(c.materialId) ?? fallbackMat;
    const { width, height, depth, radiusTop, radiusBottom } = c.dimensions;
    let geometry: THREE.BufferGeometry;

    switch (c.primitive) {
      case "cylinder":
      case "minaret":
        geometry = new THREE.CylinderGeometry(
          radiusTop ?? width * 0.42,
          radiusBottom ?? width * 0.5,
          height,
          20,
        );
        break;
      case "cone":
        geometry = new THREE.ConeGeometry(radiusBottom ?? width * 0.5, height, 16);
        break;
      case "sphere":
        geometry = new THREE.SphereGeometry(radiusBottom ?? Math.min(width, height) * 0.5, 24, 18);
        break;
      case "dome":
        geometry = new THREE.SphereGeometry(
          radiusBottom ?? width * 0.5,
          28,
          18,
          0,
          Math.PI * 2,
          0,
          Math.PI * 0.62,
        );
        break;
      case "tree":
        geometry = new THREE.ConeGeometry(radiusBottom ?? width * 0.45, height, 12);
        break;
      case "torus":
        geometry = new THREE.TorusGeometry(radiusBottom ?? width * 0.45, Math.max(0.25, height * 0.35), 12, 32);
        break;
      case "arch":
      case "pool":
      case "plinth":
      case "box":
      default:
        geometry = new THREE.BoxGeometry(width, height, depth);
        break;
    }

    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = c.id;
    mesh.position.set(c.position[0], c.position[1] + height / 2, c.position[2]);
    if (c.primitive === "torus") {
      mesh.rotation.x = Math.PI / 2;
    } else {
      mesh.rotation.y = c.rotationY;
    }
    mesh.castShadow = c.primitive !== "pool" && c.category !== "landscape";
    mesh.receiveShadow = true;
    mesh.userData = {
      componentId: c.id,
      label: c.label,
      category: c.category,
      materialId: c.materialId,
    };
    root.add(mesh);
  }

  return root;
}

export interface AiBespokeSceneResult {
  spec: BespokeSceneSpec;
  validation: BespokeSceneValidationReport;
  decisionSource: "ai" | "deterministic-fallback";
  fallbackReason?: string;
}

/**
 * Generates a BespokeSceneSpec via an injected AI callback (OpenRouter/etc.),
 * strictly validated with Zod and validateBespokeScene().
 * Falls back cleanly to the deterministic procedural builder if unavailable or invalid.
 */
export async function generateAiBespokeSceneSpec(
  prompt: string,
  options: {
    titleOverride?: string;
    invokeAiBespoke?: (systemPrompt: string, userPrompt: string) => Promise<unknown>;
  } = {},
): Promise<AiBespokeSceneResult> {
  if (!options.invokeAiBespoke) {
    const spec = buildBespokeSceneSpec(prompt, options.titleOverride);
    return { spec, validation: validateBespokeScene(spec), decisionSource: "deterministic-fallback" };
  }

  const systemPrompt = [
    "You are Studio's architectural scene designer.",
    "Return ONLY a JSON object matching BespokeSceneSpec v1.0 (no markdown, no JavaScript code).",
    "Supported primitives: box, cylinder, cone, sphere, dome, arch, pool, tree, minaret, plinth, torus.",
    "Use positive dimensions (<=400m), finite coordinates, and valid materialIds defined in materials[].",
  ].join("\n");

  try {
    const raw = await options.invokeAiBespoke(systemPrompt, prompt);
    const parsed = BespokeSceneSpecSchema.parse(raw);
    const validation = validateBespokeScene(parsed);
    if (!validation.valid) {
      const fallback = buildBespokeSceneSpec(prompt, options.titleOverride);
      return {
        spec: fallback,
        validation: validateBespokeScene(fallback),
        decisionSource: "deterministic-fallback",
        fallbackReason: validation.errors.join("; "),
      };
    }
    return { spec: parsed, validation, decisionSource: "ai" };
  } catch (err) {
    const fallback = buildBespokeSceneSpec(prompt, options.titleOverride);
    return {
      spec: fallback,
      validation: validateBespokeScene(fallback),
      decisionSource: "deterministic-fallback",
      fallbackReason: err instanceof Error ? err.message : "Invalid AI bespoke scene output",
    };
  }
}
