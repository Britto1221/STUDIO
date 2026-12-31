import { createHmac } from "node:crypto";

/**
 * Returns the configured server-only bridge secret, or derives a domain-separated
 * fallback from `STUDIO_ADMIN_PASSWORD` so minimal single-user deployments don't
 * require extra duplicate secrets. Still fails closed (returns null) when neither is set.
 */
export function getConfiguredBridgeSecret(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const explicit = env.STUDIO_LIBRECHAT_BRIDGE_TOKEN?.trim();
  if (explicit) return explicit;
  const master = env.STUDIO_ADMIN_PASSWORD?.trim();
  if (!master) return null;
  return createHmac("sha256", master).update("studio-librechat-bridge-v1").digest("hex");
}
