import { createServer, type Server } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { build as viteBuild } from "vite";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import {
  IDENTITY_TRANSFORM,
  SCENE_COORDINATE_SYSTEM,
  SCENE_COORDINATE_UNITS,
  SceneManifest,
} from "@/lib/scene/manifest";
import { evaluateSceneQuality } from "@/lib/3d-engine/quality-evaluator";

function assembleManifest(plan: ScenePlan, manifestId: string): SceneManifest {
  const assets = plan.objects.map((obj) => {
    const [w, h, d] = obj.dimensionsMetres;
    const minY = obj.grounded ? 0 : obj.position[1];
    const maxY = minY + h;
    return {
      id: obj.id,
      category: obj.category,
      representation: obj.modelingStrategy === "glb-asset" ? "glb-mesh" : "procedural-terrain",
      transform: {
        ...IDENTITY_TRANSFORM,
        position: [obj.position[0], minY, obj.position[2]],
        rotation: { order: "XYZ", unit: "deg", euler: obj.rotationDeg },
        scale: obj.scale,
      },
      bounds: {
        world: {
          mode: "world",
          unit: SCENE_COORDINATE_UNITS,
          min: [obj.position[0] - w / 2, minY, obj.position[2] - d / 2],
          max: [obj.position[0] + w / 2, maxY, obj.position[2] + d / 2],
          size: [w, h, d],
        },
      },
      provenance: "procedural",
      exportable: obj.modelingStrategy === "glb-asset",
      assetMetadata: { name: obj.name, tags: obj.subcomponents },
      validationStatus: "valid",
    };
  });
  return SceneManifest.parse({
    id: manifestId,
    version: 1,
    coordinateSystem: SCENE_COORDINATE_SYSTEM,
    units: SCENE_COORDINATE_UNITS,
    assets,
    relationships: [],
    environment: plan.environment,
  });
}

const ROOT = resolve(process.cwd());

