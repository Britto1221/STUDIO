"use client";

import { openDB } from "idb";
import { makeAnalysisCopy } from "@/lib/image-processing/analysis-copy";
import { checkFile } from "@/lib/security/file-signature";
import { BUCKET, signedUrl, storagePaths, uploadObject } from "@/lib/storage";
import { supabaseBrowser } from "@/lib/supabase/client";
import { safeFileName } from "@/lib/utils";
import type { AnalysisImage, VisionResponse } from "@/lib/vision/requests";
import { registerVisionAsset } from "./actions";
import { visionInput, visionMime, type VisionAsset, type VisionInput } from "./session";

const database = () => openDB("studio-k-vision", 1, {
  upgrade(db) { db.createObjectStore("sessions"); },
});

export async function readVisionDraft(key: string) {
  const db = await database();
  try {
    const { success, data } = visionInput.safeParse(await db.get("sessions", key));
    return success ? data : null;
  } finally { db.close(); }
}

export async function writeVisionDraft(key: string, input?: VisionInput) {
  const db = await database();
  try {
    if (input) await db.put("sessions", input, key);
    else await db.delete("sessions", key);
  } finally { db.close(); }
}

export async function inspectVisionImage(file: File) {
  const check = await checkFile(file);
  if (!check.ok) throw new Error(check.reason);
  const mime = visionMime.safeParse(check.mime);
  if (!mime.success) throw new Error("Choose a PNG, JPEG, or WebP image.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = bitmap;
  bitmap.close();
  if (width * height > 40_000_000 || Math.max(width, height) > 16384) throw new Error("Choose an image under 40 megapixels and 16,384 pixels per edge.");
  return { mime: mime.data, width, height };
}

export async function saveVisionImage(ownerId: string, id: string, file: File, role: "source" | "render" | "reference", checked?: Awaited<ReturnType<typeof inspectVisionImage>>) {
  const { mime, width, height } = checked ?? await inspectVisionImage(file);
  const supabase = supabaseBrowser();
  const path = storagePaths.visionAsset(ownerId, id, role, mime);
  await uploadObject(supabase, path, file, mime);
  const register = () => registerVisionAsset(id, {
      path, role, name: safeFileName(file.name), mime, size: file.size, width, height,
  });
  const asset = await register().catch(register);
  if (asset) return asset;
  await supabase.storage.from(BUCKET).remove([path]);
  throw new Error("Could not save this image in the session.");
}

export async function loadVisionImage(asset: VisionAsset) {
  let response = asset.url ? await fetch(asset.url).catch(() => null) : null;
  if (!response?.ok) {
    const refreshed = await signedUrl(supabaseBrowser(), asset.storage_path);
    if (!refreshed) throw new Error("The private image could not be loaded.");
    response = await fetch(refreshed);
  }
  if (!response.ok) throw new Error("The private image could not be loaded.");
  return response.blob();
}

/** Total raw bytes for all images in one request, leaving room for base64 and JSON under the 4.4 MB cap. */
export const REQUEST_IMAGE_BUDGET = 3_000_000;

export async function encodeVisionImage(blob: Blob, maxBytes = 850_000): Promise<AnalysisImage> {
  let width = 1600;
  let copy = await makeAnalysisCopy(blob, width);
  while (copy.blob.size > maxBytes && width > 350) {
    width = Math.floor(width * 0.75);
    copy = await makeAnalysisCopy(blob, width);
  }
  if (copy.blob.size > maxBytes) throw new Error("The analysis copy is too large. Try cropping the image.");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Could not read the image for analysis."));
    reader.readAsDataURL(copy.blob);
  });
  return { mime: "image/jpeg", data };
}

export async function visionRequest<T>(kind: "analyze" | "resolve" | "refine" | "verify" | "edit", input: unknown, signal?: AbortSignal) {
  const response = await fetch(`/api/vision/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  const result = await response.json().catch(() => null) as VisionResponse<T> | null;
  if (!result) throw new Error("Vision could not reach Gemini. You can still prepare references and write a prompt.");
  if (!result.ok) throw new Error(result.message);
  return result.data;
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeFileName(name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
