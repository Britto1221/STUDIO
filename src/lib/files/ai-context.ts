import zlib from "node:zlib";
import JSZip from "jszip";
import type { OpenRouterContentPart } from "@/lib/openrouter/adapter";
import { isSafeFileIdentifier, readUserUploadedFile } from "@/lib/files/upload-handler";

const MAX_TEXT_CHARS_PER_FILE = 24_000;
const MAX_IMAGE_BYTES_INLINE = 6 * 1024 * 1024;
const MAX_FILES_PER_TURN = 8;

export interface IncomingFileAttachment {
  file_id?: string;
  filename?: string;
  type?: string;
  filepath?: string;
}

function truncateText(text: string, limit = MAX_TEXT_CHARS_PER_FILE): string {
  const cleaned = text.replace(/\u0000/g, "").trim();
  if (cleaned.length <= limit) return cleaned;
  return `${cleaned.slice(0, limit)}\n[...truncated at ${limit} characters...]`;
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractTextFromDocxXml(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<w:tab[^>]*\/>/g, "\t")
      .replace(/<[^>]+>/g, ""),
  );
}

export async function extractDocxText(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  const docFile = zip.file("word/document.xml");
  if (!docFile) return "";
  const xml = await docFile.async("string");
  return truncateText(extractTextFromDocxXml(xml));
}

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === "n") {
      out += "\n";
      i += 1;
    } else if (next === "r") {
      out += "\r";
      i += 1;
    } else if (next === "t") {
      out += "\t";
      i += 1;
    } else if (next === "b") {
      out += "\b";
      i += 1;
    } else if (next === "f") {
      out += "\f";
      i += 1;
    } else if (next === "(" || next === ")" || next === "\\") {
      out += next;
      i += 1;
    } else if (next && /[0-7]/.test(next)) {
      const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] ?? next;
      out += String.fromCharCode(parseInt(oct, 8));
      i += oct.length;
    } else if (next === "\r" || next === "\n") {
      i += next === "\r" && raw[i + 2] === "\n" ? 2 : 1;
    }
  }
  return out;
}

function extractTextTokensFromPdfContent(content: string): string[] {
  const tokens: string[] = [];
  const tjRe = /\(([^\\()]*(?:\\.[^\\()]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = tjRe.exec(content)) !== null) {
    tokens.push(decodePdfLiteralString(m[1]));
  }
  const tjArrRe = /\[([^\]]+)\]\s*TJ/g;
  while ((m = tjArrRe.exec(content)) !== null) {
    const arrBody = m[1];
    const litRe = /\(([^\\()]*(?:\\.[^\\()]*)*)\)/g;
    let part: RegExpExecArray | null;
    let line = "";
    while ((part = litRe.exec(arrBody)) !== null) {
      line += decodePdfLiteralString(part[1]);
    }
    if (line.trim()) tokens.push(line);
  }
  return tokens;
}

export function extractPdfText(bytes: Uint8Array): string {
  const buf = Buffer.from(bytes);
  const rawLatin = buf.toString("latin1");
  const chunks: string[] = [];

  // 1. Scan uncompressed text operators directly
  const direct = extractTextTokensFromPdfContent(rawLatin);
  if (direct.length > 0) chunks.push(direct.join(" "));

  // 2. Inflate FlateDecode streams and extract text operators
  let cursor = 0;
  while (cursor < buf.length && chunks.join("\n").length < MAX_TEXT_CHARS_PER_FILE) {
    const streamIdx = buf.indexOf("stream", cursor, "latin1");
    if (streamIdx === -1) break;
    let dataStart = streamIdx + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a) dataStart += 1;
    else {
      cursor = dataStart;
      continue;
    }
    const endIdx = buf.indexOf("endstream", dataStart, "latin1");
    if (endIdx === -1) break;
    let dataEnd = endIdx;
    while (dataEnd > dataStart && (buf[dataEnd - 1] === 0x0a || buf[dataEnd - 1] === 0x0d)) {
      dataEnd -= 1;
    }
    const slice = buf.subarray(dataStart, dataEnd);
    try {
      const inflated = zlib.inflateSync(slice).toString("latin1");
      const found = extractTextTokensFromPdfContent(inflated);
      if (found.length > 0) chunks.push(found.join(" "));
    } catch {
      // Not a FlateDecode stream or non-text binary stream (e.g. embedded image).
    }
    cursor = endIdx + 9;
  }

  return truncateText(chunks.join("\n"));
}

function isPlainTextMimeOrName(mime: string, filename: string): boolean {
  const lower = filename.toLowerCase();
  return (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "image/svg+xml" ||
    /\.(txt|md|markdown|csv|json|xml|svg|dxf|obj|yaml|yml|log|ini|conf)$/i.test(lower)
  );
}

