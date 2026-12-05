import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import live from "../fixtures/live/school-four-references.analysis.json";
import trace from "../fixtures/sketches/school-plan-a.trace.json";
import { overlaySvg, scoreOutlines, type Outline } from "./geometry-score";

// Scores the saved live analysis (gemini-3.5-flash-lite, plan A elements) against the manual annotation of plan A,
// with no model call. VITEST_EVAL=1 SKETCH_OUT=<dir>.
it("geometry of the saved live recognition on plan A", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out) return;
  const outlines = (live.analysis.elements as unknown as (Outline & { imageIndex?: number })[])
    .filter((e) => (e.imageIndex ?? 0) === 0 && e.shape);
  const scored = scoreOutlines(outlines, trace.model.spaces as unknown as Outline[], trace.aspect);
  fs.writeFileSync(`${out}/geometry-school-plan-a-live-3.5-flash-lite.json`, JSON.stringify(scored, null, 2));
  const bytes = fs.readFileSync("tests/fixtures/sketches/school-plan-a.jpg");
  const meta = await sharp(bytes).metadata();
  const svg = overlaySvg(meta.width!, meta.height!, [{ outlines: trace.model.spaces as unknown as Outline[], colour: "#1f7a3a", dash: true }, { outlines, colour: "#d4361b" }]);
  await sharp(bytes).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 80 }).toFile(`${out}/overlay-school-plan-a-live-3.5-flash-lite.jpg`);
  console.log(JSON.stringify(scored.summary), JSON.stringify(scored.rooms), scored.falseRooms, scored.conflicts);
});
