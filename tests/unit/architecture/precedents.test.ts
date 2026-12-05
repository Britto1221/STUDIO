import { describe, expect, it } from "vitest";
import AAT from "@/lib/architecture/data/aat.json";
import { AAT_ATTRIBUTION, aatFor, concept, findConcepts, PRINCIPLE_IDS, STYLE_IDS } from "@/lib/architecture/knowledge";
import { describePrecedents, PRECEDENTS, precedentSides, precedentSuggestions, retrievePrecedents } from "@/lib/architecture/precedents";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { developElevations } from "@/lib/vision/develop";

describe("precedent library", () => {
  it("links every precedent to Wikidata and to concepts, styles and principles the library has", () => {
    const ids = new Set<string>();
    for (const item of PRECEDENTS) {
      expect(ids.has(item.id), item.id).toBe(false);
      ids.add(item.id);
      expect(item.wikidata).toMatch(/^Q\d+$/);
      for (const style of item.styles) expect(STYLE_IDS, `${item.id} style ${style}`).toContain(style);
      for (const id of item.organisation) expect(PRINCIPLE_IDS.includes(id) || concept(id)?.category === "form", `${item.id} ${id}`).toBe(true);
      for (const element of item.elements) expect(concept(element), `${item.id} element ${element}`).toBeDefined();
      expect(item.strategies.length).toBeGreaterThan(0);
      for (const { apply } of item.strategies) for (const id of apply?.suggest ?? []) expect(concept(id), `${item.id} suggests ${id}`).toBeDefined();
    }
    expect(PRECEDENTS.length).toBeGreaterThanOrEqual(50);
  });

  it("retrieves precedents by style, type and elements, saying why", () => {
    const mughal = retrievePrecedents({ styles: ["mughal"], typology: ["mausoleum"], elements: ["chhatri", "onion-dome"] });
    expect(mughal[0].precedent.id).toBe("taj-mahal");
    expect(mughal[0].reasons.join(" ")).toMatch(/style: mughal.*type: mausoleum.*elements: chhatri, onion-dome/);
    expect(retrievePrecedents({ styles: ["ottoman"], typology: ["mosque"], elements: ["half-dome"] })[0].precedent.id).toMatch(/suleymaniye|sultan-ahmed/);
    expect(retrievePrecedents({ styles: ["gothic"], typology: ["church"], elements: ["flying-buttress"] }).map(({ precedent }) => precedent.id)).toContain("notre-dame-paris");
    expect(retrievePrecedents({ styles: ["brutalism"], elements: ["balcony"] })[0].precedent.id).toBe("barbican-estate");
    // Nothing shared, nothing retrieved: a precedent is never forced onto an unrelated design.
    expect(retrievePrecedents({ styles: ["bauhaus"] })).toEqual([]);
  });

  it("turns precedents into side treatments and suggestions, never into elements added unasked", () => {
    const matches = retrievePrecedents({ styles: ["mughal"], typology: ["mausoleum"] });
    expect(precedentSides(matches)).toEqual({ left: "continue", right: "continue", rear: "mirror" });
    const offered = precedentSuggestions(matches, ["onion-dome", "pishtaq"]).map(({ concept: id }) => id);
    expect(offered).toContain("chhatri");
    expect(offered).not.toContain("onion-dome");
    expect(describePrecedents(matches).length).toBeLessThanOrEqual(1400);
    expect(describePrecedents(matches)).toMatch(/PRECEDENT Taj Mahal \(Agra, India.*wikidata Q9141/);
  });
});

describe("Getty AAT terminology", () => {
  it("keys every AAT entry to a Studio concept and carries the ODC-By attribution", () => {
    for (const [id, entry] of Object.entries(AAT.concepts)) {
      expect(concept(id), id).toBeDefined();
      expect(entry.aat).toMatch(/^300\d{6}$/);
    }
    expect(AAT_ATTRIBUTION).toMatch(/Art & Architecture Thesaurus.*ODC Attribution License/);
    expect(aatFor("pishtaq")).toMatchObject({ aat: "300127083", label: "pishtaqs" });
  });

  it("recognises AAT preferred and alternate labels Studio's own wording lacks", () => {
    const ids = (text: string) => findConcepts(text).map(({ concept: item }) => item.id);
    expect(ids("a meshrebeeyeh over the door")).toContain("mashrabiya");
    expect(ids("honeycomb work in the hood")).toContain("muqarnas");
    expect(ids("cradle vaults over the aisles")).toContain("barrel-vault");
    expect(ids("a semidome on each side")).toContain("half-dome");
    expect(ids("arch buttresses round the apse")).toContain("flying-buttress");
  });
});

// A Mughal tomb drawn from the front only, with a design brief that leaves the sides open.
const front = () => ConstructionPlan.parse({
  title: "Tomb from its front", references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation" }],
  levels: [{ name: "Hall", height: 12, slabThickness: 0.5, perimeter: [
    { at: [-15, -15], thickness: 1, openings: [0, 1, 2].map((i) => ({ kind: i === 1 ? "door" : "window", offset: 4 + i * 9, width: 4, height: i === 1 ? 7 : 4, sill: i === 1 ? 0 : 2, visibleIn: [0] })) },
    { at: [15, -15], thickness: 1 }, { at: [15, 15], thickness: 1 }, { at: [-15, 15], thickness: 1 },
  ] }],
  roof: { kind: "flat", pitchDeg: 0 }, materials: { floor: "#dddddd", walls: "#eeebe4", ceiling: "#ffffff", roof: "#eeebe4" },
  design: { intent: "A Mughal mausoleum completed from its front", confirmed: ["Front elevation"], missing: ["Sides and rear"],
    styles: ["mughal"], principles: ["symmetry", "centralised-organisation"], roofStrategy: "Dome on a drum", materialStrategy: "Marble" },
  assumptions: [],
});

describe("knowledge retrieval in completion", () => {
  it("develops open sides as the matching precedent does, and only from the brief when retrieval is off", () => {
    const withPrecedents = developElevations(front());
    const without = developElevations(front(), { precedents: false });
    expect(withPrecedents.precedents[0].precedent.id).toBe("taj-mahal");
    expect(withPrecedents.developed.get("0-2")).toBe("mirror");
    expect(withPrecedents.fromPrecedent.rear).toBe("Taj Mahal");
    expect(without.developed.get("0-2")).toBe("continue");
    // The mirrored rear keeps the front's central door: the rear portal of a four-sided tomb.
    expect(withPrecedents.plan.levels[0].perimeter[2].openings!.some(({ kind }) => kind === "door")).toBe(true);
    expect(without.plan.levels[0].perimeter[2].openings!.every(({ kind }) => kind === "window")).toBe(true);
  });

  it("records the precedents consulted and names them on the proposed openings", () => {
    const result = compileConstruction(front(), 1);
    expect(result.issues).toEqual([]);
    const design = result.geometry!.design!;
    expect(design.precedents?.[0]).toEqual({ id: "taj-mahal", name: "Taj Mahal", wikidata: "Q9141" });
    expect(design.sides).toMatchObject({ rear: "mirror" });
    expect(result.geometry!.uncertainty!.some(({ reason }) => /mirror, as at Taj Mahal/.test(reason))).toBe(true);
  });

  it("lets the student's own side decision win over any precedent", () => {
    const plan = front();
    plan.design!.sides = { rear: "secondary" };
    expect(developElevations(plan).developed.get("0-2")).toBe("secondary");
  });
});
