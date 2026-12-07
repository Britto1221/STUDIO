import { describe, expect, it } from "vitest";
import { compileConstruction } from "@/lib/vision/construction";
import { validateGeometry } from "@/lib/geometry/validate";
import { inspectModel } from "@/lib/architecture/inspect";
import { EXTERIOR_ACCEPTANCE_STUDIES, exteriorAcceptancePlan } from "../../fixtures/architecture/exterior-acceptance";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import { completionBenchmarks } from "../../fixtures/architecture/completion";
import { stressBenchmarks } from "../../fixtures/architecture/stress";
import { furnishedLibrary, furnishedResidence } from "../../fixtures/architecture/furnished";

const sourcePlans = [
  ...benchmarks.map((item) => ({ ...item, sources: item.sources })),
  ...completionBenchmarks,
  ...stressBenchmarks.map(({ id, label, plan }) => ({ id, name: label, sources: 0, plan })),
  furnishedLibrary,
  furnishedResidence,
];

describe("required offline exterior acceptance set", () => {
  it("covers the 12 requested typologies without scene-specific production generators", () => {
    expect(EXTERIOR_ACCEPTANCE_STUDIES).toHaveLength(12);
    expect(new Set(EXTERIOR_ACCEPTANCE_STUDIES.map(({ id }) => id)).size).toBe(12);

    for (const study of EXTERIOR_ACCEPTANCE_STUDIES) {
      const source = sourcePlans.find(({ id }) => id === study.sourceId);
      expect(source, `${study.id} source fixture ${study.sourceId}`).toBeDefined();
      const plan = exteriorAcceptancePlan(study.id, source!.plan);
      const compiled = compileConstruction(plan, source!.sources);
      expect(compiled.geometry, `${study.id}: ${compiled.issues.join("; ")}`).not.toBeNull();
      expect(compiled.geometry!.units).toBe("m");
      expect(compiled.geometry!.walls.length).toBeGreaterThan(0);
      const validation = validateGeometry(compiled.geometry!);
      expect(validation.errors, `${study.id}: ${validation.errors.join("; ")}`).toEqual([]);
    }
  });

  it("models the museum programme and real diagrid members in the canonical building", () => {
    const museumSource = sourcePlans.find(({ id }) => id === "N-brutalist")!;
    const museumResult = compileConstruction(exteriorAcceptancePlan("museum-brutalist", museumSource.plan), museumSource.sources);
    expect(museumResult.geometry, museumResult.issues.join("; ")).not.toBeNull();
    const museum = museumResult.geometry!;
    expect(museum.openings.some(({ kind, width }) => kind === "door" && width === 4)).toBe(true);
    expect(museum.rooms?.map(({ label }) => label)).toEqual(expect.arrayContaining(["Entrance vestibule", "Sculpture room", "Upper collection hall"]));
    expect(museum.forms?.filter(({ label }) => label.includes("display plinth")).length).toBe(5);
    expect(museum.stairs?.some(({ label }) => label === "Museum public stair")).toBe(true);

    const towerSource = sourcePlans.find(({ id }) => id === "R-contemporary-tower")!;
    const towerResult = compileConstruction(exteriorAcceptancePlan("skyscraper-diagrid", towerSource.plan), towerSource.sources);
    expect(towerResult.geometry, towerResult.issues.join("; ")).not.toBeNull();
    const tower = towerResult.geometry!;
    const braces = tower.forms?.filter((form) => form.kind === "component" && form.component.type === "truss" && form.component.shape === "diagrid") ?? [];
    expect(braces.length).toBeGreaterThanOrEqual(16);
    const diagrid = tower.assemblies?.find(({ label }) => label === "Tower perimeter diagrid");
    expect(diagrid).toBeDefined();
    expect(braces.every(({ assemblyId }) => assemblyId === diagrid!.id)).toBe(true);
    expect(tower.openings.some(({ kind, width }) => kind === "door" && width === 4.2)).toBe(true);
    expect(tower.stairs).toHaveLength(7);
    expect(tower.forms?.some(({ role, label }) => role === "core" && label === "Lift and services core")).toBe(true);
    expect(tower.rooms?.filter(({ label }) => label.startsWith("Open-plan office"))).toHaveLength(5);
    expect(tower.forms?.filter((form) => form.kind === "component" && form.component.type === "furniture").length).toBeGreaterThan(0);
  });

  it("cuts a usable open-to-sky court and leaves the roof ring around it", () => {
    const source = sourcePlans.find(({ id }) => id === "A-residence-furnished")!;
    const result = compileConstruction(exteriorAcceptancePlan("residence-courtyard", source.plan), source.sources);
    expect(result.geometry, result.issues.join("; ")).not.toBeNull();
    const model = result.geometry!;
    expect(model.slabs?.filter(({ holes }) => holes?.length).length).toBeGreaterThanOrEqual(2);
    expect(model.forms?.some(({ label }) => label === "Courtyard olive")).toBe(true);
    expect(model.forms?.filter(({ label, role }) => label.startsWith("Courtyard roof wing") && role === "roof")).toHaveLength(4);
  });

  it("connects public levels and equips hospital wards with functional room contents", () => {
    const source = sourcePlans.find(({ id }) => id === "multistorey-hospital")!;
    const result = compileConstruction(exteriorAcceptancePlan("hospital-contemporary", source.plan), source.sources);
    expect(result.geometry, result.issues.join("; ")).not.toBeNull();
    const hospital = result.geometry!;
    expect(hospital.rooms?.map(({ label }) => label)).toEqual(expect.arrayContaining([
      "Imaging and diagnostics", "Three-bed inpatient ward",
    ]));
    expect(hospital.forms?.filter((form) => form.kind === "component" && form.component.type === "furniture").length).toBeGreaterThanOrEqual(5);
    expect(inspectModel(hospital).findings.filter(({ severity }) => severity === "issue")).toEqual([]);
  });

  it("recognizes the prayer carpet rows as functional floor fixtures in the mosque", () => {
    const source = sourcePlans.find(({ id }) => id === "F-courtyard")!;
    const result = compileConstruction(exteriorAcceptancePlan("mosque-contemporary", source.plan), source.sources);
    expect(result.geometry, result.issues.join("; ")).not.toBeNull();
    const mosque = result.geometry!;
    expect(mosque.forms?.some(({ label, role }) => label.startsWith("Prayer carpet row") && role === "fixture")).toBe(true);
    expect(inspectModel(mosque).findings.filter(({ category, message }) =>
      category === "missing-detail" && message.includes("no interior furniture"))).toEqual([]);
  });

  it("places airport service equipment and passenger seating on the terminal floor", () => {
    const source = sourcePlans.find(({ id }) => id === "airport-terminal")!;
    const result = compileConstruction(exteriorAcceptancePlan("terminal-airport", source.plan), source.sources);
    expect(result.geometry, result.issues.join("; ")).not.toBeNull();
    const terminal = result.geometry!;
    const equipment = terminal.forms?.filter(({ role, label }) => role === "fixture" &&
      /Baggage Carousel East|Check-in Counter/.test(label)) ?? [];
    const seating = terminal.forms?.filter((form) => form.kind === "component" && form.component.type === "seating") ?? [];
    expect(equipment.map(({ base }) => base)).toEqual([0, 0]);
    expect(seating).toHaveLength(2);
    expect(seating.every(({ base }) => base === 0)).toBe(true);
    expect(inspectModel(terminal).findings.filter(({ severity }) => severity === "issue")).toEqual([]);
  });

  it("provides inspectable vertical circulation in the stadium and mixed-use podium", () => {
    for (const [id, sourceId] of [["stadium-football", "football-stadium"], ["development-mixed-use", "mixed-use-complex"]] as const) {
      const source = sourcePlans.find(({ id: candidate }) => candidate === sourceId)!;
      const result = compileConstruction(exteriorAcceptancePlan(id, source.plan), source.sources);
      expect(result.geometry, `${id}: ${result.issues.join("; ")}`).not.toBeNull();
      const model = result.geometry!;
      expect(model.stairs?.length, `${id} has no connecting stairs`).toBeGreaterThan(0);
      expect(inspectModel(model).findings.filter(({ severity }) => severity === "issue"), id).toEqual([]);
    }
  });
});
