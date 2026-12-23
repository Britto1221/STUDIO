import type { Geometry } from "@/lib/vision/schemas";
import { inspectModel } from "@/lib/architecture/inspect";
import { effectiveEvaluationLimits, STUDIO_COMPARISON, type StudioComparisonArm } from "./luna-single-adapter";

export const COMPARISON_PHASES = ["planning", "envelope", "site", "review"] as const;
export type ComparisonPhase = (typeof COMPARISON_PHASES)[number];

export const COMPARISON_PROMPT_SEQUENCE: readonly { phase: ComparisonPhase; prompt: string }[] = [
  {
    phase: "planning",
    prompt: "Review the active courtyard building and resolve vertical stair circulation cleanly across overlapping upper slabs, plus glazed reading/studio rooms using compose_room.",
  },
  {
    phase: "envelope",
    prompt: "Develop the exterior architectural composition: use develop_entrance for a sheltered arrival threshold, develop_facade_zone on front and side zones, and compose_architectural_assembly (continuous terracotta jaali & recessed colonnade) with rooftop shading.",
  },
  {
    phase: "site",
    prompt: "Establish site hierarchy and foreground depth using compose_architectural_assembly ('civic-forecourt') and landscaped courtyard elements.",
  },
  {
    phase: "review",
    prompt: "Inspect the exterior and circulation. Compare available views and apply the most important validated corrections you can make to the saved design.",
  },
];

export type ComparisonPreflight = {
  arms: Extract<ReturnType<typeof effectiveEvaluationLimits>, { phaseAttempts: number }>[];
  combinedCeilingUsd: number;
  liveEnabled: boolean;
  summary: string;
};

/**
 * Computes and formats the effective bounded limits for each comparison arm before any paid run starts.
 * Paid execution requires explicit opt-in via STUDIO_COMPARISON_LIVE=1.
 */
export function comparisonPreflightSummary(
  arms: readonly StudioComparisonArm[] = ["luna", "sol"],
  env: Record<string, string | undefined> = process.env,
): ComparisonPreflight {
  const details = arms.map((arm) =>
    effectiveEvaluationLimits(arm) as Extract<ReturnType<typeof effectiveEvaluationLimits>, { phaseAttempts: number }>,
  );
  const combinedCeilingUsd = Number(details.reduce((sum, item) => sum + item.ceilingUsd, 0).toFixed(4));
  const liveEnabled = env.STUDIO_COMPARISON_LIVE === "1";
  const lines = [
    `Studio Comparison Preflight (liveEnabled=${liveEnabled}, combinedCeiling=$${combinedCeilingUsd.toFixed(2)})`,
    ...details.map((d) =>
      `  - ${d.evaluation}: model=${d.model}, ceiling=$${d.ceilingUsd.toFixed(2)}, attempts=${d.attempts} (${d.phaseAttempts}/phase), inputCap=${d.maximumInputTokens}, outputCap=${d.maximumOutputTokens}, failureLimit=${d.failureLimit}`,
    ),
  ];
  return { arms: details, combinedCeilingUsd, liveEnabled, summary: lines.join("\n") };
}

export function assertComparisonLiveApproved(env: Record<string, string | undefined> = process.env): void {
  if (env.STUDIO_COMPARISON_LIVE !== "1") {
    throw new Error(
      `Paid comparison run blocked: set STUDIO_COMPARISON_LIVE=1 after reviewing preflight limits.\n${comparisonPreflightSummary(["luna", "sol"], env).summary}`,
    );
  }
}

export type ComparisonOutcomeScore = {
  arm: StudioComparisonArm;
  model: string;
  toolCalls: number;
  rejectedToolCalls: number;
  toolSuccessRate: number;
  inspectionOk: boolean;
  technicalDefectCount: number;
  spatialOk: boolean | null;
  wallCount: number;
  formCount: number;
  assemblyCount: number;
  designQuality: ReturnType<typeof inspectModel>["designQuality"] | null;
};

export function scoreComparisonOutcome(input: {
  arm: StudioComparisonArm;
  geometry: Geometry | null;
  toolCalls: { name: string; ok: boolean }[];
}): ComparisonOutcomeScore {
  const rejectedToolCalls = input.toolCalls.filter((c) => !c.ok).length;
  const toolSuccessRate = input.toolCalls.length
    ? Number(((input.toolCalls.length - rejectedToolCalls) / input.toolCalls.length).toFixed(3))
    : 1;
  const report = input.geometry ? inspectModel(input.geometry) : null;
  return {
    arm: input.arm,
    model: STUDIO_COMPARISON[input.arm].model,
    toolCalls: input.toolCalls.length,
    rejectedToolCalls,
    toolSuccessRate,
    inspectionOk: report?.ok ?? false,
    technicalDefectCount: report?.technicalDefectCount ?? 0,
    spatialOk: report?.spatial?.ok ?? null,
    wallCount: input.geometry?.walls.length ?? 0,
    formCount: input.geometry?.forms?.length ?? 0,
    assemblyCount: input.geometry?.assemblies?.length ?? 0,
    designQuality: report?.designQuality ?? null,
  };
}
