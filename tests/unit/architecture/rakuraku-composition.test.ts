import { expect, it } from "vitest";
import { canonicalRakurakuRoof } from "@/lib/architecture/rakuraku-roof";
import { canonicalRakurakuParapet } from "@/lib/architecture/rakuraku-parapet";
import { selectionScope } from "@/lib/model/operations";
import { Geometry } from "@/lib/vision/schemas";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { stressBenchmarks } from "../../fixtures/architecture/stress";

it("composes a folded roof panel and mezzanine guard with the authored multiplex cinema", () => {
  const cinema = stressBenchmarks.find(({ id }) => id === "multiplex-cinema")!;
  const context: ArchitecturalToolContext = { sourceCount: 0 };
  function run(tool: string, args: unknown) {
    const result = executeArchitecturalTool(tool, args, context);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }
  const knowledge = run("retrieve_architectural_knowledge", {
    query: "multiplex cinema foyer and isolated screening halls", stage: "planning", missing: ["guardrails", "folded metal roof"],
  });
  expect(knowledge.sourceAssemblies).toEqual(expect.arrayContaining([
    expect.objectContaining({ tool: "place_rakuraku_handrail" }),
    expect.objectContaining({ tool: "place_rakuraku_folded_roof" }),
  ]));
  run("create_spatial_program", { program: {
    typology: "Multiplex cinema", intent: "Separate the street foyer from acoustically isolated screening halls.",
    siteContext: "Street frontage and sheltered entry",
    spaces: [
      { id: "foyer", name: "Ticket foyer", category: "arrival", zone: "public", level: 0, targetAreaM2: 280,
        daylight: "high", acoustics: "open", entry: true, adjacentTo: ["screening"] },
      { id: "screening", name: "Screening halls", category: "assembly", zone: "public", level: 0, targetAreaM2: 500,
        daylight: "minimal", acoustics: "isolated", interiorElements: ["seating"] },
    ],
    circulation: { primarySpine: "Foyer to screening entrances", verticalCores: ["Lobby Grand Stair"], entrances: ["foyer"] },
    hierarchy: { level1Site: "Street forecourt", level2Massing: "Foyer and screening volumes", level3Structure: "Marquee",
      level4Envelope: "Glazed foyer and acoustic rainscreen", level5Detailing: "Timber baffles" },
  } });
  const programs = cinema.plan.programs!;
  const baffle = programs.definitions.find(({ key }) => key === "baffle")!;
  run("create_reusable_assembly", { definition: baffle });
  run("execute_construction_program", { plan: { ...cinema.plan, programs: {
    ...programs, definitions: programs.definitions.filter(({ key }) => key !== baffle.key),
  } } });
  const restoredSource = JSON.parse(JSON.stringify(context.compiledPlan));
  const retrieved = executeArchitecturalTool("inspect_reusable_assemblies", { key: baffle.key }, {
    sourceCount: 0, savedPlan: restoredSource,
  });
  expect(retrieved).toMatchObject({ ok: true, data: { definition: baffle } });
  const roof = { id: "marquee-cladding", center: [8, -3] as [number, number], base: 4.96, rotation: 0,
    ridgeHeight: 0.088, pitch: 0.2, crestWidth: 0.035, valleyWidth: 0.035, thickness: 0.0008,
    length: 2, ribs: 3, slope: 0.5 };
  const rebuilt = canonicalRakurakuRoof({ ...roof, ribs: 1 });
  expect(rebuilt.forms[0]).not.toEqual(canonicalRakurakuRoof(roof).forms[0]);
  expect(run("place_rakuraku_folded_roof", roof).source).toContain("generateFoldedroof");
  run("place_rakuraku_handrail", { id: "mezzanine-guard", center: [4, 7.5], base: 4.5, rotation: 0,
    length: 3, railHeight: 1.1, railDiameter: 0.04, postPitch: 1, midRails: 2, toeboard: false });
  const parapet = { id: "roof-edge", center: [0, 24] as [number, number], base: 9.5, rotation: 0,
    length: 12, upstandHeight: 0.6, wallThickness: 0.15, copingOverhang: 0.07 };
  expect(canonicalRakurakuParapet({ ...parapet, upstandHeight: 0.9 }).forms)
    .not.toEqual(canonicalRakurakuParapet(parapet).forms);
  run("place_rakuraku_parapet", parapet);
  const saved = Geometry.parse(JSON.parse(JSON.stringify(context.model)));
  expect(saved.stairs?.length).toBeGreaterThan(0);
  expect(saved.openings.length).toBeGreaterThan(0);
  expect(saved.forms?.filter(({ kind }) => kind === "component").length).toBeGreaterThanOrEqual(3);
  const seating = saved.forms!.find((form) => form.kind === "component" && form.component.type === "seating")!;
  expect(run("inspect_component_relationships", { selection: [seating.id] })).toMatchObject({
    formCount: 1, forms: [{ id: seating.id, parameters: { type: "seating", rows: 9 } }],
  });
  const panel = saved.forms?.find(({ id }) => id.startsWith("marquee-cladding"));
  if (!panel) throw new Error("The saved cinema is missing its folded roof panel.");
  const scope = selectionScope(saved, [panel.assemblyId!]);
  expect(panel.role).toBe("roof");
  expect(scope.has(panel.id)).toBe(true);
  expect([...scope].some((id) => id.startsWith("mezzanine-guard"))).toBe(false);
  const coping = saved.forms?.find(({ assemblyId }) => assemblyId === "roof-edge-coping");
  if (!coping) throw new Error("The saved cinema is missing its parapet coping.");
  expect(saved.elementMaterials?.find(({ elementId }) => elementId === coping.id)?.material).toBe("metal");
  expect([...selectionScope(saved, ["roof-edge-coping"])]).not.toContain(
    saved.forms?.find(({ assemblyId }) => assemblyId === "roof-edge-upstand")?.id,
  );
  expect(run("inspect_spatial_program", {})).toHaveProperty("coverageRatio");
});
