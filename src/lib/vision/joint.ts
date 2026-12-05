import { z } from "zod";
import { kindOfLabel } from "./recognition";
import { Analysis, type Element } from "./schemas";

// Joint reading across references. One model pass sees every reference together, after each plan has been
// recognised, and states how the references relate: which drawing shows which floor or façade, and which element
// in one reference is the same element in another. This module checks every claim against the elements the
// references actually contain. A link is kept only when it is one-to-one, between two different references, between
// elements of the same kind and on compatible floors. Anything else is reported, never merged.

const VIEWS = ["plan", "elevation", "section", "perspective", "axonometric", "detail", "photo", "unknown"] as const;
export const JOINT_RELATIONS = ["same_element", "above", "below", "shown_in_elevation", "cut_by_section"] as const;

export const JointReading = z.object({
  references: z.array(z.object({
    imageIndex: z.number().int().min(0).max(11),
    view: z.enum(VIEWS),
    level: z.string().max(60).nullable(),
    side: z.enum(["front", "rear", "left", "right"]).nullable(),
    role: z.enum(["primary", "supplementary", "duplicate", "detail"]),
    evidence: z.string().max(240),
  })).max(12),
  correspondences: z.array(z.object({
    a: z.string().max(60),
    b: z.string().max(60),
    relation: z.enum(JOINT_RELATIONS),
    evidence: z.string().max(200),
  })).max(60),
  /** Floors named across all references, lowest first. */
  levels: z.array(z.string().max(60)).max(8),
  planRegistrations: Analysis.shape.planRegistrations,
  summary: z.string().max(400),
});
export type JointReading = z.infer<typeof JointReading>;

/** The compact element list the joint pass is shown, per reference. */
export function jointInventory(analysis: Analysis): string {
  const lines = analysis.elements.slice(0, 120).map((element) => {
    const at = element.region ? ` near (${(element.region.x + element.region.w / 2).toFixed(2)}, ${(element.region.y + element.region.h / 2).toFixed(2)})` : "";
    return `reference ${(element.imageIndex ?? 0) + 1}: ${element.id} "${element.label}" (${element.type})${element.level ? `, ${element.level}` : ""}${at}`;
  });
  const sources = (analysis.sources ?? []).map((source) => `reference ${source.imageIndex + 1} read so far as ${source.view}${source.level ? `, ${source.level}` : ""}`);
  return [...sources, ...lines].join("\n");
}

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const kindOf = (element: Element) => kindOfLabel(`${element.type} ${element.label}`) ?? norm(element.type);

export type JointResult = { analysis: Analysis; linked: number; refused: string[] };

/**
 * Applies a joint reading. Same-element links become a shared id (the lower reference's id), which is how the
 * sketch model and the building place one reference against another. Other relations become relationship notes.
 */