export async function extractUploadedFilesForAi(input: {
  userId: string;
  files: IncomingFileAttachment[];
  supportsImageInput: boolean;
}): Promise<{
  textBlocks: string[];
  imageParts: OpenRouterContentPart[];
  summary: Array<{ fileId: string; filename: string; mime: string; mode: string; chars?: number }>;
}> {
  const textBlocks: string[] = [];
  const imageParts: OpenRouterContentPart[] = [];
  const summary: Array<{ fileId: string; filename: string; mime: string; mode: string; chars?: number }> = [];

  for (const ref of input.files.slice(0, MAX_FILES_PER_TURN)) {
    const fileId = typeof ref?.file_id === "string" ? ref.file_id.trim() : "";
    if (!fileId || !isSafeFileIdentifier(fileId)) continue;

    const loaded = await readUserUploadedFile(input.userId, fileId);
    if (!loaded.ok) {
      textBlocks.push(`[Attached file "${ref.filename ?? fileId}" could not be loaded: ${loaded.error}]`);
      summary.push({
        fileId,
        filename: ref.filename ?? fileId,
        mime: ref.type ?? "unknown",
        mode: "error",
      });
      continue;
    }

    const mime = (loaded.contentType || ref.type || "application/octet-stream").toLowerCase();
    const filename = loaded.filename || ref.filename || fileId;

    if (mime.startsWith("image/") && mime !== "image/svg+xml") {
      if (input.supportsImageInput && loaded.bytes.byteLength <= MAX_IMAGE_BYTES_INLINE) {
        const base64 = Buffer.from(loaded.bytes).toString("base64");
        imageParts.push({
          type: "image_url",
          image_url: { url: `data:${mime};base64,${base64}` },
        });
        textBlocks.push(`[Attached image: ${filename} (${mime}, ${loaded.bytes.byteLength} bytes) — provided directly as image input.]`);
        summary.push({ fileId, filename, mime, mode: "image_url" });
      } else {
        textBlocks.push(
          `[Attached image: ${filename} (${mime}, ${loaded.bytes.byteLength} bytes) — ${
            input.supportsImageInput
              ? "exceeds inline image size limit."
              : "active model does not support image input; switch to a vision-capable model to inspect pixels."
          }]`,
        );
        summary.push({ fileId, filename, mime, mode: "image_metadata_only" });
      }
      continue;
    }

    if (
      mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      filename.toLowerCase().endsWith(".docx")
    ) {
      try {
        const text = await extractDocxText(loaded.bytes);
        if (text) {
          textBlocks.push(`--- Attached DOCX: ${filename} ---\n${text}\n--- End ${filename} ---`);
          summary.push({ fileId, filename, mime, mode: "docx_text", chars: text.length });
        } else {
          textBlocks.push(`[Attached DOCX: ${filename} — no readable text content found.]`);
          summary.push({ fileId, filename, mime, mode: "docx_empty" });
        }
      } catch {
        textBlocks.push(`[Attached DOCX: ${filename} — failed to extract text.]`);
        summary.push({ fileId, filename, mime, mode: "docx_error" });
      }
      continue;
    }

    if (mime === "application/pdf" || filename.toLowerCase().endsWith(".pdf")) {
      try {
        const text = extractPdfText(loaded.bytes);
        if (text) {
          textBlocks.push(`--- Attached PDF: ${filename} ---\n${text}\n--- End ${filename} ---`);
          summary.push({ fileId, filename, mime, mode: "pdf_text", chars: text.length });
        } else {
          textBlocks.push(`[Attached PDF: ${filename} (${loaded.bytes.byteLength} bytes) — no extractable text layer found (may be scanned image PDF).]`);
          summary.push({ fileId, filename, mime, mode: "pdf_empty" });
        }
      } catch {
        textBlocks.push(`[Attached PDF: ${filename} — failed to extract text.]`);
        summary.push({ fileId, filename, mime, mode: "pdf_error" });
      }
      continue;
    }

    if (isPlainTextMimeOrName(mime, filename)) {
      const text = truncateText(Buffer.from(loaded.bytes).toString("utf8"));
      textBlocks.push(`--- Attached file: ${filename} ---\n${text}\n--- End ${filename} ---`);
      summary.push({ fileId, filename, mime, mode: "plain_text", chars: text.length });
      continue;
    }

    textBlocks.push(`[Attached file: ${filename} (${mime}, ${loaded.bytes.byteLength} bytes) — binary format not extracted as text.]`);
    summary.push({ fileId, filename, mime, mode: "binary_metadata_only" });
  }

  return { textBlocks, imageParts, summary };
}
