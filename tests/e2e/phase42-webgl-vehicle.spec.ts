import { createServer, type Server } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test, expect } from "@playwright/test";
import { build as viteBuild } from "vite";

const ROOT = resolve(process.cwd());

function startHarnessServer(bundleJs: string): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url ?? "/").split("?")[0];
      if (urlPath === "/unified-bundle.js") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
        res.end(bundleJs);
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Phase 4.2.1 WebGL Harness</title></head>
  <body>
    <script type="module">
      import * as Unified from "/unified-bundle.js";
      window.__P42__ = Unified;
      window.__P42_READY__ = true;
    </script>
  </body>
</html>`);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolveServer({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Phase 4.2.1 — Live WebGL rendering of sports coupe through UnifiedWebGLRenderer", async ({ page }) => {
  const outDir = join(ROOT, "test-results", "general-3d", "vehicle", "phase-4-2");
  mkdirSync(outDir, { recursive: true });
  const entryPath = join(outDir, ".phase42-entry.ts");
  writeFileSync(
    entryPath,
    [
      `export { UnifiedWebGLRenderer, UNIFIED_CAMERA_PRESETS } from ${JSON.stringify(join(ROOT, "src/lib/3d-engine/unified-renderer.ts"))};`,
      `export { buildSportsCoupeAssembly } from ${JSON.stringify(join(ROOT, "src/lib/3d-engine/vehicle-builder.ts"))};`,
    ].join("\n"),
    "utf-8",
  );

  const built = await viteBuild({
    root: ROOT,
    logLevel: "silent",
    resolve: { alias: { "@": join(ROOT, "src") } },
    build: {
      write: false,
      minify: false,
      lib: { entry: entryPath, formats: ["es"], fileName: () => "unified-bundle.js" },
    },
  });

  const output = Array.isArray(built) ? built[0] : built;
  const chunk = "output" in output ? output.output.find((o) => o.type === "chunk") : undefined;
  expect(chunk).toBeDefined();
  const bundleJs = chunk && "code" in chunk ? chunk.code : "";

  const { server, baseUrl } = await startHarnessServer(bundleJs);
  try {
    await page.goto(`${baseUrl}/harness.html`);
    await page.waitForFunction(() => (window as unknown as { __P42_READY__?: boolean }).__P42_READY__ === true);

    const result = await page.evaluate(() => {
      const api = (window as unknown as {
        __P42__: {
          UnifiedWebGLRenderer: new (opts?: { width?: number; height?: number }) => {
            renderObjectToDataUrl: (obj: unknown, cam: unknown) => string;
            dispose: () => void;
            isDisposed: () => boolean;
          };
          UNIFIED_CAMERA_PRESETS: Record<string, unknown>;
          buildSportsCoupeAssembly: (opts?: { paintHex?: string }) => unknown;
        };
      }).__P42__;

      const t0 = performance.now();
      const renderer = new api.UnifiedWebGLRenderer({ width: 1280, height: 720 });
      const coupeBlue = api.buildSportsCoupeAssembly({ paintHex: "#1e4d8c" });
      const coupeRed = api.buildSportsCoupeAssembly({ paintHex: "#9b1c2c" });
      const coupeSilver = api.buildSportsCoupeAssembly({ paintHex: "#c0c6ce" });

      const renders = {
        "front-three-quarter": renderer.renderObjectToDataUrl(coupeBlue, api.UNIFIED_CAMERA_PRESETS["front-three-quarter"]),
        "side-profile": renderer.renderObjectToDataUrl(coupeBlue, api.UNIFIED_CAMERA_PRESETS["side-profile"]),
        "rear-three-quarter": renderer.renderObjectToDataUrl(coupeBlue, api.UNIFIED_CAMERA_PRESETS["rear-three-quarter"]),
        "deep-blue": renderer.renderObjectToDataUrl(coupeBlue, api.UNIFIED_CAMERA_PRESETS["front-three-quarter"]),
        "crimson-red": renderer.renderObjectToDataUrl(coupeRed, api.UNIFIED_CAMERA_PRESETS["front-three-quarter"]),
        silver: renderer.renderObjectToDataUrl(coupeSilver, api.UNIFIED_CAMERA_PRESETS["front-three-quarter"]),
      };

      const elapsedMs = Math.round(performance.now() - t0);
      renderer.dispose();
      return { renders, elapsedMs, disposed: renderer.isDisposed() };
    });

    expect(result.disposed).toBe(true);
    const outDir = join(ROOT, "test-results", "general-3d", "vehicle", "phase-4-2");
    mkdirSync(outDir, { recursive: true });

    for (const [name, dataUrl] of Object.entries(result.renders)) {
      expect(dataUrl.startsWith("data:image/png;base64,")).toBe(true);
      const buf = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
      expect(buf.byteLength).toBeGreaterThan(5000);
      writeFileSync(join(outDir, `${name}.png`), buf);
    }
  } finally {
    server.close();
  }
});
