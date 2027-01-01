import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";
import { listMemories, listMemoryProcessingEvents, memoryEnabled } from "@/lib/memory/store";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const search = url.searchParams.get("q")?.slice(0, 120) ?? "";
  const supabase = await supabaseServer();
  const [enabled, memories, events] = await Promise.all([
    memoryEnabled(supabase),
    listMemories(supabase, { search, limit: 200 }),
    listMemoryProcessingEvents(supabase),
  ]);
  return NextResponse.json({ enabled, memories, events });
}
