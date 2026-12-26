import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { OPENROUTER_MODEL_REGISTRY } from "@/lib/openrouter/registry";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    openAI: OPENROUTER_MODEL_REGISTRY.map((m) => m.displayName),
  });
}
