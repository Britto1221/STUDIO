import { expect, it } from "vitest";
import { makeImg, type Img, type Pt } from "@/lib/image-processing/ops";
import { inferPlanRegions, PLAN_STYLES, stylePlanPixels, type PlanStyle } from "@/lib/image-processing/plan-style";
import type { Annotation } from "@/lib/vision/schemas";

function offset(image: Img, x: number, y: number) {
  return (y * image.width + x) * 4;
}

function ink(image: Img, x: number, y: number, value = 0) {
  const i = offset(image, x, y);
  image.data.fill(value, i, i + 3);
}

function outline(image: Img, x: number, y: number, ex: number, ey: number, door = false) {
  for (let col = x; col <= ex; col++) {
    ink(image, col, y);
    if (!door || col < x + 15 || col > x + 24) ink(image, col, ey);
  }
  for (let row = y; row <= ey; row++) {
    ink(image, x, row);
    ink(image, ex, row);
  }
}

function rectangle(id: string, intent: Annotation["intent"], from: Pt, to: Pt, elementId: string | null = null): Annotation {
  return { id, intent, shape: "rect", points: [from, to], elementId, dimension: null, hidden: false, label: "", note: "" };
}

it("styles closed paper and retains every non-paper pixel, open circulation and the outside of a framed plan", () => {
  const plan = makeImg(160, 120);
  outline(plan, 2, 2, 157, 117);
  outline(plan, 10, 10, 75, 94);
  outline(plan, 85, 10, 145, 94, true);
  // Small furniture detail and faint source linework.
  outline(plan, 18, 17, 22, 23);
  outline(plan, 30, 17, 50, 35);
  ink(plan, 41, 44, 244);
  const before = plan.data.slice();
  const automaticRegions = inferPlanRegions(plan, plan);
  const outputs = (Object.keys(PLAN_STYLES) as PlanStyle[]).map((style) => stylePlanPixels(plan, style, { automaticRegions })!);
  for (const image of outputs) {
    expect([image.width, image.height]).toEqual([160, 120]);
    expect(image.data[offset(image, 47, 48)]).toBeLessThan(250);
    for (const [x, y] of [[20, 20], [40, 25], [105, 74], [104, 93], [80, 52], [0, 0]]) {
      expect(image.data[offset(image, x, y)]).toBe(255);
    }
    let mismatchedInk = 0;
    for (let i = 0; i < before.length; i += 4) {
      if (before[i] < 252 && image.data[i] !== before[i]) mismatchedInk++;
    }
    expect(mismatchedInk).toBe(0);
  }
  expect(new Set(outputs.map(({ data }) => data.slice(offset(plan, 47, 48), offset(plan, 47, 48) + 3).join())).size).toBe(8);
  expect(plan.data).toEqual(before);
});

it("backs away from open paper and accepts user-drawn masks with preserve priority", () => {
  const plan = makeImg(100, 100);
  outline(plan, 12, 12, 67, 65, true);
  expect(inferPlanRegions(plan, plan)).toBeUndefined();
  const suggestion = rectangle("proposed", "modify", [0.15, 0.15], [0.62, 0.62], "room-1");
  expect(stylePlanPixels(plan, "competition", { annotations: [suggestion] })).toBeUndefined();

  const editable = rectangle("user", "modify", [0.1, 0.1], [0.4, 0.4]);
  const protectedArea = rectangle("user-protect", "preserve", [0.25, 0.25], [0.35, 0.35]);
  const annotations = [suggestion, editable, protectedArea];
  const render = (materialHint = "") => stylePlanPixels(plan, "material_textured", { annotations, materialHint })!;
  const styled = render("oak");
  expect(styled.data[offset(plan, 20, 20)]).toBeLessThan(250);
  expect(styled.data[offset(plan, 12, 20)]).toBe(0);
  expect(styled.data[offset(plan, 30, 30)]).toBe(255);
  expect(styled.data[offset(plan, 55, 55)]).toBe(255);
  expect(styled.data).toEqual(render("oak").data);
  expect(styled.data).not.toEqual(render().data);
  expect(render("oak and slate").data).toEqual(render().data);
});
