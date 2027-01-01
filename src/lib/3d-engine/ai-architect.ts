import * as THREE from "three";
import { z } from "zod";
import {
  type ArchitecturalLevel,
  type ArchitecturalModel,
  type ArchitecturalOpening,
  type ArchitecturalRoom,
  type ArchitecturalWall,
  buildArchitecturalBuildingGroup,
} from "./architectural-model";
import { ScenePlan } from "./scene-plan";
import { type CameraViewSpec, renderThreeGroupToPng } from "./procedural-assembly";
import { evaluateGeometryQuality } from "./geometry-quality";
import { invokeClaude } from "@/lib/claude/provider";
import { DEFAULT_CLAUDE_CONFIG, type ClaudeModelId, type ReasoningEffort } from "@/lib/claude/registry";

export const AiLevelSpec = z.object({
  floor: z.number().int().min(0).max(40),
  label: z.string().min(1).max(60),
  elevationM: z.number().min(0).max(200),
  heightM: z.number().min(2.0).max(10.0),
  footprintWidthM: z.number().min(3.0).max(140.0),
  footprintDepthM: z.number().min(3.0).max(140.0),
  offsetX: z.number().min(-60).max(60).default(0),
  offsetZ: z.number().min(-60).max(60).default(0),
});

export const AiRoomSpec = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(80),
  floor: z.number().int().min(0).max(40).default(0),
  x: z.number().min(-60).max(60),
  z: z.number().min(-60).max(60),
  width: z.number().min(0.8).max(80),
  depth: z.number().min(0.8).max(80),
});

export const AiWallSpec = z.object({
  id: z.string().min(1).max(60),
  floor: z.number().int().min(0).max(40).default(0),
  start: z.tuple([z.number(), z.number()]),
  end: z.tuple([z.number(), z.number()]),
  height: z.number().min(1.5).max(10.0).default(3.0),
  thickness: z.number().min(0.08).max(0.8).default(0.24),
  exterior: z.boolean().default(true),
});

export const AiOpeningSpec = z.object({
  id: z.string().min(1).max(60),
  floor: z.number().int().min(0).max(40).default(0),
  kind: z.enum(["door", "window"]),
  x: z.number().min(-60).max(60),
  z: z.number().min(-60).max(60),
  width: z.number().min(0.5).max(8.0),
  height: z.number().min(0.5).max(4.0),
  sillHeight: z.number().min(0).max(2.5).default(0.7),
  axis: z.enum(["x", "z"]),
});

export const AiMassingVolumeSpec = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(80),
  floor: z.number().int().min(0).max(10).default(0),
  kind: z.enum(["main", "wing", "cantilever", "double-height", "recess", "pavilion", "garage"]).default("main"),
  x: z.number().min(-30).max(30).default(0),
  z: z.number().min(-30).max(30).default(0),
  width: z.number().min(2).max(60),
  depth: z.number().min(2).max(60),
  elevationM: z.number().min(0).max(40).default(0),
  heightM: z.number().min(2.2).max(12).default(3.2),
  roofType: z.enum(["flat", "sloped", "gable", "hip", "shed", "butterfly"]).default("flat"),
  roofOverhangM: z.number().min(0).max(2.5).default(0.45),
  materialRole: z.enum(["primary", "accent", "stone", "timber"]).default("primary"),
});

export const AiFacadeElementSpec = z.object({
  id: z.string().min(1).max(60),
  kind: z.enum([
    "vertical-fin",
    "horizontal-louver",
    "curtain-wall",
    "sliding-glass",
    "balustrade",
    "canopy",
    "feature-wall",
    "column",
    "screen",
    "recess-frame",
  ]),
  floor: z.number().int().min(0).max(10).default(0),
  x: z.number().min(-30).max(30),
  y: z.number().min(0).max(40).default(0.2),
  z: z.number().min(-30).max(30),
  width: z.number().min(0.05).max(30).default(1.2),
  height: z.number().min(0.08).max(12).default(2.6),
  depth: z.number().min(0.04).max(12).default(0.18),
  axis: z.enum(["x", "z"]).default("x"),
  count: z.number().int().min(1).max(40).default(1),
  spacingM: z.number().min(0.1).max(5).default(0.35),
  material: z.enum(["timber", "metal", "glass", "stone", "concrete"]).default("timber"),
});

export const AiSiteSpec = z.object({
  siteWidthM: z.number().min(8).max(80).default(22),
  siteDepthM: z.number().min(8).max(80).default(20),
  driveway: z
    .object({
      x: z.number(),
      z: z.number(),
      width: z.number().min(2).max(12),
      depth: z.number().min(2).max(30),
    })
    .optional(),
  walkway: z
    .object({
      x: z.number(),
      z: z.number(),
      width: z.number().min(0.8).max(6),
      depth: z.number().min(1).max(20),
    })
    .optional(),
  terrace: z
    .object({
      x: z.number(),
      z: z.number(),
      width: z.number().min(1.5).max(25),
      depth: z.number().min(1.5).max(25),
      elevationM: z.number().min(0).max(8).optional(),
    })
    .optional(),
  boundaryWalls: z.boolean().default(true),
  plantingBeds: z
    .array(
      z.object({
        x: z.number(),
        z: z.number(),
        width: z.number().min(0.5).max(20),
        depth: z.number().min(0.5).max(20),
      }),
    )
    .max(16)
    .default([]),
  trees: z
    .array(
      z.object({
        x: z.number(),
        z: z.number(),
        heightM: z.number().min(1.8).max(14).default(4.5),
        canopyRadiusM: z.number().min(0.6).max(4.5).default(1.4),
      }),
    )
    .max(16)
    .default([]),
  landscapeLighting: z.boolean().default(true),
});

