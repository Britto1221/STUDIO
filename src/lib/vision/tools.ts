import type { FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import { toGeminiSchema } from "@/lib/gemini/policy";
import { inspectModel } from "@/lib/architecture/inspect";
import { AAT_ATTRIBUTION, aatFor, retrieveContextualKnowledge } from "@/lib/architecture/knowledge";
import { retrieveReferenceIntelligence } from "@/lib/architecture/reference-index";
import { describePrecedents, precedentsForText } from "@/lib/architecture/precedents";
import { describeMonuments, retrieveMonuments } from "@/lib/architecture/monuments";
import { buildTajDome } from "@/lib/architecture/taj-dome";
import { canonicalTajAssembly } from "@/lib/architecture/taj-dome-canonical";
import { canonicalTajMinaret } from "@/lib/architecture/taj-minaret-canonical";
import { canonicalRakurakuHandrail, rakurakuHandrailParameters } from "@/lib/architecture/rakuraku-handrail";
import { canonicalRakurakuWindow, rakurakuWindowParameters } from "@/lib/architecture/rakuraku-window";
import { canonicalRakurakuRoof, rakurakuRoofParameters } from "@/lib/architecture/rakuraku-roof";
import { canonicalRakurakuParapet, rakurakuParapetParameters } from "@/lib/architecture/rakuraku-parapet";
import { interiorStation, referenceViews, type ReferenceView } from "@/lib/geometry/camera-views";
import { renderModelViews } from "@/lib/geometry/software-render";
import { ComponentWire, componentExtent, seatingCapacity } from "@/lib/geometry/component-schema";
import { validateGeometry } from "@/lib/geometry/validate";
import { overlayFor, verifyAgainstReference } from "@/lib/geometry/verify";
import { applyOperations, normaliseOperation, selectionScope, WireOperation, type ModelOperation } from "@/lib/model/operations";
import { MATERIAL_NAMES, type MaterialName } from "@/lib/model/materials";
import { compileConstruction, compileProgramsToForms } from "./construction";
import { ConstructionPlan, Programs } from "./construction-schema";
import { Geometry, LightingPreset, type Analysis, type SketchModel, type SpecFact } from "./schemas";
import { evaluateSpatialFulfillment, SpatialProgram, validateSpatialProgram } from "./spatial-program";

/** Shared mutable tool-execution state for one bounded architectural reasoning session. */
export type ArchitecturalToolContext = {
  sourceCount: number;
  facts?: SpecFact[];
  reference?: SketchModel;
  aspect?: number;
  analysis?: Analysis;
  spatialProgram?: SpatialProgram;
  plan?: ConstructionPlan;
  model?: Geometry;
  /** Immutable snapshot of the program actually compiled into the current model. */
  compiledPlan?: ConstructionPlan;
  /** Validated source of an existing saved model, available for inspection only. */
  savedPlan?: ConstructionPlan;
  /** Validated reusable assembly definitions discovered across prior saved models in the project/workspace. */
  savedDefinitions?: NonNullable<ConstructionPlan["programs"]>["definitions"];
  pendingDefinitions?: NonNullable<ConstructionPlan["programs"]>["definitions"];
  compiledSpatialProgram?: SpatialProgram;
  needsAssemblyTools?: boolean;
  requestedSourceTools?: string[];
  editsSinceCompilation?: ModelOperation[];
  appliedOperations?: ModelOperation[];
};

export type ToolCallResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string };

export const ArchitecturalDraft = z.object({
  spatialProgram: SpatialProgram.optional(),
  plan: ConstructionPlan.optional(),
  definitions: Programs.shape.definitions.optional(),
});

type AnyToolSpec = {
  name: string;
  description: string;
  schema: z.ZodTypeAny;
  declarationSchema?: z.ZodTypeAny;
  run: (args: unknown, ctx: ArchitecturalToolContext) => Record<string, unknown> | ToolCallResult;
};

function defineTool<TArgs>(spec: {
  name: string;
  description: string;
  schema: z.ZodType<TArgs>;
  declarationSchema?: z.ZodTypeAny;
  run: (args: TArgs, ctx: ArchitecturalToolContext) => Record<string, unknown> | ToolCallResult;
}): AnyToolSpec {
  return spec as AnyToolSpec;
}

const emptySchema = z.object({});

function inspectionFeedback(report: ReturnType<typeof inspectModel>) {
  return {
    dimensions: report.dimensions,
    inspectionOk: report.ok,
    ...(report.spatial ? { spatialOk: report.spatial.ok,
      incompleteSpaces: report.spatial.spaces.filter(({ missing }) => missing.length).slice(0, 8).map(({ id, missing }) => ({ id, missing: missing.slice(0, 3) })) } : {}),
    counts: report.counts,
    findings: report.findings.filter(({ severity }) => severity !== "note").slice(0, 6).map(({ category, severity, message, elementIds, basis }) =>
      ({ category, severity, message, elementIds, basis })),
  };
}

function withPendingDefinitions(plan: ConstructionPlan, pending: ArchitecturalToolContext["pendingDefinitions"]) {
  if (!pending?.length) return ConstructionPlan.safeParse(plan);
  return ConstructionPlan.safeParse({ ...plan, programs: {
    definitions: [...(plan.programs?.definitions ?? []).filter((definition) => !pending.some((item) => item.key === definition.key)), ...pending],
    instances: plan.programs?.instances ?? [],
  } });
}

function recordAppliedOperations(ctx: ArchitecturalToolContext, ops: ModelOperation[]) {
  const cloned = structuredClone(ops);
  ctx.appliedOperations = [...(ctx.appliedOperations ?? []), ...cloned];
  if (ctx.compiledPlan) ctx.editsSinceCompilation = [...(ctx.editsSinceCompilation ?? []), ...cloned];
}

function placeSourceAssembly(ctx: ArchitecturalToolContext, source: ReturnType<typeof canonicalTajAssembly>): ToolCallResult {
  if (!ctx.model) return { ok: false, error: "Construct a model before placing a source assembly." };
  const old = ctx.model;
  const candidate = { ...old, assemblies: [...(old.assemblies ?? []), ...source.assemblies], elementMaterials: [...(old.elementMaterials ?? []), ...source.materials] };
  const parsed = Geometry.safeParse(candidate);
  if (!parsed.success) return { ok: false, error: "The source assembly exceeds model limits." };
  const operations: ModelOperation[] = source.forms.map((form) => ({ kind: "add_form", form }));
  const result = applyOperations(parsed.data, operations);
  if (!result.ok) return { ok: false, error: result.refusals.map((item) => item.message).join(" | ") };
  const sourceIds = new Set(source.forms.map(({ id }) => id));
  ctx.model = { ...result.model, forms: result.model.forms?.map((form) => sourceIds.has(form.id) ? { ...form, provenance: "derived" as const } : form) };
  const validMaterial = (name: string): MaterialName => (MATERIAL_NAMES as readonly string[]).includes(name) ? name as MaterialName : "plaster";
  const lineageOps: ModelOperation[] = [
    ...source.assemblies.map((assembly): ModelOperation => ({ kind: "add_assembly", ...assembly })),
    ...operations,
    ...source.materials.map((item): ModelOperation => ({
      kind: "set_element_material", elementId: item.elementId, material: validMaterial(item.material), color: item.color,
    })),
  ];
  recordAppliedOperations(ctx, lineageOps);
  const first = source.forms[0];
  return { ok: true, data: { source: first?.kind === "mesh" ? first.sourceProgram : undefined, assemblies: source.assemblies.length, forms: source.forms.length } };
}

