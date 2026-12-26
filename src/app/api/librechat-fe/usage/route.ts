import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { getUserUsageSummary } from "@/lib/openrouter/usage-accounting";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await supabaseServer();
  const data = await getUserUsageSummary(supabase, user.id);
  return NextResponse.json(data);
}
