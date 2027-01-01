import { z } from "zod";
import type { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import {
  generateBuildingV2Plan,
  SpatialArrangementSchema,
  StairTypeSchema,
  validateBuildingV2,
  type BuildingV2Spec,
  type BuildingV2ValidationReport,
} from "./interior-building-v2";

export const AiDesignRoomProposalSchema = z.object({
  name: z.string().min(1).max(60),
  roomType: z.string().min(1).max(40),
  floor: z.number().int().min(0).max(40),
  targetAreaSqM: z.number().min(2).max(1000).optional(),
  privacy: z.enum(["public", "semi-private", "private", "service"]).default("semi-private"),
  daylightRequired: z.boolean().default(true),
  adjacentTo: z.array(z.string()).default([]),
});

export const SiteAnalysisSchema = z.object({
  widthM: z.number().positive().optional(),
  depthM: z.number().positive().optional(),
  northDirectionDeg: z.number().min(0).max(360).optional(),
  accessSide: z.enum(["north", "south", "east", "west"]).optional(),
  setbacksM: z.object({ front: z.number().min(0).optional(), rear: z.number().min(0).optional(), side: z.number().min(0).optional() }).optional(),
  views: z.array(z.string()).default([]),
  noiseSources: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
});

export const ClimateStrategySchema = z.object({
  solarOrientation: z.string().optional(),
  prevailingWind: z.string().optional(),
  crossVentilationStrategy: z.string().optional(),
  shadingStrategy: z.string().optional(),
  daylightNotes: z.string().optional(),
  simulationPerformed: z.boolean().default(false),
});

export const CirculationStrategySchema = z.object({
  publicPath: z.string().optional(),
  privatePath: z.string().optional(),
  servicePath: z.string().optional(),
  accessiblePath: z.string().optional(),
  entranceHierarchy: z.string().optional(),
});

export const SpatialCritiqueSchema = z.object({
  weaknesses: z.array(z.string()).default([]),
  prioritizedImprovements: z.array(z.string()).default([]),
  proportionNotes: z.string().optional(),
  privacyNotes: z.string().optional(),
  daylightNotes: z.string().optional(),
});

export const CodeComplianceEntrySchema = z.object({
  jurisdiction: z.string().min(1),
  codeSource: z.string().min(1),
  edition: z.string().optional(),
  requirement: z.string().min(1),
  measuredValue: z.string().optional(),
  status: z.enum(["compliant", "non_compliant", "unverified"]).default("unverified"),
});

export const DesignAlternativeSchema = z.object({
  concept: z.string().min(1),
  arrangement: SpatialArrangementSchema,
  zoningStrategy: z.string(),
  circulationStrategy: z.string(),
  environmentalStrategy: z.string(),
  advantages: z.array(z.string()).default([]),
  disadvantages: z.array(z.string()).default([]),
});

export const AiArchitecturalDesignPlanSchema = z.object({
  title: z.string().min(1).max(120),
  arrangement: SpatialArrangementSchema,
  stairType: StairTypeSchema.default("straight"),
  rationale: z.string().min(1).max(1200),
  assumptions: z.array(z.string()).default([]),
  rooms: z.array(AiDesignRoomProposalSchema).min(1).max(40),
  siteAnalysis: SiteAnalysisSchema.optional(),
  climateStrategy: ClimateStrategySchema.optional(),
  circulationStrategy: CirculationStrategySchema.optional(),
  spatialCritique: SpatialCritiqueSchema.optional(),
  codeCompliance: z.array(CodeComplianceEntrySchema).optional(),
  alternatives: z.array(DesignAlternativeSchema).optional(),
  forceOverlapTestBug: z.boolean().optional(),
});
export type AiArchitecturalDesignPlan = z.infer<typeof AiArchitecturalDesignPlanSchema>;

export interface AiDesignLoopMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface RunAiArchitecturalDesignLoopInput {
  brief: string;
  baseArchSpec: AiArchitecturalSpec;
  maxIterations?: number;
  /**
   * Optional provider-agnostic AI model callback (OpenRouter / Gemini / Groq / NVIDIA).
   * When omitted or failing, the loop explicitly falls back to deterministic planning
   * and labels `decisionSource: "deterministic-fallback"`.
   */
  invokeModel?: (
    messages: AiDesignLoopMessage[],
    iteration: number,
  ) => Promise<unknown>;
}

export interface RunAiArchitecturalDesignLoopResult {
  buildingV2: BuildingV2Spec;
  validation: BuildingV2ValidationReport;
  decisionSource: "ai" | "deterministic-fallback";
  iterations: number;
  revisionHistory: Array<{
    iteration: number;
    valid: boolean;
    criticalErrors: string[];
    disconnectedRooms: string[];
  }>;
  explanation: string;
  assumptions: string[];
  intelligence?: Pick<
    AiArchitecturalDesignPlan,
    | "siteAnalysis"
    | "climateStrategy"
    | "circulationStrategy"
    | "spatialCritique"
    | "codeCompliance"
    | "alternatives"
  >;
}

export function compileAiPlanToBuildingV2(
  plan: AiArchitecturalDesignPlan,
  baseArchSpec: AiArchitecturalSpec,
): BuildingV2Spec {
  // Apply site setbacks when both site dimensions and setbacks are explicitly supplied
  let effectiveBase = baseArchSpec;
  const site = plan.siteAnalysis;
  if (site?.widthM && site?.depthM && site.setbacksM) {
    const sbSide = site.setbacksM.side ?? 0;
    const sbFront = site.setbacksM.front ?? 0;
    const sbRear = site.setbacksM.rear ?? 0;
    const maxW = Math.max(4, site.widthM - sbSide * 2);
    const maxD = Math.max(4, site.depthM - sbFront - sbRear);
    const nextW = Math.min(baseArchSpec.footprint.lengthM, maxW);
    const nextD = Math.min(baseArchSpec.footprint.widthM, maxD);
    if (nextW !== baseArchSpec.footprint.lengthM || nextD !== baseArchSpec.footprint.widthM) {
      effectiveBase = {
        ...baseArchSpec,
        footprint: { ...baseArchSpec.footprint, lengthM: nextW, widthM: nextD },
        levels: baseArchSpec.levels.map((l) => ({
          ...l,
          footprintWidthM: Math.min(l.footprintWidthM, maxW),
          footprintDepthM: Math.min(l.footprintDepthM, maxD),
        })),
      };
    }
  }

  const v2 = generateBuildingV2Plan(effectiveBase, {
    arrangement: plan.arrangement,
    stairType: plan.stairType,
    includeFurniture: true,
  });
  v2.title = plan.title;

  // Map orientation and climate shading strategy to deterministic BuildingV2 facade shading.
  if (plan.climateStrategy?.shadingStrategy || plan.siteAnalysis?.northDirectionDeg !== undefined) {
    const shadeText = `${plan.climateStrategy?.shadingStrategy ?? ""} ${plan.climateStrategy?.solarOrientation ?? ""}`.toLowerCase();
    const shadingType: "overhang" | "vertical_fins" | "louvers" = /\bfin\b|\bfins\b|vertical/.test(shadeText)
      ? "vertical_fins"
      : /\blouver|\blouvre/.test(shadeText)
        ? "louvers"
        : "overhang";
    const shadedFacades: Array<"north" | "south" | "east" | "west"> = [];
    for (const dir of ["north", "south", "east", "west"] as const) {
      if (new RegExp(`\\b${dir}\\b`).test(shadeText)) shadedFacades.push(dir);
    }
    if (shadedFacades.length === 0 && plan.climateStrategy?.shadingStrategy) {
      shadedFacades.push("west", "south");
    }
    v2.orientation = {
      northDirectionDeg: plan.siteAnalysis?.northDirectionDeg ?? 0,
      shadingType,
      shadedFacades,
    };
  }

  // Apply AI-proposed room names, types, and privacy/adjacency context deterministically
  // onto each floor without allowing arbitrary unvalidated overlap coordinates.
  for (const fl of v2.floors) {
    const proposedForFloor = plan.rooms.filter((r) => r.floor === fl.floor);
    const pool = proposedForFloor.length > 0 ? proposedForFloor : plan.rooms;
    fl.rooms.forEach((rm, idx) => {
      const p = pool[idx];
      if (p) {
        rm.name = p.name;
        rm.roomType = p.roomType;
      }
    });
    if (plan.forceOverlapTestBug && fl.floor === 0 && fl.rooms.length >= 2) {
      fl.rooms[1].x = fl.rooms[0].x;
      fl.rooms[1].z = fl.rooms[0].z;
    }
  }
  return v2;
}

/**
 * Bounded AI-native architectural design & self-revision loop.
 * AI proposes spatial planning & design rationale -> deterministic compiler produces
 * BuildingV2Spec -> validateBuildingV2() checks bounds, overlap, circulation, connectivity ->
 * validation errors are fed back to the AI for bounded revision (max 5 iterations).
 */
export async function runAiArchitecturalDesignLoop(
  input: RunAiArchitecturalDesignLoopInput,
): Promise<RunAiArchitecturalDesignLoopResult> {
  const maxIterations = Math.max(1, Math.min(input.maxIterations ?? 3, 5));
  const revisionHistory: RunAiArchitecturalDesignLoopResult["revisionHistory"] = [];

  if (!input.invokeModel) {
    const v2 = generateBuildingV2Plan(input.baseArchSpec, { includeFurniture: true });
    const validation = validateBuildingV2(v2);
    return {
      buildingV2: v2,
      validation,
      decisionSource: "deterministic-fallback",
      iterations: 1,
      revisionHistory: [
        {
          iteration: 1,
          valid: validation.valid,
          criticalErrors: validation.criticalErrors,
          disconnectedRooms: validation.disconnectedRooms,
        },
      ],
      explanation: `Deterministic fallback plan (${v2.arrangement}) generated without a live AI callback.`,
      assumptions: ["No live AI architectural reasoning callback supplied; used deterministic typology defaults."],
    };
  }

  const messages: AiDesignLoopMessage[] = [
    {
      role: "system",
      content:
        "You are Studio's Architectural Design Intelligence. Return a JSON plan matching AiArchitecturalDesignPlanSchema including: spatial arrangement, room allocation, stairType, rationale, assumptions, siteAnalysis (dimensions, northDirectionDeg, accessSide, setbacksM, views, noiseSources), climateStrategy (solarOrientation, prevailingWind, crossVentilationStrategy, shadingStrategy, simulationPerformed:false), circulationStrategy (publicPath, privatePath, servicePath, accessiblePath, entranceHierarchy), spatialCritique (weaknesses, prioritizedImprovements), codeCompliance (status:'unverified' unless verified), and alternatives.",
    },
    {
      role: "user",
      content: `Brief: ${input.brief}\nTypology: ${input.baseArchSpec.typology}\nFloors: ${input.baseArchSpec.footprint.floors}\nFootprint: ${input.baseArchSpec.footprint.lengthM}m x ${input.baseArchSpec.footprint.widthM}m`,
    },
  ];

  let lastV2: BuildingV2Spec | null = null;
  let lastValidation: BuildingV2ValidationReport | null = null;
  let lastPlan: AiArchitecturalDesignPlan | null = null;

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    let raw: unknown;
    try {
      raw = await input.invokeModel(messages, iteration);
    } catch {
      // Provider failure falls back cleanly while preserving structured BuildingV2Spec output
      const v2 = generateBuildingV2Plan(input.baseArchSpec, { includeFurniture: true });
      const validation = validateBuildingV2(v2);
      return {
        buildingV2: v2,
        validation,
        decisionSource: "deterministic-fallback",
        iterations: iteration,
        revisionHistory: [
          ...revisionHistory,
          {
            iteration,
            valid: validation.valid,
            criticalErrors: validation.criticalErrors,
            disconnectedRooms: validation.disconnectedRooms,
          },
        ],
        explanation: "AI provider call failed; fell back to deterministic valid BuildingV2Spec.",
        assumptions: ["AI provider unavailable during design loop; deterministic fallback applied."],
      };
    }

    const parsed = AiArchitecturalDesignPlanSchema.safeParse(raw);
    if (!parsed.success) {
      messages.push({
        role: "user",
        content: `Schema validation failed: ${parsed.error.issues.map((i) => i.message).join("; ")}. Revise and return a valid AiArchitecturalDesignPlan JSON object.`,
      });
      revisionHistory.push({
        iteration,
        valid: false,
        criticalErrors: ["AI output failed AiArchitecturalDesignPlanSchema validation."],
        disconnectedRooms: [],
      });
      continue;
    }

    lastPlan = parsed.data;
    lastV2 = compileAiPlanToBuildingV2(parsed.data, input.baseArchSpec);
    lastValidation = validateBuildingV2(lastV2);
    revisionHistory.push({
      iteration,
      valid: lastValidation.valid,
      criticalErrors: lastValidation.criticalErrors,
      disconnectedRooms: lastValidation.disconnectedRooms,
    });

    if (lastValidation.valid && lastValidation.disconnectedRooms.length === 0) {
      return {
        buildingV2: lastV2,
        validation: lastValidation,
        decisionSource: "ai",
        iterations: iteration,
        revisionHistory,
        explanation: parsed.data.rationale,
        assumptions: parsed.data.assumptions,
        intelligence: {
          siteAnalysis: parsed.data.siteAnalysis,
          climateStrategy: parsed.data.climateStrategy,
          circulationStrategy: parsed.data.circulationStrategy,
          spatialCritique: parsed.data.spatialCritique,
          codeCompliance: parsed.data.codeCompliance,
          alternatives: parsed.data.alternatives,
        },
      };
    }

    // Feed real validation feedback back to AI for bounded revision
    messages.push({
      role: "assistant",
      content: JSON.stringify(parsed.data),
    });
    messages.push({
      role: "user",
      content: `Deterministic geometry validation reported errors:\nCritical: ${lastValidation.criticalErrors.join("; ") || "none"}\nDisconnected rooms: ${lastValidation.disconnectedRooms.join(", ") || "none"}\nRevise your architectural plan to resolve these conflicts.`,
    });
  }

  // Max iterations exhausted — return last validated state honestly
  const fallbackV2 = lastV2 ?? generateBuildingV2Plan(input.baseArchSpec, { includeFurniture: true });
  const fallbackValidation = lastValidation ?? validateBuildingV2(fallbackV2);
  return {
    buildingV2: fallbackV2,
    validation: fallbackValidation,
    decisionSource: lastPlan ? "ai" : "deterministic-fallback",
    iterations: maxIterations,
    revisionHistory,
    explanation: lastPlan?.rationale ?? "Reached max AI revision iterations; fell back to deterministic plan.",
    assumptions: lastPlan?.assumptions ?? ["Max revision iterations reached."],
  };
}

