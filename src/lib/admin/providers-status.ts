import { OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";
import { resolveGoogleApiKey } from "@/lib/openrouter/providers";
import { DEFAULT_VERIFIED_CHAT_MODEL_ID, DEFAULT_VERIFIED_VISION_MODEL_ID } from "@/lib/chat/execution-contract";
import type { GoogleAccountId, ProviderId } from "@/lib/openrouter/routing";

export interface MaskedProviderKeyStatus {
  id: string;
  provider: ProviderId;
  accountId?: GoogleAccountId;
  label: string;
  envVar: string;
  configured: boolean;
  maskedHint: string | null;
  routingOrder: number;
  notes: string;
}

function maskKey(value: string | undefined): string | null {
  if (!value || !value.trim()) return null;
  const v = value.trim();
  if (v.length <= 8) return "••••";
  return `••••${v.slice(-4)}`;
}

/**
 * Returns secret-free masked availability for Studio's configured provider accounts.
 * Full API keys are NEVER returned to callers or the browser.
 */
export function getMaskedProviderStatuses(
  env: Record<string, string | undefined> = process.env,
): MaskedProviderKeyStatus[] {
  const geminiA = resolveGoogleApiKey("google_account_a", env);
  const geminiB = resolveGoogleApiKey("google_account_b", env);
  const geminiC = resolveGoogleApiKey("google_account_c", env);
  const groq = env.GROQ_API_KEY?.trim();
  const nvidia = env.NVIDIA_API_KEY?.trim();
  const openrouter = env.OPENROUTER_API_KEY?.trim();

  return [
    {
      id: "google_account_a",
      provider: "google",
      accountId: "google_account_a",
      label: "Google Gemini · Account A",
      envVar: "GEMINI_API_KEY / GOOGLE_API_KEY_A",
      configured: Boolean(geminiA),
      maskedHint: maskKey(geminiA),
      routingOrder: 1,
      notes: "Primary native Gemini route with thinkingConfig support",
    },
    {
      id: "google_account_b",
      provider: "google",
      accountId: "google_account_b",
      label: "Google Gemini · Account B",
      envVar: "GEMINI_API_KEY_B / GOOGLE_API_KEY_B",
      configured: Boolean(geminiB),
      maskedHint: maskKey(geminiB),
      routingOrder: 2,
      notes: "Secondary Gemini fallback account",
    },
    {
      id: "google_account_c",
      provider: "google",
      accountId: "google_account_c",
      label: "Google Gemini · Account C",
      envVar: "GEMINI_API_KEY_C / GOOGLE_API_KEY_C",
      configured: Boolean(geminiC),
      maskedHint: maskKey(geminiC),
      routingOrder: 3,
      notes: "Tertiary Gemini fallback account",
    },
    {
      id: "groq",
      provider: "groq",
      label: "Groq",
      envVar: "GROQ_API_KEY",
      configured: Boolean(groq),
      maskedHint: maskKey(groq),
      routingOrder: 4,
      notes: "Fast OpenAI-compatible inference (strips unsupported reasoning fields)",
    },
    {
      id: "nvidia",
      provider: "nvidia",
      label: "NVIDIA NIM",
      envVar: "NVIDIA_API_KEY",
      configured: Boolean(nvidia),
      maskedHint: maskKey(nvidia),
      routingOrder: 5,
      notes: "Direct NVIDIA NIM endpoint (strips unsupported reasoning fields)",
    },
    {
      id: "openrouter",
      provider: "openrouter",
      label: "OpenRouter",
      envVar: "OPENROUTER_API_KEY",
      configured: Boolean(openrouter),
      maskedHint: maskKey(openrouter),
      routingOrder: 6,
      notes: "Aggregated free-tier default & fallback route",
    },
  ];
}

export function getProviderRegistrySnapshot() {
  return {
    defaultChatModelId: DEFAULT_VERIFIED_CHAT_MODEL_ID,
    defaultVisionModelId: DEFAULT_VERIFIED_VISION_MODEL_ID,
    fallbackPolicy: "Native provider → secondary account → free-tier OpenRouter fallback (never silent paid fallback)",
    providers: getMaskedProviderStatuses(),
    models: OPENROUTER_MODEL_REGISTRY.map((m) => ({
      internalId: m.internalId ?? m.displayName.toLowerCase().replace(/\s+/g, "-"),
      displayName: m.displayName,
      openrouterModelId: m.openrouterModelId,
      enabled: m.enabled,
      availability: m.availability ?? "available",
      category: m.category ?? "general",
      defaultEffort: m.defaultEffort,
      supportedEfforts: m.supportedEfforts,
      supportsTools: m.supportsTools,
      contextWindow: m.contextWindow ?? null,
      pricing: m.pricing ?? null,
      isFree:
        m.pricing?.inputPerMillionUsd === 0 && m.pricing?.outputPerMillionUsd === 0,
      vision: m.capabilities?.imageInput ?? false,
    })),
  };
}
