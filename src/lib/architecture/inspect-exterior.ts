import type { Geometry } from "../vision/schemas";
import type { InspectionFinding } from "./inspect";
import { exteriorSide } from "../geometry/exterior-side";
import { wallPath } from "../geometry/wall-path";
import { facadeFor } from "../geometry/facade-schema";
import { onSolidSlab } from "../geometry/room-boundary";

const publicUse = /\b(school|college|library|museum|hospital|clinic|office|mall|cinema|theat\w*|stadium|airport|railway|convention|hotel|resort|mosque|civic|courthouse|cultural)\b/i;
const hot = /\b(tropical|warm.humid|hot.dry|hot.arid|monsoon)\b/i;

/** Read inspectable evidence from a metre model. Findings about unprovided site information are advisory. */
export function inspectExterior(model: Geometry): InspectionFinding[] {
  const findings: InspectionFinding[] = [];
  const typology = model.design?.typology ?? "";
  const styles = model.design?.styles ?? [];
  const ground = Math.min(...model.walls.map(({ base }) => base ?? 0));
  const exterior = model.walls.filter((wall) => Math.abs((wall.base ?? 0) - ground) < 0.05 && exteriorSide(wall, model));
  if (!exterior.length) return findings;
  const byId = new Map(exterior.map((wall) => [wall.id, wall]));
  const forms = model.forms ?? [];
  const note = (category: InspectionFinding["category"], message: string, elementIds: string[], severity: InspectionFinding["severity"] = "note") =>
    findings.push({ category, message, elementIds, severity, basis: "inferred" });
  const doors = model.openings.filter((opening) => opening.kind !== "window" && opening.sill < 0.08 && byId.has(opening.wallId));
  const portals = forms.filter((form) => form.role === "gateway" && form.base <= ground + 0.45);
  if (publicUse.test(typology) && !doors.length && !portals.length) note("opening-host",
    "The ground envelope has no modeled entrance. Identify the public approach and place a door, passage or native portal on its actual host.",
    exterior.map(({ id }) => id), "issue");

  const shading = forms.some((form) => ["canopy", "screen", "balcony", "arcade"].includes(form.role) ||
    (form.kind === "component" && ["louver", "colonnade"].includes(form.component.type)));
  const exposed = exterior.filter((wall) => {
    const length = wallPath(wall).length;
    const windows = model.openings.filter((opening) => opening.wallId === wall.id && opening.kind === "window");
    const glazedArea = wall.glazed ? length * wall.height : windows.reduce((area, window) => area + window.width * window.height, 0);
    const treatment = facadeFor(styles, { ...model.facade, ...wall.facade });
    const planned = treatment.fins > 0 || treatment.glazing === "louvred";
    return length >= 4 && glazedArea / (length * wall.height) >= 0.24 && !planned;
  });
  if (hot.test([typology, ...styles, model.design?.intent].join(" ")) && exposed.length && !model.pergolas?.length && !shading) {
    note("missing-detail", "Substantial glazing in the stated hot climate has no modeled shade. Check solar orientation and shelter occupied openings with depth, fins, eaves or a verandah.",
      exposed.map(({ id }) => id), "issue");
  }

  const hasLandscape = model.slabs?.some((slab) => slab.role === "site") || forms.some((form) => form.role === "landscape");
  const hasApproach = model.siteEvidence?.paths?.length || model.slabs?.some((slab) => slab.role === "site");
  if (publicUse.test(typology) && doors.length && !hasApproach) note("missing-detail",
    "The public entry has no modeled approach or outdoor room. Resolve the approach, ground level and threshold against available site evidence.",
    doors.map(({ id }) => id));
  if (model.siteEvidence?.boundary && !hasLandscape) note("missing-detail",
    "A survey boundary is available. Show how paving, planting or usable outdoor space relate the building to its site.",
    exterior.map(({ id }) => id));

  for (const form of forms) {
    if (form.kind !== "component" || form.component.type !== "landscape" || form.component.shape !== "tree") continue;
    const occupied = model.slabs?.find((slab) => Math.abs(slab.base - form.base) < 0.05 && onSolidSlab(slab, form.center));
    if (occupied) note("unintended-intersection", `Tree "${form.label}" stands on occupied plate ${occupied.id}. Check that indoor or roof planting is intentional and that its clearances are modelled.`,
      [form.id, occupied.id]);
  }

  for (const opening of doors) {
    const wall = byId.get(opening.wallId)!;
    // Treat a very large operational opening as intentional unless the use identifies a human entrance.
    if (opening.height > 5 && opening.width < 1.3 && publicUse.test(typology)) note("spatial-proportion",
      "This tall, narrow ground opening needs a human-scale entrance assembly or an explicit explanation as a feature opening.", [opening.id, wall.id]);
  }
  return findings;
}