export const AiArchitecturalSpec = z.object({
  title: z.string().min(1).max(160),
  typology: z.string().min(1).max(80),
  architecturalStyle: z.string().min(1).max(100),
  designIntent: z.string().min(1).max(600),
  orientation: z
    .object({
      frontFacing: z.enum(["south", "north", "east", "west"]).default("south"),
      northDegrees: z.number().min(0).max(360).default(0),
    })
    .default({ frontFacing: "south", northDegrees: 0 }),
  footprint: z.object({
    lengthM: z.number().min(3).max(140),
    widthM: z.number().min(3).max(140),
    totalHeightM: z.number().min(2.4).max(220),
    floors: z.number().int().min(1).max(40),
    floorToFloorHeightM: z.number().min(2.2).max(10),
    wallThicknessM: z.number().min(0.1).max(0.6),
    measurementSource: z.enum(["measured", "inferred", "unknown"]).default("measured"),
    confidence: z.number().min(0).max(1).default(0.9),
  }),
  levels: z.array(AiLevelSpec).min(1).max(40),
  volumes: z.array(AiMassingVolumeSpec).max(16).optional(),
  facadeElements: z.array(AiFacadeElementSpec).max(60).optional(),
  rooms: z.array(AiRoomSpec).min(1).max(40),
  walls: z.array(AiWallSpec).max(80).default([]),
  openings: z.array(AiOpeningSpec).min(1).max(80),
  staircase: z.object({
    present: z.boolean(),
    x: z.number().default(0),
    z: z.number().default(0),
    widthM: z.number().min(0.7).max(3.0).default(1.1),
    steps: z.number().int().min(4).max(24).default(10),
  }),
  roof: z.object({
    type: z.enum(["flat", "gabled", "hipped", "shed", "butterfly", "multi-level"]).default("flat"),
    parapetHeightM: z.number().min(0).max(1.2).default(0.24),
    overhangM: z.number().min(0).max(2.5).optional(),
    fasciaHeightM: z.number().min(0.08).max(0.6).optional(),
    terracePresent: z.boolean().default(false),
  }),
  materials: z.object({
    walls: z.string().default("Concrete & warm plaster"),
    trim: z.string().default("Dark architectural slate"),
    roof: z.string().default("Flat membrane roof"),
    floor: z.string().default("Timber & stone"),
    glazing: z.string().default("Architectural glass"),
    wallHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    trimHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3d4a44"),
    woodHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    stoneHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    roofHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    glassTintHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }),
  landscaping: z.object({
    includeTrees: z.boolean().default(true),
    includeShrubs: z.boolean().default(true),
  }),
  site: AiSiteSpec.optional(),
  uncertainMeasurements: z.array(z.string()).default([]),
  conflicts: z.array(z.string()).default([]),
});
export type AiArchitecturalSpec = z.infer<typeof AiArchitecturalSpec>;

export const AiCorrectionOperation = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("adjust_footprint"),
    lengthM: z.number().min(3).max(60).optional(),
    widthM: z.number().min(3).max(60).optional(),
    totalHeightM: z.number().min(2.4).max(40).optional(),
    wallThicknessM: z.number().min(0.1).max(0.6).optional(),
  }),
  z.object({
    op: z.literal("adjust_level"),
    floor: z.number().int().min(0).max(10),
    footprintWidthM: z.number().min(3).max(60).optional(),
    footprintDepthM: z.number().min(3).max(60).optional(),
    offsetX: z.number().min(-30).max(30).optional(),
    offsetZ: z.number().min(-30).max(30).optional(),
  }),
  z.object({
    op: z.literal("add_opening"),
    opening: AiOpeningSpec,
  }),
  z.object({
    op: z.literal("set_staircase"),
    present: z.boolean(),
    x: z.number().optional(),
    z: z.number().optional(),
  }),
  z.object({
    op: z.literal("update_materials"),
    walls: z.string().optional(),
    trimHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    wallHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    woodHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    stoneHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    roofHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }),
  z.object({
    op: z.literal("add_volume"),
    volume: AiMassingVolumeSpec,
  }),
  z.object({
    op: z.literal("add_facade_element"),
    element: AiFacadeElementSpec,
  }),
  z.object({
    op: z.literal("update_roof"),
    type: z.enum(["flat", "gabled", "hipped", "shed", "butterfly", "multi-level"]).optional(),
    overhangM: z.number().min(0).max(2.5).optional(),
    terracePresent: z.boolean().optional(),
  }),
]);
export type AiCorrectionOperation = z.infer<typeof AiCorrectionOperation>;