const tajMinaretParameters = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,38}$/), height: z.number().positive().max(1000), center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]), base: z.number().min(0).max(100000), rotation: z.number().min(-360).max(360) });

const COMPONENT_CATEGORIES = [
  "all", "structure", "facade", "roof", "opening", "circulation", "interior", "furniture", "equipment", "historical", "landscape",
] as const;

type ComponentCatalogEntry = {
  type: string;
  category: Exclude<(typeof COMPONENT_CATEGORIES)[number], "all">;
  summary: string;
  fields: (keyof typeof ComponentWire.shape)[];
};

const COMPONENT_CATALOG: ComponentCatalogEntry[] = [
  { type: "colonnade", category: "structure", summary: "Linear or radial column row with classical/lotus orders, optional entablature and pediment.", fields: ["type", "length", "count", "radius", "height", "shape", "entablature", "ring", "fluted", "depth", "pediment"] },
  { type: "buttress", category: "structure", summary: "Stepped masonry pier or flying buttress against a wall.", fields: ["type", "height", "width", "depth", "count", "span"] },
  { type: "truss", category: "structure", summary: "Long-span structural truss or 3D space-frame (warren, pratt, bowstring, arched, space-frame).", fields: ["type", "length", "span", "height", "depth", "count", "shape"] },
  { type: "canopy", category: "roof", summary: "Cantilevered or column-supported architectural entrance canopy/shelter with underside ribs.", fields: ["type", "width", "depth", "height", "thickness", "slopeDeg", "columns", "count"] },
  { type: "arcade", category: "facade", summary: "Multi-bay arched gallery or colonnade opening.", fields: ["type", "length", "count", "depth", "height", "springing", "pierWidth", "arch", "columns"] },
  { type: "screen", category: "facade", summary: "Perforated jaali, mashrabiya, balustrade or Gothic tracery screen.", fields: ["type", "width", "height", "depth", "shape", "cell", "arch"] },
  { type: "moulding", category: "facade", summary: "Mitred cornice, chhajja eave, dentil or crenellated parapet along a plan outline.", fields: ["type", "outline", "shape", "size"] },
  { type: "louver", category: "facade", summary: "Vertical, horizontal or eggcrate brise-soleil shading fin array with perimeter frame.", fields: ["type", "width", "height", "depth", "count", "tiltDeg", "shape"] },
  { type: "balcony", category: "facade", summary: "Projecting balcony slab with solid parapet, post rail or glazed balustrade.", fields: ["type", "width", "depth", "height", "thickness", "shape"] },
  { type: "gateway", category: "opening", summary: "Framed arched portal, pishtaq or blind iwan recess with receding archivolts.", fields: ["type", "width", "height", "depth", "span", "springing", "arch", "blind", "layers", "framed"] },
  { type: "dome", category: "roof", summary: "Hemispherical, pointed, onion, elliptical or faceted dome with optional ribs and finial.", fields: ["type", "radius", "rise", "shape", "thickness", "count", "finial", "half"] },
  { type: "drum", category: "roof", summary: "Cylindrical or polygonal tambour supporting a dome, optionally pierced by arched openings.", fields: ["type", "radius", "height", "sides", "count", "openingWidth", "openingHeight", "arch", "thickness"] },
  { type: "vault", category: "roof", summary: "Barrel, pointed, groin, ribbed or cloister vault spanning a bay.", fields: ["type", "length", "span", "thickness", "shape"] },
  { type: "skylight", category: "roof", summary: "Glazed roof lantern or monitor skylight (gable, pyramid, barrel, monitor) with curb and mullions.", fields: ["type", "width", "length", "height", "count", "shape"] },
  { type: "staircase", category: "circulation", summary: "Articulated straight, L-shaped, U-shaped or spiral staircase with treads, stringer and guardrails.", fields: ["type", "width", "height", "length", "shape", "railing"] },
  { type: "ramp", category: "circulation", summary: "Accessible sloped ramp with edge curbs, posts and handrails.", fields: ["type", "width", "height", "length", "railing"] },
  { type: "seating", category: "interior", summary: "Tiered straight or radial spectator seating block with aisles and articulated chairs.", fields: ["type", "width", "rows", "rowSpacing", "stepHeight", "seatSpacing", "seatWidth", "seatDepth", "seatHeight", "thickness", "aisleWidth", "ring", "sweep"] },
  { type: "furniture", category: "furniture", summary: "Parametric furniture & room clusters (desk-chair, table-group, bench, reception-counter, bookshelf, bed, workstation, exhibition-plinth).", fields: ["type", "shape", "width", "depth", "height", "count"] },
  { type: "fixture", category: "equipment", summary: "Interior architectural fixtures & equipment (screen, lectern, acoustic-baffle, pendant-light, kiosk, check-in-island, sanitary-pod).", fields: ["type", "shape", "width", "depth", "height", "count"] },
  { type: "tower", category: "historical", summary: "Tapered shaft with bands, corbelled balconies, lantern and cap (minaret, campanile, obelisk).", fields: ["type", "radius", "topRadius", "height", "sides", "balconies", "bands", "shape", "capHeight", "finial"] },
  { type: "spire", category: "historical", summary: "Cone, pyramid, needle, finial or crocketed spire.", fields: ["type", "radius", "height", "shape", "sides"] },
  { type: "plinth", category: "landscape", summary: "Stepped rectangular, circular or octagonal podium/chabutra base.", fields: ["type", "width", "depth", "count", "stepHeight", "inset", "shape"] },
  { type: "landscape", category: "landscape", summary: "Site & courtyard landscape elements (tree, planter, water-basin, stepped-terrace, bollard-row, paved-plaza).", fields: ["type", "shape", "width", "depth", "height", "radius", "count"] },
];

const requiredComponentFields: Partial<Record<string, readonly (keyof typeof ComponentWire.shape)[]>> = {
  gateway: ["width", "height", "depth", "span", "springing"], arcade: ["length", "height", "depth", "count", "springing", "pierWidth"],
  dome: ["radius"], drum: ["radius", "height"], tower: ["radius", "height"], vault: ["length", "span"],
  colonnade: ["count", "radius", "height"], spire: ["radius", "height"], moulding: ["outline", "size"],
  screen: ["width", "height", "cell"], buttress: ["width", "height", "depth"], plinth: ["width", "stepHeight"],
};

