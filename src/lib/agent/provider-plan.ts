import { resolveClaudeModel } from "@/lib/claude/registry";
import type { AgentProvider, PricingRates } from "./budget";
import type { CoordinatorStage } from "./design-record";

export type ClaudeConfigLike =
  | {
      enabled: true;
      apiKey: string;
      model: string;
      pricing?: { inputPerMillion: number; outputPerMillion: number };
    }
  | { enabled: false; reason?: string }
  | null;

export type StageTargetResult =
  | { ok: true; provider: AgentProvider; model: string; ratesOverride: PricingRates; pricingSource: string }
  | { ok: false; code: "pricing_unknown" | "provider_unavailable" | "model_not_allowed"; reason: string };

/** Every coordinator stage uses the selected OpenRouter model and its configured Studio pricing. */
export function resolveCoordinatorStageTarget(
  _stage: CoordinatorStage,
  options: { claude: ClaudeConfigLike; testHarness?: boolean },
): StageTargetResult {
  const config = options.claude;
  if (!config?.enabled || !config.apiKey || !config.model) {
    return {
      ok: false,
      code: "provider_unavailable",
      reason: config && !config.enabled ? config.reason ?? "OpenRouter is not configured on this server." : "OpenRouter is not configured on this server.",
    };
  }
  const model = resolveClaudeModel(config.model);
  if (!model) {
    return { ok: false, code: "model_not_allowed", reason: "Coordinator model is not in Studio's OpenRouter registry." };
  }
  const pricing = config.pricing ?? {
    inputPerMillion: model.pricingUsdPerMillion.input,
    outputPerMillion: model.pricingUsdPerMillion.output,
  };
  if (!Number.isFinite(pricing.inputPerMillion) || !Number.isFinite(pricing.outputPerMillion) || pricing.inputPerMillion < 0 || pricing.outputPerMillion < 0) {
    return { ok: false, code: "pricing_unknown", reason: "OpenRouter model pricing is unavailable; coordinator calls are blocked." };
  }
  return {
    ok: true,
    provider: "openrouter",
    model: model.apiModelId,
    ratesOverride: {
      provider: "openrouter",
      model: model.apiModelId,
      inputPerMillion: pricing.inputPerMillion,
      outputPerMillion: pricing.outputPerMillion,
      known: true,
      source: "Studio OpenRouter model registry",
    },
    pricingSource: "Studio OpenRouter model registry",
  };
}