export const AiVisualCritique = z.object({
  overallScore: z.number().min(0).max(100),
  matchesReference: z.boolean(),
  strengths: z.array(z.string()).max(10),
  defects: z.array(z.string()).max(12),
  corrections: z.array(AiCorrectionOperation).max(8),
});
export type AiVisualCritique = z.infer<typeof AiVisualCritique>;

export interface AiPipelineBudgetConfig {
  reasoningEffort?: "low" | "medium" | "high";
  reasoningEnabled?: boolean;
  reasoningMaxTokens?: number;
  maxTokens?: number;
  understandMaxTokens?: number;
  critiqueMaxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  maxRefinementIterations?: number;
  maxCostUsd?: number;
  maxImageWidthPx?: number;
  jsonMode?: boolean;
}

export interface ProviderCallRecord {
  stage: "understand" | "critique";
  provider: "openrouter";
  model: string;
  status: number;
  finishReason?: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  reasoningTokens?: number | null;
  totalTokens: number;
  costUsd: number | null;
  error?: string;
}

export function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`No JSON object found in model output: ${text.slice(0, 180)}`);
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

/** Architectural vision uses the same OpenRouter adapter as native chat. */
export async function invokeMultimodalProvider(input: {
  stage: "understand" | "critique";
  promptText: string;
  images: Array<{ mimeType: "image/png" | "image/jpeg"; base64: string }>;
  timeoutMs?: number;
  maxTokens?: number;
  reasoningEffort?: "low" | "medium" | "high";
  reasoningEnabled?: boolean;
  reasoningMaxTokens?: number;
  jsonMode?: boolean;
  maxRetries?: number;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; rawText: string; record: ProviderCallRecord; attempts: ProviderCallRecord[] }> {
  const modelId: ClaudeModelId = DEFAULT_CLAUDE_CONFIG.modelId;
  const effort: ReasoningEffort = input.reasoningEnabled === false ? "low" : input.reasoningEffort ?? "low";
  const startedAt = Date.now();
  const signal = input.signal
    ? AbortSignal.any([input.signal, AbortSignal.timeout(input.timeoutMs ?? 60_000)])
    : AbortSignal.timeout(input.timeoutMs ?? 60_000);
  const messages = [{
    role: "user" as const,
    content: [
      { type: "text" as const, text: `${input.promptText}${input.jsonMode === false ? "" : "\nReturn only the requested JSON object, without markdown fences or surrounding prose."}` },
      ...input.images.map((image) => ({
        type: "image" as const,
        source: { type: "base64" as const, media_type: image.mimeType, data: image.base64 },
      })),
    ],
  }];
  try {
    const response = await invokeClaude({ modelId, effort, messages, maxTokens: input.maxTokens, signal });
    const record: ProviderCallRecord = {
      stage: input.stage,
      provider: "openrouter",
      model: response.model,
      status: 200,
      finishReason: response.stopReason ?? undefined,
      latencyMs: response.usage.latencyMs,
      promptTokens: response.usage.inputTokens,
      completionTokens: response.usage.outputTokens,
      reasoningTokens: null,
      totalTokens: response.usage.inputTokens + response.usage.outputTokens,
      costUsd: response.usage.estimatedCostUsd,
      ...(!response.text.trim() ? { error: `Empty OpenRouter response (stop_reason=${response.stopReason ?? "unknown"})` } : {}),
    };
    return { ok: Boolean(response.text.trim()), rawText: response.text, record, attempts: [record] };
  } catch (cause) {
    const record: ProviderCallRecord = {
      stage: input.stage,
      provider: "openrouter",
      model: modelId,
      status: 0,
      latencyMs: Date.now() - startedAt,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUsd: null,
      error: cause instanceof Error ? cause.message : "Claude request failed.",
    };
    return { ok: false, rawText: "", record, attempts: [record] };
  }
}

const UNDERSTAND_PROMPT = `Extract ONLY the architectural specification needed to reconstruct the drawing(s) in a canonical 3D coordinate system (X=length [-L/2..+L/2], Z=width [-W/2..+W/2], Y=height [0..H]).
Never invent missing dimensions; mark unclear items in "uncertainMeasurements" and contradictions in "conflicts". Return compact JSON only (no prose):
{"title":"string","typology":"string","architecturalStyle":"string","designIntent":"short string","orientation":{"frontFacing":"south","northDegrees":0},"footprint":{"lengthM":0,"widthM":0,"totalHeightM":0,"floors":1,"floorToFloorHeightM":3,"wallThicknessM":0.3,"measurementSource":"measured|inferred|unknown","confidence":0.9},"levels":[{"floor":0,"label":"Ground Floor","elevationM":0,"heightM":3,"footprintWidthM":0,"footprintDepthM":0,"offsetX":0,"offsetZ":0}],"rooms":[{"id":"r1","name":"Living Room","floor":0,"x":0,"z":0,"width":4,"depth":4}],"walls":[],"openings":[{"id":"o1","floor":0,"kind":"door|window","x":0,"z":0,"width":1.2,"height":2.1,"sillHeight":0,"axis":"x|z"}],"staircase":{"present":false,"x":0,"z":0,"widthM":1.1,"steps":10},"roof":{"type":"flat|gabled|hipped","parapetHeightM":0.24,"terracePresent":false},"materials":{"walls":"string","trim":"string","roof":"string","floor":"string","glazing":"string","trimHex":"#3d4a44"},"landscaping":{"includeTrees":true,"includeShrubs":true},"uncertainMeasurements":[],"conflicts":[]}`;

export function validateArchitecturalSpecCoherence(spec: AiArchitecturalSpec): {
  valid: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  if (spec.levels.length !== spec.footprint.floors) {
    issues.push(`levels.length (${spec.levels.length}) differs from footprint.floors (${spec.footprint.floors})`);
  }
  for (const rm of spec.rooms) {
    if (rm.width > spec.footprint.lengthM + 0.5 || rm.depth > spec.footprint.widthM + 0.5) {
      issues.push(`Room '${rm.name}' exceeds building footprint`);
    }
  }
  return { valid: issues.length === 0, issues };
}

export async function generateAiArchitecturalSpecFromImages(input: {
  images: Array<{ mimeType: "image/png" | "image/jpeg"; base64: string }>;
  userPrompt?: string;
  budget?: AiPipelineBudgetConfig;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  spec?: AiArchitecturalSpec;
  coherenceIssues?: string[];
  record: ProviderCallRecord;
  attempts: ProviderCallRecord[];
  error?: string;
}> {
  const promptText = input.userPrompt
    ? `${UNDERSTAND_PROMPT}\nContext: ${input.userPrompt}`
    : UNDERSTAND_PROMPT;

  const call = await invokeMultimodalProvider({
    stage: "understand",
    promptText,
    images: input.images,
    timeoutMs: input.budget?.timeoutMs,
    maxTokens: input.budget?.understandMaxTokens ?? input.budget?.maxTokens ?? 2400,
    reasoningEffort: input.budget?.reasoningEffort,
    reasoningEnabled: input.budget?.reasoningEnabled,
    reasoningMaxTokens: input.budget?.reasoningMaxTokens,
    jsonMode: input.budget?.jsonMode,
    maxRetries: input.budget?.maxRetries,
    signal: input.signal,
  });

  if (!call.ok) {
    return {
      ok: false,
      record: call.record,
      attempts: call.attempts,
      error: call.record.error ?? `Provider returned HTTP ${call.record.status}`,
    };
  }

  try {
    const rawJson = extractJsonObject(call.rawText);
    const spec = AiArchitecturalSpec.parse(rawJson);
    return { ok: true, spec, record: call.record, attempts: call.attempts };
  } catch (err) {
    return {
      ok: false,
      record: call.record,
      attempts: call.attempts,
      error: `Structured validation failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

const DESIGN_FROM_PROMPT_SYSTEM = `You are Studio's principal architectural designer.
Given a user's architectural brief, design a complete, cohesive, site-aware building as ONLY valid JSON matching AiArchitecturalSpec.
Requirements:
- Compose the building from multiple articulated volumes in "volumes" (main living volume, recessed upper wing, projecting cantilever, double-height entry, pavilion, or garage as appropriate — never a single plain rectangular box).
- Specify intentional "facadeElements" (vertical-fin, horizontal-louver, curtain-wall, sliding-glass, balustrade, canopy, feature-wall, column) aligned with floor elevations and rooms.
- Specify an appropriate "roof" ("flat", "gabled", "hipped", "shed", "butterfly", or "multi-level") with realistic overhangM and fasciaHeightM.
- Specify a restrained PBR "materials" palette (wallHex, accentHex, trimHex, woodHex, stoneHex, roofHex, glassTintHex).
- Specify an intentional "site" (siteWidthM, siteDepthM, driveway, walkway, terrace, boundaryWalls, plantingBeds, varied trees, landscapeLighting).
- Mark inferred text-brief dimensions with measurementSource: "inferred" and list key assumptions in uncertainMeasurements.`;

export async function generateAiArchitecturalSpecFromPrompt(input: {
  prompt: string;
  budget?: AiPipelineBudgetConfig;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  spec?: AiArchitecturalSpec;
  record: ProviderCallRecord;
  attempts: ProviderCallRecord[];
  error?: string;
}> {
  const call = await invokeMultimodalProvider({
    stage: "understand",
    promptText: `${DESIGN_FROM_PROMPT_SYSTEM}\n\nArchitectural brief:\n${input.prompt}`,
    images: [],
    timeoutMs: input.budget?.timeoutMs,
    maxTokens: input.budget?.understandMaxTokens ?? input.budget?.maxTokens ?? 3200,
    reasoningEffort: input.budget?.reasoningEffort,
    reasoningEnabled: input.budget?.reasoningEnabled,
    reasoningMaxTokens: input.budget?.reasoningMaxTokens,
    jsonMode: input.budget?.jsonMode,
    maxRetries: input.budget?.maxRetries,
    signal: input.signal,
  });

  if (!call.ok) {
    return {
      ok: false,
      record: call.record,
      attempts: call.attempts,
      error: call.record.error ?? `Provider returned HTTP ${call.record.status}`,
    };
  }

  try {
    const rawJson = extractJsonObject(call.rawText);
    const spec = AiArchitecturalSpec.parse(rawJson);
    return { ok: true, spec, record: call.record, attempts: call.attempts };
  } catch (err) {
    return {
      ok: false,
      record: call.record,
      attempts: call.attempts,
      error: `Structured validation failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Converts an AI-generated AiArchitecturalSpec into an ArchitecturalModel without
 * falling back to any hardcoded villa template.
 */
export function buildArchitecturalModelFromAiSpec(spec: AiArchitecturalSpec): ArchitecturalModel {
  const levels: ArchitecturalLevel[] = spec.levels.map((lvl) => ({
    floor: lvl.floor,
    label: lvl.label,
    elevationM: lvl.elevationM,
    heightM: lvl.heightM,
    footprint: {
      width: lvl.footprintWidthM,
      depth: lvl.footprintDepthM,
      offsetX: lvl.offsetX,
      offsetZ: lvl.offsetZ,
    },
  }));

  const walls: ArchitecturalWall[] = spec.walls.map((w) => ({
    id: w.id,
    floor: w.floor,
    start: w.start,
    end: w.end,
    height: w.height,
    thickness: w.thickness,
    exterior: w.exterior,
  }));

  // If AI didn't enumerate explicit walls, generate exterior perimeter walls for each volume (or level footprint)
  // plus interior room dividers along AI-supplied room boundaries.
  if (walls.length === 0) {
    const t = spec.footprint.wallThicknessM;
    if (spec.volumes && spec.volumes.length > 0) {
      for (const vol of spec.volumes) {
        const minX = vol.x - vol.width / 2;
        const maxX = vol.x + vol.width / 2;
        const minZ = vol.z - vol.depth / 2;
        const maxZ = vol.z + vol.depth / 2;
        walls.push(
          { id: `${vol.id}-south`, floor: vol.floor, start: [minX, maxZ], end: [maxX, maxZ], height: vol.heightM, thickness: t, exterior: true },
          { id: `${vol.id}-north`, floor: vol.floor, start: [minX, minZ], end: [maxX, minZ], height: vol.heightM, thickness: t, exterior: true },
          { id: `${vol.id}-west`, floor: vol.floor, start: [minX, minZ], end: [minX, maxZ], height: vol.heightM, thickness: t, exterior: true },
          { id: `${vol.id}-east`, floor: vol.floor, start: [maxX, minZ], end: [maxX, maxZ], height: vol.heightM, thickness: t, exterior: true },
        );
      }
    }
    for (const lvl of spec.levels) {
      const minX = lvl.offsetX - lvl.footprintWidthM / 2;
      const maxX = lvl.offsetX + lvl.footprintWidthM / 2;
      const minZ = lvl.offsetZ - lvl.footprintDepthM / 2;
      const maxZ = lvl.offsetZ + lvl.footprintDepthM / 2;
      if (!spec.volumes || spec.volumes.length === 0) {
        walls.push(
          { id: `f${lvl.floor}-south`, floor: lvl.floor, start: [minX, maxZ], end: [maxX, maxZ], height: lvl.heightM, thickness: t, exterior: true },
          { id: `f${lvl.floor}-north`, floor: lvl.floor, start: [minX, minZ], end: [maxX, minZ], height: lvl.heightM, thickness: t, exterior: true },
          { id: `f${lvl.floor}-west`, floor: lvl.floor, start: [minX, minZ], end: [minX, maxZ], height: lvl.heightM, thickness: t, exterior: true },
          { id: `f${lvl.floor}-east`, floor: lvl.floor, start: [maxX, minZ], end: [maxX, maxZ], height: lvl.heightM, thickness: t, exterior: true },
        );
      }

      // Synthesize interior partition walls from room edges inside this level's footprint
      const floorRooms = spec.rooms.filter((r) => r.floor === lvl.floor);
      const seenSegments = new Set<string>();
      for (const rm of floorRooms) {
        const rMinX = Number((rm.x - rm.width / 2).toFixed(2));
        const rMaxX = Number((rm.x + rm.width / 2).toFixed(2));
        const rMinZ = Number((rm.z - rm.depth / 2).toFixed(2));
        const rMaxZ = Number((rm.z + rm.depth / 2).toFixed(2));
        const candidates: Array<{ start: [number, number]; end: [number, number] }> = [];
        if (rMinX > minX + 0.35 && rMinX < maxX - 0.35) {
          candidates.push({ start: [rMinX, Math.max(minZ, rMinZ)], end: [rMinX, Math.min(maxZ, rMaxZ)] });
        }
        if (rMaxX > minX + 0.35 && rMaxX < maxX - 0.35) {
          candidates.push({ start: [rMaxX, Math.max(minZ, rMinZ)], end: [rMaxX, Math.min(maxZ, rMaxZ)] });
        }
        if (rMinZ > minZ + 0.35 && rMinZ < maxZ - 0.35) {
          candidates.push({ start: [Math.max(minX, rMinX), rMinZ], end: [Math.min(maxX, rMaxX), rMinZ] });
        }
        if (rMaxZ > minZ + 0.35 && rMaxZ < maxZ - 0.35) {
          candidates.push({ start: [Math.max(minX, rMinX), rMaxZ], end: [Math.min(maxX, rMaxX), rMaxZ] });
        }
        for (const seg of candidates) {
          const key = `${lvl.floor}:${seg.start[0].toFixed(1)},${seg.start[1].toFixed(1)}->${seg.end[0].toFixed(1)},${seg.end[1].toFixed(1)}`;
          if (seenSegments.has(key)) continue;
          seenSegments.add(key);
          walls.push({
            id: `f${lvl.floor}-part-${seenSegments.size}`,
            floor: lvl.floor,
            start: seg.start,
            end: seg.end,
            height: lvl.heightM,
            thickness: 0.16,
            exterior: false,
          });
        }
      }
    }
  }

  const openings: ArchitecturalOpening[] = spec.openings.map((op) => {
    const lvl = spec.levels.find((l) => l.floor === op.floor) ?? spec.levels[0];
    const baseY = op.floor === 0 ? 0.2 : lvl.elevationM + 0.2;
    return {
      id: op.id,
      floor: op.floor,
      kind: op.kind,
      center: [op.x, baseY + op.sillHeight + op.height / 2, op.z],
      width: op.width,
      height: op.height,
      axis: op.axis,
    };
  });

  const rooms: ArchitecturalRoom[] = spec.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    floor: r.floor,
    x: r.x,
    z: r.z,
    width: r.width,
    depth: r.depth,
    areaSqM: Number((r.width * r.depth).toFixed(1)),
    dimensionsSource: "supplied",
  }));

  return {
    title: spec.title,
    category: "residential-architecture",
    floors: spec.footprint.floors,
    overallDimensionsMetres: [
      spec.footprint.lengthM,
      spec.footprint.totalHeightM,
      spec.footprint.widthM,
    ],
    dimensionsSource: "supplied",
    levels,
    rooms,
    walls,
    openings,
    volumes: spec.volumes && spec.volumes.length > 0 ? spec.volumes : undefined,
    facadeElements: spec.facadeElements && spec.facadeElements.length > 0 ? spec.facadeElements : undefined,
    roofType: spec.roof.type,
    roofOverhangM: spec.roof.overhangM ?? 0.45,
    fasciaHeightM: spec.roof.fasciaHeightM ?? 0.22,
    site: spec.site,
    materialPalette: {
      wallHex: spec.materials.wallHex ?? "#F0ECE1",
      accentHex: spec.materials.accentHex ?? "#323634",
      trimHex: spec.materials.trimHex,
      woodHex: spec.materials.woodHex ?? "#9E744A",
      stoneHex: spec.materials.stoneHex ?? "#C4BDB0",
      roofHex: spec.materials.roofHex ?? "#3B3F3D",
      glassTintHex: spec.materials.glassTintHex ?? "#799CAD",
    },
    hasStairs: spec.staircase.present,
    hasTerrace: spec.roof.terracePresent,
    includeLandscaping: spec.landscaping.includeTrees || spec.landscaping.includeShrubs,
    materials: {
      walls: spec.materials.walls,
      trim: spec.materials.trim,
      roof: spec.materials.roof,
      floor: spec.materials.floor,
      glazing: spec.materials.glazing,
    },
    assumptions: spec.uncertainMeasurements,
  };
}

export function aiSpecToScenePlan(spec: AiArchitecturalSpec): ScenePlan {
  return ScenePlan.parse({
    category: "residential-architecture",
    title: spec.title.slice(0, 160),
    summary: spec.designIntent.slice(0, 800),
    environment: {
      lightingPreset: "daylight",
      backgroundHex: "#F7F6F0",
      groundPlane: true,
    },
    camera: {
      preferredView: "perspective",
      focalLengthMm: 35,
    },
    objects: [
      {
        id: "ai-reconstructed-building",
        name: spec.title.slice(0, 160),
        category: spec.typology.slice(0, 80),
        modelingStrategy: "canonical-architecture",
        dimensionsMetres: [
          spec.footprint.lengthM,
          spec.footprint.totalHeightM,
          spec.footprint.widthM,
        ],
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        material: spec.materials.walls.slice(0, 60),
        subcomponents: [
          "walls",
          "roof",
          "openings",
          ...spec.rooms.slice(0, 8).map((r) => r.name.slice(0, 40)),
        ],
        grounded: true,
      },
    ],
  });
}

export function applyAiCorrections(
  spec: AiArchitecturalSpec,
  corrections: AiCorrectionOperation[],
): AiArchitecturalSpec {
  const next: AiArchitecturalSpec = JSON.parse(JSON.stringify(spec)) as AiArchitecturalSpec;
  for (const c of corrections) {
    if (c.op === "adjust_footprint") {
      if (typeof c.lengthM === "number") next.footprint.lengthM = c.lengthM;
      if (typeof c.widthM === "number") next.footprint.widthM = c.widthM;
      if (typeof c.totalHeightM === "number") next.footprint.totalHeightM = c.totalHeightM;
      if (typeof c.wallThicknessM === "number") next.footprint.wallThicknessM = c.wallThicknessM;
    } else if (c.op === "adjust_level") {
      const lvl = next.levels.find((l) => l.floor === c.floor);
      if (lvl) {
        if (typeof c.footprintWidthM === "number") lvl.footprintWidthM = c.footprintWidthM;
        if (typeof c.footprintDepthM === "number") lvl.footprintDepthM = c.footprintDepthM;
        if (typeof c.offsetX === "number") lvl.offsetX = c.offsetX;
        if (typeof c.offsetZ === "number") lvl.offsetZ = c.offsetZ;
      }
    } else if (c.op === "add_opening") {
      if (!next.openings.some((o) => o.id === c.opening.id)) {
        next.openings.push(c.opening);
      }
    } else if (c.op === "set_staircase") {
      next.staircase.present = c.present;
      if (typeof c.x === "number") next.staircase.x = c.x;
      if (typeof c.z === "number") next.staircase.z = c.z;
    } else if (c.op === "update_materials") {
      if (c.walls) next.materials.walls = c.walls;
      if (c.trimHex) next.materials.trimHex = c.trimHex;
      if (c.wallHex) next.materials.wallHex = c.wallHex;
      if (c.woodHex) next.materials.woodHex = c.woodHex;
      if (c.stoneHex) next.materials.stoneHex = c.stoneHex;
      if (c.roofHex) next.materials.roofHex = c.roofHex;
    } else if (c.op === "add_volume") {
      next.volumes = next.volumes ?? [];
      if (!next.volumes.some((v) => v.id === c.volume.id)) {
        next.volumes.push(c.volume);
      }
    } else if (c.op === "add_facade_element") {
      next.facadeElements = next.facadeElements ?? [];
      if (!next.facadeElements.some((e) => e.id === c.element.id)) {
        next.facadeElements.push(c.element);
      }
    } else if (c.op === "update_roof") {
      if (c.type) next.roof.type = c.type;
      if (typeof c.overhangM === "number") next.roof.overhangM = c.overhangM;
      if (typeof c.terracePresent === "boolean") next.roof.terracePresent = c.terracePresent;
    }
  }
  return AiArchitecturalSpec.parse(next);
}

const CRITIQUE_PROMPT = `You are a senior architectural visual critic.
Compare Image 1 (the original architectural reference drawing or brief context) with Image 2 (the 3D model render generated from the AI specification).
Identify genuine architectural and visual differences (massing articulation, multi-volume composition, upper-floor wing asymmetry, window/door placement, facade fins/louvers/glazing, roof/overhang/parapet, materials, and site landscaping).
Return ONLY valid JSON matching this schema:
{
  "overallScore": number (0..100),
  "matchesReference": boolean,
  "strengths": ["string"],
  "defects": ["string"],
  "corrections": [
    { "op": "adjust_footprint"|"adjust_level"|"add_opening"|"set_staircase"|"update_materials"|"add_volume"|"add_facade_element"|"update_roof", ... }
  ]
}`;

export async function critiqueRenderedModelWithAi(input: {
  referenceImage: { mimeType: "image/png" | "image/jpeg"; base64: string };
  renderedPngBase64: string;
  spec: AiArchitecturalSpec;
  budget?: AiPipelineBudgetConfig;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  critique?: AiVisualCritique;
  record: ProviderCallRecord;
  attempts: ProviderCallRecord[];
  error?: string;
}> {
  const call = await invokeMultimodalProvider({
    stage: "critique",
    promptText: `${CRITIQUE_PROMPT}\n\nCurrent AI Specification:\n${JSON.stringify({
      title: input.spec.title,
      footprint: input.spec.footprint,
      levels: input.spec.levels,
      roomsCount: input.spec.rooms.length,
      openingsCount: input.spec.openings.length,
      staircase: input.spec.staircase,
    })}`,
    images: [
      input.referenceImage,
      { mimeType: "image/png", base64: input.renderedPngBase64 },
    ],
    timeoutMs: input.budget?.timeoutMs,
    maxTokens: input.budget?.maxTokens,
    reasoningEffort: input.budget?.reasoningEffort,
    maxRetries: input.budget?.maxRetries,
    signal: input.signal,
  });

  if (!call.ok) {
    return {
      ok: false,
      record: call.record,
      attempts: call.attempts,
      error: call.record.error ?? `Provider returned HTTP ${call.record.status}`,
    };
  }

  try {
    const critique = AiVisualCritique.parse(extractJsonObject(call.rawText));
    return { ok: true, critique, record: call.record, attempts: call.attempts };
  } catch (err) {
    return {
      ok: false,
      record: call.record,
      attempts: call.attempts,
      error: `Critique validation failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function renderSevenArchitecturalViews(
  group: THREE.Group,
  model: ArchitecturalModel,
): Promise<Array<{ name: string; png: Buffer }>> {
  const [L, H, W] = model.overallDimensionsMetres;
  const maxSpan = Math.max(L, W, 10);
  const views: Array<{ name: string; spec: CameraViewSpec }> = [
    {
      name: "3d-perspective",
      spec: { position: [L * 1.15, H * 1.5, W * 1.9], target: [0, H * 0.4, 0], fovDeg: 34 },
    },
    {
      name: "front-elevation",
      spec: { position: [0, H * 0.52, maxSpan * 1.8], target: [0, H * 0.52, 0], orthographic: true, orthoHeight: Math.max(8, H * 1.65) },
    },
    {
      name: "side-elevation",
      spec: { position: [maxSpan * 1.8, H * 0.52, 0], target: [0, H * 0.52, 0], orthographic: true, orthoHeight: Math.max(8, H * 1.65) },
    },
    {
      name: "floor-plan",
      spec: {
        position: [0, 24, 0],
        target: [0, 0, 0],
        orthographic: true,
        orthoHeight: maxSpan * 0.95,
        clipPlane: { axis: "y", max: 1.75 },
      },
    },
    {
      name: "section",
      spec: {
        position: [0, H * 0.52, maxSpan * 1.8],
        target: [0, H * 0.52, 0],
        orthographic: true,
        orthoHeight: Math.max(8, H * 1.6),
        clipPlane: { axis: "z", max: -0.25 },
      },
    },
    {
      name: "rooms",
      spec: {
        position: [-L * 0.85, 14, W * 1.4],
        target: [0, 0.8, 0],
        fovDeg: 32,
        clipPlane: { axis: "y", max: 2.7 },
      },
    },
    {
      name: "details",
      spec: {
        position: [L * 0.35, 2.6, W * 1.25],
        target: [0.8, 2.0, W * 0.45],
        fovDeg: 32,
      },
    },
  ];

  const out: Array<{ name: string; png: Buffer }> = [];
  for (const v of views) {
    const png = await renderThreeGroupToPng(group, v.spec, {
      width: 640,
      height: 420,
      backgroundHex: "#F7F6F0",
    });
    out.push({ name: v.name, png });
  }
  return out;
}

export async function runAiArchitecturalPipeline(input: {
  images: Array<{ mimeType: "image/png" | "image/jpeg"; base64: string }>;
  userPrompt?: string;
  enableCritique?: boolean;
  budget?: AiPipelineBudgetConfig;
  signal?: AbortSignal;
}) {
  // Stage A: Understand reference image -> structured specification
  const understand = await generateAiArchitecturalSpecFromImages(input);
  if (!understand.ok || !understand.spec) {
    return {
      ok: false as const,
      stageFailed: "understand" as const,
      error: understand.error ?? "AI architectural understanding failed",
      providerRecords: understand.attempts,
    };
  }

  // Stage B & C: Build initial 3D model and render
  let currentSpec = understand.spec;
  let model = buildArchitecturalModelFromAiSpec(currentSpec);
  let group = buildArchitecturalBuildingGroup(model, { paintHex: currentSpec.materials.trimHex });
  const initialQuality = evaluateGeometryQuality(group, "architecture");
  const initialRender = await renderThreeGroupToPng(
    group,
    {
      position: [currentSpec.footprint.lengthM * 1.15, currentSpec.footprint.totalHeightM * 1.5, currentSpec.footprint.widthM * 1.9],
      target: [0, currentSpec.footprint.totalHeightM * 0.4, 0],
      fovDeg: 34,
    },
    { width: 640, height: 420, backgroundHex: "#F7F6F0" },
  );

  const records: ProviderCallRecord[] = [...understand.attempts];
  let critiqueResult: AiVisualCritique | undefined;
  let refinedRender: Buffer | undefined;
  let budgetExceeded = false;
  const maxRefinements = Math.max(0, Math.min(3, input.budget?.maxRefinementIterations ?? 1));
  const maxCostUsd = input.budget?.maxCostUsd;

  // Stage D & E: Multimodal critique + bounded refinement within per-reference cost limit
  if (input.enableCritique !== false && input.images.length > 0 && maxRefinements > 0) {
    for (let iter = 0; iter < maxRefinements; iter++) {
      const spentUsd = records.reduce((sum, r) => sum + (r.costUsd ?? 0), 0);
      if (typeof maxCostUsd === "number" && spentUsd >= maxCostUsd) {
        budgetExceeded = true;
        break;
      }

      const activePng = refinedRender ?? initialRender;
      const critique = await critiqueRenderedModelWithAi({
        referenceImage: input.images[0],
        renderedPngBase64: activePng.toString("base64"),
        spec: currentSpec,
        budget: input.budget,
        signal: input.signal,
      });
      records.push(...critique.attempts);
      if (!critique.ok || !critique.critique) break;
      critiqueResult = critique.critique;
      if (critique.critique.corrections.length === 0) break;

      currentSpec = applyAiCorrections(currentSpec, critique.critique.corrections);
      model = buildArchitecturalModelFromAiSpec(currentSpec);
      group = buildArchitecturalBuildingGroup(model, { paintHex: currentSpec.materials.trimHex });
      refinedRender = await renderThreeGroupToPng(
        group,
        {
          position: [currentSpec.footprint.lengthM * 1.15, currentSpec.footprint.totalHeightM * 1.5, currentSpec.footprint.widthM * 1.9],
          target: [0, currentSpec.footprint.totalHeightM * 0.4, 0],
          fovDeg: 34,
        },
        { width: 640, height: 420, backgroundHex: "#F7F6F0" },
      );
    }
  }

  // Stage F: Final 7 views + quality comparison
  const finalQuality = evaluateGeometryQuality(group, "architecture");
  const sevenViews = await renderSevenArchitecturalViews(group, model);

  return {
    ok: true as const,
    initialSpec: understand.spec,
    finalSpec: currentSpec,
    scenePlan: aiSpecToScenePlan(currentSpec),
    model,
    group,
    initialQuality,
    finalQuality,
    initialRender,
    refinedRender,
    critique: critiqueResult,
    sevenViews,
    budgetExceeded,
    providerRecords: records,
  };
}
