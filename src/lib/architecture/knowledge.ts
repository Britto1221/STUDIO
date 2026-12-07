import { COMPONENT_LENGTHS, type ComponentSpec, type ComponentWire } from "../geometry/component-schema";
import type { Form } from "../geometry/form-schema";
import { ELEMENTS } from "./concepts/elements";
import { FORMS, PRINCIPLES, TYPOLOGIES } from "./concepts/principles";
import { STYLES } from "./concepts/styles";
import { exteriorGuidance } from "./exterior-guidance";
import { ASSEMBLY_CONCEPTS } from "./concepts/assemblies";
import { SYSTEM_CONCEPTS } from "./concepts/systems";
import { DESIGN_PRACTICE } from "./concepts/design-practice";
import { ARCHITECTURAL_REFERENCES } from "./concepts/architects";
import AAT from "./data/aat.json";
import { Concept, type GeometryMapping } from "./schema";

// The Architectural Knowledge Engine: a local, searchable library of architectural concepts and the bridge from
// words (professional or everyday) to Studio's buildable geometry. Pure and deterministic. Only the concepts a
// request needs are retrieved, so a Gemini request carries a few hundred tokens of knowledge, never the library.

export const CONCEPTS: Concept[] = [...STYLES, ...ELEMENTS, ...PRINCIPLES, ...FORMS, ...TYPOLOGIES, ...ASSEMBLY_CONCEPTS, ...SYSTEM_CONCEPTS, ...DESIGN_PRACTICE, ...ARCHITECTURAL_REFERENCES];
const BY_ID = new Map(CONCEPTS.map((concept) => [concept.id, concept]));

export const STYLE_IDS = STYLES.map(({ id }) => id) as [string, ...string[]];
export const PRINCIPLE_IDS = PRINCIPLES.map(({ id }) => id) as [string, ...string[]];
/** Concepts Studio can place as geometry by name: a single component preset or a multi-part recipe. */
export const BUILDABLE_IDS = CONCEPTS.filter(({ geometry }) => geometry?.kind === "component" || geometry?.kind === "recipe").map(({ id }) => id) as [string, ...string[]];

export function concept(id: string): Concept | undefined {
  return BY_ID.get(id);
}

// ------------------------------------------------------------------ Getty AAT

/** A Studio concept's Getty Art & Architecture Thesaurus entry: id, preferred label, English alternates, broader term. */
export type AatEntry = { aat: string; label: string; alt: string[]; broader?: string };
const AAT_ENTRIES = AAT.concepts as Record<string, AatEntry>;
/** Required ODC-By attribution for the AAT data, shown wherever AAT terms are. */
export const AAT_ATTRIBUTION = AAT.attribution;
export const aatFor = (id: string): AatEntry | undefined => AAT_ENTRIES[id];
/** An AAT label without its qualifier: "drums (wall components)" reads "drums". */
const bareLabel = (label: string) => label.replace(/\s*\([^)]*\)\s*$/, "");

// ------------------------------------------------------------------ search

