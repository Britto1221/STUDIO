import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabase/server";
import { handleFileUpload, isSafeFileIdentifier, sanitizeFilename, UPLOAD_ROOT } from "@/lib/files/upload-handler";

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userDir = path.join(UPLOAD_ROOT, sanitizeFilename(user.id));
  const fileId = new URL(request.url).searchParams.get("file_id")?.trim();

  if (fileId) {
    if (!isSafeFileIdentifier(fileId)) {
      return NextResponse.json({ error: "Invalid file identifier" }, { status: 400 });
    }
    if (!fs.existsSync(userDir)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const match = fs.readdirSync(userDir, { withFileTypes: true })
      .find((entry) => entry.isFile() && entry.name.startsWith(`${fileId}-`))?.name;
    if (!match) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }
    const bytes = fs.readFileSync(path.join(userDir, match));
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Disposition": `inline; filename="${match.slice(fileId.length + 1)}"`,
        "Content-Length": String(bytes.length),
      },
    });
  }

  const files = fs.existsSync(userDir)
    ? fs.readdirSync(userDir).map((name) => {
        const stat = fs.statSync(path.join(userDir, name));
        const dashIdx = name.indexOf("-");
        const id = dashIdx > 0 ? name.slice(0, dashIdx) : name;
        const orig = dashIdx > 0 ? name.slice(dashIdx + 1) : name;
        return {
          file_id: id,
          filename: orig,
          filepath: `/api/files?file_id=${encodeURIComponent(id)}`,
          bytes: stat.size,
          createdAt: stat.birthtime.toISOString(),
          updatedAt: stat.mtime.toISOString(),
        };
      })
    : [];

  return NextResponse.json(files);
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

  const root = path.resolve(UPLOAD_ROOT);
  const userDir = path.resolve(root, sanitizeFilename(user.id));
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

    try {
      try {
        const directory = fs.lstatSync(userDir);
        if (!directory.isDirectory() || directory.isSymbolicLink()) {
          outcome.status = "filesystem_error";
          result[resultKey] = outcome;
          hasFailure = true;
          continue;
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          outcome.status = "already_missing";
          result[resultKey] = outcome;
          continue;
        }
        outcome.status = "filesystem_error";
        result[resultKey] = outcome;
        hasFailure = true;
        continue;
      }

      const matches = fs.readdirSync(userDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.startsWith(`${file.file_id}-`));
      if (matches.length === 0) {
        outcome.status = "already_missing";
        result[resultKey] = outcome;
        continue;
      }

      let failed = false;
      for (const match of matches) {
        const candidate = path.resolve(userDir, match.name);
        if (path.dirname(candidate) !== userDir) {
          failed = true;
          break;
        }
        try {
          fs.unlinkSync(candidate);
        } catch {
          failed = true;
          break;
        }
      }
      outcome.status = failed ? "filesystem_error" : "deleted";
      result[resultKey] = outcome;
      if (failed) hasFailure = true;
    } catch {
      outcome.status = "filesystem_error";
      result[resultKey] = outcome;
      hasFailure = true;
    }
  }

  return NextResponse.json({
    message: hasFailure ? "Some files could not be deleted" : "Files deleted",
    result,
  });
}
