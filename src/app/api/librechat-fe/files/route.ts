import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { handleFileUpload, listUserUploadedFiles } from "@/lib/files/upload-handler";
import { DELETE as deleteFiles, GET as getFiles } from "@/app/api/files/route";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  if (url.searchParams.get("file_id")) {
    return getFiles(request);
  }
  const listed = await listUserUploadedFiles(user.id);
  if (!listed.ok) {
    return NextResponse.json({ error: listed.error }, { status: 500 });
  }
  return NextResponse.json(listed.files);
}

export async function POST(request: Request) {
  return handleFileUpload(request);
}

export async function DELETE(request: Request) {
  return deleteFiles(request);
}
