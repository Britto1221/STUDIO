import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    models: OPENROUTER_MODEL_REGISTRY.map((m) => ({
      displayName: m.displayName,
      provider: m.provider,
      enabled: m.enabled,
      supportedEfforts: m.supportedEfforts,
      defaultEffort: m.defaultEffort,
      supportsTools: m.supportsTools,
      resolved: m.openrouterModelId !== null,
    })),
  });
}
