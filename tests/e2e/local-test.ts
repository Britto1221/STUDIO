import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

export const test = base.extend<{ restrictSyntheticRequests: void }>({
  restrictSyntheticRequests: [async ({ context }, use) => {
    if (process.env.E2E_LIVE !== "1") {
      const allowed = new Set([process.env.E2E_PORT, process.env.E2E_MOCK_PORT].map((port) => `http://127.0.0.1:${port}`));
      await context.route(/^https?:\/\//, (route) => allowed.has(new URL(route.request().url()).origin)
        ? route.fallback() : route.abort("blockedbyclient"));
    }
    if (process.env.E2E_PERFORMANCE_PROBE === "1") {
      await context.addInitScript(() => {
        const metrics = { longTasks: [] as number[], contexts: 0, frames: 0 };
        Object.assign(window, { __studioPerformanceProbe: metrics });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) metrics.longTasks.push(Math.round(entry.duration));
        }).observe({ type: "longtask", buffered: true });
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
          if (args[0] === "webgl" || args[0] === "webgl2") metrics.contexts++;
          return original.apply(this, args);
        } as typeof original;
        const raf = window.requestAnimationFrame;
        window.requestAnimationFrame = (callback) => raf.call(window, (time) => { metrics.frames++; callback(time); });
      });
    }
    await use();
    if (process.env.E2E_PERFORMANCE_PROBE === "1") {
      for (const page of context.pages()) {
        const metrics = await page.evaluate(() => (window as unknown as { __studioPerformanceProbe?: unknown }).__studioPerformanceProbe).catch(() => null);
        console.log("Studio performance probe:", JSON.stringify(metrics));
      }
    }
  }, { auto: true }],
});
