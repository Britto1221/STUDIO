import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { listActiveJobIdsForUser } from "@/features/librechat-integration/generation-jobs";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ activeJobIds: listActiveJobIdsForUser(user.id) });
}
