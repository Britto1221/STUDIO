import { z } from "zod";
import {
  ClaudeModelId,
  DEFAULT_CLAUDE_CONFIG,
  ReasoningEffort,
  reconcileEffortOnModelSwitch,
  validateReasoningEffort,
} from "./registry";

export const ClaudeConfigPreference = z.object({
  modelId: ClaudeModelId,
  effort: ReasoningEffort,
});
export type ClaudeConfigPreference = z.infer<typeof ClaudeConfigPreference>;

export type ResolvedClaudeConfig = {
  modelId: ClaudeModelId;
  effort: ReasoningEffort;
  source: "session" | "user" | "default";
  adjusted: boolean;
  reason?: string;
};

/**
 * Resolves effective Claude configuration with strict precedence:
 * 1. Explicit session override
 * 2. Persisted user preference
 * 3. Studio default (Claude Opus 5.6, Low effort)
 */
export function resolveEffectiveClaudeConfig(input: {
  sessionOverride?: Partial<ClaudeConfigPreference> | null;
  userPreference?: Partial<ClaudeConfigPreference> | null;
}): ResolvedClaudeConfig {
  const pick = (
    raw: Partial<ClaudeConfigPreference> | null | undefined,
    source: "session" | "user",
  ): ResolvedClaudeConfig | null => {
    if (!raw?.modelId) return null;
    const modelParsed = ClaudeModelId.safeParse(raw.modelId);
    if (!modelParsed.success) return null;
    const effortParsed = ReasoningEffort.safeParse(raw.effort);
    const requestedEffort = effortParsed.success ? effortParsed.data : DEFAULT_CLAUDE_CONFIG.effort;
    const check = validateReasoningEffort(modelParsed.data, requestedEffort);
    if (check.ok) {
      return { modelId: modelParsed.data, effort: check.effort, source, adjusted: false };
    }
    const reconciled = reconcileEffortOnModelSwitch(modelParsed.data, requestedEffort);
    return {
      modelId: modelParsed.data,
      effort: reconciled.effort,
      source,
      adjusted: reconciled.adjusted,
      reason: reconciled.reason,
    };
  };

  return (
    pick(input.sessionOverride, "session") ??
    pick(input.userPreference, "user") ?? {
      modelId: DEFAULT_CLAUDE_CONFIG.modelId,
      effort: DEFAULT_CLAUDE_CONFIG.effort,
      source: "default",
      adjusted: false,
    }
  );
}

/**
 * Freezes configuration for an in-flight request so live UI changes
 * apply only to subsequent requests.
 */
export function snapshotRequestConfig(config: ClaudeConfigPreference): Readonly<ClaudeConfigPreference> {
  return Object.freeze({ modelId: config.modelId, effort: config.effort });
}
