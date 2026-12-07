import { describe, expect, it } from "vitest";
import { componentFromWire, type ComponentWire } from "@/lib/geometry/component-schema";
import { BUILDABLE_IDS, CONCEPTS, concept, conceptsForComponent, expandConcept, findConcepts, retrieveKnowledge, STYLE_IDS } from "@/lib/architecture/knowledge";
import { Concept } from "@/lib/architecture/schema";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";

const ids = (text: string) => findConcepts(text).map(({ concept }) => concept.id);

describe("architectural knowledge library", () => {
  it("parses every concept, with unique ids and phrases that do not collide across concepts", () => {
    for (const item of CONCEPTS) expect(Concept.safeParse(item).error?.issues ?? [], item.id).toEqual([]);
    expect(new Set(CONCEPTS.map(({ id }) => id)).size).toBe(CONCEPTS.length);
  });

  it("covers the required styles, terminology, principles and form strategies", () => {
    expect(STYLE_IDS.length).toBeGreaterThanOrEqual(39);
    for (const id of ["mughal", "ottoman", "gothic", "art-deco", "brutalism", "tropical", "japanese", "parametricism", "indo-saracenic", "rajput", "moorish",
      "chhatri", "iwan", "muqarnas", "mashrabiya", "jaali", "pishtaq", "minaret", "mihrab", "pendentive", "squinch", "entablature", "flying-buttress", "tracery", "quoin",
      "lancet-arch", "tudor-arch", "trefoil-arch", "parabolic-arch", "geodesic-dome", "fan-vault", "cloister-vault", "composite", "entasis",
      "curtain-wall", "double-skin-facade", "brise-soleil", "diagrid", "gridshell", "tensile-membrane",
      "axis", "datum", "solid-and-void", "courtyard-organisation", "twisted-form", "ruled-surface", "voronoi-pattern", "entrance-canopy"]) expect(concept(id), id).toBeTruthy();
  });

  it("resolves every cross-reference to a concept", () => {
    const missing: string[] = [];
    for (const item of CONCEPTS) {
      const refs = [...(item.styles ?? []), ...(item.related ?? []), ...(item.principles ?? []), ...Object.values(item.relations ?? {}).flat(),
        ...(item.profile ? [...item.profile.elements, ...item.profile.avoid] : [])];
      for (const ref of refs) if (!concept(ref!)) missing.push(`${item.id} → ${ref}`);
    }
    expect(missing).toEqual([]);
  });

  it("retrieves Japanese timber guidance with its executable layered-facade assembly", () => {
    expect(ids("Japanese-inspired layered timber facade")).toEqual(expect.arrayContaining(["japanese", "layered-timber-facade"]));
    expect(concept("japanese")?.sources).toHaveLength(3);
    expect(concept("japanese")?.profile?.elements).toContain("layered-timber-facade");
    expect(concept("layered-timber-facade")?.styles).toContain("japanese");
  });

  it("builds every placeable concept: presets and recipes compile into valid components", () => {
    for (const id of BUILDABLE_IDS) {
      const expanded = expandConcept({ concept: id, label: "X", at: [0, 0] });
      expect(expanded.ok, id).toBe(true);
      if (!expanded.ok) continue;
      for (const part of expanded.components) {
        const wire: Record<string, unknown> = { ...part };
        for (const key of ["label", "at", "rotation", "level", "offset", "on", "assembly", "mirror", "radial", "about", "finish", "visibleIn"]) delete wire[key];
        // A preset without its instance-specific dimensions (an outline, an order's size) is completed by the planner.
        const filled = { length: 10, radius: 0.4, height: 6, count: 6, entablature: 0.8, width: wire.type === "plinth" ? 10 : 4, depth: wire.type === "plinth" ? 8 : 1, outline: [[-5, -5], [5, -5], [5, 5], [-5, 5]], ...wire } as ComponentWire;
        const result = componentFromWire(filled);
        expect(result.ok ? "" : result.message, `${id}/${part.label}`).toBe("");
      }
    }
  });

  it("places a recipe as a hierarchy in a compiled model: a chhatri's dome stands on its columns, which stand on its base", () => {
    const parts = expandConcept({ concept: "chhatri", label: "Corner chhatri", at: [4, 4], size: 4, level: 0, radial: 4, about: [0, 0] });
    if (!parts.ok) throw new Error(parts.message);
    const plan = ConstructionPlan.parse({
      title: "Pavilion test", references: [], levels: [{ name: "Ground", height: 3, slabThickness: 0.3,
        perimeter: [[-6, -6], [6, -6], [6, 6], [-6, 6]].map((at) => ({ at, thickness: 0.4 })) }],
      roof: { kind: "flat", pitchDeg: 0 }, materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
      components: parts.components, assumptions: [],
    });
    const result = compileConstruction(plan, 0);
    expect(result.issues).toEqual([]);
    const forms = result.geometry!.forms!;
    expect(forms).toHaveLength(12);
    const dome = forms.find((form) => form.label === "Corner chhatri dome 3")!;
    const columns = forms.find((form) => form.id === dome.restsOn)!;
    expect(columns.label).toBe("Corner chhatri columns 3");
    expect(forms.find((form) => form.id === columns.restsOn)!.label).toBe("Corner chhatri base 3");
  });

  it("treats an onion dome concept size as its springing radius in metres", () => {
    const expanded = expandConcept({ concept: "onion-dome", label: "Hall dome", at: [0, 0], size: 4.5 });
    if (!expanded.ok) throw new Error(expanded.message);
    expect(expanded.components[0]).toMatchObject({ radius: 4.5, rise: 11 * 4.5 / 8, finial: 3 * 4.5 / 8 });
  });
});

