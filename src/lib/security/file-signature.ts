/**
 * Checks a file's leading bytes against its declared MIME type. Used on the client before
 * upload and on the server before forwarding images to Gemini. Storage also enforces an
 * allow-list of MIME types and a 25 MB cap.
 */
export const ALLOWED_UPLOADS = {
  "image/png": { ext: "png", max: 25 * 1024 * 1024 },
  "image/jpeg": { ext: "jpg", max: 25 * 1024 * 1024 },
  "image/webp": { ext: "webp", max: 25 * 1024 * 1024 },
  "application/pdf": { ext: "pdf", max: 25 * 1024 * 1024 },
  "text/plain": { ext: "txt", max: 2 * 1024 * 1024 },
  "text/markdown": { ext: "md", max: 2 * 1024 * 1024 },
} as const;
export type AllowedMime = keyof typeof ALLOWED_UPLOADS;

export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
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
  if (!rule) return { ok: false, reason: "This file type is not supported. Use PNG, JPEG, WebP, PDF or plain text." };
  if (size <= 0) return { ok: false, reason: "The file is empty." };
  if (size > rule.max) return { ok: false, reason: `The file is larger than ${Math.round(rule.max / 1024 / 1024)} MB.` };
  if (declared.startsWith("text/")) {
    return looksLikeText(head) ? { ok: true, mime: declared as AllowedMime } : { ok: false, reason: "The file does not look like plain text." };
  }
  const actual = sniffMime(head);
  if (actual !== declared) return { ok: false, reason: "The file's contents do not match its type." };
  return { ok: true, mime: actual };
}

/** Browser helper: reads the first 4 KB of a File and checks it. */
export async function checkFile(file: File): Promise<FileCheck> {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const declared = file.type || (/\.md$/i.test(file.name) ? "text/markdown" : /\.txt$/i.test(file.name) ? "text/plain" : "");
  return checkFileBytes(head, declared, file.size);
}
