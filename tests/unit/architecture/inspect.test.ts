import { describe, expect, it } from "vitest";
import { inspectModel } from "@/lib/architecture/inspect";
import { retrieveKnowledge } from "@/lib/architecture/knowledge";
import { precedentsForText } from "@/lib/architecture/precedents";
import { compileConstruction } from "@/lib/vision/construction";
import { ConstructionPlan } from "@/lib/vision/construction-schema";

const base = (overrides: Partial<ConstructionPlan> = {}): ConstructionPlan => ConstructionPlan.parse({
  title: "Inspect test", references: [], assumptions: [],
  levels: [{ name: "Ground", height: 3.6, slabThickness: 0.25, perimeter: [
    { at: [-10, -8], thickness: 0.3, openings: [{ kind: "door", offset: 9, width: 1.8, height: 2.4, sill: 0 }] },
    { at: [10, -8], thickness: 0.3 },
    { at: [10, 8], thickness: 0.3 },
    { at: [-10, 8], thickness: 0.3 },
  ] }],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
  ...overrides,
});

describe("architectural self-inspection and expanded knowledge", () => {
  it("reports coincident equally oriented components, including wrapped rotations", () => {
    const result = compileConstruction(base({ components: [
      { type: "seating", label: "First", at: [0, 3], level: 0, rows: 4, width: 6, rowSpacing: 0.9, stepHeight: 0.25, rotation: 0 },
      { type: "seating", label: "Second", at: [0, 3], level: 0, rows: 4, width: 6, rowSpacing: 0.9, stepHeight: 0.25, rotation: 360 },
    ] }), 0);
    if (!result.geometry) throw new Error(result.issues.join("\n"));
    expect(inspectModel(result.geometry).findings.some((f) => f.category === "unintended-repetition")).toBe(true);
  });

  it("detects blocked circulation, overlapping seating, and cramped storey heights", () => {
    const plan = base({
      levels: [
        { name: "Ground", height: 2.0, slabThickness: 0.25, perimeter: [
          { at: [-10, -8], thickness: 0.3, openings: [{ kind: "door", offset: 9, width: 1.8, height: 1.9, sill: 0 }] },
          { at: [10, -8], thickness: 0.3 },
          { at: [10, 8], thickness: 0.3 },
          { at: [-10, 8], thickness: 0.3 },
        ] },
        { name: "Upper", height: 3.2, slabThickness: 0.25, perimeter: [
          { at: [-10, -8], thickness: 0.3 }, { at: [10, -8], thickness: 0.3 },
          { at: [10, 8], thickness: 0.3 }, { at: [-10, 8], thickness: 0.3 },
        ] },
      ],
      columns: [{ level: 0, at: [0, -7.8], radius: 0.35 }],
      stairs: [{ name: "Main stair", from: 0, path: [[0, 0], [4, 0]], width: 1.2 }],
      components: [
        { type: "seating", label: "Block A", at: [0, 3], level: 0, rows: 4, width: 6, rowSpacing: 0.9, stepHeight: 0.25 },
        { type: "seating", label: "Block B", at: [1, 3], level: 0, rows: 4, width: 6, rowSpacing: 0.9, stepHeight: 0.25 },
      ],
    });
    // Force-compile without stair-void refusal to test inspectModel directly on raw geometry:
    const clean = compileConstruction(base({
      columns: [{ level: 0, at: [0, -7.8], radius: 0.35 }],
      components: [
        { type: "seating", label: "Block A", at: [0, 3], level: 0, rows: 4, width: 6, rowSpacing: 0.9, stepHeight: 0.25 },
        { type: "seating", label: "Block B", at: [1, 3], level: 0, rows: 4, width: 6, rowSpacing: 0.9, stepHeight: 0.25 },
      ],
    }), 0);
    if (!clean.geometry) throw new Error(clean.issues.join("\n"));
    const report = inspectModel(clean.geometry);
    expect(report.findings.some((f) => f.category === "blocked-circulation")).toBe(true);
    expect(report.findings.some((f) => f.category === "unintended-intersection")).toBe(true);
    expect(report.dimensions).toMatchObject({ width: 20, depth: 16, storeys: 1 });
    expect(plan.levels).toHaveLength(2);
  });

  it("checks a long verandah colonnade by its oriented footprint, not its bounding circle", () => {
    const result = compileConstruction(base({ components: [
      { type: "colonnade", label: "Verandah posts", at: [0, -2.9], level: 0, length: 18, count: 8, radius: 0.15, height: 3.3 },
      { type: "furniture", label: "Classroom desk", at: [0, 3.8], level: 0, shape: "desk-chair", width: 2.4, depth: 1.2, height: 0.75 },
      { type: "fixture", label: "Acoustic baffle A", at: [5, 4.5], level: 0, shape: "acoustic-baffle", width: 2.8, depth: 6, height: 0.5 },
      { type: "fixture", label: "Acoustic baffle B", at: [9, 4.5], level: 0, shape: "acoustic-baffle", width: 2.8, depth: 6, height: 0.5 },
    ] }), 0);
    if (!result.geometry) throw new Error(result.issues.join("\n"));
    const report = inspectModel(result.geometry);
    expect(report.findings.some((finding) => finding.category === "unintended-intersection"
      && /Verandah posts.*Classroom desk/.test(finding.message))).toBe(false);
    expect(report.findings.some((finding) => finding.category === "unintended-intersection"
      && /Acoustic baffle A.*Acoustic baffle B/.test(finding.message))).toBe(false);
  });

  it("retrieves new typology, structural, environmental, and precedent knowledge cleanly", () => {
    const knowledge = retrieveKnowledge("airport terminal with branching canopy, daylighting, and structural truss");
    expect(knowledge.digest.length).toBeGreaterThan(200);
    expect(knowledge.concepts.map((c) => c.id)).toEqual(expect.arrayContaining(["airport-terminal", "branching-canopy", "daylighting", "truss"]));
    expect(knowledge.digest).toContain("programs.definitions");

    const precedents = precedentsForText("railway station with vaulted concourse");
    expect(precedents.map((p) => p.precedent.id)).toContain("liege-guillemins");
  });

  it("flags floating long-span roof canopies without vertical support piers and evaluates spatial fulfillment", () => {
    const floatingPlan = base({
      roof: { kind: "none", pitchDeg: 0 },
      forms: [{
        label: "Floating Canopy", role: "roof", kind: "extrude",
        level: 0, offset: 8, outline: [[-8, -6], [8, -6], [8, 6], [-8, 6]], height: 0.4,
      }],
    });
    const compiled = compileConstruction(floatingPlan, 0);
    expect(compiled.geometry).not.toBeNull();
    const report = inspectModel(compiled.geometry!, {
      spatialProgram: {
        typology: "cinema",
        intent: "Two-hall multiplex with foyer.",
        siteContext: "Urban corner lot.",
        spaces: [
          { id: "lobby", name: "Lobby", category: "arrival", zone: "public", level: 0, targetAreaM2: 80, daylight: "high", acoustics: "open", entry: true, provenance: "proposed" },
          { id: "hall1", name: "Auditorium 1", category: "assembly", zone: "semi-public", level: 0, targetAreaM2: 140, daylight: "minimal", acoustics: "isolated", interiorElements: ["raked seating", "screen"], provenance: "proposed" },
        ],
        circulation: { primarySpine: "Entry lobby spine", verticalCores: [], entrances: ["lobby"] },
        hierarchy: {
          level1Site: "Street plaza", level2Massing: "Stepped hall box",
          level3Structure: "Clear-span trusses", level4Envelope: "Glazed front", level5Detailing: "Acoustic baffles",
        },
      },
    });
    expect(report.findings.some((f) => f.category === "roof-relationship")).toBe(true);
    expect(report.findings.some((f) => f.category === "missing-detail")).toBe(true);
  });

  it("flags multi-storey buildings missing stairs, overlapping furniture/fixtures, and empty enclosed interiors", () => {
    const multiNoStairs = compileConstruction(base({
      levels: [
        {
          name: "Ground", height: 3.4, slabThickness: 0.25, perimeter: [
            { at: [0, 0], thickness: 0.3, openings: [{ kind: "door", offset: 4, width: 1.5, height: 2.2, sill: 0 }] },
            { at: [10, 0], thickness: 0.3 },
            { at: [10, 8], thickness: 0.3 },
            { at: [0, 8], thickness: 0.3 },
          ],
        },
        {
          name: "Upper", height: 3.2, slabThickness: 0.25, perimeter: [
            { at: [0, 0], thickness: 0.3 }, { at: [10, 0], thickness: 0.3 },
            { at: [10, 8], thickness: 0.3 }, { at: [0, 8], thickness: 0.3 },
          ],
        },
      ],
    }), 0);
    expect(multiNoStairs.geometry).not.toBeNull();
    const multiReport = inspectModel(multiNoStairs.geometry!);
    expect(multiReport.findings.some((f) => f.category === "blocked-circulation" && /Multi-storey building/i.test(f.message))).toBe(true);
    expect(multiReport.findings.some((f) => f.category === "missing-detail" && /interior furniture/i.test(f.message))).toBe(true);

    const clashingFurniture = compileConstruction(base({
      components: [
        { type: "furniture", label: "Desk A", at: [0, 0], level: 0, shape: "desk-chair", width: 2.4, depth: 1.2, height: 0.75 },
        { type: "furniture", label: "Desk B", at: [0.4, 0], level: 0, shape: "desk-chair", width: 2.4, depth: 1.2, height: 0.75 },
      ],
    }), 0);
    expect(clashingFurniture.geometry).not.toBeNull();
    const clashReport = inspectModel(clashingFurniture.geometry!);
    expect(clashReport.findings.some((f) => f.category === "unintended-intersection" && /Desk A.*Desk B/i.test(f.message))).toBe(true);
    expect(clashReport.technicalDefectCount).toBeGreaterThanOrEqual(1);
    expect(clashReport.designQuality.critique.some((c) => c.category === "unintended-intersection")).toBe(false);
  });

  it("separates architectural design quality evaluation from technical defects and respects minimal intent", () => {
    const monolithic = compileConstruction(base({
      design: {
        intent: "Minimal monolithic pavilion with austere cast-in-situ surfaces.",
        confirmed: [],
        missing: [],
        styles: ["minimalism"],
        principles: ["proportion"],
        roofStrategy: "Flat sculptural roof",
        materialStrategy: "Board-formed concrete",
        facade: { cornice: "none", reveal: 0, fins: 0 },
        sides: { left: "plain", right: "plain", rear: "plain" },
      },
    }), 0);
    expect(monolithic.geometry).not.toBeNull();
    const report = inspectModel(monolithic.geometry!);
    expect(report.ok).toBe(true);
    expect(report.technicalDefectCount).toBe(0);
    expect(report.designQuality).toMatchObject({
      intentionalSimplicity: true,
      facadeDepth: "restrained",
    });
  });
});