function schemaForFields(type: string, fields: (keyof typeof ComponentWire.shape)[]) {
  const shape = Object.fromEntries(fields.filter((f) => f in ComponentWire.shape).map((f) => [f, ComponentWire.shape[f]]));
  const schema = toGeminiSchema(z.object({ ...shape, type: z.enum([type]) }));
  return { ...schema, required: ["type", ...(requiredComponentFields[type] ?? [])] };
}

const TOOLS: AnyToolSpec[] = [
  defineTool({
    name: "list_available_components",
    description: "Discover component families and source builders. Choose a category for exact parameters. Set needsCustomDefinition when you need the custom assembly authoring tool.",
    schema: z.object({ category: z.enum(COMPONENT_CATEGORIES).optional(), includeParameters: z.boolean().optional(), needsCustomDefinition: z.boolean().optional() }),
    run: (args, ctx) => {
      const cat = args.category ?? "all";
      if (args.needsCustomDefinition) ctx.needsAssemblyTools = true;
      const includeParameters = args.includeParameters ?? cat !== "all";
      const components = COMPONENT_CATALOG.filter((item) => cat === "all" || item.category === cat).map((item) => ({
        type: item.type,
        category: item.category,
        summary: item.summary,
        ...(includeParameters ? { parameters: schemaForFields(item.type, item.fields) } : { fields: item.fields }),
      }));
      const sourceBuilders = [
        { id: "rakuraku-handrail", category: "circulation", tool: "place_rakuraku_handrail", parameters: toGeminiSchema(rakurakuHandrailParameters) },
        { id: "rakuraku-window", category: "opening", tool: "place_rakuraku_window", parameters: toGeminiSchema(rakurakuWindowParameters) },
        { id: "rakuraku-folded-roof", category: "roof", tool: "place_rakuraku_folded_roof", parameters: toGeminiSchema(rakurakuRoofParameters) },
        { id: "rakuraku-parapet", category: "facade", tool: "place_rakuraku_parapet", parameters: toGeminiSchema(rakurakuParapetParameters) },
        { id: "taj-mahal-dome", category: "historical", tool: "place_taj_dome_assembly", parameters: toGeminiSchema(z.object({ id: z.string(), radius: z.number(), center: z.tuple([z.number(), z.number()]), base: z.number() })) },
        { id: "taj-mahal-minaret", category: "historical", tool: "place_taj_minaret_assembly", parameters: toGeminiSchema(tajMinaretParameters) },
      ].filter((item) => cat === "all" || item.category === cat)
        .map(({ parameters, ...item }) => includeParameters ? { ...item, parameters } : item);
      if (cat !== "all") ctx.requestedSourceTools = [...new Set([...(ctx.requestedSourceTools ?? []), ...sourceBuilders.map(({ tool }) => tool)])];
      const customAssembliesMap = new Map<string, NonNullable<ConstructionPlan["programs"]>["definitions"][number]>();
      for (const d of [
        ...(ctx.savedDefinitions ?? []),
        ...(ctx.savedPlan?.programs?.definitions ?? []),
        ...(ctx.plan?.programs?.definitions ?? []),
        ...(ctx.pendingDefinitions ?? []),
      ]) {
        customAssembliesMap.set(d.key, d);
      }
      const customAssemblies = [...customAssembliesMap.values()].map((d) => ({
        key: d.key, label: d.label, role: d.role, variables: d.variables ?? [],
      }));
      return {
        ok: true,
        data: {
          category: cat,
          components,
          sourceBuilders,
          customAssemblies,
          ...(cat === "all" || cat === "opening" ? { nativeOpenings: {
            operation: "add_opening", types: ["door", "window", "passage"], host: "wallId", placement: "Offset along the wall from its start, with width, height and sill."
          } } : {}),
          dslNote: "If no built-in component fits, define a custom parametric assembly via create_reusable_assembly (sweep/loft/revolve/extrude with pathArray/surfaceArray/linear/radial and math expr bindings).",
        },
      };
    },
  }),
  defineTool({
    name: "inspect_reference",
    description: "Inspect the analysed architectural references, extracted spaces, confirmed dimensions, and unresolved ambiguities.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.analysis && !ctx.reference) {
        return { ok: false, error: "No reference analysis or sketch model is attached to this session." };
      }
      const spaces = ctx.reference?.spaces ?? [];
      const counts = {
        confirmed: spaces.filter((s) => s.provenance === "confirmed").length,
        observed: spaces.filter((s) => s.provenance === "observed").length,
        inferred: spaces.filter((s) => s.provenance === "inferred").length,
      };
      return {
        ok: true,
        data: {
          sourceCount: ctx.sourceCount,
          hasScale: ctx.reference?.hasScale ?? Boolean(ctx.analysis?.visibleDimensions.length),
          levels: ctx.reference?.levels ?? [],
          spaceCount: spaces.length,
          provenanceCounts: counts,
          spaces: spaces.slice(0, 24).map((s) => ({ id: s.id, label: s.label, type: s.type, level: s.level, provenance: s.provenance })),
          unresolved: ctx.reference?.unresolved ?? [],
          visibleDimensions: ctx.analysis?.visibleDimensions ?? [],
          facts: (ctx.facts ?? []).slice(0, 24),
        },
      };
    },
  }),
  defineTool({
    name: "retrieve_architectural_knowledge",
    description: "Retrieve curated architectural terminology, conceptual planning guidance and executable construction recipes. Check local standards and engineering requirements separately.",
    schema: z.object({
      query: z.string().min(1).max(400),
      include: z.array(z.string().max(40)).max(8).optional(),
      limit: z.number().int().min(1).max(16).optional(),
      selectedElementIds: z.array(z.string().max(60)).max(8).optional(),
      stage: z.enum(["brief", "planning", "construction", "review"]).optional(),
      missing: z.array(z.string().max(80)).max(8).optional(),
    }),
    run: (args, ctx) => {
      const selected = new Set(args.selectedElementIds ?? []);
      const findings = args.stage === "review" && ctx.model
        ? inspectModel(ctx.model, { spatialProgram: ctx.spatialProgram }).findings.slice(0, 8).map(({ message }) => message) : [];
      const { concepts, builders, digest, bytes } = retrieveContextualKnowledge({
        query: args.query, include: args.include, missing: args.missing,
        typology: ctx.spatialProgram?.typology ?? ctx.plan?.strategy?.typology,
        styles: ctx.plan?.design?.styles,
        requirements: (ctx.facts ?? []).filter((fact) => fact.provenance === "confirmed").slice(0, 8).map((fact) => `${fact.label} ${fact.value}`),
        selectedForms: (ctx.model?.forms ?? []).filter((form) => selected.has(form.id)),
        findings, limit: args.limit ?? 8, maxChars: 2400,
      });
      const ref = retrieveReferenceIntelligence(args.query, { limit: 2, maxChars: 1400 });
      const monuments = retrieveMonuments(args.query);
      const payload = {
          sourceAssemblies: [
            ...(monuments.some(({ id }) => id === "taj-mahal") && /\bminarets?\b/i.test(args.query)
              ? [{ id: "taj-mahal-minaret", tool: "place_taj_minaret_assembly", parameters: toGeminiSchema(tajMinaretParameters), provenance: "Pinned Monuments of India Taj Mahal minaret builder" }] : []),
            ...[
              { id: "rakuraku-handrail", tool: "place_rakuraku_handrail", schema: rakurakuHandrailParameters, terms: /\b(?:handrails?|guardrails?|railings?|balustrades?)\b/i },
              { id: "rakuraku-window", tool: "place_rakuraku_window", schema: rakurakuWindowParameters, terms: /\b(?:windows?|glazing|sashes?)\b/i },
              { id: "rakuraku-folded-roof", tool: "place_rakuraku_folded_roof", schema: rakurakuRoofParameters, terms: /\b(?:folded|corrugated|ribbed)\s+(?:(?:metal|steel)\s+)?roof(?:ing)?\b/i },
              { id: "rakuraku-parapet", tool: "place_rakuraku_parapet", schema: rakurakuParapetParameters, terms: /\b(?:parapets?|copings?)\b/i },
            ].filter(({ terms }) => terms.test([args.query, ...(args.missing ?? [])].join(" "))).map(({ id, tool, schema }) => ({
              id, tool, parameters: toGeminiSchema(schema), provenance: "Pinned rakuraku-IFC member builder (MIT)",
            })),
          ],
          builders: builders.map((item) => {
            const fields = [...new Set([...(item.parameters ?? []), ...(item.geometry?.kind === "component" ? Object.keys(item.geometry.preset) : [])])]
              .filter((key): key is keyof typeof ComponentWire.shape => key in ComponentWire.shape);
            const shape = Object.fromEntries(fields.map((key) => [key, ComponentWire.shape[key]]));
            const schema = item.geometry?.kind === "recipe" ? z.object({ size: z.number().positive().optional(), rotation: z.number().optional() }) : z.object(shape);
            return { id: item.id, kind: item.geometry?.kind, type: item.geometry?.kind === "component" ? item.geometry.type : undefined,
              parameters: toGeminiSchema(schema) };
          }),
          count: concepts.length,
          concepts: concepts.map((c) => ({ id: c.id, term: c.term, category: c.category, geometry: c.geometry, definition: c.definition,
            provenance: "Studio-authored guidance; independent verification and professional review required",
            licence: "Studio-authored; project licence not specified here",
            references: c.sources ?? [],
            ...(aatFor(c.id) ? { aat: { id: aatFor(c.id)!.aat, attribution: AAT_ATTRIBUTION, licence: "ODC-By 1.0" } } : {}),
          })),
          blueprints: ref.blueprints.map((b) => ({ id: b.id, typology: b.typology, ifcClass: b.ifcClass })),
          monuments: monuments.map(({ id, name, place, built, style, material, components, source, metadataSource }) =>
            ({ id, name, place, built, style, material, components, source, metadataSource })),
          digest: [digest, ref.digest, describeMonuments(monuments)].filter(Boolean).join("\n\n"),
          knowledgeDigestBytes: bytes,
          truncated: false,
      };
      // Keep tool responses bounded as well as the narrative digest; remove lower-priority detail first.
      const size = () => new TextEncoder().encode(JSON.stringify(payload)).length;
      while (size() > 16_000 && payload.concepts.length) { payload.concepts.pop(); payload.truncated = true; }
      while (size() > 16_000 && payload.monuments.length) { payload.monuments.pop(); payload.truncated = true; }
      while (size() > 16_000 && payload.builders.length) { payload.builders.pop(); payload.truncated = true; }
      payload.count = payload.concepts.length;
      return { ok: true, data: { ...payload, retrievalPayloadBytes: new TextEncoder().encode(JSON.stringify(payload)).length } };
    },
  }),
  defineTool({
    name: "retrieve_reference_intelligence",
    description: "Retrieve curated architectural reference blueprints (Zones, Circulation, Structure, Levels 1-5 detailing) and IFC-aligned spatial rules.",
    schema: z.object({
      query: z.string().min(1).max(400),
      styles: z.array(z.string().max(40)).max(4).optional(),
      limit: z.number().int().min(1).max(4).optional(),
    }),
    run: (args) => {
      const ref = retrieveReferenceIntelligence(args.query, { styles: args.styles, limit: args.limit ?? 2, maxChars: 2200 });
      return { ok: true, data: ref };
    },
  }),
  defineTool({
    name: "create_spatial_program",
    description: "Validate and stage a general-purpose SpatialProgram (zones, functional spaces, adjacencies, vertical cores, environmental needs, and Levels 1-5 hierarchy) before writing geometry.",
    schema: z.object({ program: SpatialProgram }),
    run: (args, ctx) => {
      const parsed = SpatialProgram.safeParse(args.program);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      }
      const checked = validateSpatialProgram(parsed.data);
      if (!checked.ok) return { ok: false, error: checked.issues.join(" | ") };
      ctx.spatialProgram = parsed.data;
      return {
        ok: true,
        data: {
          typology: parsed.data.typology,
          spaceCount: parsed.data.spaces.length,
          totalTargetAreaM2: Math.round(parsed.data.spaces.reduce((s, x) => s + x.targetAreaM2, 0)),
          verticalCores: parsed.data.circulation.verticalCores,
        },
      };
    },
  }),
  defineTool({
    name: "inspect_spatial_program",
    description: "Evaluate whether the compiled 3D model fulfills the staged SpatialProgram (areas, circulation cores, entries, interior assemblies).",
    schema: emptySchema,
    run: (_args, ctx) => {
      const program = ctx.spatialProgram;
      if (!program) return { ok: false, error: "No spatial program has been staged yet." };
      if (!ctx.model) return { ok: true, data: { typology: program.typology,
        spaces: program.spaces.map(({ id, name, level, targetAreaM2, adjacentTo }) => ({ id, name, level, targetAreaM2, adjacentTo })) } };
      const result = evaluateSpatialFulfillment(program, ctx.model);
      return { ok: true, data: { ok: result.ok, coverageRatio: result.coverageRatio, spaces: result.spaces, findings: result.findings.slice(0, 6) } };
    },
  }),
  defineTool({
    name: "retrieve_precedents",
    description: "Retrieve documented architectural precedents (with Wikidata items) and compositional strategies matching the query and styles.",
    schema: z.object({
      query: z.string().min(1).max(400),
      styles: z.array(z.string().max(40)).max(4).optional(),
      limit: z.number().int().min(1).max(6).optional(),
    }),
    run: (args) => {
      const matches = precedentsForText(args.query, args.styles ?? [], args.limit ?? 3);
      return {
        ok: true,
        data: {
          count: matches.length,
          precedents: matches.map(({ precedent, reasons }) => ({
            id: precedent.id,
            name: precedent.name,
            wikidata: precedent.wikidata,
            built: precedent.built,
            place: precedent.place,
            reasons,
            strategies: precedent.strategies.map((s) => ({ strategy: s.strategy, goal: s.goal })),
          })),
          digest: describePrecedents(matches, 1200),
        },
      };
    },
  }),
  defineTool({
    name: "inspect_geometry",
    description: "Inspect the current model inventory. Supply wall ids for their exact endpoints and dimensions, or omit ids for an overview.",
    schema: z.object({ wallIds: z.array(z.string().max(60)).max(12).optional() }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet. Execute a construction program first." };
      const validation = validateGeometry(ctx.model);
      const m = ctx.model;
      return {
        ok: true,
        data: {
          summary: `${m.walls.length} walls, ${m.openings.length} openings, ${m.rooms?.length ?? 0} rooms and ${m.forms?.length ?? 0} forms in ${m.units}.`,
          elements: {
            levels: (m.levels ?? []).map((l) => ({ id: l.id, name: l.name, base: l.base, height: l.height })),
            wallIds: m.walls.slice(0, 40).map((w) => w.id),
            walls: (args.wallIds?.length ? m.walls.filter(({ id }) => args.wallIds!.includes(id)) : m.walls.slice(0, 8))
              .map(({ id, a, b, levelId, thickness, height }) => ({ id, a, b, levelId, thickness, height })),
            openingIds: m.openings.slice(0, 40).map((o) => ({ id: o.id, kind: o.kind, wallId: o.wallId })),
            roomIds: (m.rooms ?? []).slice(0, 30).map((r) => ({ id: r.id, label: r.label, levelId: r.levelId })),
            stairIds: (m.stairs ?? []).map((s) => ({ id: s.id, label: s.label })),
            formIds: (m.forms ?? []).slice(0, 40).map((f) => ({ id: f.id, label: f.label, kind: f.kind, role: f.role })),
          },
          validation: { ...validation, errors: validation.errors.slice(0, 6), warnings: validation.warnings.slice(0, 6) },
        },
      };
    },
  }),
  defineTool({
    name: "inspect_spatial_relationships",
    description: "Inspect hierarchical assemblies, vertical stacking (restsOn), storey footprints, and room-wall topology in the current model.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const m = ctx.model;
      return {
        ok: true,
        data: {
          levels: m.levels ?? [],
          assemblies: m.assemblies ?? [],
          footprints: (m.footprints ?? []).map((fp) => ({ id: fp.id, base: fp.base, height: fp.height, void: Boolean(fp.void), vertices: fp.outline.length })),
          rooms: (m.rooms ?? []).map((r) => ({ id: r.id, label: r.label, levelId: r.levelId, wallIds: r.wallIds })),
          restsOnGraph: (m.forms ?? []).filter((f) => f.restsOn).map((f) => ({ id: f.id, restsOn: f.restsOn, base: f.base })),
        },
      };
    },
  }),
  defineTool({
    name: "inspect_model_dimensions",
    description: "Compute overall width, depth, height, storey count, and element counts of the current compiled model.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const report = inspectModel(ctx.model, { reference: ctx.reference, aspect: ctx.aspect, spatialProgram: ctx.spatialProgram });
      return { ok: true, data: { dimensions: report.dimensions, units: ctx.model.units } };
    },
  }),
  defineTool({
    name: "inspect_component_relationships",
    description: "Inspect component extents, instance counts and support relationships. Supply element or assembly IDs to get the editable component parameters for a targeted correction.",
    schema: z.object({ selection: z.array(z.string().min(1).max(60)).min(1).max(12).optional() }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const scope = args.selection ? selectionScope(ctx.model, args.selection) : null;
      const matches = (ctx.model.forms ?? []).filter((form) => !scope || scope.has(form.id));
      if (scope && !matches.length) return { ok: false, error: "No parametric or mesh forms match those IDs." };
      const forms = (scope ? matches.slice(0, 12) : matches).map((form) => ({
        id: form.id,
        label: form.label,
        kind: form.kind,
        role: form.role,
        base: form.base,
        assemblyId: form.assemblyId,
        restsOn: form.restsOn,
        instanceCount: form.instances?.length ?? 1,
        semanticEditable: form.kind !== "mesh",
        ...(form.kind === "component" ? {
          componentType: form.component.type,
          ...(scope ? { parameters: form.component } : {}),
          extent: componentExtent(form.component),
          ...(form.component.type === "seating" ? { seats: seatingCapacity(form.component) } : {}),
        } : {}),
        ...(form.kind === "mesh" ? { sourceProgram: form.sourceProgram ?? null } : {}),
      }));
      return { ok: true, data: { formCount: matches.length, forms, truncated: matches.length > forms.length } };
    },
  }),
  defineTool({
    name: "inspect_selections",
    description: "Resolve the exact affected element scope (dependent storeys, rooms, assemblies, restsOn children) for selected element ids.",
    schema: z.object({ selection: z.array(z.string().min(1).max(60)).min(1).max(20) }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const scope = [...selectionScope(ctx.model, args.selection)];
      return { ok: true, data: { selection: args.selection, expandedScope: scope } };
    },
  }),
  defineTool({
    name: "create_architectural_program",
    description: "Stage the building structure. Model the perimeter, partitions, room outlines keyed by spatial program id, openings and levels before adding details. Include references, roof, materials and assumptions.",
    schema: z.object({ plan: ConstructionPlan }),
    run: (args, ctx) => {
      const parsed = ConstructionPlan.safeParse(args.plan);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      }
      const merged = withPendingDefinitions(parsed.data, ctx.pendingDefinitions);
      if (!merged.success) return { ok: false, error: merged.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      ctx.plan = merged.data;
      ctx.pendingDefinitions = [];
      return {
        ok: true,
        data: {
          title: merged.data.title,
          levels: merged.data.levels.length,
          masses: merged.data.masses?.length ?? 0,
          forms: merged.data.forms?.length ?? 0,
          programDefinitions: merged.data.programs?.definitions.length ?? 0,
          programInstances: merged.data.programs?.instances.length ?? 0,
          components: merged.data.components?.length ?? 0,
        },
      };
    },
  }),
  defineTool({
    name: "stage_construction_storey",
    description: "Append or revise one uncompiled storey by zero-based index. Keep spatial program ids. Optionally replace its outdoor areas and stairs arriving from the storey below. Omit either list to retain the existing entries.",
    schema: z.object({
      index: z.number().int().min(0).max(7), storey: ConstructionPlan.shape.levels.element,
      outdoorAreas: z.array(ConstructionPlan.shape.siteAreas.unwrap().element.omit({ level: true })).max(16).optional(),
      arrivalStairs: z.array(ConstructionPlan.shape.stairs.unwrap().element.omit({ from: true })).max(24).optional(),
    }),
    run: ({ index, storey, outdoorAreas, arrivalStairs }, ctx) => {
      if (!ctx.plan || ctx.model) return { ok: false, error: "Stage a primary construction plan before editing uncompiled storeys." };
      if (index > ctx.plan.levels.length) return { ok: false, error: "Storeys must be added in order without skipping an index." };
      if (index === 0 && arrivalStairs?.length) return { ok: false, error: "Stairs arriving from a lower storey require an upper storey index." };
      const levels = [...ctx.plan.levels];
      levels[index] = storey;
      const siteAreas = outdoorAreas ? [
        ...(ctx.plan.siteAreas ?? []).filter(({ level }) => (level ?? 0) !== index),
        ...outdoorAreas.map((area) => ({ ...area, level: index })),
      ] : ctx.plan.siteAreas;
      const stairs = arrivalStairs ? [
        ...(ctx.plan.stairs ?? []).filter(({ from }) => from !== index - 1),
        ...arrivalStairs.map((stair) => ({ ...stair, from: index - 1 })),
      ] : ctx.plan.stairs;
      const staged = ConstructionPlan.safeParse({ ...ctx.plan, levels, siteAreas, stairs });
      if (!staged.success) return { ok: false, error: staged.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") };
      ctx.plan = staged.data;
      return { ok: true, data: { index, storeys: levels.length, rooms: storey.rooms?.map(({ spaceId }) => spaceId) ?? [] } };
    },
  }),
  defineTool({
    name: "inspect_reusable_assemblies",
    description: "List reusable assembly definitions from the saved model or prior workspace models, or retrieve one by key. Set stage: true to stage a retrieved definition into the current construction program.",
    schema: z.object({ key: z.string().regex(/^[a-z][a-z0-9]{0,8}$/).optional(), stage: z.boolean().optional() }),
    run: (args, ctx) => {
      ctx.needsAssemblyTools = true;
      const merged = new Map<string, NonNullable<ConstructionPlan["programs"]>["definitions"][number]>();
      for (const d of [
        ...(ctx.savedDefinitions ?? []),
        ...(ctx.savedPlan?.programs?.definitions ?? []),
        ...(ctx.plan?.programs?.definitions ?? []),
        ...(ctx.pendingDefinitions ?? []),
      ]) {
        merged.set(d.key, d);
      }
      const definitions = [...merged.values()];
      if (!definitions.length) return { ok: false, error: "No saved reusable assembly definitions are available yet." };
      if (args.key) {
        const definition = merged.get(args.key);
        if (!definition) return { ok: false, error: "No saved assembly has that key." };
        const copy = structuredClone(definition);
        if (args.stage) {
          if (ctx.plan) {
            const existing = ctx.plan.programs?.definitions ?? [];
            const updated = [...existing.filter((d) => d.key !== copy.key), copy];
            if (updated.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
            ctx.plan = {
              ...ctx.plan,
              programs: { definitions: updated, instances: ctx.plan.programs?.instances ?? [] },
            };
          } else {
            const nextPending = [...(ctx.pendingDefinitions ?? []).filter((d) => d.key !== copy.key), copy];
            if (nextPending.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
            ctx.pendingDefinitions = nextPending;
          }
        }
        return { ok: true, data: { definition: copy, staged: Boolean(args.stage) } };
      }
      return { ok: true, data: { definitions: definitions.map(({ key, label, role, variables }) => ({ key, label, role, variables: variables ?? [] })) } };
    },
  }),
  defineTool({
    name: "create_reusable_assembly",
    description: "Validate and register or update a reusable parametric assembly definition in the staged architectural program.",
    schema: z.object({ definition: Programs.shape.definitions.element }),
    run: (args, ctx) => {
      const parsed = Programs.shape.definitions.element.safeParse(args.definition);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      }
      const definitionsByKey = new Map([...(ctx.savedDefinitions ?? []), ...(ctx.plan?.programs?.definitions ?? []),
        ...(ctx.pendingDefinitions ?? []), parsed.data].map((definition) => [definition.key, definition]));
      const checked = compileProgramsToForms({ definitions: [...definitionsByKey.values()],
        instances: [{ key: "preview", definition: parsed.data.key, at: [0, 0] }] }, ctx.model?.levels ?? [], 3.2, "proposed");
      if (checked.issues.length || !checked.forms.length) return { ok: false,
        error: checked.issues.slice(0, 4).join(" | ") || "A reusable assembly must compile to at least one component or form." };
      if (!ctx.plan) {
        const definitions = [...(ctx.pendingDefinitions ?? []).filter((item) => item.key !== parsed.data.key), parsed.data];
        if (definitions.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
        ctx.pendingDefinitions = definitions;
        return {
          ok: true,
          data: { staged: true, key: parsed.data.key, definitionCount: definitions.length },
        };
      }
      const existing = ctx.plan.programs?.definitions ?? [];
      const definitions = [...existing.filter((d) => d.key !== parsed.data.key), parsed.data];
      if (definitions.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
      ctx.plan = {
        ...ctx.plan,
        programs: { definitions, instances: ctx.plan.programs?.instances ?? [] },
      };
      return { ok: true, data: { registered: true, key: parsed.data.key, definitionCount: definitions.length } };
    },
  }),
  defineTool({
    name: "place_taj_dome_assembly",
    description: "Place the actual source-built Taj Mahal drum, dome, lotus crown and finial on a newly compiled model, scaled and positioned in metres.",
    schema: z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,38}$/), radius: z.number().positive().max(1000), center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]), base: z.number().min(0).max(100000) }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing the Taj assembly." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source assembly currently requires model units in metres." };
      let source: ReturnType<typeof canonicalTajAssembly>;
      try { source = canonicalTajAssembly(args); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the source assembly." }; }
      return placeSourceAssembly(ctx, source);
    },
  }),
  defineTool({
    name: "place_rakuraku_handrail",
    description: "Build and place the pinned rakuraku-IFC source handrail as selectable canonical rail and post parts on a newly compiled metre model.",
    schema: rakurakuHandrailParameters,
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing a handrail." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source handrail requires model units in metres." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuHandrail(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the handrail." }; }
    },
  }),
  defineTool({
    name: "place_rakuraku_window",
    description: "Place a source-built window frame, sash and glazing in a prepared opening on a newly compiled metre model. This does not cut the host wall.",
    schema: rakurakuWindowParameters,
    run: (args, ctx) => {
      if (ctx.model?.units !== "m") return { ok: false, error: "Construct a model in metres before placing the source window." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuWindow(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the window." }; }
    },
  }),
  defineTool({
    name: "place_rakuraku_folded_roof",
    description: "Place a pinned rakuraku-IFC folded metal roofing panel of one to three ribs on a newly compiled metre model. Place successive panels to cover a roof.",
    schema: rakurakuRoofParameters,
    run: (args, ctx) => {
      if (ctx.model?.units !== "m") return { ok: false, error: "Construct a model in metres before placing the roofing panel." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuRoof(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the roofing panel." }; }
    },
  }),
  defineTool({
    name: "place_rakuraku_parapet",
    description: "Place the pinned rakuraku-IFC parapet upstand and coping as selectable parts on a newly compiled metre model.",
    schema: rakurakuParapetParameters,
    run: (args, ctx) => {
      if (ctx.model?.units !== "m") return { ok: false, error: "Construct a model in metres before placing the parapet." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuParapet(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the parapet." }; }
    },
  }),
  defineTool({
    name: "place_taj_minaret_assembly",
    description: "Place the pinned Taj Mahal source minaret, including its balconies and chhatri, on a newly compiled model. Height and orientation are adapted in metres.",
    schema: tajMinaretParameters,
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing the Taj minaret." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source assembly currently requires model units in metres." };
      try { return placeSourceAssembly(ctx, canonicalTajMinaret(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the source assembly." }; }
    },
  }),
  defineTool({
    name: "place_taj_dome_shell",
    description: "Place the actual Taj Mahal upstream dome shell on a newly constructed model, scaled and positioned in metres. The source's separate crown, drum and finial are not included.",
    schema: z.object({ id: z.string().min(1).max(60), radius: z.number().positive().max(1000), center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]), base: z.number().min(0).max(100000) }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing the dome shell." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source dome placement currently requires model units in metres." };
      const form = buildTajDome(args);
      const operation: ModelOperation = { kind: "add_form", form };
      const result = applyOperations(ctx.model, [operation]);
      if (!result.ok) return { ok: false, error: result.refusals.map((item) => item.message).join(" | ") };
      ctx.model = { ...result.model, forms: result.model.forms?.map((item) => item.id === form.id ? { ...item, provenance: "derived" as const } : item) };
      recordAppliedOperations(ctx, [operation]);
      return { ok: true, data: { id: form.id, source: form.kind === "mesh" ? form.sourceProgram : undefined, scope: "dome shell only" } };
    },
  }),
  defineTool({
    name: "execute_construction_program",
    description: "Compile the staged ConstructionPlan into validated deterministic 3D geometry. Stage it with create_architectural_program first.",
    schema: z.object({ plan: ConstructionPlan.optional() }),
    declarationSchema: emptySchema,
    run: (args, ctx) => {
      let plan = ctx.plan;
      if (args.plan) {
        const parsed = ConstructionPlan.safeParse(args.plan);
        if (!parsed.success) {
          return { ok: false, error: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
        }
        const merged = withPendingDefinitions(parsed.data, ctx.pendingDefinitions);
        if (!merged.success) return { ok: false, error: merged.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
        plan = merged.data;
        ctx.plan = plan;
      }
      if (!plan) return { ok: false, error: "No construction plan has been created yet." };
      const checkedPlan = ConstructionPlan.safeParse(plan);
      if (!checkedPlan.success) return { ok: false, error: checkedPlan.error.issues.slice(0, 4).map(({ path, message }) => `${path.join(".")}: ${message}`).join(" | ") };
      plan = checkedPlan.data;
      const compiled = compileConstruction(plan, ctx.sourceCount, ctx.facts ?? []);
      if (!compiled.geometry) {
        return { ok: false, error: compiled.issues.join(" | ") || "Construction plan failed compilation." };
      }
      const model: Geometry = { ...compiled.geometry, ...(ctx.spatialProgram && !compiled.geometry.design ? { design: {
        typology: ctx.spatialProgram.typology, composition: "freeform", intent: ctx.spatialProgram.intent.slice(0, 240),
      } } : {}) };
      const report = inspectModel(model, { reference: ctx.reference, aspect: ctx.aspect, spatialProgram: ctx.spatialProgram });
      ctx.model = model;
      ctx.compiledPlan = structuredClone(plan);
      ctx.pendingDefinitions = [];
      ctx.compiledSpatialProgram = ctx.spatialProgram ? structuredClone(ctx.spatialProgram) : undefined;
      ctx.editsSinceCompilation = [];
      ctx.appliedOperations = [];
      return {
        ok: true,
        data: {
          warnings: compiled.issues,
          ...inspectionFeedback(report),
        },
      };
    },
  }),
  defineTool({
    name: "validate_geometry",
    description: "Run architectural & geometric self-inspection on the current 3D model (all 13 geometry, topology, intersection, level, roof, and detail checks).",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const report = inspectModel(ctx.model, { reference: ctx.reference, aspect: ctx.aspect, spatialProgram: ctx.spatialProgram });
      return { ok: true, data: report };
    },
  }),
  defineTool({
    name: "capture_model_viewpoints",
    description: "Render actual visual captures (PNG images) and return camera metadata for perspective, elevations, axonometric, aerial, or interior views of the current model so you can visually inspect your architecture.",
    schema: z.object({
      views: z.array(z.enum(["perspective", "front", "rear", "left", "right", "top", "axonometric", "isometric", "aerial", "interior", "human-eye", "sectional-perspective"])).min(1).max(4).optional(),
      renderImages: z.boolean().optional(),
    }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const station = interiorStation(ctx.model);
      const pref = ctx.model.sceneSettings?.preferredView;
      const preferredView = pref && pref in referenceViews ? (pref as ReferenceView) : undefined;
      const requestedViews: ReferenceView[] = args.views?.length
        ? args.views
        : preferredView
          ? [...new Set<ReferenceView>([preferredView, "perspective", "front", ...(station ? (["interior"] as const) : (["top"] as const))])]
          : station ? ["perspective", "front", "interior"] : ["perspective", "front", "top"];
      const renderImages = args.renderImages !== false;
      const rendered = renderImages ? renderModelViews(ctx.model, requestedViews) : [];
      return {
        ok: true,
        data: {
          capturedViews: rendered.map((r) => ({ view: r.view, label: r.label, width: r.width, height: r.height })),
          views: Object.entries(referenceViews).map(([id, spec]) => ({ id, ...spec })),
          interiorStation: station,
        },
        ...(rendered.length ? {
          _images: rendered.map((r) => ({ name: `${r.label} (${r.view})`, mimeType: "image/png" as const, data: r.pngBase64 })),
        } : {}),
      } as unknown as ToolCallResult;
    },
  }),
  defineTool({
    name: "compare_model_against_reference",
    description: "Compare the compiled 3D model proportionally against the reviewed reference sketch model and produce overlay alignment metrics.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      if (!ctx.reference) return { ok: false, error: "No reference SketchModel is attached to compare against." };
      const aspect = ctx.aspect ?? 1.333;
      const report = verifyAgainstReference(ctx.model, ctx.reference, aspect);
      const overlay = overlayFor(ctx.model, ctx.reference, aspect, report);
      return {
        ok: true,
        data: {
          metrics: report.metrics,
          findings: report.findings,
          overlayWallCount: overlay.walls.length,
          flaggedWallCount: overlay.walls.filter((w) => w.flagged).length,
        },
      };
    },
  }),
  defineTool({
    name: "apply_targeted_correction",
    description: "Apply validated, atomic targeted edit operations to fix defects in the current 3D model while protecting unrelated or confirmed elements.",
    schema: z.object({
      operations: z.array(WireOperation).min(1).max(12),
      selection: z.array(z.string().min(1).max(60)).max(12).optional(),
    }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const ops: ModelOperation[] = [];
      for (const wire of args.operations) {
        const checked = normaliseOperation(wire);
        if (!checked.ok) return { ok: false, error: checked.message };
        const op = checked.operation;
        if (op.kind === "add_program" && op.definitionKey && !ctx.model.programs?.definitions.some(({ key }) => key === op.definitionKey)) {
          const definition = [...(ctx.pendingDefinitions ?? []), ...(ctx.plan?.programs?.definitions ?? []), ...(ctx.savedDefinitions ?? [])]
            .find(({ key }) => key === op.definitionKey);
          ops.push(definition ? { ...op, definition } : op);
        } else ops.push(op);
      }
      const applied = applyOperations(ctx.model, ops, { selection: args.selection, provenance: "proposed" });
      if (!applied.ok) {
        return { ok: false, error: applied.refusals.map((r) => r.message).join(" | ") };
      }
      const review = { reference: ctx.reference, aspect: ctx.aspect, spatialProgram: ctx.compiledSpatialProgram ?? ctx.spatialProgram };
      const before = inspectModel(ctx.model, review);
      const after = inspectModel(applied.model, review);
      const regressed = before.spatial?.spaces.filter(({ id, missing }) => missing.length === 0 &&
        after.spatial?.spaces.some((space) => space.id === id && space.missing.length)) ?? [];
      if (regressed.length) return { ok: false, error: `This correction would undo fulfilled requirements for ${regressed.slice(0, 4).map(({ name }) => name).join(", ")}. Keep their geometry and connections intact.` };
      ctx.model = applied.model;
      recordAppliedOperations(ctx, ops);
      return {
        ok: true,
        data: {
          applied: applied.applied,
          beforeCounts: before.counts,
          ...inspectionFeedback(after),
        },
      };
    },
  }),
  defineTool({
    name: "configure_render_settings",
    description: "Configure lighting preset, solar azimuth/elevation, exposure, and preferred camera viewpoint on the current architectural model.",
    schema: z.object({
      lightingPreset: LightingPreset.optional(),
      sunAzimuthDeg: z.number().min(-180).max(360).optional(),
      sunElevationDeg: z.number().min(2).max(88).optional(),
      exposure: z.number().min(0.4).max(1.8).optional(),
      preferredView: z.string().trim().min(1).max(40).optional(),
    }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const operation: ModelOperation = { kind: "set_render_settings", ...args };
      const applied = applyOperations(ctx.model, [operation]);
      if (!applied.ok) return { ok: false, error: applied.refusals.map((r) => r.message).join(" | ") };
      ctx.model = applied.model;
      recordAppliedOperations(ctx, [operation]);
      return {
        ok: true,
        data: {
          sceneSettings: applied.model.sceneSettings,
          revision: applied.model.revision,
          summary: applied.applied[0]?.summary,
        },
      };
    },
  }),
];

const TOOL_MAP = new Map<string, AnyToolSpec>(TOOLS.map((tool) => [tool.name, tool]));

/** Gemini-compatible FunctionDeclaration list derived directly from Zod schemas. */
export const ARCHITECTURAL_TOOL_DECLARATIONS: FunctionDeclaration[] = TOOLS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parametersJsonSchema: toGeminiSchema(tool.declarationSchema ?? tool.schema),
}));

