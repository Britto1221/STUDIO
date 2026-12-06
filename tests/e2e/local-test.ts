import { test as base } from "@playwright/test";
import { writeFile } from "node:fs/promises";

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
        const metrics = { longTasks: [] as { start: number; ms: number }[], contexts: 0, frames: 0, phases: [] as unknown[] };
        Object.assign(window, { __studioPerformanceProbe: metrics });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) metrics.longTasks.push({ start: Math.round(entry.startTime), ms: Math.round(entry.duration) });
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
  page: async ({ page, context }, runPage, testInfo) => {
    const profiler = process.env.E2E_CPU_PROFILE === "1" ? await context.newCDPSession(page) : null;
    if (profiler) {
      await profiler.send("Profiler.enable");
      await profiler.send("Profiler.setSamplingInterval", { interval: 1000 });
      await profiler.send("Profiler.start");
    }
    await runPage(page);
    if (profiler) {
      const { profile } = await profiler.send("Profiler.stop");
      await writeFile(testInfo.outputPath("browser-cpu-profile.json"), JSON.stringify(profile));
      const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
      const counts = new Map<number, number>();
      for (const id of profile.samples ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
      const hot = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id, samples]) => {
        const call = nodes.get(id)?.callFrame;
        return { function: call?.functionName || "(anonymous)", url: call?.url, line: (call?.lineNumber ?? -1) + 1, samples };
      });
      console.log("Studio browser CPU samples:", JSON.stringify(hot));
      await profiler.detach();
    }
  },
});
