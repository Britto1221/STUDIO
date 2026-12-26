import { NextResponse } from "next/server";
import { currentUser, supabaseServer } from "@/lib/supabase/server";

export async function GET() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let profileName = "";
  try {
    const supabase = await supabaseServer();
    if (supabase && typeof supabase.from === "function") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle();
      profileName = profile?.display_name?.trim() ?? "";
    }
  } catch {
    profileName = "";
  }

  const emailPrefix = user.email ? user.email.split("@")[0] : "";
  const displayName = profileName || emailPrefix || "Studio User";

  return NextResponse.json({
    id: user.id,
    _id: user.id,
    email: user.email ?? "",
    name: displayName,
    username: displayName,
    role: "USER",
    provider: "supabase",
  });
}
