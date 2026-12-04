import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";

// Opt-in (VITEST_EVAL=1): draws the reconstructed plan back over the source photo, so the model's top
// view can be compared with the drawing by eye. Writes to SKETCH_OUT.
it.each(["school-plan-a", "school-pergola-plan"])("overlays the reconstructed plan on %s", async (name) => {
  const out = process.env.SKETCH_OUT;
  const trace = JSON.parse(fs.readFileSync(`tests/fixtures/sketches/${name}.trace.json`, "utf8"));
  const model = SketchModel.parse(trace.model);
  const { geometry, report } = buildingFromSketch(model, [trace.aspect]);
  if (!geometry || !out) return;
  // Undo the plan transform: metres → plan units → photo pixels.
  const slab = geometry.slabs!.find((s) => model.spaces.find((m) => m.id === s.spaceId)?.shape.kind === "polygon")!;
  const ref = model.spaces.find((s) => s.id === slab.spaceId)!.shape.points;
  const k = (Math.max(...slab.outline.map((p) => p[0])) - Math.min(...slab.outline.map((p) => p[0]))) / ((Math.max(...ref.map((p) => p[0])) - Math.min(...ref.map((p) => p[0]))) * trace.aspect);
  const meta = await sharp(`tests/fixtures/sketches/${name}.jpg`).metadata();
  const W = (meta.orientation ?? 1) >= 5 ? meta.height! : meta.width!, H = Math.round(W / trace.aspect);
  const px = ([x, y]: [number, number]) => `${((x / k / trace.aspect) * W).toFixed(1)},${((1 - y / k) * H).toFixed(1)}`;
  const lines = geometry.walls.map((w) => `<line x1="${px(w.a).split(",")[0]}" y1="${px(w.a).split(",")[1]}" x2="${px(w.b).split(",")[0]}" y2="${px(w.b).split(",")[1]}" stroke="#d1341b" stroke-width="5" stroke-opacity="0.75"/>`);
  const stairs = geometry.stairs!.map((s) => `<polyline points="${s.path.map(px).join(" ")}" fill="none" stroke="#1b6ad1" stroke-width="7" stroke-opacity="0.7"/>`);
  const doors = geometry.openings.map((o) => {
    const w = geometry.walls.find((x) => x.id === o.wallId)!;
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const at = (d: number): [number, number] => [w.a[0] + ((w.b[0] - w.a[0]) * d) / L, w.a[1] + ((w.b[1] - w.a[1]) * d) / L];
    return `<polyline points="${px(at(o.offset))} ${px(at(o.offset + o.width))}" stroke="#0a9c55" stroke-width="12"/>`;
  });
  const pergolas = (geometry.pergolas ?? []).map((g) => `<polyline points="${g.path.map(px).join(" ")}" fill="none" stroke="#9c3bd1" stroke-width="7" stroke-opacity="0.7"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${lines.join("")}${stairs.join("")}${pergolas.join("")}${doors.join("")}</svg>`;
  await sharp(`tests/fixtures/sketches/${name}.jpg`).rotate().composite([{ input: Buffer.from(svg) }]).toFile(`${out}/${name}-overlay.png`);
  fs.writeFileSync(`${out}/${name}-geometry.json`, JSON.stringify(geometry));
  console.log("walls", geometry.walls.length, "slabs", geometry.slabs!.length, "stairs", geometry.stairs!.length, "openings", geometry.openings.length, report);
});
