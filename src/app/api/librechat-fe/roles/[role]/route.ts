import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    permissions: {
      PROMPTS: { USE: false, CREATE: false },
      BOOKMARKS: { USE: false },
      AGENTS: { USE: false, CREATE: false },
      MULTI_CONVO: { USE: false },
      TEMPORARY_CHAT: { USE: false },
    },
  });
}
