import { kindOfLabel } from "./recognition";
import type { Analysis, Element } from "./schemas";

// Cross-reference reconciliation. Runs after every reference has been read, so it sees all of them at once.
// Deterministic: it never calls a model and never invents an element. It makes the references consistent with
// each other and records what does not agree, so the student sees it instead of a silently merged result.
//
// Two separate questions are answered here, and they are kept apart:
//   uncertainty - how sure the geometry is (its source, its outline, whether references agree). Stored on the element.
//   support     - whether the preview or viewer can draw the element. Not this module's concern; it never changes
//                 an element's uncertainty, and inferred geometry is never described as "not drawn" for that reason.

type Source = NonNullable<Analysis["sources"]>[number];
export type Uncertainty = NonNullable<Element["uncertainty"]>;
type Conflict = Analysis["conflicts"][number];

export type ReconcileOptions = {
  /** Duplicate photographs of one drawing, found on the device by fingerprint: pairs of source indexes. */
  duplicates?: { a: number; b: number }[];
};

export type ReconcileResult = Analysis;

const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Makes the source relations consistent: self links removed, same-drawing links symmetric, duplicates confirmed by fingerprint. */
export function normaliseSources(sources: Source[] | undefined, duplicates: { a: number; b: number }[] = []): Source[] | undefined {
  if (!sources) return sources;
  const byIndex = new Map(sources.map((source) => [source.imageIndex, { ...source }]));
  for (const source of byIndex.values()) {
    if (source.sameDrawingAs === source.imageIndex) source.sameDrawingAs = null;
    if (source.sameBuildingAs === source.imageIndex) source.sameBuildingAs = null;
  }
  for (const source of byIndex.values()) {
    if (source.sameDrawingAs === null) continue;
    const other = byIndex.get(source.sameDrawingAs);
    if (!other) { source.sameDrawingAs = null; continue; }
    other.sameDrawingAs = source.imageIndex;
  }
  // A fingerprint match is the stronger evidence: it links a pair even when the model did not say so.
  for (const { a, b } of duplicates) {
    const first = byIndex.get(a), second = byIndex.get(b);
    if (!first || !second || a === b) continue;
    first.sameDrawingAs = b;
    second.sameDrawingAs = a;
  }
  return [...byIndex.values()];
}

function viewOf(sources: Source[] | undefined, index: number | undefined) {
  return sources?.find((source) => source.imageIndex === (index ?? 0))?.view ?? null;
}

/** How sure the geometry of one element is, and why. The reason is written for the student, not the renderer. */
export function uncertaintyOf(element: Element, context: { conflicted: boolean; sourceCount: number; view: string | null }): Uncertainty {
  let level: Uncertainty["level"];
  let reason: string;
  if (element.provenance === "confirmed") {
    return { level: "low", reason: "Confirmed by you." };
  } else if (context.conflicted) {
    level = "high"; reason = "The references disagree about this element.";
  } else if (element.provenance === "unknown") {
    level = "high"; reason = "No evidence was read for this element.";
  } else if (element.provenance === "inferred" || element.provenance === "suggested") {
    level = "high"; reason = "Inferred from the references, not shown directly.";
  } else if (!element.shape) {
    level = "high"; reason = "No outline was read, so its place comes from the description.";
  } else if (element.dimension?.source === "annotated") {
    level = "low"; reason = "Its dimension is printed on the drawing.";
  } else if (context.view === "plan" || context.view === null) {
    level = "medium"; reason = "Outline traced from a plan; not checked against a printed dimension.";
  } else {
    level = "medium"; reason = `Outline traced from a ${context.view} view, not from a plan.`;
  }
  if (context.sourceCount > 1 && level === "medium") {
    level = "low";
    reason = `${reason} Seen in ${context.sourceCount} references.`;
  }
  return { level, reason };
}

/**
 * Gives every element a single source-local identity and records disagreements between references. An id given by
 * the model is trusted as the same element across references; a recognised element is numbered per reference, so
 * its id is kept unique across references by a source prefix. Nothing is merged that the references do not link.
 */
