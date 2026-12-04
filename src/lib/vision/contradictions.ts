import type { Analysis, VisionPlan } from "./schemas";

// Detects references that cannot all be true at once. Pure code: it compares the references' own
// declarations (what each one says it is) and never judges the drawing's content.

type Source = NonNullable<Analysis["sources"]>[number];
export type Contradiction = VisionPlan["contradictions"][number];

const DRAWING_VIEWS = new Set(["plan", "elevation", "section"]);
const LEVEL = /\b(?:ground|first|second|third|fourth|upper|lower|basement|roof)\b/i;

export function findContradictions(sources: Source[]): Contradiction[] {
  const found: Contradiction[] = [];
  const declaredSame = (a: Source, b: Source) => a.sameDrawingAs === b.imageIndex || b.sameDrawingAs === a.imageIndex;
  for (let i = 0; i < sources.length; i++) {
    const a = sources[i];
    if (a.side && a.view !== "elevation") {
      found.push({ kind: "type_conflict", sources: [a.imageIndex], message: `Reference ${a.imageIndex + 1} is given a façade side but is shown as a ${a.view}, not an elevation.` });
    }
    for (let j = i + 1; j < sources.length; j++) {
      const b = sources[j];
      if (declaredSame(a, b)) {
        if (DRAWING_VIEWS.has(a.view) && DRAWING_VIEWS.has(b.view) && a.view !== b.view) {
          found.push({ kind: "view_mismatch", sources: [a.imageIndex, b.imageIndex], message: `References ${a.imageIndex + 1} and ${b.imageIndex + 1} are marked as one drawing but show a ${a.view} and a ${b.view}.` });
        }
        if (a.level && b.level && a.level !== b.level && LEVEL.test(a.level) && LEVEL.test(b.level)) {
          found.push({ kind: "same_drawing_different_level", sources: [a.imageIndex, b.imageIndex], message: `References ${a.imageIndex + 1} and ${b.imageIndex + 1} are marked as one drawing but name different levels: "${a.level}" and "${b.level}".` });
        }
      } else if (a.view === "elevation" && b.view === "elevation" && a.side && a.side === b.side) {
        found.push({ kind: "duplicate_side", sources: [a.imageIndex, b.imageIndex], message: `References ${a.imageIndex + 1} and ${b.imageIndex + 1} are both elevations of the ${a.side} façade but are not marked as the same drawing.` });
      }
    }
  }
  return found.slice(0, 20);
}
