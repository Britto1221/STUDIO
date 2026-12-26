import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ roleName: string }> },
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { roleName } = await context.params;
  return NextResponse.json({
    name: roleName.toUpperCase(),
    permissions: {
      PROMPTS: { USE: false, CREATE: false, SHARED_GLOBAL: false },
      BOOKMARKS: { USE: false },
      AGENTS: { USE: false, CREATE: false, SHARED_GLOBAL: false },
      MULTI_CONVO: { USE: false },
      ATTACHMENTS: { USE: true },
    },
  });
}
