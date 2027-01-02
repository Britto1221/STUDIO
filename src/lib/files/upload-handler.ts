import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { currentUser } from "@/lib/supabase/server";
import * as supabaseServerModule from "@/lib/supabase/server";
import { checkFileBytes, resolveDeclaredMime } from "@/lib/security/file-signature";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const FILE_IDENTIFIER_RE = /^[A-Za-z0-9_-]{1,128}$/;
export const UPLOAD_ROOT = path.resolve(process.cwd(), ".studio-uploads");
const STORAGE_BUCKET = "studio";

export function isSafeFileIdentifier(value: string): boolean {
  return FILE_IDENTIFIER_RE.test(value);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "upload.bin";
}

export interface UploadedFileEntry {
  file_id: string;
  filename: string;
  filepath: string;
  bytes: number;
  type?: string;
  createdAt: string;
  updatedAt: string;
  source: "local";
}

function userStoragePrefix(userId: string): string {
  return `${sanitizeFilename(userId)}/files`;
}

/**
 * Returns the authenticated Supabase Storage client when available. Unit tests that mock
 * `@/lib/supabase/server` with only `currentUser` intentionally fall back to local disk.
 */
async function getStorageClient(): Promise<SupabaseClient | null> {
  let candidate: (() => Promise<SupabaseClient>) | undefined;
  try {
    candidate = (supabaseServerModule as unknown as {
      supabaseServer?: () => Promise<SupabaseClient>;
    }).supabaseServer;
  } catch {
    // vi.mock modules without a `supabaseServer` export throw on property access.
    return null;
  }
  if (typeof candidate !== "function") return null;
  return candidate();
}

const UUID_PREFIX_RE =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})-(.+)$/;

/**
 * Stored objects are named `<fileId>~<originalName>`; `~` cannot occur in a validated
 * file id or sanitized file name. Legacy rows use `<fileId>-<name>`, where file ids are
 * either bare tokens or UUIDs (so hyphens inside a UUID are not mistaken for delimiters).
 */
function parseStoredName(name: string): { fileId: string; filename: string } | null {
  const tildeIdx = name.indexOf("~");
  if (tildeIdx > 0) {
    const id = name.slice(0, tildeIdx);
    if (!isSafeFileIdentifier(id)) return null;
    return { fileId: id, filename: name.slice(tildeIdx + 1) };
  }
  const uuid = UUID_PREFIX_RE.exec(name);
  if (uuid && isSafeFileIdentifier(uuid[1])) {
    return { fileId: uuid[1], filename: uuid[2] };
  }
  const dashIdx = name.indexOf("-");
  if (dashIdx <= 0) return null;
  const id = name.slice(0, dashIdx);
  if (!isSafeFileIdentifier(id)) return null;
  return { fileId: id, filename: name.slice(dashIdx + 1) };
}

function storedNameMatchesFileId(name: string, fileId: string): boolean {
  return name.startsWith(`${fileId}~`) || name.startsWith(`${fileId}-`);
}

function entryFromName(
  name: string,
  metadata: { size?: number; mimetype?: string } | null | undefined,
  createdAt?: string | null,
  updatedAt?: string | null,
): UploadedFileEntry | null {
  const parsed = parseStoredName(name);
  if (!parsed) return null;
  const { fileId: id, filename } = parsed;
  const now = new Date().toISOString();
  const type = metadata?.mimetype ?? (resolveDeclaredMime(filename, undefined) || undefined);
  return {
    file_id: id,
    filename,
    filepath: `/api/files?file_id=${encodeURIComponent(id)}`,
    bytes: typeof metadata?.size === "number" ? metadata.size : 0,
    ...(type ? { type } : {}),
    createdAt: createdAt ?? now,
    updatedAt: updatedAt ?? createdAt ?? now,
    source: "local",
  };
}

interface StorageEntry {
  id?: string | null;
  name: string;
  metadata?: { size?: number; mimetype?: string } | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/** Walks every stored object directly under a user's files prefix (Storage API pages by 100). */
async function listStorageEntries(
  client: SupabaseClient,
  prefix: string,
): Promise<{ ok: true; entries: StorageEntry[] } | { ok: false }> {
  const entries: StorageEntry[] = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await client.storage
      .from(STORAGE_BUCKET)
      .list(prefix, { limit, offset, sortBy: { column: "name", order: "asc" } });
    if (error) return { ok: false };
    const page = (data ?? []) as StorageEntry[];
    for (const entry of page) {
      if (entry.id) entries.push(entry); // skip folder placeholders
    }
    if (page.length < limit) break;
  }
  return { ok: true, entries };
}

