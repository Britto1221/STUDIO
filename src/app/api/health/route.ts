import { NextResponse } from "next/server";
import { aiConfig, isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export function GET() {
  const ai = aiConfig();
  return NextResponse.json(
    {
      ok: true,
      service: "studio",
      configured: {
        supabase: isSupabaseConfigured(),
        ai: ai.enabled,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
