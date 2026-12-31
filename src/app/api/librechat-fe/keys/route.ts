import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

// Server-side API keys are never exposed to the browser.
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json([]);
}
