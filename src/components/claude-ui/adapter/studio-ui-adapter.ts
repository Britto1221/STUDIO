/**
 * Thin, web-only adapter boundary between Studio's backend models/registries
 * and the independently reconstructed components under src/components/claude-ui/.
 *
 * Architectural boundary:
 * - No Electron, IPC, filesystem, or external harness imports.
 * - Does not create a parallel conversation store or duplicate streaming logic.
 * - Maps authoritative Studio types (CLAUDE_MODEL_REGISTRY, ReasoningEffort,
 *   ChatMessageView, ArtifactLifecycleRecord) into claude-ui props.
 */

import {
  CLAUDE_MODEL_REGISTRY,
  type ClaudeModelId,
  type ReasoningEffort,
} from "@/lib/claude/registry";
import type { ArtifactLifecycleRecord } from "@/lib/artifacts/lifecycle";
import type {
  ClaudeEffortLevel,
  ClaudeModelOption,
} from "../composer/claude-model-selector";

const EFFORT_TO_UI: Record<ReasoningEffort, ClaudeEffortLevel> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra High",
};

const UI_TO_EFFORT: Record<ClaudeEffortLevel, ReasoningEffort> = {
  Low: "low",
  Medium: "medium",
  High: "high",
  "Extra High": "xhigh",
};

export function toUiEffort(effort: ReasoningEffort): ClaudeEffortLevel {
  return EFFORT_TO_UI[effort] ?? "Medium";
}

export function fromUiEffort(effort: ClaudeEffortLevel): ReasoningEffort {
  return UI_TO_EFFORT[effort] ?? "medium";
}

export function listStudioModelOptions(): ClaudeModelOption[] {
  return (Object.keys(CLAUDE_MODEL_REGISTRY) as ClaudeModelId[]).map((id) => {
    const spec = CLAUDE_MODEL_REGISTRY[id];
    return {
      id,
      label: spec.displayName,
      description: spec.defaultEffort ? `Default effort: ${spec.defaultEffort}` : undefined,
    };
  });
}

export function resolveSupportedUiEfforts(modelId: ClaudeModelId): ClaudeEffortLevel[] {
  const spec = CLAUDE_MODEL_REGISTRY[modelId];
  return spec ? spec.supportedEfforts.map(toUiEffort) : ["Medium"];
}

export function resolveArtifactValidationSummary(lifecycle?: ArtifactLifecycleRecord | null): {
  revision: number | null;
  status: "valid" | "failed" | "needs_revalidation" | "unvalidated";
  label: string;
} {
  if (!lifecycle) {
    return { revision: null, status: "unvalidated", label: "Not validated" };
  }
  const { lastValidatedRevision, latestWorkingRevision, validationStatus } = lifecycle.revisions;
  const effective =
    lastValidatedRevision !== null && lastValidatedRevision < latestWorkingRevision
      ? "needs_revalidation"
      : validationStatus;

  const labelMap = {
    valid: "Validated",
    failed: "Validation failed",
    needs_revalidation: "Needs revalidation",
    unvalidated: "Not validated",
  } as const;

  return {
    revision: latestWorkingRevision,
    status: effective,
    label: labelMap[effective],
  };
}
