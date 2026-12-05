import { describe, expect, it } from "vitest";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { applyAlternative, developElevations, sideOf } from "@/lib/vision/develop";

// A front elevation alone: five windows on a 4 m module across a 20 m front; the other sides are not drawn.
const front = (overrides: Partial<ConstructionPlan> = {}) => ConstructionPlan.parse({
  title: "Front only", references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation" }],
  levels: [{ name: "Ground", height: 4, slabThickness: 0.3, perimeter: [
    { at: [-10, -6], thickness: 0.4, openings: [0, 1, 2, 3, 4].map((i) => ({ kind: i === 2 ? "door" : "window", offset: 1.25 + i * 4, width: 1.5, height: i === 2 ? 3 : 2, sill: i === 2 ? 0 : 1, visibleIn: [0] })) },
    { at: [10, -6], thickness: 0.4 }, { at: [10, 6], thickness: 0.4 }, { at: [-10, 6], thickness: 0.4 },
  ] }],
  roof: { kind: "flat", pitchDeg: 0 }, materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
  design: { intent: "A symmetrical civic front developed around the building", confirmed: ["Front elevation"], missing: ["Side and rear elevations"],
    styles: ["neoclassical"], principles: ["symmetry", "rhythm"], roofStrategy: "Flat roof behind a parapet", materialStrategy: "Rendered masonry",
    sides: { left: "continue", right: "secondary", rear: "mirror" } },
  assumptions: [], ...overrides,
});

describe("elevation development", () => {
  it("classifies walls by their outward side in the plan frame (front faces -Y)", () => {
    expect(sideOf([-10, -6], [10, -6], true)).toBe("front");
    expect(sideOf([10, -6], [10, 6], true)).toBe("right");
    expect(sideOf([10, 6], [-10, 6], true)).toBe("rear");
    expect(sideOf([-10, 6], [-10, -6], true)).toBe("left");
    expect(sideOf([10, -6], [-10, -6], false)).toBe("front");
  });

  it("develops each undrawn side by its treatment, never touching the drawn front", () => {
    const { plan, developed } = developElevations(front());
    const [frontWall, right, rear, left] = plan.levels[0].perimeter;
    expect(frontWall.openings).toEqual(front().levels[0].perimeter[0].openings);
    // Continue: the front's module and typical window on a 12 m side, centred, doors become windows.
    expect(left.openings!.map(({ offset, width, kind }) => [offset, width, kind])).toEqual([[1.25, 1.5, "window"], [5.25, 1.5, "window"], [9.25, 1.5, "window"]]);
    // Secondary: double the module and a narrower window.
    expect(right.openings).toHaveLength(1);
    expect(right.openings![0].width).toBeCloseTo(1.125);
    // Mirror: the rear is the same length as the front, so it reflects it, door included.
    expect(rear.openings!.map(({ offset }) => offset)).toEqual([1.25, 5.25, 9.25, 13.25, 17.25]);
    expect(rear.openings![2].kind).toBe("door");
    expect([...developed.entries()]).toEqual([["0-1", "secondary"], ["0-2", "mirror"], ["0-3", "continue"]]);
  });

  it("marks developed openings as proposals with a stated reason, and keeps the drawn ones observed", () => {
    const result = compileConstruction(front(), 1);
    expect(result.issues).toEqual([]);
    const geometry = result.geometry!;
    const byWall = (wall: number) => geometry.openings.filter(({ wallId }) => wallId === `level-1-wall-${wall}`);
    expect(byWall(1).every(({ provenance }) => provenance === "observed")).toBe(true);
    expect(byWall(4).every(({ provenance }) => provenance === "proposed")).toBe(true);
    const note = geometry.uncertainty!.find(({ elementId }) => elementId === byWall(4)[0].id)!;
    expect(note.reason).toMatch(/Developed from the front elevation.*not drawn or measured/);
    expect(geometry.design).toMatchObject({ styles: ["neoclassical"], principles: ["symmetry", "rhythm"] });
  });

  it("leaves a side that a reference shows, a plain side, and a plan without a design brief as drawn", () => {
    const shown = front({ references: [{ source: 0, role: "geometry", side: "front", note: "Front" }, { source: 1, role: "geometry", side: "left", note: "Left" }] });
    expect(developElevations(shown).plan.levels[0].perimeter[3].openings).toBeUndefined();
    const plain = front();
    plain.design!.sides = { left: "plain", right: "plain", rear: "plain" };
    expect(developElevations(plain).developed.size).toBe(0);
    expect(developElevations(front({ design: undefined })).developed.size).toBe(0);
  });

  it("does not mirror a rear of a different length: it continues the rhythm instead", () => {
    const plan = front();
    plan.levels[0].perimeter[2].at = [10, 6];
    plan.levels[0].perimeter.splice(3, 1, { at: [4, 6], thickness: 0.4 }, { at: [4, 10], thickness: 0.4 }, { at: [-10, 10], thickness: 0.4 });
    const rear = developElevations(ConstructionPlan.parse(plan)).plan.levels[0].perimeter[4];
    expect(rear.openings!.every(({ kind }) => kind === "window")).toBe(true);
  });
});

