import { createServer, type Server } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { expect, test } from "@playwright/test";

const DIST = resolve(process.cwd(), "vendor/librechat/client/dist");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function startStaticServer(): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url ?? "/").split("?")[0];
      let filePath = join(DIST, urlPath === "/" ? "index.html" : urlPath);
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        filePath = join(DIST, "index.html");
      }
      const ext = extname(filePath);
      res.writeHead(200, { "Content-Type": MIME[ext] ?? "application/octet-stream" });
      createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolveServer({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Phase 2B.1 — Static HTTP & Browser Verification of LibreChat v0.7.7 dist", async ({ page }) => {
  const { server, baseUrl } = await startStaticServer();
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  try {
    for (const p of [
      "/",
      "/assets/index.SIIOIn2s.js",
      "/assets/index.DNzYTKH6.css",
      "/assets/fonts/Inter-Regular.woff2",
      "/c/new",
    ]) {
      const res = await fetch(`${baseUrl}${p}`);
      expect(res.status, `GET ${p}`).toBe(200);
    }

    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    const title = await page.title();
    expect(title).toContain("LibreChat");
    expect(pageErrors).toEqual([]);
  } finally {
    server.close();
  }
});
