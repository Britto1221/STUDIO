import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import next from "next";
import { startMockSupabase } from "../mock-supabase/server.mjs";

const host = "127.0.0.1";
const port = Number(process.env.E2E_PORT);
const mockPort = Number(process.env.E2E_MOCK_PORT);
if (![port, mockPort].every((value) => Number.isInteger(value) && value >= 1024 && value <= 65535) || port === mockPort) {
  throw new Error("Synthetic tests require two distinct loopback ports.");
}
const origin = `http://${host}:${port}`;
const mockOrigin = `http://${host}:${mockPort}`;
const requestedBuild = process.env.E2E_SYNTHETIC_BUILD_ID;
let instance = randomUUID();
if (requestedBuild) {
  const actual = (await readFile(".next-synthetic/BUILD_ID", "utf8")).trim();
  if (actual !== requestedBuild) throw new Error("The requested synthetic build ID does not match the compiled app.");
  const manifest = JSON.parse(await readFile(".next-synthetic/routes-manifest.json", "utf8"));
  const headers = manifest.headers.flatMap((route) => route.headers);
  const marker = headers.find(({ key }) => key === "X-Studio-Synthetic-Instance")?.value;
  const policy = headers.find(({ key }) => key === "Content-Security-Policy")?.value;
  if (!/^[0-9a-f-]{36}$/.test(marker ?? "") || !policy?.split(/[; ]/).includes(mockOrigin)) {
    throw new Error("The verified build must target the selected synthetic Supabase port.");
  }
  instance = marker;
}
Object.assign(process.env, {
  NODE_ENV: "production",
  NEXT_PUBLIC_SUPABASE_URL: mockOrigin,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "mock-publishable-key-for-local-tests",
  NEXT_PUBLIC_APP_URL: origin,
  OPENROUTER_API_KEY: process.env.STUDIO_LIVE_OPENROUTER === "1" ? (process.env.OPENROUTER_API_KEY ?? "") : "",
  GEMINI_API_KEY: "",
  GOOGLE_API_KEY: "",
  GOOGLE_APPLICATION_CREDENTIALS: "",
  GOOGLE_GENAI_USE_VERTEXAI: "false",
  STUDIO_SYNTHETIC_E2E: "1",
  STUDIO_SYNTHETIC_INSTANCE: instance,
  E2E_EMAIL: "studio@example.test",
  E2E_PASSWORD: "studio-k-test-pass",
});

const require = createRequire(import.meta.url);
let handler = (_request, response) => response.writeHead(503).end("Starting synthetic Studio");
const server = createServer((request, response) => handler(request, response));
server.listen(port, host);
await once(server, "listening");

let mock;
let app;
try {
  mock = await startMockSupabase({ port: mockPort, host, log: false });
  if (!requestedBuild) {
    const build = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "build", "--webpack"], { stdio: "inherit", windowsHide: true });
    const [code] = await once(build, "exit");
    if (code !== 0) throw new Error(`Synthetic Next build failed (exit ${code}).`);
  }

  app = next({ dev: false, hostname: host, port });
  await app.prepare();
  handler = app.getRequestHandler();
  const response = await fetch(`${origin}/login`, { redirect: "error", signal: AbortSignal.timeout(8000) });
  const csp = response.headers.get("content-security-policy") ?? "";
  if (!response.ok || response.headers.get("x-studio-synthetic-instance") !== instance || !csp.includes(mockOrigin)) {
    throw new Error("Loopback readiness did not identify the synthetic Studio build.");
  }
  const document = await response.text();
  const styles = [...new Set([...document.matchAll(/href="(\/_next\/static\/css\/[^"]+\.css)"/g)].map((match) => match[1]))];
  const css = await Promise.all(styles.map(async (file) => {
    const style = await fetch(`${origin}${file}`, { redirect: "error", signal: AbortSignal.timeout(8000) });
    if (!style.ok) throw new Error(`Synthetic stylesheet did not load: ${style.status}.`);
    return style.text();
  }));
  if (!css.some((sheet) => /\.h-6\s*\{/.test(sheet) && /\.flex\s*\{/.test(sheet))) {
    throw new Error("The production stylesheet is missing Tailwind utilities.");
  }
  process.on("SIGINT", () => server.close());
  process.on("SIGTERM", () => server.close());
  console.log("Synthetic Studio instance verified");
  await once(server, "close");
} finally {
  server.close();
  server.closeAllConnections();
  await app?.close();
  await mock?.close();
}