export const VisualCritiqueRoomEditSchema = z.object({
  roomName: z.string().min(1),
  widthDeltaM: z.number().min(-4).max(6).optional(),
  depthDeltaM: z.number().min(-4).max(6).optional(),
});

export const VisualCritiqueResultSchema = z.object({
  strengths: z.array(z.string()).default([]),
  weaknesses: z.array(z.string()).default([]),
  functionalConcerns: z.array(z.string()).default([]),
  visualConcerns: z.array(z.string()).default([]),
  environmentalConcerns: z.array(z.string()).default([]),
  prioritizedImprovements: z.array(z.string()).default([]),
  updatedShadingType: z.enum(["overhang", "vertical_fins", "louvers"]).optional(),
  updatedShadedFacades: z.array(z.enum(["north", "south", "east", "west"])).optional(),
  updatedArrangement: SpatialArrangementSchema.optional(),
  roomEdits: z.array(VisualCritiqueRoomEditSchema).optional(),
});
export type VisualCritiqueResult = z.infer<typeof VisualCritiqueResultSchema>;

export interface VisualCritiqueViewInput {
  viewName: "axonometric" | "front" | "side" | "floor-plan" | "interior";
  dataUrl: string;
}

/**
 * Bounded AI visual self-critique (max 1 critique invocation, optional targeted revision).
 * Combines rendered views with exact BuildingV2Spec + validation evidence so screenshots
 * never override deterministic dimensions. Never claims code/structural/thermal certification.
 */