export async function listUserUploadedFiles(
  userId: string,
): Promise<{ ok: true; files: UploadedFileEntry[] } | { ok: false; error: string }> {
  let client: SupabaseClient | null;
  try {
    client = await getStorageClient();
  } catch {
    return { ok: false, error: "Could not connect to file storage." };
  }
  if (client) {
    const listed = await listStorageEntries(client, userStoragePrefix(userId));
    if (!listed.ok) return { ok: false, error: "Could not list uploaded files." };
    const files: UploadedFileEntry[] = [];
    for (const entry of listed.entries) {
      const mapped = entryFromName(entry.name, entry.metadata, entry.created_at, entry.updated_at);
      if (mapped) files.push(mapped);
    }
    return { ok: true, files };
  }

  const userDir = path.join(UPLOAD_ROOT, sanitizeFilename(userId));
  try {
    if (!fs.existsSync(userDir)) return { ok: true, files: [] };
    const files: UploadedFileEntry[] = [];
    for (const name of fs.readdirSync(userDir)) {
      let stat: fs.Stats;
      try {
        stat = fs.statSync(path.join(userDir, name));
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;
      const mapped = entryFromName(
        name,
        { size: stat.size },
        stat.birthtime.toISOString(),
        stat.mtime.toISOString(),
      );
      if (mapped) files.push(mapped);
    }
    return { ok: true, files };
  } catch {
    return { ok: false, error: "Could not list uploaded files." };
  }
}

export async function readUserUploadedFile(
  userId: string,
  fileId: string,
): Promise<
  | { ok: true; bytes: Uint8Array; filename: string; contentType: string }
  | { ok: false; status: number; error: string }
> {
  let client: SupabaseClient | null;
  try {
    client = await getStorageClient();
  } catch {
    return { ok: false, status: 500, error: "Could not connect to file storage." };
  }
  if (client) {
    const prefix = userStoragePrefix(userId);
    const listed = await listStorageEntries(client, prefix);
    if (!listed.ok) {
      return { ok: false, status: 500, error: "Could not read uploaded files." };
    }
    const match = listed.entries.find((entry) => storedNameMatchesFileId(entry.name, fileId));
    if (!match) {
      return { ok: false, status: 404, error: "File not found" };
    }
    const { data: blob, error: downloadError } = await client.storage
      .from(STORAGE_BUCKET)
      .download(`${prefix}/${match.name}`);
    if (downloadError || !blob) {
      return { ok: false, status: 404, error: "File not found" };
    }
    const filename = parseStoredName(match.name)?.filename ?? match.name.slice(fileId.length + 1);
    return {
      ok: true,
      bytes: new Uint8Array(await blob.arrayBuffer()),
      filename,
      contentType: match.metadata?.mimetype
        ?? (blob.type && blob.type !== "application/octet-stream" ? blob.type : undefined)
        ?? (resolveDeclaredMime(filename, undefined) || "application/octet-stream"),
    };
  }

  const userDir = path.join(UPLOAD_ROOT, sanitizeFilename(userId));
  try {
    if (!fs.existsSync(userDir)) {
      return { ok: false, status: 404, error: "File not found" };
    }
    const match = fs.readdirSync(userDir, { withFileTypes: true })
      .find((entry) => entry.isFile() && storedNameMatchesFileId(entry.name, fileId))?.name;
    if (!match) {
      return { ok: false, status: 404, error: "File not found" };
    }
    const bytes = fs.readFileSync(path.join(userDir, match));
    const filename = parseStoredName(match)?.filename ?? match.slice(fileId.length + 1);
    return {
      ok: true,
      bytes,
      filename,
      contentType: resolveDeclaredMime(filename, undefined) || "application/octet-stream",
    };
  } catch {
    return { ok: false, status: 500, error: "Could not read uploaded file." };
  }
}

export async function deleteUserUploadedFile(
  userId: string,
  fileId: string,
): Promise<"deleted" | "already_missing" | "filesystem_error"> {
  let client: SupabaseClient | null;
  try {
    client = await getStorageClient();
  } catch {
    return "filesystem_error";
  }
  if (client) {
    const prefix = userStoragePrefix(userId);
    try {
      const listed = await listStorageEntries(client, prefix);
      if (!listed.ok) return "filesystem_error";
      const matches = listed.entries.filter((entry) => storedNameMatchesFileId(entry.name, fileId));
      if (matches.length === 0) return "already_missing";
      const { error: removeError } = await client.storage
        .from(STORAGE_BUCKET)
        .remove(matches.map((entry) => `${prefix}/${entry.name}`));
      return removeError ? "filesystem_error" : "deleted";
    } catch {
      return "filesystem_error";
    }
  }

  const userDir = path.resolve(UPLOAD_ROOT, sanitizeFilename(userId));
  try {
    try {
      const directory = fs.lstatSync(userDir);
      if (!directory.isDirectory() || directory.isSymbolicLink()) {
        return "filesystem_error";
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return "already_missing";
      return "filesystem_error";
    }

    const matches = fs.readdirSync(userDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && storedNameMatchesFileId(entry.name, fileId));
    if (matches.length === 0) return "already_missing";

    for (const match of matches) {
      const candidate = path.resolve(userDir, match.name);
      if (path.dirname(candidate) !== userDir) return "filesystem_error";
      try {
        fs.unlinkSync(candidate);
      } catch {
        return "filesystem_error";
      }
    }
    return "deleted";
  } catch {
    return "filesystem_error";
  }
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
  // Supabase Storage rejects `~` in object keys; use `-` (UUID_PREFIX_RE parses UUID ids safely).
  const storedName = `${fileId}-${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const declaredMime = resolveDeclaredMime(file.name, file.type);
  const fileCheck = checkFileBytes(new Uint8Array(buffer), declaredMime, buffer.length);
  if (!fileCheck.ok) {
    return NextResponse.json({ error: fileCheck.reason }, { status: 415 });
  }
  const mime = fileCheck.mime;

  let client: SupabaseClient | null;
  try {
    client = await getStorageClient();
  } catch {
    return NextResponse.json({ error: "Could not connect to file storage." }, { status: 500 });
  }

  if (client) {
    const pathInBucket = `${userStoragePrefix(user.id)}/${storedName}`;
    const { error } = await client.storage.from(STORAGE_BUCKET).upload(pathInBucket, buffer, {
      contentType: mime,
      upsert: false,
      cacheControl: "3600",
    });
    if (error) {
      const safeMsg = String(error.message || "").slice(0, 160);
      const isMime = /mime type/i.test(safeMsg);
      const isBucket = /bucket not found/i.test(safeMsg);
      const isRls = /row-level security|permission|policy|unauthorized/i.test(safeMsg);
      const message = isMime
        ? "This file type is not allowed by storage configuration."
        : isBucket
          ? "Storage bucket 'studio' does not exist in Supabase."
          : isRls
            ? "Storage upload was blocked by Supabase RLS policy."
            : `Failed to store uploaded file: ${safeMsg || "storage error"}`;
      return NextResponse.json(
        { error: message, code: isBucket ? "BUCKET_NOT_FOUND" : isRls ? "RLS_DENIED" : isMime ? "MIME_REJECTED" : "STORAGE_ERROR" },
        { status: isMime ? 415 : 500 },
      );
    }
  } else {
    const userDir = path.join(UPLOAD_ROOT, sanitizeFilename(user.id));
    const storedPath = path.resolve(userDir, storedName);
    if (path.dirname(storedPath) !== path.resolve(userDir)) {
      return NextResponse.json({ error: "Invalid file identifier" }, { status: 400 });
    }
    try {
      fs.mkdirSync(userDir, { recursive: true });
      fs.writeFileSync(storedPath, buffer);
    } catch {
      return NextResponse.json({ error: "Failed to store uploaded file." }, { status: 500 });
    }
  }

  const now = new Date().toISOString();
  const isImage = mime.startsWith("image/");

  return NextResponse.json({
    file_id: fileId,
    temp_file_id: tempFileId,
    user: user.id,
    filename: file.name,
    filepath: `/api/files?file_id=${encodeURIComponent(fileId)}`,
    object: "file",
    type: mime,
    bytes: file.size,
    embedded: false,
    source: "local",
    width: isImage ? Number(formData.get("width")) || undefined : undefined,
    height: isImage ? Number(formData.get("height")) || undefined : undefined,
    createdAt: now,
    updatedAt: now,
  });
}
