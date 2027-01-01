import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const FILE_IDENTIFIER_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const UPLOAD_ROOT = path.resolve(process.cwd(), ".studio-uploads");

export function isSafeFileIdentifier(value: string): boolean {
  return FILE_IDENTIFIER_RE.test(value);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "upload.bin";
}

export async function handleFileUpload(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form data" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: "File exceeds 25 MB limit" }, { status: 413 });
  }

  const requestedFileId = formData.get("file_id");
  const fileId = typeof requestedFileId === "string" && requestedFileId.trim()
    ? requestedFileId.trim()
    : crypto.randomUUID();
  const requestedTempFileId = formData.get("temp_file_id");
  const tempFileId = typeof requestedTempFileId === "string" && requestedTempFileId.trim()
    ? requestedTempFileId.trim()
    : fileId;
  if (!isSafeFileIdentifier(fileId) || !isSafeFileIdentifier(tempFileId)) {
    return NextResponse.json({ error: "Invalid file identifier" }, { status: 400 });
  }

  const safeName = sanitizeFilename(file.name);
  const userDir = path.join(UPLOAD_ROOT, sanitizeFilename(user.id));
  const storedName = `${fileId}-${safeName}`;
  const storedPath = path.resolve(userDir, storedName);
  if (path.dirname(storedPath) !== path.resolve(userDir)) {
    return NextResponse.json({ error: "Invalid file identifier" }, { status: 400 });
  }
  fs.mkdirSync(userDir, { recursive: true });

  const buffer = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(storedPath, buffer);

  const now = new Date().toISOString();
  const isImage = file.type.startsWith("image/");

  return NextResponse.json({
    file_id: fileId,
    temp_file_id: tempFileId,
    user: user.id,
    filename: file.name,
    filepath: `/api/files?file_id=${encodeURIComponent(fileId)}`,
    object: "file",
    type: file.type || "application/octet-stream",
    bytes: file.size,
    embedded: false,
    source: "local",
    width: isImage ? Number(formData.get("width")) || undefined : undefined,
    height: isImage ? Number(formData.get("height")) || undefined : undefined,
    createdAt: now,
    updatedAt: now,
  });
}
