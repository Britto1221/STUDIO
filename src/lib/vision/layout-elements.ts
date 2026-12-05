import type { PlanLayout } from "./layout-schema";
import type { Element } from "./schemas";

// The rooms and stairs of a walls-first layout as the Element contract the rest of Vision reads (questions, the
// sketch model, the constraint editor). The layout itself stays the source of the walls (../geometry/building).

type P = [number, number];
const MAX_POINTS = 48;
const clamp = ([x, y]: P): P => [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];

/** At most `max` points, evenly picked, so a curved room keeps its shape within the element contract. */
export function thin(points: P[], max = MAX_POINTS): P[] {
  if (points.length <= max) return points.map(clamp);
  return Array.from({ length: max }, (_, i) => clamp(points[Math.floor((i * points.length) / max)]));
}

function region(points: P[]) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys));
  return { x, y, w: Math.min(1 - x, Math.max(...xs) - x), h: Math.min(1 - y, Math.max(...ys) - y) };
}

/** Ids of a layout's elements: the first reference keeps plain ids, as the other recognition paths do. */
export const layoutElementId = (layout: Pick<PlanLayout, "imageIndex">, roomId: string) => `${layout.imageIndex ? `r${layout.imageIndex}-` : ""}${roomId}`.slice(0, 40);

export function elementsFromLayout(layout: PlanLayout): Element[] {
  const rooms = layout.rooms.map((room): Element => {
    const named = Boolean(room.label);
    return {
      id: layoutElementId(layout, room.id),
      type: "space",
      label: (room.label ?? "Unnamed space").slice(0, 120),
      region: region(room.outline),
      attributes: room.holes.length ? [`Encloses ${room.holes.length} other space${room.holes.length > 1 ? "s" : ""}`] : [],
      dimension: null,
      evidence: named ? "Enclosed by walls read from the drawing; named by its label." : "Enclosed by walls read from the drawing; no label names it.",
      confidence: named ? "high" : "medium",
      suggestedIntent: "unspecified",
      provenance: named ? "observed" : "inferred",
      imageIndex: layout.imageIndex,
      shape: { kind: "polygon", points: thin(room.outline), center: null, radiusX: null, radiusY: null },
      ...(named ? {} : { uncertainty: { level: "high" as const, reason: "No label names this enclosed space." } }),
    };
  });
  const stairs = layout.stairs.flatMap((stair, i): Element[] => stair.needsReview ? [] : [{
    id: layoutElementId(layout, `stair-${i + 1}`),
    type: "stair",
    label: stair.entranceSteps ? (stair.curved ? "Curved entrance steps" : "Entrance steps") : stair.curved ? "Curved stair" : "Stair",
    region: region(stair.points),
    attributes: [],
    dimension: null,
    evidence: "Walking line read from the drawing.",
    confidence: "medium",
    suggestedIntent: "unspecified",
    provenance: "observed",
    imageIndex: layout.imageIndex,
    shape: { kind: "polyline", points: thin(stair.points), center: null, radiusX: null, radiusY: null },
  }]);
  return [...rooms, ...stairs].slice(0, 60);
}