const chatStructureSchema = toGeminiSchema(z.object({ plan: ConstructionPlan.pick({
  title: true, references: true, levels: true, siteAreas: true, roof: true, materials: true, stairs: true, columns: true, assumptions: true,
}).partial({ assumptions: true }) }));

/** Chat exposes the operations needed for the current stage. Vision keeps the full DSL. */
export function chatToolDeclarations(ctx: ArchitecturalToolContext, canEdit: boolean) {
  const names = new Set(["list_available_components", "retrieve_architectural_knowledge", "retrieve_reference_intelligence", "retrieve_precedents"]);
  if (ctx.reference || ctx.analysis) names.add("inspect_reference");
  if (ctx.model) {
    for (const tool of ["inspect_geometry", "inspect_spatial_program", "inspect_spatial_relationships", "inspect_model_dimensions",
      "inspect_component_relationships", "inspect_selections", "capture_model_viewpoints", "validate_geometry"]) names.add(tool);
    if (canEdit) {
      for (const tool of ["apply_targeted_correction", "configure_render_settings", "inspect_reusable_assemblies"]) names.add(tool);
      if (!ctx.spatialProgram) names.add("create_spatial_program");
    }
  } else if (canEdit) {
    names.add("create_spatial_program");
    names.add("inspect_reusable_assemblies");
    if (ctx.spatialProgram || ctx.plan) {
      names.add("inspect_spatial_program");
      if (!ctx.plan) names.add("create_architectural_program");
      else for (const tool of ["execute_construction_program", "stage_construction_storey", "create_architectural_program"]) names.add(tool);
    }
  }
  if (canEdit && ctx.needsAssemblyTools) {
    names.add("create_reusable_assembly");
  }
  if (canEdit && ctx.model) for (const name of ctx.requestedSourceTools ?? []) names.add(name);
  return ARCHITECTURAL_TOOL_DECLARATIONS.filter((tool) => names.has(tool.name ?? "")).map((tool) =>
    tool.name === "create_architectural_program" && !ctx.sourceCount ? { ...tool, parametersJsonSchema: chatStructureSchema } : tool);
}

/** Deterministic dispatcher executing one architectural tool call with schema validation. */
export function executeArchitecturalTool(name: string, rawArgs: unknown, ctx: ArchitecturalToolContext): ToolCallResult {
  const tool = TOOL_MAP.get(name);
  if (!tool) return { ok: false, error: `Unknown architectural tool "${name}".` };
  const parsed = tool.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 4).map(({ path, message }) =>
      path.length ? `${path.join(".")}: ${message}` : message,
    );
    return { ok: false, error: `${name}: ${issues.join(" | ")}` };
  }
  const out = tool.run(parsed.data, ctx);
  return "ok" in out && typeof out.ok === "boolean" ? out as ToolCallResult : { ok: true, data: out };
}
