import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

export async function POST() {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    token: "studio-supabase-session",
    user: {
      id: user.id,
      _id: user.id,
      email: user.email ?? "",
      name: user.email ?? "Studio User",
      username: user.email ?? user.id,
      role: "USER",
      provider: "supabase",
    },
  });
}
