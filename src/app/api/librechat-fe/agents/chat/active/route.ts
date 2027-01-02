import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { listActiveJobIdsForUserDurable } from "@/features/librechat-integration/generation-jobs";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = await supabaseServer().catch(() => null);
  const activeJobIds = await listActiveJobIdsForUserDurable(supabase, user.id);
  return NextResponse.json({ activeJobIds }, { headers: { "Cache-Control": "no-store" } });
}
