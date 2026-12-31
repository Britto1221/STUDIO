import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";

/**
 * Bridges LibreChat's /api/auth/refresh check to Studio's real Supabase session.
 * Never mints a bypass token; returns 401 when unauthenticated.
 */
export async function POST() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let displayName = user.email?.split("@")[0] ?? "Studio User";
  try {
    const supabase = await supabaseServer();
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .maybeSingle();
    if (profile?.display_name?.trim()) displayName = profile.display_name.trim();
  } catch {
    // Keep email prefix fallback when profile row is unavailable.
  }

  return NextResponse.json({
    token: "supabase-cookie-session",
    user: {
      id: user.id,
      _id: user.id,
      email: user.email ?? "",
      name: displayName,
      username: displayName,
      role: "USER",
      provider: "supabase",
    },
  });
}
