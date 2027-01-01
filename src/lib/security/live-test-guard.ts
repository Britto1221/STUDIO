/**
 * Central test-execution safety guard.
 * Zero effect in production runtime (when VITEST is unset).
 * Prevents accidental paid AI calls or production DB access during ordinary tests.
 */

export function isTestEnvironment(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VITEST || env.VITEST_WORKER_ID || env.NODE_ENV === "test");
}

export function isLiveEvalAuthorized(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.VITEST_EVAL === "1" && env.STUDIO_LIVE_EVAL === "1";
}

/**
 * Throws inside test runs unless both VITEST_EVAL=1 and STUDIO_LIVE_EVAL=1 are explicitly set.
 * Never includes credentials or API keys in error messages.
 */
export function assertLiveProviderAllowed(provider: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!isTestEnvironment(env)) return;
  if (isLiveEvalAuthorized(env)) return;
  throw new Error(
    `Blocked unmocked live provider request to "${provider}" during test execution. ` +
      `Pass a mocked fetcher, or opt in explicitly with VITEST_EVAL=1 STUDIO_LIVE_EVAL=1.`,
  );
}

/**
 * Rejects non-localhost database/Supabase URLs during test execution so ordinary
 * tests cannot accidentally touch staging or production data.
 */
export function assertSafeTestDatabaseUrl(url: string | undefined, env: NodeJS.ProcessEnv = process.env): void {
  if (!isTestEnvironment(env) || !url) return;
  if (isLiveEvalAuthorized(env)) return;
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    throw new Error("Invalid test database URL.");
  }
  const isLocal = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  if (!isLocal) {
    throw new Error(
      `Blocked non-local database host "${host}" during test execution. Use PGlite or local Supabase.`,
    );
  }
}
