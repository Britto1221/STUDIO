import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";

/**
 * Derives real token/context limits directly from Studio's OPENROUTER_MODEL_REGISTRY.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const config: Record<string, Record<string, number>> = { Studio: {} };
  for (const m of OPENROUTER_MODEL_REGISTRY) {
    if (typeof m.contextWindow === "number") {
      config.Studio[m.displayName] = m.contextWindow;
    }
  }
  return NextResponse.json(config);
}
