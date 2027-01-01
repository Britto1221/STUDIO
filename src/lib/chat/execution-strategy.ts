import type { ParsedStudioInput } from "./execution-brief";

export type ExecutionMode = "one_shot" | "targeted_patch" | "multi_stage";

export interface ArtifactTriggerPolicy {
  autoCreateOnExplicitRequest: boolean;
  allowImplicitCreation: boolean;
  requireExplicitOpen: boolean;
}

export const DEFAULT_ARTIFACT_TRIGGER_POLICY: ArtifactTriggerPolicy = {
  autoCreateOnExplicitRequest: true,
  allowImplicitCreation: false,
  requireExplicitOpen: true,
};

export interface ExecutionStrategyDecision {
  mode: ExecutionMode;
  reason: string;
  shouldCreateArtifact: boolean;
  shouldOpenSeparately: boolean;
  estimatedModelCalls: number;
}

const EXPLICIT_ARTIFACT_RE =
  /\b(create|build|generate|make|write)\s+(?:a|an|the)?\s*(?:standalone\s+|interactive\s+)?(?:html|web\s*app|demo|script|document|artifact|3d\s+(?:scene|model|house|building|viewer)|floor\s*plan|elevation|section)\b/i;

const LOCAL_EDIT_RE =
  /\b(change|update|modify|tweak|adjust|fix|rename|replace|move|resize|recolor|recolour|set\s+the\s+color)\b/i;

const COMPLEX_MULTI_STAGE_RE =
  /\b(multi[- ]?storey|full\s+building|complete\s+architectural|competition\s+board|site\s+plan\s+and|multiple\s+files|refactor\s+the\s+entire|debug\s+and\s+verify)\b/i;

/**
 * Selects the leanest execution strategy that preserves correctness:
 * - one_shot for self-contained HTML, scripts, simple demos, and complete execution briefs
 * - targeted_patch for local edits against an active artifact
 * - multi_stage for complex dependent architectural or multi-file tasks
 */
export function selectExecutionStrategy(input: {
  parsed: ParsedStudioInput;
  hasActiveArtifact: boolean;
  policy?: Partial<ArtifactTriggerPolicy>;
}): ExecutionStrategyDecision {
  const policy: ArtifactTriggerPolicy = { ...DEFAULT_ARTIFACT_TRIGGER_POLICY, ...input.policy };
  const text = input.parsed.kind === "execution_brief" ? input.parsed.brief.objective : input.parsed.prompt;

  const explicitArtifact =
    policy.autoCreateOnExplicitRequest &&
    (EXPLICIT_ARTIFACT_RE.test(text) ||
      (input.parsed.kind === "execution_brief" &&
        input.parsed.brief.deliverables.some((d) => EXPLICIT_ARTIFACT_RE.test(d) || /html|script|artifact|3d/i.test(d))));

  if (input.hasActiveArtifact && LOCAL_EDIT_RE.test(text) && !COMPLEX_MULTI_STAGE_RE.test(text)) {
    return {
      mode: "targeted_patch",
      reason: "Active artifact targeted by a local modification request; prefer incremental patch over full rebuild.",
      shouldCreateArtifact: false,
      shouldOpenSeparately: false,
      estimatedModelCalls: 1,
    };
  }

  if (COMPLEX_MULTI_STAGE_RE.test(text)) {
    return {
      mode: "multi_stage",
      reason: "Complex dependent task requires bounded multi-stage execution and verification.",
      shouldCreateArtifact: explicitArtifact,
      shouldOpenSeparately: policy.requireExplicitOpen && explicitArtifact,
      estimatedModelCalls: 3,
    };
  }

  if (input.parsed.kind === "execution_brief" && input.parsed.isComplete) {
    return {
      mode: "one_shot",
      reason: "Complete structured execution brief supplied; run one principal generation call followed by local validation.",
      shouldCreateArtifact: explicitArtifact,
      shouldOpenSeparately: policy.requireExplicitOpen && explicitArtifact,
      estimatedModelCalls: 1,
    };
  }

  if (explicitArtifact) {
    return {
      mode: "one_shot",
      reason: "Self-contained artifact request; prefer one-shot generation and deterministic local validation.",
      shouldCreateArtifact: true,
      shouldOpenSeparately: policy.requireExplicitOpen,
      estimatedModelCalls: 1,
    };
  }

  return {
    mode: "one_shot",
    reason: "Standard single-turn conversational request.",
    shouldCreateArtifact: policy.allowImplicitCreation,
    shouldOpenSeparately: policy.requireExplicitOpen && policy.allowImplicitCreation,
    estimatedModelCalls: 1,
  };
}
