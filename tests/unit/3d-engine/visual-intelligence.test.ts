import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { evaluateRenderedPng } from "@/lib/3d-engine/visual-evaluator";

describe("Phase 2 — Rendered-Image Visual Intelligence", () => {
  it("evaluates actual rendered Luna 6 villa PNGs with real pixel metrics", async () => {
    for (const view of ["perspective", "aerial", "human-eye"] as const) {
      const png = readFileSync(join(process.cwd(), "test-results", "luna6-villa", `villa-${view}.png`));
      const report = await evaluateRenderedPng(png);
      expect(report.inspectedPixels).toBe(true);
      expect(report.metrics.width).toBe(320);
      expect(report.metrics.height).toBe(240);
      expect(report.metrics.nonBackgroundRatio).toBeGreaterThan(0.05);
      expect(report.accepted).toBe(true);
    }
  });

  it("detects blank/uniform PNGs as vis-empty-render with error severity", async () => {
    const blankPng = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 240, g: 240, b: 240, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const report = await evaluateRenderedPng(blankPng);
    expect(report.accepted).toBe(false);
    expect(report.findings.some((f) => f.id === "vis-empty-render" && f.severity === "error")).toBe(true);
  });
});
