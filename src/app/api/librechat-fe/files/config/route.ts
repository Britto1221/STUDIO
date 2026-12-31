import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

// Matches Studio's real chat image attachment constraints (250 KB, PNG/JPEG/WebP).
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({
    endpoints: {
      Studio: {
        fileLimit: 4,
        fileSizeLimit: 250_000,
        totalSizeLimit: 1_000_000,
        supportedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
      },
    },
    serverFileSizeLimit: 250_000,
    avatarSizeLimit: 250_000,
  });
}
