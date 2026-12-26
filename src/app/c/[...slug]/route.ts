import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { serveLibreChatDistFile } from "@/features/librechat-integration/serve-dist";

export async function GET(request: NextRequest) {
  const user = await currentUser();
  if (!user) {
    const to = request.nextUrl.clone();
    to.pathname = "/login";
    const nextPath = request.nextUrl.pathname;
    to.search = "";
    to.searchParams.set("next", nextPath);
    return NextResponse.redirect(to);
  }
  return serveLibreChatDistFile(["index.html"], { cacheControl: "no-store" });
}
