import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { floorPlanCases, tracedAnalysis } from "../../fixtures/real-floor-plans/traces";
import { Analysis, SessionState } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";
import { externalWallThicknessFact, sketchWithAnswers, uniformStoreyHeightFact } from "@/lib/vision/answers";
import { buildingFromSketch } from "@/lib/geometry/building";
import { distanceToSegment, pointInPolygon, validateGeometry } from "@/lib/geometry/validate";
import type { Geometry } from "@/lib/vision/schemas";
import polygon from "polygon-clipping";
import { verifyAgainstReference } from "@/lib/geometry/verify";
import { wallPath } from "@/lib/geometry/wall-path";
import { renderModelViews } from "@/lib/geometry/software-render";
import { applyOperations } from "@/lib/model/operations";

vi.mock("@/lib/env", () => ({ isSupabaseConfigured: () => true, aiConfig: () => ({ enabled: false }) }));
vi.mock("@/lib/supabase/server", () => {
  const chain = (row: unknown) => {
    const result = { select: () => result, eq: () => result, maybeSingle: async () => ({ data: row, error: null }) };
    return result;
  };
  return {
    currentUser: async () => ({ id: "11111111-1111-4111-8111-111111111111" }),
    supabaseServer: async () => ({
      from: (table: string) => chain(table === "profiles" ? { ai_enabled: true, ai_consent_at: "2026-01-01" }
        : { project_id: null, instruction: "Reconstruct this plan", depth: "guided" }),
      rpc: async (name: string) => name === "finish_vision_request" ? { data: true, error: null }
        : { data: { action: "call", requestId: "33333333-3333-4333-8333-333333333333", today: 1, session: 1 }, error: null },
    }),
  };
});
let analyzeVision: (request: Request) => Promise<Response>;
beforeAll(async () => { ({ analyzeVision } = await import("@/lib/gemini/vision")); }, 60_000);
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const dir = "tests/fixtures/real-floor-plans";
const output = "docs/validation/floor-plans";
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const hashes = {
  a: "1fbf792b93353dca414bc35f8908980a752801ccdc6dfd4031ce9420d5ae8803",
  b: "917a5753feceb65f8401381894bfb0809bd43194879002d2aa2acb74ee80df08",
  c: "c00bc9288f4bd510a81adf831f6b0ad7d5527d66cdcf1d54209f7c1afdbeae4e",
  d: "88a37f9e325edd5e7ab18f3674106d241ce34f2ef70bf07eba3febd7b361e7c9",
};
const round = (n: number) => Math.round(n * 10000) / 10000;

// Independent checks on the emitted model. Findings remain visible even when the
// canonical schema validator accepts the scene.
function geometryFindings(g: Geometry) {
  const duplicateWallRuns: { walls: string[]; lengthM: number }[] = [];
  const unconnectedWallEnds: { wall: string; end: number }[] = [];
  const overlappingSlabs: { slabs: string[]; areaM2: number }[] = [];
  const cross = (a: [number,number], b: [number,number]) => a[0] * b[1] - a[1] * b[0];
  const sub = (a: [number,number], b: [number,number]): [number,number] => [a[0]-b[0], a[1]-b[1]];
  const dot = (a: [number,number], b: [number,number]) => a[0]*b[0]+a[1]*b[1];
  for (const [i, a] of g.walls.entries()) {
    for (const [end, p] of [a.a, a.b].entries()) {
      if (!g.walls.some((b, j) => j !== i && (a.base ?? 0) === (b.base ?? 0) &&
        wallPath(b).project(p).distance <= 0.03)) unconnectedWallEnds.push({ wall:a.id, end });
    }
    if (a.curveOffset) continue;
    const v = sub(a.b, a.a), length = Math.hypot(...v);
    if (!length) continue;
    for (const b of g.walls.slice(i+1)) {
      if (b.curveOffset || (a.base ?? 0) !== (b.base ?? 0)) continue;
      if (Math.abs(cross(v,sub(b.a,a.a)))/length > 0.001 || Math.abs(cross(v,sub(b.b,a.a)))/length > 0.001) continue;
      const t = [dot(sub(b.a,a.a),v)/length, dot(sub(b.b,a.a),v)/length].sort((x,y) => x-y);
      const overlap = Math.min(length,t[1])-Math.max(0,t[0]);
      if (overlap > 0.05) duplicateWallRuns.push({ walls:[a.id,b.id], lengthM:round(overlap) });
    }
  }
  const slabs = g.slabs ?? [];
  const polyArea = (ring: [number,number][]) => Math.abs(ring.reduce((s,p,i) => {
    const q = ring[(i+1)%ring.length]; return s+p[0]*q[1]-q[0]*p[1];
  },0)/2);
  for (const [i,a] of slabs.entries()) for (const b of slabs.slice(i+1)) {
    if (Math.abs(a.base-b.base) > 0.01) continue;
    const area = polygon.intersection([a.outline,...(a.holes ?? [])], [b.outline,...(b.holes ?? [])])
      .reduce((sum,p) => sum + polyArea(p[0]) - p.slice(1).reduce((s,r) => s+polyArea(r),0),0);
    if (area > 0.01) overlappingSlabs.push({ slabs:[a.id,b.id], areaM2:round(area) });
  }
  const stairs = (g.stairs ?? []).map((s) => {
    const supported = s.path.map((p) => slabs.some((slab) => Math.abs(slab.base-s.base) < 0.05 &&
      (pointInPolygon(p,slab.outline) || slab.outline.some((q,i) => distanceToSegment(p,q,slab.outline[(i+1)%slab.outline.length]) < 0.03))));
    return { id:s.id, pathPointsOnBaseSlab:supported, hasDestinationLevel:Boolean(s.toLevelId) };
  });
  return { duplicateWallRuns, unconnectedWallEnds, overlappingSlabs, stairs };
}

