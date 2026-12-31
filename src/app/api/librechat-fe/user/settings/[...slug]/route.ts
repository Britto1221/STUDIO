import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

// Handles favorites, pinned-order, favorites/tools, and skills/active behind Supabase auth.
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json([]);
}