function loadOpenRouterKey(): string | undefined {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  try {
    const raw = readFileSync(join(ROOT, ".env.local"), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("OPENROUTER_API_KEY="));
    return line ? line.split("=", 2)[1].trim().replace(/^['"]|['"]$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`No JSON object found in response: ${text.slice(0, 200)}`);
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

const SCHEMA_GUIDE = `Return ONLY a valid JSON object matching this exact schema (no markdown prose):
{
  "category": "residential-architecture" | "vehicle",
  "title": "string",
  "summary": "string",
  "environment": { "lightingPreset": "daylight"|"golden-hour"|"overcast"|"twilight"|"studio", "backgroundHex": "#RRGGBB", "groundPlane": true },
  "camera": { "preferredView": "perspective", "focalLengthMm": 35 },
  "objects": [
    {
      "id": "string",
      "name": "string",
      "category": "string",
      "modelingStrategy": "canonical-architecture" | "parametric-form" | "procedural-assembly",
      "dimensionsMetres": [number, number, number],
      "position": [number, number, number],
      "rotationDeg": [0, 0, 0],
      "scale": [1, 1, 1],
      "material": "short material name (max 40 chars)",
      "subcomponents": ["string"],
      "dependencies": [],
      "grounded": true
    }
  ],
  "qualityRequirements": ["string"]
}`;

async function fetchLiveScenePlan(apiKey: string, prompt: string): Promise<ScenePlan> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "nvidia/nemotron-3.5-super-vl:free",
      stream: false,
      messages: [
        { role: "system", content: "You are Studio's 3D ScenePlan generator. Output strict JSON only." },
        { role: "user", content: `${prompt}\n\n${SCHEMA_GUIDE}` },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenRouter HTTP ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  return ScenePlan.parse(extractJsonObject(content));
}

function startHarnessServer(bundleJs: string): Promise<{ server: Server; baseUrl: string }> {
  return new Promise((resolveServer) => {
    const server = createServer((req, res) => {
      const urlPath = (req.url ?? "/").split("?")[0];
      if (urlPath === "/phase2h2-bundle.js") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
        res.end(bundleJs);
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Phase 2H.2 Live WebGL Harness</title></head>
  <body>
    <script type="module">
      import * as P2H2 from "/phase2h2-bundle.js";
      window.__P2H2__ = P2H2;
      window.__P2H2_READY__ = true;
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

test("Phase 2H.2 — Live OpenRouter Villa, Refinement & Vehicle -> Geometry Builder -> Chromium WebGL", async ({
  page,
}) => {
  test.skip(
    process.env.STUDIO_LIVE_OPENROUTER !== "1",
    "Set STUDIO_LIVE_OPENROUTER=1 to run live OpenRouter + Chromium WebGL rendering.",
  );
  test.setTimeout(180_000);

  const apiKey = loadOpenRouterKey();
  expect(apiKey).toBeTruthy();

  // 1. Live Villa ScenePlan -> SceneManifest -> Quality Validation
  const villaPlan = await fetchLiveScenePlan(
    apiKey!,
    "Create a contemporary two-storey villa with a flat roof, floor-to-ceiling glazing, a landscaped entrance, covered parking, and realistic exterior materials.",
  );
  const villaManifest = assembleManifest(villaPlan, "phase2h2-live-villa");
  const villaQuality = evaluateSceneQuality(villaPlan, villaManifest);
  expect(villaQuality.overallScore).toBeGreaterThan(0);

  // 2. Live Refinement of Villa -> SceneManifest -> Quality Validation
  const refinedPlan = await fetchLiveScenePlan(
    apiKey!,
    `Existing ScenePlan:\n${JSON.stringify(villaPlan)}\n\nImprove the exterior materials, darken the roof, and enhance lighting while preserving the existing building geometry and overall dimensions.`,
  );
  const refinedManifest = assembleManifest(refinedPlan, "phase2h2-live-villa-v2");
  const refinedQuality = evaluateSceneQuality(refinedPlan, refinedManifest);
  expect(refinedQuality.overallScore).toBeGreaterThan(0);

  // 3. Live Vehicle ScenePlan -> SceneManifest -> Quality Validation
  const carPlan = await fetchLiveScenePlan(
    apiKey!,
    "Create a realistic sports coupe with detailed bodywork, four wheels, windows, headlights, and studio lighting.",
  );
  const carManifest = assembleManifest(carPlan, "phase2h2-live-car");
  const carQuality = evaluateSceneQuality(carPlan, carManifest);
  expect(carQuality.overallScore).toBeGreaterThan(0);

  // 4. Bundle Studio's real buildAssemblyFromScenePlan + UnifiedWebGLRenderer
  const outDir = join(ROOT, "test-results", "phase2h2");
  mkdirSync(outDir, { recursive: true });
  const entryPath = join(outDir, ".phase2h2-entry.ts");
  writeFileSync(
    entryPath,
    [
      `export { UnifiedWebGLRenderer, UNIFIED_CAMERA_PRESETS } from ${JSON.stringify(join(ROOT, "src/lib/3d-engine/unified-renderer.ts"))};`,
      `export { buildAssemblyFromScenePlan } from ${JSON.stringify(join(ROOT, "src/lib/3d-engine/assembly-dispatcher.ts"))};`,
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
      lib: { entry: entryPath, formats: ["es"], fileName: () => "phase2h2-bundle.js" },
    },
  });
  const output = Array.isArray(built) ? built[0] : built;
  const chunk = "output" in output ? output.output.find((o) => o.type === "chunk") : undefined;
  const bundleJs = chunk && "code" in chunk ? chunk.code : "";

  const { server, baseUrl } = await startHarnessServer(bundleJs);
  try {
    await page.goto(`${baseUrl}/harness.html`);
    await page.waitForFunction(
      () => (window as unknown as { __P2H2_READY__?: boolean }).__P2H2_READY__ === true,
    );

    const rendered = await page.evaluate(
      (plans: { villa: unknown; refined: unknown; car: unknown }) => {
        const api = (
          window as unknown as {
            __P2H2__: {
              UnifiedWebGLRenderer: new (opts?: { width?: number; height?: number }) => {
                renderObjectToDataUrl: (obj: unknown, cam: unknown) => string;
                dispose: () => void;
                isDisposed: () => boolean;
              };
              UNIFIED_CAMERA_PRESETS: { perspective: unknown };
              buildAssemblyFromScenePlan: (
                plan: unknown,
                opts?: { paintHex?: string },
              ) => { children: unknown[] };
            };
          }
        ).__P2H2__;

        const renderer = new api.UnifiedWebGLRenderer({ width: 640, height: 480 });
        const villaGroup = api.buildAssemblyFromScenePlan(plans.villa);
        const villaPng = renderer.renderObjectToDataUrl(
          villaGroup,
          api.UNIFIED_CAMERA_PRESETS.perspective,
        );

        const refinedGroup = api.buildAssemblyFromScenePlan(plans.refined, { paintHex: "#1c2228" });
        const refinedPng = renderer.renderObjectToDataUrl(
          refinedGroup,
          api.UNIFIED_CAMERA_PRESETS.perspective,
        );

        const carGroup = api.buildAssemblyFromScenePlan(plans.car);
        const carPng = renderer.renderObjectToDataUrl(
          carGroup,
          api.UNIFIED_CAMERA_PRESETS.perspective,
        );

        renderer.dispose();
        return {
          villaChildren: villaGroup.children.length,
          refinedChildren: refinedGroup.children.length,
          carChildren: carGroup.children.length,
          villaPng,
          refinedPng,
          carPng,
          disposed: renderer.isDisposed(),
        };
      },
      { villa: villaPlan, refined: refinedPlan, car: carPlan },
    );

    expect(rendered.disposed).toBe(true);
    expect(rendered.villaChildren).toBeGreaterThan(0);
    expect(rendered.refinedChildren).toBeGreaterThan(0);
    expect(rendered.carChildren).toBeGreaterThan(0);
    expect(rendered.villaPng.startsWith("data:image/png;base64,")).toBe(true);
    expect(rendered.refinedPng.startsWith("data:image/png;base64,")).toBe(true);
    expect(rendered.carPng.startsWith("data:image/png;base64,")).toBe(true);

    writeFileSync(
      join(outDir, "live-villa-webgl.png"),
      Buffer.from(rendered.villaPng.replace(/^data:image\/png;base64,/, ""), "base64"),
    );
    writeFileSync(
      join(outDir, "live-villa-refined-webgl.png"),
      Buffer.from(rendered.refinedPng.replace(/^data:image\/png;base64,/, ""), "base64"),
    );
    writeFileSync(
      join(outDir, "live-vehicle-webgl.png"),
      Buffer.from(rendered.carPng.replace(/^data:image\/png;base64,/, ""), "base64"),
    );

    console.log(
      `PHASE2H2_WEBGL_OK villaObjects=${villaPlan.objects.length} villaScore=${villaQuality.overallScore} villaAccepted=${villaQuality.accepted} refinedScore=${refinedQuality.overallScore} carObjects=${carPlan.objects.length} carScore=${carQuality.overallScore}`,
    );
  } finally {
    server.close();
  }
});
