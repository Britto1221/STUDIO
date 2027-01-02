import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { getCanonicalModelKey, OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";

const MODEL_DESCRIPTIONS: Record<string, string> = {
  "Opus 5.6": "Complex work and everyday tasks",
  "Sonnet 5.6": "Efficient for simpler and general tasks",
  "Haiku 5.6": "Fast responses",
  "Luna 6": "Architectural design and reasoning",
  "Sol 6.2": "Balanced engineering and synthesis",
};

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json(
    {
      Studio: OPENROUTER_MODEL_REGISTRY.map((m) => m.displayName),
    models: OPENROUTER_MODEL_REGISTRY.map((m) => ({
      internalId: m.internalId ?? m.displayName.toLowerCase().replace(/\s+/g, "-"),
      canonicalModelId: getCanonicalModelKey(m),
      displayName: m.displayName,
      description: m.description ?? m.studioRole ?? MODEL_DESCRIPTIONS[m.displayName] ?? "Studio model",
      provider: m.provider,
      category: m.category ?? "general",
      enabled: m.enabled,
      availability: m.availability ?? (m.openrouterModelId ? "available" : "preview"),
      supportedEfforts: m.supportedEfforts,
      defaultEffort: m.defaultEffort,
      supportsTools: m.supportsTools,
      contextWindow: m.contextWindow,
      maxOutputTokens: m.maxOutputTokens,
      pricing: m.pricing,
      capabilities: m.capabilities,
      reasoningConfig: m.reasoningConfig,
      resolved: m.openrouterModelId !== null,
    })),
    },
    { headers: { "Cache-Control": "private, max-age=60, stale-while-revalidate=300" } },
  );
}
