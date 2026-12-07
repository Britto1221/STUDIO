import type { Analysis } from "./schemas";

// A single analysis has bounded recognition passes, independent of previous requests.
/** The fewest calls that still give a reference outlines: inventory and shapes. */
export const MIN_RECOGNITION_CALLS = 2;
/** The calls a reference needs for its own understanding, inventory, coverage and outline passes. */
export const FULL_RECOGNITION_CALLS = 4;

/** Primary first, then plans and references with a closed outline, then the remaining possible plans. */
export function recognitionSources(analysis: Pick<Analysis, "sources" | "elements">, count: number): number[] {
  const view = (index: number) => analysis.sources?.find((source) => source.imageIndex === index)?.view ?? "";
  const outlined = new Set(analysis.elements.filter((element) => element.shape && element.shape.kind !== "polyline" && element.shape.kind !== "arc")
    .map((element) => element.imageIndex ?? 0));
  const rank = (index: number) => index === 0 ? 0 : view(index) === "plan" || outlined.has(index) ? 1 : /elevation|section/.test(view(index)) ? -1 : 2;
  return Array.from({ length: count }, (_, index) => index).filter((index) => rank(index) >= 0).sort((a, b) => rank(a) - rank(b) || a - b);
}

export type RecognitionPlan = {
  /** References to recognise, primary first. */
  jobs: number[];
  /** References that are photographs of a drawing already recognised: their outlines are reused, not read again. */
  reused: { index: number; of: number }[];
  /** References left out because the allowance cannot give them outlines. */
  skipped: number[];
  /** Calls kept for the joint pass across references. */
  jointCalls: number;
  notes: string[];
};

/**
 * Chooses which references are recognised. Duplicates of a drawing reuse its recognition. The joint pass is kept
 * when there is more than one distinct reference. Every job is guaranteed its minimum; the primary comes first and
 * the real calls each job uses are counted at run time (see `callsFor`), so calls saved by an early stop go to the next.
 */
export function planRecognition(args: {
  indexes: number[];
  duplicates: { a: number; b: number }[];
  referenceCount: number;
  allowance: number;
}): RecognitionPlan {
  const notes: string[] = [];
  const reused: RecognitionPlan["reused"] = [];
  const candidates: number[] = [];
  // The order given is the priority: earlier references get calls first.
  for (const index of args.indexes) {
    const twin = args.duplicates.find((pair) => (pair.a === index && candidates.includes(pair.b)) || (pair.b === index && candidates.includes(pair.a)));
    if (twin) {
      const of = twin.a === index ? twin.b : twin.a;
      reused.push({ index, of });
      notes.push(`Reference ${index + 1} is a photograph of the same drawing as reference ${of + 1}; its recognition is reused.`);
      continue;
    }
    candidates.push(index);
  }
  const distinct = args.referenceCount - reused.length;
  const jointCalls = distinct > 1 && args.allowance > MIN_RECOGNITION_CALLS ? 1 : 0;
  let budget = args.allowance - jointCalls;
  const jobs: number[] = [];
  const skipped: number[] = [];
  for (const index of candidates) {
    if (budget < MIN_RECOGNITION_CALLS) {
      skipped.push(index);
      continue;
    }
    jobs.push(index);
    budget -= MIN_RECOGNITION_CALLS;
  }
  if (skipped.length) {
    notes.push(`Reference${skipped.length > 1 ? "s" : ""} ${skipped.map((i) => i + 1).join(", ")} kept the single analysis elements: this analysis reached its recognition-pass limit.`);
  }
  if (args.referenceCount > 1 && !jointCalls) notes.push("The references were not read together: the allowance left no call for the joint pass.");
  return { jobs, reused, skipped, jointCalls, notes };
}

/**
 * The calls one job may use now: what is left, minus the minimum every later job still needs and the joint pass.
 * Capped by the per-reference maximum of the recognition passes.
 */
export function callsFor(args: { remaining: number; laterJobs: number; jointCalls: number; perReference: number }): number {
  return Math.max(0, Math.min(args.perReference, args.remaining - args.jointCalls - args.laterJobs * MIN_RECOGNITION_CALLS));
}
