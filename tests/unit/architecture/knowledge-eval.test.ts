import { describe, expect, it } from "vitest";
import {
  BUILDABLE_IDS, CONCEPTS, concept, conceptsForForm, expandConcept, findConcepts, retrieveKnowledge,
} from "@/lib/architecture/knowledge";
import { describePrecedents, precedentSuggestions, precedentsForText } from "@/lib/architecture/precedents";
import { REFERENCE_BLUEPRINTS, retrieveReferenceIntelligence, SEMANTIC_BIM_RULES } from "@/lib/architecture/reference-index";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { developElevations } from "@/lib/vision/develop";

describe("independent architectural knowledge evaluation", () => {
  it("turns a retrieved diagrid into canonical member geometry", async () => {
    const { retrieveContextualKnowledge } = await import("@/lib/architecture/knowledge");
    const { compileConstruction } = await import("@/lib/vision/construction");
    const { buildReferenceScene } = await import("@/lib/geometry/reference-scene");
    const { benchmarks } = await import("../../fixtures/architecture/benchmarks");
    const retrieved = retrieveContextualKnowledge({ query: "diagrad" });
    expect(retrieved.builders.map(({ id }) => id)).toContain("diagrid");
    const fixture = benchmarks[0];
    const { geometry, issues } = compileConstruction({ ...fixture.plan, concepts: [
      ...(fixture.plan.concepts ?? []), { concept: "diagrid", label: "External bracing panel", at: [6, -0.7], level: 0, size: 9 },
    ] }, fixture.sources);
    expect(geometry, issues.join("\n")).not.toBeNull();
    const panel = geometry!.forms!.find(({ label }) => label === "External bracing panel")!;
    expect(panel).toMatchObject({ kind: "component", component: { type: "truss", shape: "diagrid", bays: 3, length: 9 } });
    const scene = buildReferenceScene(geometry!, { textures: false, detail: 3 });
    const group = scene.object.children.find((part) => part.userData.id === panel.id);
    expect(group?.children.length).toBeGreaterThan(0);
  });

  it("retrieves grounded design choices for a named architectural reference", async () => {
    const { retrieveContextualKnowledge } = await import("@/lib/architecture/knowledge");
    const result = retrieveContextualKnowledge({ query: "B. V. Doshi", limit: 4 });
    expect(result.concepts.map(({ id }) => id)).toEqual(expect.arrayContaining(["balkrishna-doshi", "courtyard"]));
    expect(result.concepts.find(({ id }) => id === "balkrishna-doshi")?.sources?.[0]).toContain("pritzkerprize.com");
  });

  it("resolves architect guidance to a buildable vault and an honest native threshold route", async () => {
    const vault = expandConcept({ concept: "vault", label: "Generic vaulted bay", at: [0, 0], size: 8 });
    expect(vault.ok).toBe(true);
    if (!vault.ok) return;

    const plan = ConstructionPlan.parse({
      title: "Vault construction study", references: [],
      levels: [{ name: "Ground", height: 6, slabThickness: 0.25, perimeter: [
        { at: [-6, -6], thickness: 0.3 }, { at: [6, -6], thickness: 0.3 },
        { at: [6, 6], thickness: 0.3 }, { at: [-6, 6], thickness: 0.3 },
      ] }],
      roof: { kind: "none", pitchDeg: 0 },
      materials: { floor: "#d8d2c6", walls: "#e6e1d6", ceiling: "#f4f1ea", roof: "#555b61" },
      components: vault.components, assumptions: [],
    });
    const compiled = compileConstruction(plan, 0);
    expect(compiled.geometry, compiled.issues.join("\n")).not.toBeNull();
    const vaultedBay = compiled.geometry!.forms!.find(({ label }) => label === "Generic vaulted bay");
    expect(vaultedBay).toMatchObject({ kind: "component", component: { type: "vault", shape: "barrel", length: 8 } });
    const { buildReferenceScene } = await import("@/lib/geometry/reference-scene");
    const scene = buildReferenceScene(compiled.geometry!, { textures: false, detail: 3 });
    const group = scene.object.children.find((part) => part.userData.id === vaultedBay?.id);
    expect(group?.children.length).toBeGreaterThan(0);

    const threshold = concept("threshold");
    expect(threshold?.geometry).toMatchObject({ kind: "native", element: "opening" });
    expect(BUILDABLE_IDS).not.toContain("threshold");
  });

  it.each([
    ["overhang", ["canopy"]],
    ["jaali", ["screen"]],
    ["flying-buttress", ["buttress"]],
    ["ribbed-vault", ["vault"]],
    ["pishtaq", ["gateway"]],
    ["chhatri", ["plinth", "colonnade", "dome"]],
    ["verandah", ["plinth", "colonnade", "canopy"]],
    ["ottoman-dome-assembly", ["drum", "dome"]],
    ["layered-timber-facade", ["screen", "louver"]],
    ["colonnade", ["colonnade"]],
    ["space-frame", ["truss"]],
    ["exoskeleton", ["truss"]],
  ] as const)("compiles and meshes the reusable %s assembly", async (id, expectedTypes) => {
    const plan = ConstructionPlan.parse({
      title: `Vocabulary assembly ${id}`, references: [],
      levels: [{ name: "Ground", height: 8, slabThickness: 0.25, perimeter: [
        { at: [-8, -6], thickness: 0.3 }, { at: [8, -6], thickness: 0.3 },
        { at: [8, 6], thickness: 0.3 }, { at: [-8, 6], thickness: 0.3 },
      ] }],
      roof: { kind: "none", pitchDeg: 0 },
      materials: { floor: "#d8d2c6", walls: "#e6e1d6", ceiling: "#f4f1ea", roof: "#555b61" },
      concepts: [{ concept: id, label: `Assembly ${id}`, at: [0, 0], ...(id === "space-frame" ? { offset: 8 } : {}) }],
      assumptions: [],
    });
    const compiled = compileConstruction(plan, 0);
    expect(compiled.geometry, compiled.issues.join("\n")).not.toBeNull();
    const forms = compiled.geometry!.forms!.filter((item) => item.label.startsWith(`Assembly ${id}`));
    expect(forms.map((item) => item.kind === "component" ? item.component.type : item.kind)).toEqual(expect.arrayContaining([...expectedTypes]));

    const { buildReferenceScene } = await import("@/lib/geometry/reference-scene");
    const scene = buildReferenceScene(compiled.geometry!, { textures: false, detail: 3 });
    for (const item of forms) {
      const group = scene.object.children.find((part) => part.userData.id === item.id);
      expect(group?.children.length, `${id}: ${item.label} should produce mesh geometry`).toBeGreaterThan(0);
    }
  });

  it("1. Vocabulary & typology breadth: covers historical styles, spatial principles, and modern building systems", () => {
    const required = [
      "chhatri", "jaali", "iwan", "flying-buttress", "fan-vault", "threshold", "vault", "pilotis", "verandah",
      "ottoman-dome-assembly", "layered-timber-facade", "green-roof", "ribbon-window", "clerestory",
      "airport-terminal", "railway-station", "hospital", "shopping-mall", "exhibition-pavilion",
      "observation-tower", "mixed-use-complex", "underground-space",
      "truss", "skybridge", "branching-canopy", "cable-net", "vertical-core", "mezzanine",
      "daylighting", "cross-ventilation", "stack-ventilation", "solar-orientation",
      "functional-zoning", "universal-access", "acoustic-baffle", "ceiling-baffle-grid", "landscaped-plaza",
    ];
    for (const id of required) {
      const c = concept(id);
      expect(c, `Expected concept ${id}`).toBeDefined();
      expect(c!.definition.length).toBeGreaterThan(20);
    }
    expect(CONCEPTS.length).toBeGreaterThanOrEqual(115);
  });

  it("2. Element identification: maps parametric forms back to architectural concepts", () => {
    const inferredTruss = conceptsForForm({
      id: "roof-truss-1", label: "Steel roof truss", role: "truss", kind: "sweep", base: 6,
      spine: { curve: "polyline", points: [[0, 0], [18, 0]] }, width: 0.4, height: 1.2, provenance: "proposed",
    });
    expect(inferredTruss.length).toBeGreaterThan(0);

    const inferredDome = conceptsForForm({
      id: "dome-1", label: "Onion dome", role: "dome", kind: "component", base: 10, center: [0, 0], rotation: 0,
      component: { type: "dome", profile: "onion", radius: 4, rise: 5 }, provenance: "observed",
    });
    expect(inferredDome.some((c) => c.id === "onion-dome" || c.id === "dome")).toBe(true);
  });

  it("3. Functional reasoning, spatial organisation & component relationships", () => {
    const airportKnowledge = retrieveKnowledge("airport terminal concourse branching canopy daylighting", { maxChars: 2400 });
    expect(airportKnowledge.concepts.some((c) => c.id === "airport-terminal")).toBe(true);
    expect(airportKnowledge.concepts.some((c) => c.id === "branching-canopy" || c.id === "daylighting")).toBe(true);

    const hospital = concept("hospital");
    expect(hospital?.relations?.contains).toContain("courtyard");
    expect(hospital?.relations?.contains).toContain("vertical-core");

    const mezzanine = concept("mezzanine");
    expect(mezzanine?.geometry?.kind).toBe("form");
    const truss = concept("truss");
    expect(truss?.geometry?.kind).toBe("component");
  });

  it("4. Material & construction strategy guidance influences digest output cleanly", () => {
    const query = findConcepts("parametric diagrid tower with vertical core and curtain wall");
    const ids = query.map((q) => q.concept.id);
    expect(ids).toEqual(expect.arrayContaining(["parametricism", "diagrid", "vertical-core", "curtain-wall"]));
    const diagrid = concept("diagrid");
    expect(diagrid?.styles).toContain("high-tech");
    expect(diagrid?.geometry).toMatchObject({ kind: "component", type: "truss", preset: { shape: "diagrid" } });
    expect(diagrid?.placement).toContain("3D sweep");
    expect(concept("high-tech")?.profile?.materials).toContain("metal");
  });

  it("5. Executable translation: knowledge concepts expand and compile into valid 3D geometry", () => {
    const expanded = expandConcept({ concept: "chhatri", label: "Roof Chhatri", at: [0, 0], size: 3 });
    expect(expanded.ok).toBe(true);
    if (!expanded.ok) return;
    const plan = ConstructionPlan.parse({
      title: "Knowledge Executable Pavilion",
      references: [],
      levels: [{
        name: "Base", height: 4, slabThickness: 0.25,
        perimeter: [[-6, -6], [6, -6], [6, 6], [-6, 6]].map((at) => ({ at: at as [number, number], thickness: 0.3 })),
      }],
      roof: { kind: "flat", pitchDeg: 0 },
      materials: { floor: "#d8d2c6", walls: "#e6e1d6", ceiling: "#f4f1ea", roof: "#555b61" },
      components: expanded.components,
      assumptions: [],
    });
    const compiled = compileConstruction(plan, 0);
    expect(compiled.geometry).not.toBeNull();
    expect(compiled.geometry!.forms!.length).toBeGreaterThanOrEqual(3);
  });

  it("6. With-retrieval vs without-retrieval comparison: precedent retrieval shapes elevation strategies and suggestions", () => {
    const basePlanInput = {
      title: "Courtyard Cultural Pavilion",
      references: [],
      strategy: {
        typology: "cultural pavilion",
        composition: "courtyard" as const,
        primary: "Main Wing",
        assemblies: [{ name: "Main Wing", role: "primary-mass" as const, method: "perimeter-walls" as const }],
      },
      levels: [{
        name: "Ground", height: 4, slabThickness: 0.25,
        perimeter: [
          { at: [0, 0] as [number, number], thickness: 0.3, openings: [{ kind: "window" as const, offset: 2, width: 1.5, height: 1.8, sill: 0.9 }] },
          { at: [10, 0] as [number, number], thickness: 0.3 },
          { at: [10, 8] as [number, number], thickness: 0.3 },
          { at: [0, 8] as [number, number], thickness: 0.3 },
        ],
      }],
      roof: { kind: "flat" as const, pitchDeg: 0 },
      materials: { floor: "#d8d2c6", walls: "#e6e1d6", ceiling: "#f4f1ea", roof: "#555b61" },
      assumptions: [],
    };

    const barePlan = ConstructionPlan.parse(basePlanInput);
    const enrichedPlan = ConstructionPlan.parse({
      ...basePlanInput,
      design: {
        intent: "Mughal sandstone pavilion framing an inner landscaped court.",
        confirmed: [],
        missing: [],
        styles: ["mughal"],
        principles: ["courtyard-organisation", "symmetry"],
        roofStrategy: "Flat terrace with rooftop chhatri.",
        materialStrategy: "Red sandstone and white marble accent.",
      },
    });

    const withoutRetrieval = developElevations(barePlan);
    const withRetrieval = developElevations(enrichedPlan);

    expect(withoutRetrieval.precedents.length).toBe(0);
    expect(withRetrieval.precedents.length).toBeGreaterThan(0);
    expect(Object.keys(withRetrieval.fromPrecedent).length).toBeGreaterThan(0);

    const precedents = precedentsForText("airport terminal canopy", ["high-tech", "contemporary"], 2);
    expect(precedents.length).toBeGreaterThan(0);
    expect(describePrecedents(precedents, 800)).toContain("Q");
    expect(precedentSuggestions(precedents, []).length).toBeGreaterThan(0);
  });

  it("7. Global reference intelligence retrieves semantic BIM containment rules and multi-scale typology layers", () => {
    expect(SEMANTIC_BIM_RULES.length).toBeGreaterThanOrEqual(5);
    expect(REFERENCE_BLUEPRINTS.length).toBeGreaterThanOrEqual(9);
    const stadium = retrieveReferenceIntelligence("design a football stadium bowl with concourses and cantilevered roof");
    expect(stadium.blueprints[0]?.id).toBe("ref-stadium");
    expect(stadium.digest).toContain("IfcSite -> IfcBuilding");
    expect(stadium.digest).toContain("Multi-scale layers:");
    expect(stadium.documentedPrecedents).toContainEqual(expect.objectContaining({ id: "munich-olympic-stadium", source: expect.stringContaining("wikidata.org") }));
    const cinema = retrieveReferenceIntelligence("multiplex cinema with foyer and raked screening auditoria");
    expect(cinema.blueprints[0]?.id).toBe("ref-cinema");
    const library = retrieveReferenceIntelligence("public library with quiet study and shared learning");
    expect(library.blueprints[0]).toMatchObject({ id: "ref-public-library", sources: [expect.objectContaining({ url: expect.stringContaining("ifla.org") }), expect.anything()] });
    expect(library.blueprints[0]?.modelDecisions?.[0].capabilities).toContain("explore_architectural_concepts");
    expect(retrieveReferenceIntelligence("civic archive with protected records storage").blueprints[0]?.id).toBe("ref-archive");
  });
});
