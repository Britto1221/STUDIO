import { z } from "zod";
import type { Geometry } from "@/lib/vision/schemas";

export const SCENE_CATEGORIES = [
  "residential-architecture",
  "architectural-interior",
  "vehicle",
  "futuristic-city",
  "medieval-castle",
  "mechanical-robot",
  "natural-landscape",
  "product-visualization",
  "sculptural-organic",
  "reference-reconstruction",
] as const;

export const SceneCategory = z.enum(SCENE_CATEGORIES);
export type SceneCategory = z.infer<typeof SceneCategory>;

export const ModelingStrategy = z.enum([
  "canonical-architecture",
  "parametric-form",
  "procedural-assembly",
  "glb-asset",
]);
export type ModelingStrategy = z.infer<typeof ModelingStrategy>;

export const PlannedObject = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80),
  modelingStrategy: ModelingStrategy,
  dimensionsMetres: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  rotationDeg: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).default([0, 0, 0]),
  scale: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]).default([1, 1, 1]),
  material: z.string().trim().min(1).max(60),
  subcomponents: z.array(z.string().trim().min(1).max(80)).max(32).default([]),
  dependencies: z.array(z.string().trim().min(1).max(80)).max(16).default([]),
  grounded: z.boolean().default(true),
});
export type PlannedObject = z.infer<typeof PlannedObject>;

export const ScenePlan = z.object({
  category: SceneCategory,
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().min(1).max(800),
  environment: z.object({
    lightingPreset: z.enum(["daylight", "golden-hour", "overcast", "twilight", "studio"]).default("daylight"),
    backgroundHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#dfe7ef"),
    groundPlane: z.boolean().default(true),
  }),
  camera: z.object({
    preferredView: z.enum(["perspective", "aerial", "human-eye", "isometric", "front"]).default("perspective"),
    focalLengthMm: z.number().min(14).max(200).default(35),
  }),
  objects: z.array(PlannedObject).min(1).max(100),
  qualityRequirements: z.array(z.string().trim().min(1).max(200)).max(16).default([]),
});
export type ScenePlan = z.infer<typeof ScenePlan>;

/** Build a minimal architectural scene description for older saved 3D artifacts
 * that contain validated geometry but predate persisted ScenePlan payloads. */
export function scenePlanFromGeometry(geometry: Geometry, title = "Studio 3D model"): ScenePlan {
  const points = [...geometry.floor, ...geometry.walls.flatMap((wall) => [wall.a, wall.b])];
  const xs = points.map(([x]) => x);
  const zs = points.map(([, z]) => z);
  const width = Math.max(0.1, Number((Math.max(...xs) - Math.min(...xs)).toFixed(2)));
  const depth = Math.max(0.1, Number((Math.max(...zs) - Math.min(...zs)).toFixed(2)));
  const height = Math.max(0.1, Number(Math.max(...geometry.walls.map((wall) => wall.height), 3).toFixed(2)));
  return ScenePlan.parse({
    category: "residential-architecture",
    title,
    summary: "Scene description derived from the saved Studio geometry.",
    environment: { lightingPreset: "daylight", groundPlane: true },
    camera: { preferredView: "isometric", focalLengthMm: 35 },
    objects: [{
      id: "saved-geometry",
      name: title,
      category: "building",
      modelingStrategy: "canonical-architecture",
      dimensionsMetres: [width, height, depth],
      position: [0, 0, 0],
      material: "concrete",
      subcomponents: [],
      dependencies: [],
      grounded: true,
    }],
    qualityRequirements: [],
  });
}
