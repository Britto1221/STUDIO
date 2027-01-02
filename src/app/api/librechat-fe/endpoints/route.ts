import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const available = OPENROUTER_MODEL_REGISTRY.filter((m) => m.enabled && m.openrouterModelId !== null);

  return NextResponse.json(
    {
      Studio: {
      type: "custom",
      userProvide: false,
      order: 0,
      modelDisplayLabel: "Studio",
      models: available.map((m) => m.openrouterModelId!),
      customParams: {
        defaultParamsEndpoint: "openAI",
        paramDefinitions: [
          {
            key: "reasoning_effort",
            label: "Reasoning Effort",
            type: "enum",
            component: "dropdown",
            options: ["low", "medium", "high"],
            default: "medium",
            description: "Controls reasoning effort on supported models (OpenRouter & Gemini).",
          },
        ],
      },
      capabilities: available.map((m) => ({
        id: m.openrouterModelId,
        displayName: m.displayName,
        supportedEfforts: m.supportedEfforts,
        defaultEffort: m.defaultEffort,
        supportsTools: m.supportsTools,
        imageInput: Boolean(m.capabilities?.imageInput),
        resolved: true,
      })),
    },
    },
    { headers: { "Cache-Control": "private, max-age=60, stale-while-revalidate=300" } },
  );
}
