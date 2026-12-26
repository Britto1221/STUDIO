import { createHmac, timingSafeEqual } from "node:crypto";

export interface StudioUserAssertionClaims {
  sub: string;
  iss: string;
  aud: string;
  exp: number;
  jti?: string;
}

export function signStudioUserAssertion(claims: StudioUserAssertionClaims, secret: string): string {
  const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyStudioUserAssertion(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): { ok: true; claims: StudioUserAssertionClaims } | { ok: false; reason: string } {
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false, reason: "MALFORMED_ASSERTION" };

  const [payload, providedSig] = parts;
  const expectedSig = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "INVALID_SIGNATURE" };
  }

  let claims: StudioUserAssertionClaims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as StudioUserAssertionClaims;
  } catch {
    return { ok: false, reason: "INVALID_PAYLOAD" };
  }

  if (!claims.sub || claims.iss !== "librechat-bridge" || claims.aud !== "studio-backend") {
    return { ok: false, reason: "INVALID_CLAIMS" };
  }
  if (typeof claims.exp !== "number" || claims.exp <= nowSec) {
    return { ok: false, reason: "EXPIRED_ASSERTION" };
  }

  return { ok: true, claims };
}
