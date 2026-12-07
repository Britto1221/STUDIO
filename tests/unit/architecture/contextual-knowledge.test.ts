import { describe, expect, it } from "vitest";
import { retrieveContextualKnowledge } from "@/lib/architecture/knowledge";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { compileConstruction } from "@/lib/vision/construction";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("contextual architectural retrieval", () => {
  it.each([
    ["deconstructivist architecture", "deconstructivism", /intersecting volumes/i],
    ["tropical modernism", "tropical", /pavilion|verandah|raised|overhang/i],
  ])("connects %s to building-scale decisions and executable fields", (query, id, massing) => {
    const result = executeArchitecturalTool("retrieve_architectural_knowledge", { query, include: [id] }, { sourceCount: 0 });
    expect(result.ok && result.data.designDirections).toContainEqual(expect.objectContaining({ id,
      guidance: expect.objectContaining({ massing: expect.stringMatching(massing), spatialOrganisation: expect.any(String) }),
      executablePath: expect.objectContaining({ massing: expect.stringContaining("masses"), envelope: expect.stringContaining("roof") }),
    }));
  });

  it.each([
    ["Plan a school with a daylight courtyard", "school"],
    ["Plan a hospital with a service core", "hospital"],
    ["Plan a stadium seating bowl", "football-stadium"],
    ["Plan a multiplex cinema auditorium", "multiplex-cinema"],
    ["Plan an airport terminal with trusses", "airport-terminal"],
    ["Plan a museum with controlled daylight", "museum"],
    ["Plan a public library with reading areas", "public-library"],
    ["Plan a residence around a courtyard", "house"],
    ["Plan a mosque with an onion dome", "mosque"],
    ["Study the Red Fort monument", "fort"],
    ["Plan a skyscraper with a vertical core", "office-tower"],
    ["Plan organic architecture with a shell", "organic"],
    ["Plan a mixed-use complex with separate entrances", "mixed-use-complex"],
  ])("recognises an evaluation brief: %s", (query, expected) => {
    expect(retrieveContextualKnowledge({ query }).concepts.map(({ id }) => id)).toContain(expected);
    const tool = executeArchitecturalTool("retrieve_architectural_knowledge", { query }, { sourceCount: 0 });
    expect(tool.ok).toBe(true);
    if (tool.ok) expect(tool.data.retrievalPayloadBytes).toBeLessThan(16_000);
  });

  it("prioritises buildable component identifiers and bounds the actual UTF-8 digest", () => {
    const result = retrieveContextualKnowledge({ query: "Place tiered seating", typology: "cinema auditorium",
      requirements: ["Public concourse with accessible seating"], maxChars: 1200 });
    expect(result.builders.map(({ id }) => id)).toContain("seating-block");
    expect(result.digest.startsWith("BUILD seating-block:")).toBe(true);
    expect(result.digest).toContain("typical:");
    expect(result.digest.length).toBeLessThanOrEqual(1200);
    expect(result.bytes).toBe(new TextEncoder().encode(result.digest).length);
    const compact = retrieveContextualKnowledge({ query: "tiered seating", maxChars: 150 });
    expect(compact.digest).toContain("BUILD seating-block");
    expect(compact.digest.length).toBeLessThanOrEqual(150);
  });

  it("retrieves selected source-model concepts and confirmed requirements through the actual tool", () => {
    const model = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry;
    if (!model) throw new Error("Fixture model did not compile.");
    const seating = { kind: "component" as const, id: "chosen-seat", label: "Stand", role: "seating" as const,
      base: 0, provenance: "proposed" as const, center: [0, 0] as [number, number], rotation: 0,
      component: { type: "seating" as const, width: 8, rows: 10, rowSpacing: 0.9, stepHeight: 0.27, aisleWidth: 0.6,
        seatSpacing: 0.55, seatWidth: 0.5, seatDepth: 0.5, seatHeight: 0.45, thickness: 0.15 } };
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: { ...model, forms: [...(model.forms ?? []), seating] },
      facts: [{ key: "daylight", label: "Daylighting", value: "required", unit: null, category: "environment", provenance: "confirmed", source: "User" }] };
    const result = executeArchitecturalTool("retrieve_architectural_knowledge", { query: "Review this element", selectedElementIds: ["chosen-seat"], stage: "review" }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const builders = result.data.builders as { id: string; parameters: { properties?: Record<string, unknown> } }[];
    expect(builders.find(({ id }) => id === "seating-block")?.parameters.properties).toHaveProperty("rowSpacing");
    expect(JSON.stringify(result.data)).toContain("daylighting");
    const { retrievalPayloadBytes, ...payload } = result.data;
    expect(retrievalPayloadBytes).toBe(new TextEncoder().encode(JSON.stringify(payload)).length);
  });

  it("describes the size and rotation inputs for reusable assembly recipes", () => {
    const result = executeArchitecturalTool("retrieve_architectural_knowledge", { query: "chhatri" }, { sourceCount: 0 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const builders = result.data.builders as { id: string; parameters: { properties?: Record<string, unknown> } }[];
    expect(builders.find(({ id }) => id === "chhatri")?.parameters.properties).toHaveProperty("size");
  });

  it("treats explicit include values as exact concept ids", () => {
    const result = retrieveContextualKnowledge({ query: "Review", include: ["chhatri", "onion-dome-invalid"] });
    expect(result.concepts.map(({ id }) => id)).toContain("chhatri");
    expect(result.concepts.map(({ id }) => id)).not.toContain("onion-dome");
  });

  it("bounds a crowded tool response and reports its actual payload size", () => {
    const query = "onion dome chhatri minaret arcade gateway seating block truss curtain wall dome drum jaali plinth vault colonnade";
    const result = executeArchitecturalTool("retrieve_architectural_knowledge", { query, limit: 16 }, { sourceCount: 0 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.retrievalPayloadBytes).toBeLessThanOrEqual(16_000);
  });
});
