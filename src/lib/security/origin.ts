export function isAllowedSameOrigin(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const requestUrl = new URL(request.url);
    const originUrl = new URL(origin);
    const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin : null;
    return originUrl.origin === requestUrl.origin
      || originUrl.origin === configuredOrigin
      || (originUrl.host === request.headers.get("host") && originUrl.protocol === requestUrl.protocol);
  } catch {
    return false;
  }
}

/**
 * Stricter same-origin guard for state-changing agent routes. An Origin header must be
 * present and match this deployment; fetch metadata must not report a cross-site request.
 * Missing Origin is rejected so browser CSRF and non-browser cross-site posts fail closed.
 */
export function isAllowedSameOriginStrict(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const requestUrl = new URL(request.url);
    const originUrl = new URL(origin);
    const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin : null;
    return originUrl.origin === requestUrl.origin
      || originUrl.origin === configuredOrigin
      || (originUrl.host === request.headers.get("host") && originUrl.protocol === requestUrl.protocol);
  } catch {
    return false;
  }
}