describe("terminology recognition", () => {
  it.each([
    ["Add a chhatri on each corner of the terrace", ["chhatri"]],
    ["four chhatris and an axis", ["chhatri", "axis"]],
    ["put small domed pavilions on the roof corners", ["chhatri"]],
    ["Replace this dome with an onion dome", ["hemispherical-dome", "onion-dome"]],
    ["make the dome bulbous like an onion-shaped dome", ["hemispherical-dome", "onion-dome"]],
    ["Change this arch to an ogee arch", ["ogee-arch"]],
    ["use pointy arches on the side", ["pointed-arch"]],
    ["Add a geometric jaali screen to this opening", ["jaali"]],
    ["add a jali", ["jaali"]],
    ["Give this column a Corinthian capital", ["corinthian", "capital"]],
    ["Add a shaded colonnade along this side", ["colonnade"]],
    ["Continue this arcade around the courtyard", ["arcade", "courtyard"]],
    ["add sun breakers to the west facade", ["brise-soleil"]],
    ["timber louvres on the classrooms", ["louvers"]],
    ["Make the façade more Art Deco", ["art-deco"]],
    ["Gothic cathedral with flying buttresses and rib vaults", ["gothic", "flying-buttress", "ribbed-vault"]],
    ["a brutalist concrete library with deep brise soleil", ["brutalism", "brise-soleil"]],
    ["Use the same architectural rhythm on the rear elevation", ["rhythm"]],
    ["a twisting tower", ["twisted-form"]],
  ])("%s", (text, expected) => {
    expect(ids(text)).toEqual(expect.arrayContaining(expected));
  });

  it("prefers the longest phrase: an onion dome is not also a plain dome", () => {
    expect(ids("an onion dome")).toEqual(["onion-dome"]);
    expect(ids("a flying buttress")).toEqual(["flying-buttress"]);
  });

  it("identifies modelled components by name", () => {
    expect(conceptsForComponent({ type: "dome", radius: 6, rise: 8, profile: "onion" })[0].id).toBe("onion-dome");
    expect(conceptsForComponent({ type: "screen", width: 2, height: 3, depth: 0.1, pattern: "star", cell: 0.2 })[0].id).toBe("jaali");
    expect(conceptsForComponent({ type: "buttress", height: 10, width: 1, depth: 1, stages: 2, flying: 3 })[0].id).toBe("flying-buttress");
    expect(conceptsForComponent({ type: "gateway", width: 11, height: 15, depth: 1.6, span: 6, springing: 7, arch: "pointed", blind: true }).map(({ id }) => id)).toEqual(["pishtaq", "pointed-arch"]);
  });
});

describe("retrieval", () => {
  it("retrieves only what the request names, within a character budget", () => {
    const { concepts, digest } = retrieveKnowledge("Mughal tomb with chhatris and an onion dome");
    expect(concepts.map(({ id }) => id)).toEqual(expect.arrayContaining(["mughal", "chhatri", "onion-dome", "mausoleum"]));
    expect(digest.length).toBeLessThan(3600);
    expect(digest).toContain("STYLE Mughal");
    expect(retrieveKnowledge("make it taller").concepts).toEqual([]);
  });

  it("caps the digest even when many concepts are named", () => {
    const text = CONCEPTS.slice(0, 80).map(({ term }) => term).join(", ");
    const { digest, concepts } = retrieveKnowledge(text, { limit: 30, maxChars: 2000 });
    expect(digest.length).toBeLessThanOrEqual(2000);
    expect(concepts.length).toBeLessThanOrEqual(30);
  });
});
