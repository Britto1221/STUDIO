import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

export const test = base.extend<{ restrictSyntheticRequests: void }>({
  restrictSyntheticRequests: [async ({ context }, use) => {
    if (process.env.E2E_LIVE !== "1") {
      const allowed = new Set([process.env.E2E_PORT, process.env.E2E_MOCK_PORT].map((port) => `http://127.0.0.1:${port}`));
      await context.route(/^https?:\/\//, (route) => allowed.has(new URL(route.request().url()).origin)
        ? route.fallback() : route.abort("blockedbyclient"));
    }
    await use();
  }, { auto: true }],
});
