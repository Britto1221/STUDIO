/**
 * Checks a file's leading bytes against its declared MIME type. Used on the client before
 * upload and on the server before forwarding images to Gemini. Storage also enforces an
 * allow-list of MIME types and a 25 MB cap.
 */
export const ALLOWED_UPLOADS = {
  "image/png": { ext: "png", max: 25 * 1024 * 1024 },
  "image/jpeg": { ext: "jpg", max: 25 * 1024 * 1024 },
  "image/webp": { ext: "webp", max: 25 * 1024 * 1024 },
  "image/gif": { ext: "gif", max: 25 * 1024 * 1024 },
  "application/pdf": { ext: "pdf", max: 25 * 1024 * 1024 },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", max: 25 * 1024 * 1024 },
  "text/plain": { ext: "txt", max: 2 * 1024 * 1024 },
  "text/markdown": { ext: "md", max: 2 * 1024 * 1024 },
  "text/csv": { ext: "csv", max: 2 * 1024 * 1024 },
  "application/json": { ext: "json", max: 2 * 1024 * 1024 },
  "model/gltf+json": { ext: "gltf", max: 25 * 1024 * 1024 },
  "model/gltf-binary": { ext: "glb", max: 25 * 1024 * 1024 },
  "model/obj": { ext: "obj", max: 25 * 1024 * 1024 },
} as const;
export type AllowedMime = keyof typeof ALLOWED_UPLOADS;

const TEXT_LIKE_MIMES = new Set<string>([
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "model/gltf+json",
  "model/obj",
]);

function containsBytes(haystack: Uint8Array, needle: string): boolean {
  const target = Array.from(new TextEncoder().encode(needle));
  if (target.length === 0 || haystack.length < target.length) return false;
  outer: for (let i = 0; i <= haystack.length - target.length; i++) {
    for (let j = 0; j < target.length; j++) {
      if (haystack[i + j] !== target[j]) continue outer;
    }
    return true;
  }
  return false;
}

export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return "image/gif";
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  if (b.length >= 4 && b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46) return "model/gltf-binary";
  // DOCX is an OOXML ZIP container: verify the ZIP signature and the WordprocessingML entries.
  if (
    b.length >= 4 &&
    b[0] === 0x50 &&
    b[1] === 0x4b &&
    (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07) &&
    (b[3] === 0x04 || b[3] === 0x06 || b[3] === 0x08) &&
    containsBytes(b, "[Content_Types].xml") &&
    containsBytes(b, "word/")
  ) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  return null;
}

/** Text files have no magic number: accept only if the sample decodes as UTF-8 without NUL bytes. */
function looksLikeText(bytes: Uint8Array) {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

export type FileCheck = { ok: true; mime: AllowedMime } | { ok: false; reason: string };

export function checkFileBytes(head: Uint8Array, declared: string, size: number): FileCheck {
  const rule = ALLOWED_UPLOADS[declared as AllowedMime];
  if (!rule) {
    return {
      ok: false,
      reason: "This file type is not supported. Use PNG, JPEG, WebP, GIF, PDF, DOCX, plain text/Markdown/CSV, JSON, or 3D model files.",
    };
  }
  if (size <= 0) return { ok: false, reason: "The file is empty." };
  if (size > rule.max) return { ok: false, reason: `The file is larger than ${Math.round(rule.max / 1024 / 1024)} MB.` };
  if (TEXT_LIKE_MIMES.has(declared)) {
    return looksLikeText(head)
      ? { ok: true, mime: declared as AllowedMime }
      : { ok: false, reason: "The file does not look like plain text." };
  }
  const actual = sniffMime(head);
  if (actual !== declared) return { ok: false, reason: "The file's contents do not match its type." };
  return { ok: true, mime: actual };
}

const EXTENSION_MIME: Record<string, AllowedMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  gltf: "model/gltf+json",
  glb: "model/gltf-binary",
  obj: "model/obj",
};

/** Resolves the declared MIME type, falling back to a known extension when browsers omit it. */
export function resolveDeclaredMime(fileName: string, declaredType: string | undefined | null): string {
  const normalized = (declaredType ?? "").split(";")[0].trim().toLowerCase();
  if (normalized && normalized !== "application/octet-stream") return normalized;
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  return EXTENSION_MIME[ext] ?? normalized;
}

/** Browser helper: reads the first 64 KB of a File and checks it. */
export async function checkFile(file: File): Promise<FileCheck> {
  const head = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  const declared = resolveDeclaredMime(file.name, file.type);
  return checkFileBytes(head, declared, file.size);
}