describe("named concepts and alternatives", () => {
  const domed = () => front({
    components: [
      { type: "drum", label: "Drum", at: [0, 0], radius: 4, height: 3, sides: 16, count: 8 },
      { type: "dome", label: "Dome", on: "Drum", at: [0, 0], radius: 4, rise: 5, shape: "hemispherical" },
      { type: "spire", label: "Finial", on: "Dome", at: [0, 0], radius: 0.3, height: 2, shape: "finial" },
    ],
    concepts: [{ concept: "chhatri", label: "Corner chhatri", at: [8, -4], size: 3, radial: 4, about: [0, 0] }],
    alternatives: [
      { name: "Onion dome", rationale: "A more Mughal silhouette", changes: [{ label: "Dome", shape: "onion", scale: 1.3 }] },
      { name: "No dome", rationale: "A flat civic roofline", roof: "flat", changes: [{ label: "Drum", omit: true }] },
    ],
  });

  it("expands library concepts into seated components in the compiled model", () => {
    const result = compileConstruction(domed(), 1);
    expect(result.issues).toEqual([]);
    const labels = result.geometry!.forms!.map(({ label }) => label);
    for (const label of ["Corner chhatri base", "Corner chhatri columns", "Corner chhatri dome"]) expect(labels).toContain(label);
    expect(labels.filter((label) => label?.startsWith("Corner chhatri"))).toHaveLength(12);
  });

  it("compiles each alternative from the same plan, carrying what stands on an omitted element away with it", () => {
    const onion = applyAlternative(domed(), 0);
    expect(onion.components!.find(({ label }) => label === "Dome")).toMatchObject({ shape: "onion", radius: 5.2, rise: 6.5 });
    expect(onion.alternatives).toBeUndefined();
    const bare = applyAlternative(domed(), 1);
    expect(bare.components).toEqual([]);
    expect(bare.concepts).toHaveLength(1);
    for (const option of [onion, bare]) expect(compileConstruction(option, 1).issues).toEqual([]);
  });

  it("reports a concept Studio cannot place instead of dropping it silently", () => {
    const plan = domed();
    (plan.concepts![0] as { concept: string }).concept = "rhythm";
    expect(compileConstruction(plan, 1).issues.join(" ")).toMatch(/rhythm is not a concept Studio can place/);
  });
});

it("mirrored copies face the mirrored way: across x a right-facing buttress faces left, across y a front portal faces the rear", () => {
  const result = compileConstruction(front({ design: undefined, components: [
    { type: "buttress", label: "Buttress", level: 0, at: [10.2, 0], rotation: 90, mirror: "x", about: [0, 0], height: 4, width: 0.8, depth: 1.2, count: 2 },
    { type: "gateway", label: "Portal", level: 0, at: [0, -6.3], mirror: "y", about: [0, 0], width: 5, height: 5, depth: 0.6, span: 2.4, springing: 2.6, arch: "pointed", blind: true },
  ] }), 1);
  const placed = Object.fromEntries(result.geometry!.forms!.map((form) => [form.label, form.kind === "component" ? [form.center, form.rotation] : null]));
  expect(placed["Buttress 2"]).toEqual([[-10.2, 0], 270]);
  expect(placed["Portal 2"]).toEqual([[0, 6.3], 180]);
});

it("stacks the drawn front onto undrawn upper storeys, but leaves a drawn blank front alone", () => {
  const plan = front();
  const upper = { name: "Upper", height: 3.5, slabThickness: 0.3, perimeter: plan.levels[0].perimeter.map(({ at }) => ({ at, thickness: 0.3 })) };
  plan.levels.push(structuredClone(upper), { ...structuredClone(upper), name: "Attic", visibleIn: [0] });
  const { plan: developed } = developElevations(ConstructionPlan.parse(plan));
  expect(developed.levels[1].perimeter[0].openings!.map(({ kind, offset }) => [kind, offset])).toEqual([0, 1, 2, 3, 4].map((i) => ["window", 1.25 + i * 4]));
  expect(developed.levels[2].perimeter[0].openings).toBeUndefined();
  expect(developed.levels[2].perimeter[3].openings).toHaveLength(3);
});
