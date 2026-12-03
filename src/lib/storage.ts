import type { SupabaseClient } from "@supabase/supabase-js";
import { ALLOWED_UPLOADS, type AllowedMime } from "@/lib/security/file-signature";
import { safeFileName } from "@/lib/utils";

export const BUCKET = "studio";
export const SIGNED_URL_TTL = 600; // seconds

/** Object paths always start with the owner's id; storage policies depend on it. */
export const storagePaths = {
  projectFile: (userId: string, projectId: string, name: string) =>
    `${userId}/projects/${projectId}/${crypto.randomUUID()}-${safeFileName(name)}`,
  visionAsset: (userId: string, sessionId: string, role: string, mime: AllowedMime) =>
    `${userId}/vision/${sessionId}/${role}-${crypto.randomUUID()}.${ALLOWED_UPLOADS[mime].ext}`,
};

/** Direct browser → Storage upload (never proxied through Vercel). */
export async function uploadObject(sb: SupabaseClient, path: string, body: Blob, contentType: string) {
  const { error } = await sb.storage.from(BUCKET).upload(path, body, { contentType, upsert: false, cacheControl: "3600" });
  if (error) throw new Error(error.message.includes("exceeded") ? "The file is too large." : "Upload failed. Check your connection and try again.");
  return path;
}

export async function signedUrl(sb: SupabaseClient, path: string, ttl = SIGNED_URL_TTL) {
  const { data } = await sb.storage.from(BUCKET).createSignedUrl(path, ttl);
  return data?.signedUrl ?? null;
}

export async function signedUrls(sb: SupabaseClient, paths: string[], ttl = SIGNED_URL_TTL) {
  if (paths.length === 0) return new Map<string, string>();
  const { data } = await sb.storage.from(BUCKET).createSignedUrls(paths, ttl);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl]));
}

/** Removes objects in batches of 100 (Storage API limit per call). */
export async function removeObjects(sb: SupabaseClient, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw new Error("Could not remove objects from private storage.");
  }
}

/** Every object under a prefix (e.g. "<uid>/vision/<sessionId>"), recursing one folder level at a time. */
export async function listAllObjects(sb: SupabaseClient, prefix: string): Promise<string[]> {
  const out: string[] = [];
  const limit = 100;
  const bucket = sb.storage.from(BUCKET);
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await bucket.list(prefix, { limit, offset, sortBy: { column: "name", order: "asc" } });
    if (error || !data) throw new Error("Could not list private storage.");
    for (const entry of data) {
      const full = `${prefix}/${entry.name}`;
      if (entry.id) out.push(full);
      else out.push(...(await listAllObjects(sb, full)));
    }
    if (data.length < limit) break;
  }
  return out;
}
