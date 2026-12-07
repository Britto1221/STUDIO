import { z } from "zod";
import { COMPONENT_TYPES, ComponentWire } from "../geometry/component-schema";
import { MATERIAL_NAMES, type MaterialName } from "../model/materials";
import { COMPOSITIONS } from "./compositions";

// The architectural knowledge schema. Every concept is original Studio editorial wording; nothing is copied from
// a glossary or textbook. A concept says what the thing is, how it relates to other things, and how Studio can
// build it: as a parametric component, a multi-part recipe, a form method, a native element, a composition rule,
// or an honest approximation with its limitation.

export const CATEGORIES = [
  "style", "typology", "massing", "element", "arch", "dome", "vault", "order", "column-part", "contemporary", "principle", "form", "architectural-reference",
] as const;
export type Category = (typeof CATEGORIES)[number];

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const material = z.enum(MATERIAL_NAMES as [MaterialName, ...MaterialName[]]);
/** A component preset: wire fields without the type. Lengths in a recipe are multiples of the recipe's size. */
const preset = ComponentWire.omit({ type: true }).partial();

export const RecipePart = z.object({
  key: id, label: text(40), type: z.enum(COMPONENT_TYPES), preset,
  /** Another part of the same recipe this part stands on. */
  on: id.optional(),
  /** Plan offset from the recipe's origin, in multiples of size, before the recipe's rotation. */
  at: z.tuple([z.number(), z.number()]).optional(),
  rotation: z.number().optional(),
});
export type RecipePart = z.infer<typeof RecipePart>;

export const GeometryMapping = z.discriminatedUnion("kind", [
  /** One parametric component; preset lengths are in metres for a typical instance. */
  z.object({ kind: z.literal("component"), type: z.enum(COMPONENT_TYPES), preset, size: z.number().positive().optional(), sizeMeans: text(60).optional() }),
  /** A hierarchical assembly of components, scaled by a characteristic size (metres) the user or planner gives. */
  z.object({ kind: z.literal("recipe"), size: z.number().positive(), sizeMeans: text(60), parts: z.array(RecipePart).min(2).max(8) }),
  z.object({ kind: z.literal("form"), form: z.enum(["sweep", "loft", "revolve", "extrude", "mesh"]), how: text(220) }),
  z.object({ kind: z.literal("native"), element: z.enum(["wall", "curved-wall", "glazed-wall", "opening", "slab", "void", "roof", "column", "stair", "pergola", "level", "partition"]), how: text(220) }),
  z.object({ kind: z.literal("composition"), composition: z.enum(COMPOSITIONS).optional(), how: text(260) }),
  /** Not built exactly: what Studio uses instead, and what is lost. */
  z.object({ kind: z.literal("approximate"), using: text(160), limitation: text(220) }),
]);
export type GeometryMapping = z.infer<typeof GeometryMapping>;

export const StyleProfile = z.object({
  period: text(80), region: text(100),
  forms: text(260), plan: text(200), proportions: text(200), roofs: text(160), openings: text(200),
  facade: text(220), ornament: text(200), structure: text(160),
  /** How strictly the language keeps symmetry. Guidance for completion, never a rule that overrides the user. */
  symmetry: z.enum(["strict", "strong", "relaxed", "free"]),
  /** Characteristic concepts: what the style commonly uses. Never added just because the style is named. */
  elements: z.array(id).max(16),
  /** Concepts that would read as foreign to the style. */
  avoid: z.array(id).max(10),
  materials: z.array(material).min(1).max(5),
  /** How to model it with Studio's operations. */
  modelling: text(300),
});
export type StyleProfile = z.infer<typeof StyleProfile>;

export const Concept = z.object({
  id, term: text(60), synonyms: z.array(text(60)).max(14), category: z.enum(CATEGORIES),
  definition: text(280),
  styles: z.array(id).max(12).optional(),
  related: z.array(id).max(10).optional(),
  geometry: GeometryMapping.optional(),
  relations: z.object({
    restsOn: z.array(id).max(6).optional(), supports: z.array(id).max(6).optional(),
    partOf: z.array(id).max(6).optional(), contains: z.array(id).max(8).optional(),
  }).optional(),
  parameters: z.array(text(40)).max(10).optional(),
  materials: z.array(material).max(5).optional(),
  principles: z.array(id).max(6).optional(),
  placement: text(260).optional(),
  check: text(260).optional(),
  sources: z.array(z.url()).max(4).optional(),
  limits: text(220).optional(),
  profile: StyleProfile.optional(),
});
export type Concept = z.infer<typeof Concept>;

/** Provenance of the library: original wording, written for Studio. */
export const KNOWLEDGE_SOURCE = "Studio architectural knowledge library: original editorial definitions written for this application. Terminology follows common architectural usage; no third-party text is reproduced.";
