import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut().catch(() => {});
  return NextResponse.json({ redirect: "/login" });
}