export function reconcileAnalysis(analysis: Analysis, options: ReconcileOptions = {}): ReconcileResult {
  const sources = normaliseSources(analysis.sources, options.duplicates) ?? analysis.sources;
  const conflicts: Conflict[] = [...analysis.conflicts];
  const missing: string[] = [...analysis.missingInformation];

  // Same id, different kind or label across references: a real disagreement, reported and marked uncertain.
  const firstById = new Map<string, Element>();
  const conflicted = new Set<Element>();
  for (const element of analysis.elements) {
    const first = firstById.get(element.id);
    if (!first) { firstById.set(element.id, element); continue; }
    if (first.imageIndex === element.imageIndex) continue;
    if (first.type !== element.type) {
      conflicts.push({ description: `${element.id} is a ${first.type} in one reference and a ${element.type} in another.`, severity: "high" });
      conflicted.add(first); conflicted.add(element);
    } else if (norm(first.label) !== norm(element.label)) {
      conflicts.push({ description: `${element.id} is labelled "${first.label}" in one reference and "${element.label}" in another.`, severity: "medium" });
      conflicted.add(first); conflicted.add(element);
    }
  }

  // The same written label and kind under different ids in two references: likely one element, but not merged here.
  const byKey = new Map<string, Element[]>();
  for (const element of analysis.elements) {
    if (element.provenance === "inferred") continue;
    const key = `${element.type}|${norm(element.label)}`;
    byKey.set(key, [...(byKey.get(key) ?? []), element]);
  }
  for (const [key, group] of byKey) {
    const sourcesSeen = new Set(group.map((element) => element.imageIndex ?? 0));
    const ids = new Set(group.map((element) => element.id));
    if (sourcesSeen.size > 1 && ids.size === group.length && group.length === sourcesSeen.size) {
      const [label] = key.split("|").slice(1);
      missing.push(`"${label}" appears in ${sourcesSeen.size} references under different ids; check whether it is one element.`);
    }
  }

  // Labels written on a reference that the elements of that reference do not account for.
  const labelCounts = new Map<string, Map<string, number>>();
  for (const label of analysis.labels ?? []) {
    const kind = kindOfLabel(label.text);
    if (!kind) continue;
    const perSource = labelCounts.get(String(label.imageIndex)) ?? new Map<string, number>();
    perSource.set(kind, (perSource.get(kind) ?? 0) + 1);
    labelCounts.set(String(label.imageIndex), perSource);
  }
  for (const [source, kinds] of labelCounts) {
    for (const [kind, written] of kinds) {
      const located = analysis.elements.filter((element) => String(element.imageIndex ?? 0) === source && kindOfLabel(`${element.type} ${element.label}`) === kind).length;
      if (written > located) missing.push(`Reference ${Number(source) + 1}: ${written} written ${kind.replace(/_/g, " ")} label${written > 1 ? "s" : ""}, ${located} located as elements.`);
    }
  }

  // Something shown only in non-plan references, where no plan shows it.
  const planSources = new Set((sources ?? []).filter((source) => source.view === "plan").map((source) => source.imageIndex));
  const planKinds = new Set(analysis.elements.filter((element) => planSources.has(element.imageIndex ?? 0)).map((element) => element.type));
  const seenOnlyElsewhere = new Set<string>();
  for (const element of analysis.elements) {
    if (planSources.size === 0 || planSources.has(element.imageIndex ?? 0) || planKinds.has(element.type)) continue;
    seenOnlyElsewhere.add(`${element.type} (reference ${(element.imageIndex ?? 0) + 1})`);
  }
  for (const item of seenOnlyElsewhere) missing.push(`${item} is not located in any plan.`);

  const elements = analysis.elements.map((element) => {
    const sourceCount = analysis.elements.filter((other) => other.id === element.id).length;
    const uncertainty = uncertaintyOf(element, {
      conflicted: conflicted.has(element),
      sourceCount: Math.max(sourceCount, 1),
      view: viewOf(sources, element.imageIndex),
    });
    return { ...element, uncertainty };
  });

  return {
    ...analysis,
    sources,
    elements,
    conflicts: conflicts.slice(0, 20),
    missingInformation: [...new Set(missing)].slice(0, 30),
  };
}
