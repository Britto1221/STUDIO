import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import {
  deleteUserUploadedFile,
  handleFileUpload,
  isSafeFileIdentifier,
  listUserUploadedFiles,
  readUserUploadedFile,
} from "@/lib/files/upload-handler";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const fileId = new URL(request.url).searchParams.get("file_id")?.trim();

  if (fileId) {
    if (!isSafeFileIdentifier(fileId)) {
      return NextResponse.json({ error: "Invalid file identifier" }, { status: 400 });
    }
    const result = await readUserUploadedFile(user.id, fileId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const bytes = Buffer.from(result.bytes);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Disposition": `inline; filename="${result.filename.replace(/"/g, "")}"`,
        "Content-Type": result.contentType,
        "Content-Length": String(bytes.length),
        "X-Content-Type-Options": "nosniff",
      },
    });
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
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { files?: unknown }).files)) {
    return NextResponse.json({ error: "Expected a files array" }, { status: 400 });
  }

  const files = (payload as { files: unknown[] }).files;
  if (files.length === 0) {
    return NextResponse.json({ error: "Expected at least one file" }, { status: 400 });
  }

  const result: Record<string, unknown> = {};
  let hasFailure = false;

  for (const [index, item] of files.entries()) {
    const resultKey = String(index);
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      result[resultKey] = { status: "invalid_item" };
      hasFailure = true;
      continue;
    }

    const file = item as Record<string, unknown>;
    const outcome: Record<string, unknown> = {
      file_id: file.file_id,
      source: file.source,
      embedded: file.embedded,
    };

    if (typeof file.file_id !== "string" || !isSafeFileIdentifier(file.file_id)) {
      outcome.status = "invalid_file_id";
      result[resultKey] = outcome;
      hasFailure = true;
      continue;
    }
    if (file.source !== "local") {
      outcome.status = "unsupported_source";
      result[resultKey] = outcome;
      hasFailure = true;
      continue;
    }
    if (typeof file.embedded !== "boolean") {
      outcome.status = "invalid_item";
      result[resultKey] = outcome;
      hasFailure = true;
      continue;
    }

    // The filepath is intentionally ignored: deletion is always scoped by the caller's
    // authenticated user id plus the validated file_id.
    const status = await deleteUserUploadedFile(user.id, file.file_id);
    outcome.status = status;
    result[resultKey] = outcome;
    if (status === "filesystem_error") hasFailure = true;
  }

  return NextResponse.json({
    message: hasFailure ? "Some files could not be deleted" : "Files deleted",
    result,
  });
}
