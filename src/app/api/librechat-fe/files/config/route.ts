import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import {
  UPLOAD_AVATAR_SIZE_LIMIT,
  UPLOAD_FILE_SIZE_LIMIT,
  uploadEndpointConfig,
} from "@/lib/files/config";

// Mirrors Studio's real upload surface: all server-validated formats (images, PDF, DOCX,
// text/Markdown/CSV/JSON, 3D models) up to the 25 MB per-file cap.
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({
    endpoints: {
      Studio: uploadEndpointConfig,
    },
    serverFileSizeLimit: UPLOAD_FILE_SIZE_LIMIT,
    avatarSizeLimit: UPLOAD_AVATAR_SIZE_LIMIT,
  });
}
