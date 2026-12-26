import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { REFERENCE_BLUEPRINTS, SEMANTIC_BIM_RULES } from "@/lib/architecture/reference-index";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    rules: SEMANTIC_BIM_RULES,
    blueprints: REFERENCE_BLUEPRINTS,
  });
}
