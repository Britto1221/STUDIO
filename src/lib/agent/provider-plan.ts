import { pricingForModel } from "@/lib/gemini/pricing";
import type { AgentProvider, PricingRates } from "./budget";
import type { CoordinatorStage } from "./design-record";

export type GeminiConfigLike =
  | { enabled: true; apiKey: string; model: string }
  | { enabled: false; reason?: string }
  | null;

export type VisionConfigLike =
  | {
      enabled: true;
      provider: "openai" | "gemini";
      apiKey: string;
      model: string;
      pricing?: { inputPerMillion: number; outputPerMillion: number };
    }
  | { enabled: false; provider?: "openai" | "gemini"; reason?: string }
  | null;

export type StageTargetResult =
  | { ok: true; provider: AgentProvider; model: string; ratesOverride?: PricingRates; pricingSource: string }
  | { ok: false; code: "pricing_unknown" | "provider_unavailable" | "model_not_allowed"; reason: string };

const HYDROGEN = /^(?:models\/)?gemini-4-hydrogen$/i;
const LUNA = /luna/i;

/**
 * Explicit provider boundaries for the coordinator:
 * - Drawing interpretation with attached images uses Studio's existing OpenAI drawing analysis
 *   when that provider is configured, or an explicitly selected Gemini vision configuration.
 * - Design and critique reasoning use Gemini Hydrogen only. Luna is allowed only in the
 *   isolated test environment. Unknown pricing, missing keys and disabled providers fail closed.
 *   There is no silent provider fallback.
 */
export function resolveCoordinatorStageTarget(
  stage: CoordinatorStage,
  options: { hasImages: boolean; gemini: GeminiConfigLike; vision: VisionConfigLike; testHarness?: boolean },
): StageTargetResult {
  const { gemini, vision, hasImages, testHarness } = options;

  if (stage === "understand" && hasImages) {
    if (vision?.enabled && vision.provider === "openai") {
      if (!vision.apiKey || !vision.model) {
        return { ok: false, code: "provider_unavailable", reason: "OpenAI drawing interpretation is not configured." };
      }
      if (LUNA.test(vision.model) && !testHarness) {
        return { ok: false, code: "model_not_allowed", reason: "Luna is reserved for testing only." };
      }
      const pricing = vision.pricing;
      if (!pricing || !(pricing.inputPerMillion > 0) || !(pricing.outputPerMillion > 0)) {
        return { ok: false, code: "pricing_unknown", reason: "OpenAI drawing interpretation pricing is not configured. Paid calls are blocked." };
      }
      return {
        ok: true, provider: "openai", model: vision.model,
        ratesOverride: { provider: "openai", model: vision.model, inputPerMillion: pricing.inputPerMillion, outputPerMillion: pricing.outputPerMillion, known: true, source: "visionAnalysisConfig(env)" },
        pricingSource: "visionAnalysisConfig(env)",
      };
    }
    if (!vision?.enabled) {
      return {
        ok: false, code: "provider_unavailable",
        reason: vision?.reason ?? "Drawing interpretation is not configured on this server. Add OpenAI vision configuration; no other provider is used automatically.",
      };
    }
    if (vision.provider === "gemini") {
      // Explicit legacy Gemini drawing interpretation selection: allowed through the Gemini path below.
    } else {
      return { ok: false, code: "provider_unavailable", reason: "Unsupported drawing interpretation provider." };
    }
  }

  if (!gemini?.enabled) {
    return { ok: false, code: "provider_unavailable", reason: gemini?.reason ?? "Gemini reasoning is not configured on this server." };
  }
  if (!gemini.apiKey || !gemini.model) {
    return { ok: false, code: "provider_unavailable", reason: "Gemini reasoning is not configured on this server." };
  }
  if (LUNA.test(gemini.model)) {
    if (!testHarness) return { ok: false, code: "model_not_allowed", reason: "Luna is reserved for testing only." };
  } else if (!HYDROGEN.test(gemini.model)) {
    return { ok: false, code: "model_not_allowed", reason: "Coordinator reasoning requires the production model gemini-4-hydrogen." };
  }
  const rates = pricingForModel(gemini.model);
  if (!rates.known) {
    return { ok: false, code: "pricing_unknown", reason: `Pricing is not verified for gemini/${gemini.model}. Paid calls are blocked.` };
  }
  return {
    ok: true, provider: "gemini", model: gemini.model,
    ratesOverride: {
      provider: "gemini", model: gemini.model,
      inputPerMillion: rates.inputPerMillion, outputPerMillion: rates.outputPerMillion,
      known: true, source: "src/lib/gemini/pricing.ts",
    },
    pricingSource: "src/lib/gemini/pricing.ts",
  };
}