describe("manual-trace floor-plan validation through mocked OpenAI", () => {
  for (const plan of floorPlanCases) it(`evaluates plan ${plan.id} without a paid request`, async () => {
    const original = readFileSync(`${dir}/${plan.file}`);
    expect(hash(original)).toBe(hashes[plan.id as keyof typeof hashes]);
    const jpeg = await sharp(original).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
    const mock = tracedAnalysis(plan);
    Analysis.parse(mock);
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(mock) }] }],
      usage: { input_tokens: 100, output_tokens: 50 },
    }));
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("STUDIO_VISION_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    vi.stubEnv("OPENAI_VISION_MODEL", "configured-test-model");
    vi.stubEnv("OPENAI_VISION_INPUT_USD_PER_MILLION", "2");
    vi.stubEnv("OPENAI_VISION_OUTPUT_USD_PER_MILLION", "10");
    const response = await analyzeVision(new Request("http://localhost/api/vision/analyze", {
      method: "POST", headers: { "content-type": "application/json", origin: "http://localhost" },
      body: JSON.stringify({ sessionId: "22222222-2222-4222-8222-222222222222", taskMode: "render_floor_plan",
        depth: "guided", instruction: "Reconstruct this plan", openAiConsent: true,
        images: [{ mime: "image/jpeg", data: jpeg.toString("base64") }] }),
    }));
    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = await response.json() as { data: unknown };
    const analysis = Analysis.parse(body.data);
    let sketch = buildSketchModel(analysis);
    expect(sketch).not.toBeNull();
    if (!sketch) throw new Error("No sketch produced");
    if (plan.calibration) {
      const room = sketch.spaces.find((space) => space.label === plan.calibration!.room);
      expect(room).toBeDefined();
      sketch = { ...sketch, calibration: { spaceId: room!.id, axis: plan.calibration.axis, metres: plan.calibration.metres } };
    }
    const facts = plan.externalThickness ? [
      externalWallThicknessFact("External wall thickness: 300 mm.")!,
      uniformStoreyHeightFact("Each floor is 3 m high.")!,
    ] : [];
    sketch = sketchWithAnswers(sketch, facts);
    const built = buildingFromSketch(sketch, [plan.width / plan.height]);
    expect(built.geometry).not.toBeNull();
    if (!built.geometry) throw new Error("No geometry produced");
    const geometry = built.geometry;
    const validation = validateGeometry(geometry);
    const reference = verifyAgainstReference(geometry, sketch, plan.width / plan.height);
    const reopened = SessionState.parse(JSON.parse(JSON.stringify({ sketchModel: sketch, geometry })));
    expect(reopened.geometry).toEqual(geometry);
    expect(reopened.sketchModel).toEqual(sketch);
    const edit = applyOperations(geometry, [{ kind: "set_wall_height", wallId: geometry.walls[0].id, height: 3.1, acknowledge: true }]);
    expect(edit.ok).toBe(true);
    if (!edit.ok) throw new Error("Wall edit was rejected");
    expect(edit.model.walls[0].height).toBe(3.1);
    const walls = geometry.walls;
    const points = walls.flatMap((wall) => [wall.a, wall.b]);
    const width = Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0]));
    const depth = Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1]));
    const samples = sketch.spaces.filter((space) => space.type === "room").flatMap((space) => space.shape.points);
    const deviations = samples.flatMap((point) => {
      const world = built.projectPlanPoint?.(0, point);
      return world ? [Math.min(...walls.map((wall) => distanceToSegment(world, wall.a, wall.b)))] : [];
    });
    const openingChecks = plan.traces.flatMap((trace, index) => {
      if (trace.kind !== "door" && trace.kind !== "window") return [];
      const opening = geometry.openings.find((item) => item.id === `trace-${index}`);
      const wall = opening && walls.find((item) => item.id === opening.wallId);
      if (!opening || !wall) return [{ label: trace.label, matched: false }];
      const projected = trace.points.map(([x,y]) => built.projectPlanPoint!(0, [x / plan.width, y / plan.height])!);
      const path = wallPath(wall);
      const expectedWidth = Math.abs(path.project(projected[1]).offset - path.project(projected[0]).offset);
      const expectedCenter = [(projected[0][0] + projected[1][0]) / 2, (projected[0][1] + projected[1][1]) / 2] as [number,number];
      const frame = path.frame((opening.offset + opening.width / 2) / path.length);
      const actualCenter = frame.point;
      const dx = projected[1][0] - projected[0][0], dy = projected[1][1] - projected[0][1];
      const cosine = Math.abs((dx * frame.tangent.x + dy * frame.tangent.y) / Math.max(1e-9, Math.hypot(dx,dy)));
      const angleDeltaDeg = Math.acos(Math.min(1, cosine)) * 180 / Math.PI;
      return [{ label: trace.label, matched: true, widthDeltaM: round(opening.width - expectedWidth),
        centreDeltaM: round(Math.hypot(actualCenter[0] - expectedCenter[0], actualCenter[1] - expectedCenter[1])),
        angleDeltaDeg: round(angleDeltaDeg), swingRecorded: Boolean(opening.swing) }];
    });
    const roomMeasures = (geometry.slabs ?? []).map((slab) => {
      const xs = slab.outline.map((p) => p[0]), ys = slab.outline.map((p) => p[1]);
      const area = Math.abs(slab.outline.reduce((sum,p,i) => {
        const q = slab.outline[(i+1)%slab.outline.length]; return sum+p[0]*q[1]-q[0]*p[1];
      },0)/2);
      const nominal = plan.id === "a" && /bedroom|living room|kitchen/i.test(slab.label) ? 4 : null;
      const width = Math.max(...xs)-Math.min(...xs), depth = Math.max(...ys)-Math.min(...ys);
      return { label:slab.label, centerlineWidthM:round(width), centerlineDepthM:round(depth), centerlineAreaM2:round(area),
        nominalSideM:nominal, nominalSideDeltasM:nominal === null ? null : [round(width-nominal),round(depth-nominal)] };
    });
    const result = { id: plan.id, sourceSha256: hash(original), mode: "manual trace via mocked OpenAI response",
      calibrated: Boolean(sketch.calibration), basis: geometry.basis, centerlineBoundsM: { width: round(width), depth: round(depth) },
      roomCount: geometry.rooms?.length, wallCount: walls.length, openingCount: geometry.openings.length,
      stairCount: geometry.stairs?.length ?? 0, wallThicknessesM: [...new Set(walls.map((wall) => wall.thickness))],
      wallVertexMaxDeviationM: round(Math.max(0, ...deviations)), openingChecks, roomMeasures,
      validation, independentFindings: geometryFindings(geometry), reference, buildReport: built.report, persistenceRoundTrip: true, editableWall: true,
      mockProviderCalls: fetch.mock.calls.length, paidCalls: 0 };
    if (process.env.STUDIO_FLOOR_PLAN_REPORT === "1") {
      mkdirSync(output, { recursive: true });
      writeFileSync(`${output}/${plan.id}.json`, JSON.stringify(result, null, 2));
      writeFileSync(`${output}/${plan.id}-scene.json`, JSON.stringify(reopened, null, 2));
      for (const view of renderModelViews(geometry, ["axonometric", "top"], { width: 900, height: 650 })) {
        writeFileSync(`${output}/${plan.id}-${view.view}.png`, Buffer.from(view.pngBase64, "base64"));
      }
    }
    expect(walls.length).toBeGreaterThan(0);
    expect(geometry.rooms?.length).toBeGreaterThan(0);
    expect(result.independentFindings.duplicateWallRuns).toEqual([]);
    const wallReferences = (geometry.rooms ?? []).flatMap((room) => room.wallIds);
    expect(wallReferences.some((id, index) => wallReferences.indexOf(id) !== index)).toBe(true);
    if (plan.id === "c") expect(validation.warnings.some((warning) => warning.path === "stairs[0].path")).toBe(true);
    for (const opening of openingChecks) {
      expect(opening.matched).toBe(true);
      if ("widthDeltaM" in opening && typeof opening.widthDeltaM === "number") expect(Math.abs(opening.widthDeltaM)).toBeLessThan(0.0001);
    }
    expect(validation.errors).toEqual([]);
  }, 120_000);
});