/** Lower case, accents removed, punctuation to spaces, simple plurals reduced: "Louvres" and "louvre" match. */
export function normalise(text: string): string[] {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).map(singular);
}
function singular(word: string) {
  if (word.length <= 3 || word.endsWith("ss") || word.endsWith("us")) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

type Phrase = { tokens: string[]; id: string };
const OWN_PHRASES: Phrase[] = CONCEPTS.flatMap(({ id, term, synonyms }) =>
  [...new Set([term, ...synonyms, id.replace(/-/g, " ")].map((item) => normalise(item).join(" ")))]
    .filter(Boolean).map((phrase) => ({ tokens: phrase.split(" "), id })));
// AAT preferred and alternate labels widen recognition ("meshrebeeyeh", "stalactite work", "cradle vaults"), except
// inverted index forms ("arches, pointed") and any phrase Studio already gives another concept.
const OWN = new Map(OWN_PHRASES.map(({ tokens, id }) => [tokens.join(" "), id]));
const AAT_PHRASES: Phrase[] = Object.entries(AAT_ENTRIES).filter(([id]) => BY_ID.has(id)).flatMap(([id, entry]) =>
  [...new Set([bareLabel(entry.label), ...entry.alt].filter((label) => !/[,()]/.test(label)).map((label) => normalise(label).join(" ")))]
    .filter((phrase) => phrase && (OWN.get(phrase) ?? id) === id && !OWN.has(phrase)).map((phrase) => ({ tokens: phrase.split(" "), id })));
const PHRASES: Phrase[] = [...OWN_PHRASES, ...AAT_PHRASES];
const BY_FIRST = new Map<string, Phrase[]>();
for (const phrase of PHRASES) {
  const list = BY_FIRST.get(phrase.tokens[0]) ?? [];
  list.push(phrase);
  BY_FIRST.set(phrase.tokens[0], list);
}

export type Match = { concept: Concept; phrase: string; start: number };

/**
 * Concepts named in free text, professional or ordinary ("bulbous dome", "jali", "sun breakers"). The longest
 * phrase wins where phrases overlap, so "onion dome" is an onion dome and not also a plain dome.
 */
export function findConcepts(text: string): Match[] {
  const tokens = normalise(text);
  const candidates: { phrase: Phrase; start: number }[] = [];
  tokens.forEach((token, start) => {
    for (const phrase of BY_FIRST.get(token) ?? []) {
      if (phrase.tokens.every((word, k) => tokens[start + k] === word)) candidates.push({ phrase, start });
    }
  });
  candidates.sort((a, b) => b.phrase.tokens.length - a.phrase.tokens.length || a.start - b.start);
  const taken = new Set<number>();
  const found = new Map<string, Match>();
  for (const { phrase, start } of candidates) {
    const span = phrase.tokens.map((_, k) => start + k);
    if (span.some((i) => taken.has(i))) continue;
    span.forEach((i) => taken.add(i));
    if (!found.has(phrase.id)) found.set(phrase.id, { concept: BY_ID.get(phrase.id)!, phrase: phrase.tokens.join(" "), start });
  }
  return [...found.values()].sort((a, b) => a.start - b.start);
}

/** A secondary, unambiguous spelling suggestion. Normalized aliases and exact phrases always take priority. */
function spellingHint(text: string) {
  const requested = normalise(text).filter((word) => word.length >= 6);
  const edit = (a: string, b: string) => {
    if (a === b || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
    const short = a.length <= b.length ? a : b, long = a.length <= b.length ? b : a;
    const i = [...short].findIndex((char, index) => char !== long[index]);
    if (i < 0) return long.length !== short.length;
    return short.slice(i + Number(short.length === long.length)) === long.slice(i + 1);
  };
  for (const word of requested.slice(0, 12)) {
    const matches = new Set((BY_FIRST.get(word) ?? []).filter((p) => p.tokens.length === 1).map(({ id }) => id));
    if (matches.size) continue;
    const candidates = new Set(PHRASES.flatMap(({ tokens, id }) =>
      tokens.length === 1 && edit(word, tokens[0]) ? [id] : []));
    if (candidates.size === 1) return [...candidates][0];
  }
}

// ------------------------------------------------------------------ retrieval for prompts

function describeMapping(mapping: GeometryMapping): string {
  switch (mapping.kind) {
    case "component": {
      const fields = Object.entries(mapping.preset).filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `${k} ${Array.isArray(v) ? JSON.stringify(v) : v}`).join(", ");
      return `component ${mapping.type}${fields ? ` (${fields})` : ""}${mapping.sizeMeans ? `. Concept size is the ${mapping.sizeMeans} in metres.` : ""}`;
    }
    case "recipe": return `concept recipe, size = ${mapping.sizeMeans} (≈${mapping.size} m): ${mapping.parts.map((p) => `${p.label} = ${p.type}${p.on ? ` on ${mapping.parts.find((q) => q.key === p.on)?.label}` : ""}`).join("; ")}`;
    case "form": return `${mapping.form}: ${mapping.how}`;
    case "native": return mapping.how;
    case "composition": return mapping.how;
    case "approximate": return `approximated by ${mapping.using}; ${mapping.limitation}`;
  }
}

/** One compact line per concept, written for a model that must turn it into construction operations. */
export function describeConcept(item: Concept): string {
  if (item.profile) {
    const p = item.profile;
    return `STYLE ${item.term} [${item.id}]: ${p.forms} Plan: ${p.plan} Openings: ${p.openings} Façade: ${p.facade} Roofs: ${p.roofs} Symmetry: ${p.symmetry}. `
      + `Typical (use only if the design shows or needs them): ${p.elements.map((id) => BY_ID.get(id)?.term ?? id).join(", ")}. `
      + `Foreign to it: ${p.avoid.map((id) => BY_ID.get(id)?.term ?? id).join(", ") || "none"}. Materials: ${p.materials.join(", ")}. Modelling: ${p.modelling}`;
  }
  const build = item.geometry ? ` Build: ${describeMapping(item.geometry)}` : "";
  const rel = item.relations ? Object.entries(item.relations).map(([k, ids]) => `${k} ${ids!.map((id) => BY_ID.get(id)?.term ?? id).join("/")}`).join("; ") : "";
  return `${item.term} [${item.id}, ${item.category}]: ${item.definition}${build}${rel ? ` Relations: ${rel}.` : ""}`
    + (item.placement ? ` Placement: ${item.placement}` : "") + (item.check ? ` Check: ${item.check}` : "")
    + (item.limits ? ` Limit: ${item.limits}` : "");
}

export type Retrieved = { concepts: Concept[]; digest: string };

/**
 * Knowledge relevant to a request: the concepts it names, plus concepts explicitly asked for (styles read from a
 * model, the selected element's concept). Bounded by count and characters to keep requests within free-tier quotas.
 */
export function retrieveKnowledge(text: string, options: { include?: string[]; limit?: number; maxChars?: number } = {}): Retrieved {
  const limit = options.limit ?? 10, maxChars = options.maxChars ?? 3600;
  const ids = [...new Set([...(options.include ?? []), ...findConcepts(text).map(({ concept }) => concept.id)])];
  const concepts: Concept[] = [];
  const lines: string[] = [];
  let used = 0;
  for (const id of ids) {
    const item = BY_ID.get(id);
    if (!item || concepts.length >= limit) continue;
    const line = describeConcept(item);
    if (used + line.length > maxChars) continue;
    concepts.push(item);
    lines.push(line);
    used += line.length + 1;
  }
  return { concepts, digest: lines.join("\n") };
}

// ------------------------------------------------------------------ identifying modelled elements

/** The concepts a placed component is an instance of, most specific first: "what is this called?" */
export function conceptsForComponent(spec: ComponentSpec): Concept[] {
  const ids: string[] = [];
  switch (spec.type) {
    case "dome": ids.push(({ onion: "onion-dome", pointed: "pointed-dome", elliptical: "ellipsoidal-dome", faceted: "geodesic-dome", hemispherical: spec.ribs ? "ribbed-dome" : "hemispherical-dome" })[spec.profile]); break;
    case "drum": ids.push("dome-drum", `${spec.arch ?? "semicircular"}-arch`); break;
    case "tower": ids.push(spec.balconies?.length ? "minaret" : spec.sides === 4 && spec.cap === "cone" && spec.topRadius < spec.radius * 0.8 ? "obelisk" : "tower"); break;
    case "arcade": ids.push("arcade", `${spec.arch}-arch`); break;
    case "gateway": ids.push(spec.blind && spec.depth >= spec.width * 0.3 ? "iwan" : spec.blind ? "pishtaq" : "monumental-gateway", `${spec.arch}-arch`); break;
    case "vault": ids.push(({ barrel: "barrel-vault", pointed: "pointed-vault", groin: "groin-vault", ribbed: "ribbed-vault", cloister: "cloister-vault" })[spec.shape]); break;
    case "plinth": ids.push(spec.steps >= 3 && spec.stepHeight >= 2 ? "ziggurat" : "plinth"); break;
    case "colonnade": ids.push(spec.ring ? "rotunda" : "colonnade", spec.order === "lotus" ? "lotus-column" : spec.order === "plain" ? "column-shaft" : spec.order); break;
    case "spire": ids.push(spec.shape === "finial" ? "finial" : spec.height < 4 ? "pinnacle" : "spire"); break;
    case "moulding": ids.push(spec.profile === "chhajja" ? "chhajja" : spec.profile === "crenellation" ? "crenellation" : "cornice"); break;
    case "screen": ids.push(spec.pattern === "balusters" ? "balustrade" : spec.pattern === "tracery" ? "tracery" : spec.pattern === "grid" ? "mashrabiya" : "jaali"); break;
    case "buttress": ids.push(spec.flying ? "flying-buttress" : "buttress"); break;
    case "seating": ids.push("seating-block"); break;
    case "truss": ids.push("truss"); break;
    case "canopy": ids.push("overhang"); break;
    case "louver": ids.push("brise-soleil"); break;
    case "balcony": ids.push("balcony"); break;
    case "skylight": ids.push("daylighting"); break;
    case "staircase": ids.push("staircase"); break;
    case "ramp": ids.push("universal-access"); break;
    case "furniture": ids.push("human-clearance"); break;
    case "fixture": ids.push(spec.shape === "acoustic-baffle" ? "acoustic-baffle" : "equipment-access"); break;
    case "landscape": ids.push("landscaped-plaza"); break;
  }
  return ids.map((id) => BY_ID.get(id)).filter((item): item is Concept => Boolean(item));
}

/** The concept a model form most likely is, for explanation and retrieval. */
export function conceptsForForm(form: Form): Concept[] {
  if (form.kind === "component") return conceptsForComponent(form.component);
  const byRole: Partial<Record<Form["role"], string>> = {
    canopy: "overhang", balcony: "balcony", screen: "louvers", shell: "freeform-shell", roof: "freeform-shell",
    rail: "balustrade", truss: "truss", bridge: "skybridge", atrium: "atrium",
  };
  const byKind = {
    sweep: "swept-profile", loft: "lofted-envelope", revolve: "revolved-profile",
    extrude: "extruded-form", mesh: "freeform-shell",
  } as const;
  return [byRole[form.role], byKind[form.kind]].map((id) => (id ? BY_ID.get(id) : undefined)).filter((item): item is Concept => Boolean(item));
}

/** Bounded retrieval from the actual model and project context, without treating context as instructions. */
export function retrieveContextualKnowledge(input: {
  query: string;
  include?: string[];
  requirements?: string[];
  typology?: string;
  styles?: string[];
  selectedForms?: Form[];
  missing?: string[];
  findings?: string[];
  limit?: number;
  maxChars?: number;
}): Retrieved & { builders: Concept[]; bytes: number } {
  const selected = (input.selectedForms ?? []).flatMap(conceptsForForm).map(({ id }) => id);
  const requested = findConcepts(input.query).map(({ concept }) => concept.id);
  const spelling = requested.length ? undefined : spellingHint(input.query);
  const contextualText = [input.typology ?? "", ...(input.styles ?? []), ...(input.requirements ?? []),
    ...(input.missing ?? []), ...(input.findings ?? [])].join(" ");
  const contextual = findConcepts(contextualText).map(({ concept }) => concept.id);
  const explicit = [...new Set([...selected, ...(input.include ?? []).filter((id) => BY_ID.has(id)),
    ...requested, ...(spelling ? [spelling] : []), ...contextual])];
  const related = explicit.flatMap((id) => BY_ID.get(id)?.related ?? []);
  const ids = [...new Set([...explicit, ...related])];
  const concepts = ids.map((id) => BY_ID.get(id)).filter((item): item is Concept => Boolean(item)).slice(0, Math.max(0, input.limit ?? 8));
  const builders = concepts.filter(({ geometry }) => geometry?.kind === "component" || geometry?.kind === "recipe");
  const maxChars = input.maxChars ?? 2400;
  const hints = builders.map((item) => {
    const mapping = item.geometry!;
    const kind = mapping.kind === "component" ? mapping.type : "recipe";
    const parameters = item.parameters?.length ? item.parameters.join(", ") : "see component parameters";
    const defaults = mapping.kind === "component"
      ? Object.entries(mapping.preset)
        .filter(([, v]) => typeof v === "number" || typeof v === "string")
        .slice(0, 4)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ")
      : "";
    const compact = `BUILD ${item.id}: ${kind}; parameters: ${parameters}.`;
    const rich = defaults ? `BUILD ${item.id}: ${kind}; parameters: ${parameters} (typical: ${defaults}).` : compact;
    return rich.length <= maxChars ? rich : compact;
  });
  const lines = [...hints, ...(input.typology ? [exteriorGuidance(input.typology)] : []), ...concepts.map(describeConcept)];
  const accepted: string[] = [];
  for (const line of lines) if ([...accepted, line].join("\n").length <= maxChars) accepted.push(line);
  const digest = accepted.join("\n");
  return { concepts, builders, digest, bytes: new TextEncoder().encode(digest).length };
}

// ------------------------------------------------------------------ concepts to plan components

const LENGTH_FIELDS = new Set([...COMPONENT_LENGTHS, "span"]);
type WireLike = Partial<Omit<ComponentWire, "type">>;

function scaleWire(preset: WireLike, k: number): WireLike {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(preset)) {
    if (typeof value === "number" && LENGTH_FIELDS.has(key)) out[key] = value * k;
    else if (key === "balconies" && Array.isArray(value)) out[key] = (value as { height: number; projection: number }[]).map((b) => ({ height: b.height * k, projection: b.projection * k }));
    else if (key === "outline" && Array.isArray(value)) out[key] = (value as [number, number][]).map(([x, y]) => [x * k, y * k]);
    else out[key] = value;
  }
  return out as WireLike;
}