export async function runVisualArchitecturalCritique(input: {
  buildingV2: BuildingV2Spec;
  validation: BuildingV2ValidationReport;
  views: VisualCritiqueViewInput[];
  invokeVisionCritique?: (payload: {
    views: VisualCritiqueViewInput[];
    structuredSummary: {
      title: string;
      typology: string;
      arrangement: string;
      floorCount: number;
      footprintM: [number, number];
      totalHeightM: number;
      roomCount: number;
      validationValid: boolean;
      criticalErrors: string[];
      disconnectedRooms: string[];
    };
  }) => Promise<unknown>;
}): Promise<{
  critique: VisualCritiqueResult | null;
  revisedBuildingV2: BuildingV2Spec;
  revisionApplied: boolean;
  invocations: number;
  disclaimer: string;
}> {
  const disclaimer =
    "Visual critique evaluates composition and observable design intent only; it does not prove structural safety, building-code compliance, exact room dimensions, thermal performance, airflow, or accessibility.";

  if (!input.invokeVisionCritique || input.views.length === 0) {
    return {
      critique: null,
      revisedBuildingV2: input.buildingV2,
      revisionApplied: false,
      invocations: 0,
      disclaimer,
    };
  }

  // Keep token cost bounded: send at most 3 key views (axonometric, front, floor-plan)
  const boundedViews = input.views.slice(0, 3);
  const raw = await input.invokeVisionCritique({
    views: boundedViews,
    structuredSummary: {
      title: input.buildingV2.title,
      typology: input.buildingV2.typology,
      arrangement: input.buildingV2.arrangement,
      floorCount: input.buildingV2.floorCount,
      footprintM: [input.buildingV2.footprintWidthM, input.buildingV2.footprintDepthM],
      totalHeightM: input.buildingV2.totalHeightM,
      roomCount: input.buildingV2.floors.reduce((s, f) => s + f.rooms.length, 0),
      validationValid: input.validation.valid,
      criticalErrors: input.validation.criticalErrors,
      disconnectedRooms: input.validation.disconnectedRooms,
    },
  });

  const parsed = VisualCritiqueResultSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      critique: null,
      revisedBuildingV2: input.buildingV2,
      revisionApplied: false,
      invocations: 1,
      disclaimer,
    };
  }

  const critique = parsed.data;
  const shouldReviseShading = Boolean(critique.updatedShadingType || critique.updatedShadedFacades);
  const shouldReviseArrangement = Boolean(critique.updatedArrangement);
  const shouldReviseRooms = Boolean(critique.roomEdits && critique.roomEdits.length > 0);
  if (!shouldReviseShading && !shouldReviseArrangement && !shouldReviseRooms) {
    return {
      critique,
      revisedBuildingV2: input.buildingV2,
      revisionApplied: false,
      invocations: 1,
      disclaimer,
    };
  }

  const nextFloors = shouldReviseRooms
    ? input.buildingV2.floors.map((fl) => ({
        ...fl,
        rooms: fl.rooms.map((rm) => {
          const edit = critique.roomEdits?.find((e) => e.roomName.toLowerCase() === rm.name.toLowerCase());
          if (!edit) return rm;
          const width = Math.max(1.0, Math.round((rm.width + (edit.widthDeltaM ?? 0)) * 100) / 100);
          const depth = Math.max(1.0, Math.round((rm.depth + (edit.depthDeltaM ?? 0)) * 100) / 100);
          return { ...rm, width, depth, areaSqM: Math.round(width * depth * 100) / 100 };
        }),
      }))
    : input.buildingV2.floors;

  const revisedBuildingV2: BuildingV2Spec = {
    ...input.buildingV2,
    arrangement: critique.updatedArrangement ?? input.buildingV2.arrangement,
    floors: nextFloors,
    ...(shouldReviseShading
      ? {
          orientation: {
            northDirectionDeg: input.buildingV2.orientation?.northDirectionDeg ?? 0,
            shadingType: critique.updatedShadingType ?? input.buildingV2.orientation?.shadingType ?? "overhang",
            shadedFacades:
              critique.updatedShadedFacades ??
              input.buildingV2.orientation?.shadedFacades ??
              ["west"],
          },
        }
      : {}),
  };

  return {
    critique,
    revisedBuildingV2,
    revisionApplied: true,
    invocations: 1,
    disclaimer,
  };
}