export function applyJointReading(analysis: Analysis, reading: JointReading): JointResult {
  const refused: string[] = [];
  const conflicts = [...analysis.conflicts];
  const relationships = [...analysis.relationships];
  const count = Math.max(1, ...(analysis.sources ?? []).map((s) => s.imageIndex + 1), ...analysis.elements.map((e) => (e.imageIndex ?? 0) + 1));

  // Source classification: fill what the header left open; report a disagreement instead of overwriting.
  const sources = (analysis.sources ?? []).map((source) => ({ ...source }));
  for (const item of reading.references) {
    if (item.imageIndex >= count) continue;
    const source = sources.find((s) => s.imageIndex === item.imageIndex);
    if (!source) {
      sources.push({ imageIndex: item.imageIndex, view: item.view, level: item.level ?? "", sameDrawingAs: null, sameBuildingAs: null, side: item.side, evidence: item.evidence.slice(0, 240) });
      continue;
    }
    if (source.view === "unknown") source.view = item.view;
    else if (item.view !== "unknown" && item.view !== source.view) {
      conflicts.push({ description: `Reference ${item.imageIndex + 1} reads as a ${source.view} in the first reading and as a ${item.view} when all references are read together.`, severity: "medium" });
    }
    if (!source.level && item.level) source.level = item.level;
    if (!source.side && item.side) source.side = item.side;
  }
  sources.sort((a, b) => a.imageIndex - b.imageIndex);
  const isPlan = (index: number) => sources.find((item) => item.imageIndex === index)?.view === "plan"
    || analysis.layouts?.some((item) => item.imageIndex === index);
  const registrations = reading.planRegistrations?.filter(({ from, to }) => from !== to && isPlan(from) && isPlan(to));

  const byId = new Map<string, Element[]>();
  for (const element of analysis.elements) byId.set(element.id, [...(byId.get(element.id) ?? []), element]);
  const single = (id: string) => {
    const found = byId.get(id);
    return found && found.length === 1 ? found[0] : null;
  };
  const levelOf = (element: Element) => norm(element.level || sources.find((s) => s.imageIndex === (element.imageIndex ?? 0))?.level || "");

  const rename = new Map<string, string>();
  const usedPairs = new Set<string>();
  for (const link of reading.correspondences) {
    const a = single(link.a), b = single(link.b);
    const label = `${link.a} and ${link.b}`;
    if (!a || !b) {
      if (link.relation === "same_element") refused.push(`${label}: not linked, one of them is not a single element of the references.`);
      continue;
    }
    const ia = a.imageIndex ?? 0, ib = b.imageIndex ?? 0;
    if (link.relation !== "same_element") {
      const phrase = {
        above: "is above", below: "is below", shown_in_elevation: "is shown in elevation by", cut_by_section: "is cut by the section of",
      }[link.relation];
      relationships.push(`${a.label} (reference ${ia + 1}) ${phrase} ${b.label} (reference ${ib + 1}).`.slice(0, 300));
      continue;
    }
    if (ia === ib) { refused.push(`${label}: not linked, both are in reference ${ia + 1}.`); continue; }
    if (kindOf(a) !== kindOf(b)) { refused.push(`${label}: not linked, one is a ${a.type} and the other a ${b.type}.`); continue; }
    const la = levelOf(a), lb = levelOf(b);
    if (la && lb && la !== lb) { refused.push(`${label}: not linked, they are on different floors (${a.level || la}, ${b.level || lb}).`); continue; }
    const [keep, drop] = ia < ib ? [a, b] : [b, a];
    const pairKey = `${keep.id}>${drop.imageIndex}`;
    if (usedPairs.has(pairKey) || rename.has(drop.id) || [...rename.values()].includes(drop.id)) {
      refused.push(`${label}: not linked, one of them is already linked to another element of that reference.`);
      continue;
    }
    usedPairs.add(pairKey);
    rename.set(drop.id, keep.id);
  }

  const renamed = (id: string | null) => (id && rename.has(id) ? rename.get(id)! : id);
  const elements = analysis.elements.map((element) => {
    const target = rename.get(element.id);
    if (!target) return element;
    const keep = single(target)!;
    // One element seen in two references: the same id, label and type; each keeps its own outline and reference.
    return { ...element, id: target, label: keep.label, type: keep.type, level: element.level || keep.level };
  });
  for (const line of refused) conflicts.push({ description: line.slice(0, 300), severity: "low" });

  return {
    analysis: {
      ...analysis,
      sources: analysis.sources || sources.length ? sources : analysis.sources,
      ...(registrations?.length ? { planRegistrations: registrations } : {}),
      elements,
      relationships: [...new Set(relationships)].slice(0, 20),
      conflicts: conflicts.slice(0, 20),
      requestedChanges: analysis.requestedChanges.map((item) => ({ ...item, elementId: renamed(item.elementId) })),
      visibleDimensions: analysis.visibleDimensions.map((item) => ({ ...item, elementId: renamed(item.elementId) })),
      uncertainDimensions: analysis.uncertainDimensions.map((item) => ({ ...item, elementId: renamed(item.elementId) })),
    },
    linked: rename.size,
    refused,
  };
}