export type ConceptUse = {
  concept: string; label: string; at: [number, number];
  /** Characteristic size in metres when the mapping defines one, otherwise a preset multiplier. */
  size?: number; rotation?: number; level?: number; offset?: number; on?: string; assembly?: string;
  mirror?: "none" | "x" | "y" | "xy"; radial?: number; about?: [number, number];
  /** Named choices that override the preset: arch shape, dome profile, column order, pattern. */
  arch?: ComponentWire["arch"]; shape?: ComponentWire["shape"];
  finish?: { material: string; color?: string }; visibleIn?: number[];
};
export type ExpandedComponent = WireLike & {
  type: ComponentWire["type"]; label: string; at: [number, number]; rotation?: number; level?: number; offset?: number; on?: string; assembly?: string;
  mirror?: ConceptUse["mirror"]; radial?: number; about?: [number, number]; finish?: ConceptUse["finish"]; visibleIn?: number[];
};

/**
 * Expands a named concept into plan components: one for a preset, several linked by `on` for a recipe (a chhatri
 * is a base, a ring of columns on it and a dome on the columns). Overrides apply to the parts that take them.
 */
export function expandConcept(use: ConceptUse): { ok: true; components: ExpandedComponent[] } | { ok: false; message: string } {
  const item = BY_ID.get(use.concept);
  const mapping = item?.geometry;
  if (!item || !mapping || (mapping.kind !== "component" && mapping.kind !== "recipe")) {
    return { ok: false, message: `${use.concept} is not a concept Studio can place by name.` };
  }
  const shared = {
    rotation: use.rotation, mirror: use.mirror, radial: use.radial, about: use.about, finish: use.finish, visibleIn: use.visibleIn,
    ...(use.assembly ? { assembly: use.assembly } : {}),
  };
  const override = (type: ComponentWire["type"], preset: WireLike): WireLike => ({
    ...preset,
    ...(use.arch && ["arcade", "gateway", "drum", "screen"].includes(type) ? { arch: use.arch } : {}),
    ...(use.shape && preset.shape !== undefined ? { shape: use.shape } : {}),
  });
  if (mapping.kind === "component") {
    const scaled = scaleWire(mapping.preset, use.size && mapping.size ? use.size / mapping.size : use.size ?? 1);
    return { ok: true, components: [{ type: mapping.type, ...override(mapping.type, scaled), label: use.label, at: use.at,
      level: use.level, offset: use.offset, on: use.on, ...shared }] };
  }
  const size = use.size ?? mapping.size;
  const turn = ((use.rotation ?? 0) * Math.PI) / 180;
  const labelOf = (key: string) => `${use.label} ${mapping.parts.find((p) => p.key === key)!.label}`;
  const components = mapping.parts.map((p): ExpandedComponent => {
    const [dx, dy] = (p.at ?? [0, 0]).map((v) => v * size);
    const at: [number, number] = [use.at[0] + dx * Math.cos(turn) - dy * Math.sin(turn), use.at[1] + dx * Math.sin(turn) + dy * Math.cos(turn)];
    return {
      type: p.type, ...override(p.type, scaleWire(p.preset, size)), label: labelOf(p.key), at, ...shared,
      rotation: (use.rotation ?? 0) + (p.rotation ?? 0),
      ...(p.on ? { on: labelOf(p.on) } : { level: use.level, offset: use.offset, on: use.on }),
    };
  });
  return { ok: true, components };
}
