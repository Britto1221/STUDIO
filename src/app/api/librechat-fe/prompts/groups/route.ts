import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ promptGroups: [], pageNumber: 1, pageSize: 10, pages: 1 });
}
