import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderModelViews, renderModelViewsAsync } from "@/lib/geometry/software-render";
import { compileConstruction } from "@/lib/vision/construction";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("server-side model visual capture", () => {
  it("renders non-blank multi-view PNGs directly from compiled canonical geometry", async () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const views = renderModelViews(compiled.geometry, ["perspective", "front", "top", "interior"], { width: 320, height: 220 });
    expect(views).toHaveLength(4);
    for (const view of views) {
      const buf = Buffer.from(view.pngBase64, "base64");
      const meta = await sharp(buf).metadata();
      const stats = await sharp(buf).stats();
      expect(meta.format).toBe("png");
      expect(meta.width).toBe(320);
      expect(meta.height).toBe(220);
      expect(stats.channels.slice(0, 3).some((c) => c.stdev > 6)).toBe(true);
    }
    expect(views[0].pngBase64).not.toBe(views[1].pngBase64);
    expect(views[1].pngBase64).not.toBe(views[2].pngBase64);
    // A sky gradient and a few triangle-edge specks can pass the global deviation check above.
    const { data, info } = await sharp(Buffer.from(views[0].pngBase64, "base64")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let solidRows = 0;
    for (let y = 0; y < info.height; y++) {
      const rowStart = y * info.width * info.channels;
      let run = 0;
      for (let x = 1; x < info.width; x++) {
        const pixel = rowStart + x * info.channels;
        const different = [0, 1, 2].some((channel) => Math.abs(data[pixel + channel] - data[rowStart + channel]) > 12);
        run = different ? run + 1 : 0;
        if (run >= info.width / 8) { solidRows++; break; }
      }
    }
    expect(solidRows).toBeGreaterThan(info.height / 10);
  });

  it("attaches rendered view images to capture_model_viewpoints for Gemini self-inspection", () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: compiled.geometry };
    const result = executeArchitecturalTool("capture_model_viewpoints", { views: ["perspective", "front"] }, ctx) as unknown as {
      ok: boolean;
      data: { capturedViews: { view: string }[] };
      _images?: { name: string; mimeType: string; data: string }[];
    };
    expect(result.ok).toBe(true);
    expect(result.data.capturedViews.map((v) => v.view)).toEqual(["perspective", "front"]);
    expect(result._images).toHaveLength(2);
    expect(result._images?.[0].mimeType).toBe("image/png");
    expect(Buffer.from(result._images![0].data, "base64").subarray(0, 8)).toEqual(Buffer.from("89504e470d0a1a0a", "hex"));
  });

  it("uses the viewer's vertical section and discards the camera side of the cut", () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join());
    const model = compiled.geometry;
    const capture = (position?: number) => renderModelViews(model, ["section"], {
      width: 240, height: 160, section: position === undefined ? undefined : { axis: "z", position, flipped: false },
    })[0].pngBase64;
    expect(capture()).toBe(capture(50));
    expect(capture(0)).toBe(renderModelViews(model, ["front"], { width: 240, height: 160 })[0].pngBase64);
    expect(capture(99)).not.toBe(capture(0));
  });

  it("supports adaptive detail resolution, element-focused camera framing, and section cuts", async () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: compiled.geometry };
    const focusWallId = compiled.geometry.walls[0]?.id;
    const focused = executeArchitecturalTool("capture_model_viewpoints", {
      views: ["front", "section"],
      detailLevel: "detail",
      ...(focusWallId ? { focusElementIds: [focusWallId] } : {}),
      section: { axis: "y", position: 50 },
    }, ctx) as unknown as {
      ok: boolean;
      data: { capturedViews: { view: string; width: number; height: number }[] };
      _images?: { name: string; mimeType: string; data: string }[];
    };
    expect(focused.ok).toBe(true);
    expect(focused.data.capturedViews).toMatchObject([
      { view: "front", width: 640, height: 440 },
      { view: "section", width: 640, height: 440 },
    ]);
    expect(focused._images).toHaveLength(2);
    expect(focused._images![0].data).not.toBe(focused._images![1].data);
  });

  it("renders asynchronously with cooperative event-loop yielding and honours AbortSignal", async () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const views = await renderModelViewsAsync(compiled.geometry, ["perspective", "front"], { width: 320, height: 220 });
    expect(views).toHaveLength(2);
    expect(Buffer.from(views[0].pngBase64, "base64").subarray(0, 8)).toEqual(Buffer.from("89504e470d0a1a0a", "hex"));
    const aborted = new AbortController();
    aborted.abort(new Error("cancelled"));
    await expect(renderModelViewsAsync(compiled.geometry, ["perspective"], { signal: aborted.signal })).rejects.toThrow(/cancelled/);
  });
});
