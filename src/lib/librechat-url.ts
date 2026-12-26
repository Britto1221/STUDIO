export type LibreChatUrlResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

export function resolveLibreChatUrl(
  rawUrl = process.env.LIBRECHAT_URL,
  nodeEnv = process.env.NODE_ENV,
): LibreChatUrlResult {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    if (nodeEnv === "production") {
      return { ok: false, error: "LIBRECHAT_URL is not configured for production." };
    }
    return { ok: true, url: "http://localhost:3080" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "LIBRECHAT_URL is not a valid URL." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "LIBRECHAT_URL must use http or https." };
  }

  return { ok: true, url: parsed.toString().replace(/\/$/, "") };
}
