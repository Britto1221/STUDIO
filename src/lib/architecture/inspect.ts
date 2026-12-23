import { assessDesign, type DesignFinding } from "./assess";
import { validateGeometry } from "../geometry/validate";
import { verifyAgainstReference, proposeCorrections } from "../geometry/verify";
import { convertGeometry } from "../geometry/units";
import { wallPath } from "../geometry/wall-path";
import { pointInPolygon, polygonArea, segLength } from "../geometry/validate";
import { componentExtent } from "../geometry/component-schema";
import { sampleSpine } from "../geometry/parametric-form";
import { isRoofReplacement, type Form } from "../geometry/form-schema";
import type { ModelOperation } from "../model/operations";
import type { Geometry, SketchModel } from "../vision/schemas";
import { evaluateSpatialFulfillment, type SpatialProgram } from "../vision/spatial-program";
import { inspectExterior } from "./inspect-exterior";

export type InspectionCategory =
  | "invalid-geometry"
  | "missing-surfaces"
  | "missing-functional-space"
  | "unintended-intersection"
  | "disconnected-assembly"
  | "wall-junction"
  | "opening-host"
  | "blocked-circulation"
  | "inconsistent-levels"
  | "roof-relationship"
  | "unintended-repetition"
  | "spatial-proportion"
  | "reference-deviation"
  | "missing-detail";

export type InspectionFinding = {
  category: InspectionCategory;
  severity: "error" | "issue" | "note";
  message: string;
  elementIds: string[];
  basis: "confirmed" | "observed" | "inferred" | "proposed";
  fix?: ModelOperation[];
};

export type DesignQualityReport = {
  intentionalSimplicity: boolean;
  massingHierarchy: "articulated" | "single-volume";
  facadeDepth: "developed" | "restrained" | "flat";
  entranceComposition: "articulated" | "basic" | "missing";
  roofArticulation: "articulated" | "flat-slab" | "missing";
  siteAndLandscape: "integrated" | "minimal";
  materialTransitions: "layered" | "uniform";
  vectorReadiness: "clear" | "sparse";
  critique: {
    category: InspectionCategory;
    severity: "error" | "issue" | "note";
    message: string;
    elementIds: string[];
  }[];
};

export type InspectionReport = {
  ok: boolean;
  spatial?: ReturnType<typeof evaluateSpatialFulfillment>;
  findings: InspectionFinding[];
  counts: { error: number; issue: number; note: number };
  technicalDefectCount: number;
  designQuality: DesignQualityReport;
  dimensions: {
    width: number;
    depth: number;
    height: number;
    storeys: number;
    wallCount: number;
    openingCount: number;
    formCount: number;
  };
};

type Box3 = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };
const overlapsBox = (a: Box3, b: Box3, margin = 0.05) =>
  a.minX + margin < b.maxX && b.minX + margin < a.maxX
  && a.minY + margin < b.maxY && b.minY + margin < a.maxY
  && a.minZ + margin < b.maxZ && b.minZ + margin < a.maxZ;

function boxFromPoints(pts: readonly [number, number][], minZ: number, maxZ: number): Box3 {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys), minZ, maxZ };
}

export function formBounds(form: Form): Box3 {
  if (form.kind === "component") {
    const ext = componentExtent(form.component);
    const orientedRectangle = (width: number, depth: number, localZ = 0): Box3 => {
      const angle = (form.rotation * Math.PI) / 180;
      const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
      const centreX = form.center[0] + Math.sin(angle) * localZ;
      const centreZ = form.center[1] + Math.cos(angle) * localZ;
      const radiusX = cos * width / 2 + sin * depth / 2;
      const radiusZ = sin * width / 2 + cos * depth / 2;
      return { minX: centreX - radiusX, maxX: centreX + radiusX,
        minY: centreZ - radiusZ, maxY: centreZ + radiusZ, minZ: form.base, maxZ: form.base + ext.height };
    };
    if (form.component.type === "colonnade" && !form.component.ring) {
      // A line of columns is a narrow oriented footprint, not the circle implied by a radius equal to half its length.
      // That broad bound falsely reports every nearby room fixture as a collision in long verandahs and porticoes.
      const { length, radius, depth } = form.component;
      const halfX = length / 2 + radius * 1.4;
      const front = radius * 1.4;
      const back = Math.max(front, depth ?? front);
      const halfZ = (front + back) / 2;
      const localZ = (front - back) / 2;
      return orientedRectangle(halfX * 2, halfZ * 2, localZ);
    }
    if (form.component.type === "furniture" || form.component.type === "fixture") {
      const { width, depth, count = 1 } = form.component;
      const stride = form.component.type === "furniture" ? 1.15 : 1.2;
      const fullWidth = width + (count - 1) * width * stride;
      const chairDepth = form.component.type === "furniture" && form.component.shape !== "bookshelf"
        ? Math.min(0.46, depth * 0.85) * 1.16 : 0;
      return orientedRectangle(fullWidth, depth + chairDepth);
    }
    if (form.component.type === "canopy" || form.component.type === "louver"
      || form.component.type === "balcony" || form.component.type === "screen" || form.component.type === "plinth") {
      return orientedRectangle(form.component.width, form.component.depth);
    }
    return {
      minX: form.center[0] - ext.radius, maxX: form.center[0] + ext.radius,
      minY: form.center[1] - ext.radius, maxY: form.center[1] + ext.radius,
      minZ: form.base, maxZ: form.base + ext.height,
    };
  }
  if (form.kind === "sweep") {
    const pts = sampleSpine(form.spine);
    const pad = Math.max(form.width, form.endWidth ?? form.width) / 2;
    const zMin = form.elevations ? Math.min(...form.elevations) : 0;
    const zMax = form.elevations ? Math.max(...form.elevations) : 0;
    const b = boxFromPoints(pts.length ? pts : [[0, 0]], form.base + zMin, form.base + zMax + Math.max(form.height, form.endHeight ?? form.height));
    return { ...b, minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad };
  }
  if (form.kind === "loft") {
    const all = form.profiles.flatMap((p) => p.outline);
    const zs = form.profiles.map((p) => p.elevation);
    return boxFromPoints(all, form.base + Math.min(...zs), form.base + Math.max(...zs));
  }
  if (form.kind === "extrude") {
    return boxFromPoints(form.outline, form.base, form.base + form.height);
  }
  if (form.kind === "mesh") {
    const xs = form.vertices.map((v) => v[0]), ys = form.vertices.map((v) => v[1]), zs = form.vertices.map((v) => v[2]);
    return {
      minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys),
      minZ: form.base + Math.min(...zs), maxZ: form.base + Math.max(...zs),
    };
  }
  const maxR = Math.max(...form.profile.map(([r]) => r));
  const ys = form.profile.map(([, y]) => y);
  return {
    minX: form.center[0] - maxR, maxX: form.center[0] + maxR,
    minY: form.center[1] - maxR, maxY: form.center[1] + maxR,
    minZ: form.base + Math.min(...ys), maxZ: form.base + Math.max(...ys),
  };
}

function mapDesignFinding(f: DesignFinding): InspectionFinding {
  const categoryMap: Record<DesignFinding["kind"], InspectionCategory> = {
    "blank-side": "missing-detail",
    floating: "disconnected-assembly",
    foreign: "missing-detail",
    proportion: "spatial-proportion",
    roof: "roof-relationship",
    facade: "missing-detail",
    composition: "spatial-proportion",
    "occluded-opening": "opening-host",
  };
  return {
    category: categoryMap[f.kind],
    severity: f.level === "issue" ? "issue" : "note",
    message: f.message,
    elementIds: f.elementIds,
    basis: "inferred",
    ...(f.fix ? { fix: f.fix } : {}),
  };
}

/**
 * Unified, deterministic architectural & geometric self-inspection (Section 12).
 * Checks geometry validity, missing surfaces, spatial clashes, disconnected assemblies, wall junctions,
 * opening hosts, circulation blockages, floor-level consistency, roof relationships, repetition,
 * proportions, details, and optional reference deviations.
 */
export function inspectModel(
  input: Geometry,
  options: { reference?: SketchModel; aspect?: number; spatialProgram?: SpatialProgram } = {},
): InspectionReport {
  const model = convertGeometry(input, "m");
  const findings: InspectionFinding[] = [];
  const push = (f: InspectionFinding) => findings.push(f);

  // 1. Invalid geometry (errors & warnings)
  const validation = validateGeometry(model);
  for (const err of validation.errors) {
    push({ category: "invalid-geometry", severity: "error", message: `${err.path}: ${err.message}`, elementIds: [], basis: "inferred" });
  }
  for (const warn of validation.warnings) {
    push({ category: "invalid-geometry", severity: "issue", message: `${warn.path}: ${warn.message}`, elementIds: [], basis: "inferred" });
  }

  // 2. Design, composition, gateway-pier, and façade checks
  const design = assessDesign(model);
  for (const f of design.findings) push(mapDesignFinding(f));
  for (const finding of inspectExterior(model)) push(finding);

  // 3. Inconsistent floor levels
  if (model.levels?.length) {
    const sorted = [...model.levels].sort((a, b) => a.base - b.base);
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i].base - (sorted[i - 1].base + sorted[i - 1].height);
      if (Math.abs(gap) > 0.05) {
        push({
          category: "inconsistent-levels",
          severity: "issue",
          message: `Storey "${sorted[i].name}" starts ${gap > 0 ? `${gap.toFixed(2)} m above` : `${Math.abs(gap).toFixed(2)} m inside`} "${sorted[i - 1].name}".`,
          elementIds: [sorted[i - 1].id, sorted[i].id],
          basis: "inferred",
        });
      }
    }
  }

  // 4. Wall junctions: duplicate overlapping walls or dangling wall ends on a storey
  const eps = 0.08;
  for (let i = 0; i < model.walls.length; i++) {
    const wa = model.walls[i];
    for (let j = i + 1; j < model.walls.length; j++) {
      const wb = model.walls[j];
      if (Math.abs((wa.base ?? 0) - (wb.base ?? 0)) > 0.05) continue;
      const samePair = (segLength(wa.a, wb.a) < eps && segLength(wa.b, wb.b) < eps)
        || (segLength(wa.a, wb.b) < eps && segLength(wa.b, wb.a) < eps);
      if (samePair) {
        push({
          category: "wall-junction",
          severity: "issue",
          message: `Walls ${wa.id} and ${wb.id} overlap on the same endpoints.`,
          elementIds: [wa.id, wb.id],
          basis: "inferred",
        });
      }
    }
  }

  // 5. Blocked circulation: columns inside door clearance zones & stairs hitting unvoided upper slabs
  for (const opening of model.openings) {
    if (opening.kind === "window") continue;
    const host = model.walls.find((w) => w.id === opening.wallId);
    if (!host) continue;
    const path = wallPath(host);
    const { point } = path.frame((opening.offset + opening.width / 2) / Math.max(path.length, 1e-6));
    const doorBase = host.base ?? 0;
    for (const col of model.columns ?? []) {
      if (col.base + col.height < doorBase + 0.1 || col.base > doorBase + opening.height) continue;
      const dist = segLength(point, col.at);
      if (dist < col.radius + Math.min(0.9, opening.width * 0.45)) {
        push({
          category: "blocked-circulation",
          severity: "issue",
          message: `Column ${col.id} stands within the clear threshold of ${opening.kind} ${opening.id} (${dist.toFixed(2)} m).`,
          elementIds: [col.id, opening.id, host.id],
          basis: "inferred",
        });
      }
    }
  }

  for (const stair of model.stairs ?? []) {
    const arrival = stair.path[stair.path.length - 1];
    const upperSlabs = (model.slabs ?? []).filter((s) => !s.role && Math.abs(s.base - stair.top) < 0.15);
    const hitsSolidSlab = upperSlabs.some((s) => pointInPolygon(arrival, s.outline) && !(s.holes ?? []).some((h) => pointInPolygon(arrival, h)));
    if (hitsSolidSlab) {
      push({
        category: "blocked-circulation",
        severity: "issue",
        message: `Stair "${stair.label}" arrives beneath a solid upper slab without a stair void.`,
        elementIds: [stair.id, ...upperSlabs.map((s) => s.id)],
        basis: "inferred",
      });
    }
  }

  // 6. Unintended intersections & repetition across forms (using AABB bounds)
  const forms = model.forms ?? [];
  const roofJunctionHosts = new Set([...forms, ...model.walls, ...(model.slabs ?? [])].map(({ id }) => id));
  for (const form of forms) {
    if (form.kind !== "extrude" || !form.roofJunction) continue;
    const missing = [form.roofJunction.roofId, form.roofJunction.adjoiningId].filter((id) => !roofJunctionHosts.has(id));
    if (missing.length) push({ category: "roof-relationship", severity: "issue", elementIds: [form.id, ...missing], basis: "inferred",
      message: `${form.label} has a missing host. Rebuild or remove this flashing before finalising the roof.` });
  }
  const formBoxes = forms.map((form) => ({ form, box: formBounds(form) }));
  for (let i = 0; i < formBoxes.length; i++) {
    const a = formBoxes[i];
    for (let j = i + 1; j < formBoxes.length; j++) {
      const b = formBoxes[j];
      if (a.form.kind === "component" && b.form.kind === "component"
        && a.form.component.type === b.form.component.type
        && segLength(a.form.center, b.form.center) < 0.1
        && Math.abs(a.form.base - b.form.base) < 0.1
        && Math.abs((((a.form.rotation - b.form.rotation) % 360) + 540) % 360 - 180) < 5) {
        push({
          category: "unintended-repetition",
          severity: "issue",
          message: `${a.form.label} and ${b.form.label} are duplicate overlapping ${a.form.component.type} components at the same location.`,
          elementIds: [a.form.id, b.form.id],
          basis: "inferred",
        });
      } else if (a.form.kind === "component" && b.form.kind === "component"
        && a.form.restsOn !== b.form.id && b.form.restsOn !== a.form.id
        && (!a.form.assemblyId || a.form.assemblyId !== b.form.assemblyId)
        && Math.abs(a.form.base - b.form.base) < 2.5
        && overlapsBox(a.box, b.box, 0.25)) {
        const overlappingKinds = new Set(["seating", "staircase", "ramp", "furniture", "fixture", "colonnade", "gateway", "tower"]);
        if (overlappingKinds.has(a.form.component.type) && overlappingKinds.has(b.form.component.type)) {
          push({
            category: "unintended-intersection",
            severity: "issue",
            message: `${a.form.component.type === "seating" && b.form.component.type === "seating" ? "Seating blocks" : "Components"} "${a.form.label}" and "${b.form.label}" overlap in plan/elevation.`,
            elementIds: [a.form.id, b.form.id],
            basis: "inferred",
          });
        }
      }
    }
  }

  // 6b. Multi-storey vertical circulation continuity
  const hasVerticalCirculation = (model.stairs?.length ?? 0) > 0
    || forms.some((f) => f.role === "core" || (f.kind === "component" && (f.component.type === "staircase" || f.component.type === "ramp")));
  if ((model.levels?.length ?? 0) > 1 && !hasVerticalCirculation) {
    push({
      category: "blocked-circulation",
      severity: "issue",
      message: `Multi-storey building has ${model.levels!.length} levels without any stair, ramp, or vertical circulation core connecting storeys.`,
      elementIds: model.levels!.map((l) => l.id),
      basis: "inferred",
    });
  }

  // 7. Missing surfaces / roof relationship
  const mainRoofForms = forms.filter(isRoofReplacement);
  const hasParametricRoof = mainRoofForms.length > 0 || forms.some((f) => f.role === "dome" || f.role === "shell" || f.role === "vault");
  const hasRoofSlab = (model.slabs ?? []).some((s) => s.role === "roof");
  if (model.roof.kind !== "none" && mainRoofForms.length > 0) {
    push({
      category: "roof-relationship",
      severity: "issue",
      message: "Both a standard roof and a parametric roof form are present; choose one main roof system.",
      elementIds: ["roof", ...mainRoofForms.map((f) => f.id)],
      basis: "inferred",
    });
  } else if (model.roof.kind === "none" && !hasParametricRoof && !hasRoofSlab && model.walls.length > 0) {
    // Only record once if assessDesign didn't already emit a roof finding.
    if (!findings.some((f) => f.category === "roof-relationship")) {
      push({
        category: "missing-surfaces",
        severity: "note",
        message: "No roof surface covers the top storey.",
        elementIds: ["roof"],
        basis: "inferred",
      });
    }
  }

  // 8. Spatial proportions (cramped storey heights or extreme room spans)
  for (const level of model.levels ?? []) {
    if (level.height < 2.2) {
      push({
        category: "spatial-proportion",
        severity: "issue",
        message: `Storey "${level.name}" is only ${level.height.toFixed(2)} m floor-to-floor, below typical 2.4 m habitable clearance.`,
        elementIds: [level.id],
        basis: "inferred",
      });
    }
  }
  for (const slab of model.slabs ?? []) {
    if (slab.role === "roof") continue;
    const xs = slab.outline.map((p) => p[0]), ys = slab.outline.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
    const ratio = Math.max(w, d) / Math.max(Math.min(w, d), 0.1);
    if (ratio > 8 && Math.abs(polygonArea(slab.outline)) > 16 && !/corridor|concourse|hall|gallery|passage/i.test(slab.label)) {
      push({
        category: "spatial-proportion",
        severity: "note",
        message: `Space "${slab.label}" has an elongated ${ratio.toFixed(1)}:1 aspect ratio.`,
        elementIds: [slab.id],
        basis: "inferred",
      });
    }
  }

  // 9. Reference deviations (when sketch/drawing reference is supplied)
  if (options.reference) {
    const refReport = verifyAgainstReference(model, options.reference, options.aspect ?? 4 / 3);
    const fixes = proposeCorrections(refReport.findings);
    for (const item of refReport.findings) {
      const fixOp = fixes.find((f) => f.finding.elementId === item.elementId)?.operation;
      push({
        category: "reference-deviation",
        severity: item.kind === "missing_element" || item.kind === "unsupported_wall" ? "issue" : "note",
        message: `${item.label}: ${item.detail}`,
        elementIds: item.elementId ? [item.elementId] : [],
        basis: item.basis,
        ...(fixOp ? { fix: [fixOp] } : {}),
      });
    }
  }

  // 10. Structural support check for elevated roofs/shells >= 4 m above ground & functional spatial fulfillment
  const wallMaxZ = model.walls.length ? Math.max(...model.walls.map((w) => (w.base ?? 0) + w.height)) : 0;
  for (const { form, box } of formBoxes) {
    if (!["roof", "shell", "vault", "truss", "canopy"].includes(form.role)) continue;
    const span = Math.max(box.maxX - box.minX, box.maxY - box.minY);
    if (box.minZ <= wallMaxZ + 0.8 || span < 10) continue;
    const supportedByPier = formBoxes.some((other) => other.form !== form && other.box.maxZ >= box.minZ - 0.6 && overlapsBox(other.box, { ...box, minZ: 0, maxZ: box.maxZ }))
      || (model.columns ?? []).some((c) => c.base + c.height >= box.minZ - 0.6);
    if (!supportedByPier) {
      push({
        category: "roof-relationship",
        severity: "issue",
        message: `"${form.label}" sits at +${box.minZ.toFixed(1)} m with no piers, walls, or cores reaching its springing height.`,
        elementIds: [form.id],
        basis: "inferred",
      });
    }
  }

  // 10b. Empty enclosed interior check (Section 13: flag habitable buildings without any interior furnishing/fixtures)
  const enclosedArea = (model.slabs ?? [])
    .filter((s) => s.role !== "roof" && !/plaza|terrace|court|void|roof|apron/i.test(s.label))
    .reduce((sum, s) => sum + Math.abs(polygonArea(s.outline)), 0);
  const hasFloorFixture = forms.some((form) => form.kind === "extrude" && form.role === "fixture"
    && (model.slabs ?? []).some((slab) => !slab.role && Math.abs(form.base - slab.base) <= 0.2
      && form.outline.every((point) => pointInPolygon(point, slab.outline))
      && !(slab.holes ?? []).some((hole) => form.outline.some((point) => pointInPolygon(point, hole)))));
  const hasInteriorElements = model.furniture.length > 0
    || hasFloorFixture
    || forms.some((f) => f.kind === "component" && (f.component.type === "furniture" || f.component.type === "seating" || f.component.type === "fixture"));
  if (model.walls.length >= 4 && enclosedArea >= 12 && !hasInteriorElements) {
    push({
      category: "missing-detail",
      severity: "note",
      message: "Main enclosed spaces have no interior furniture, seating, or functional fixtures.",
      elementIds: (model.slabs ?? []).slice(0, 3).map((s) => s.id),
      basis: "inferred",
    });
  }

  const spatial = options.spatialProgram ? evaluateSpatialFulfillment(options.spatialProgram, model) : undefined;
  for (const finding of spatial?.findings ?? []) push(finding);

  // Compute bounding dimensions cleanly
  const allPts = [
    ...model.floor,
    ...model.walls.flatMap((w) => [w.a, w.b]),
    ...(model.slabs ?? []).flatMap((s) => s.outline),
    ...(model.columns ?? []).map((c) => c.at),
    ...(model.stairs ?? []).flatMap((s) => s.path),
    ...(model.pergolas ?? []).flatMap((p) => p.path),
    ...formBoxes.flatMap(({ box }) => [[box.minX, box.minY] as [number, number], [box.maxX, box.maxY] as [number, number]]),
  ];
  const minX = allPts.length ? Math.min(...allPts.map((p) => p[0])) : 0;
  const maxX = allPts.length ? Math.max(...allPts.map((p) => p[0])) : 0;
  const minY = allPts.length ? Math.min(...allPts.map((p) => p[1])) : 0;
  const maxY = allPts.length ? Math.max(...allPts.map((p) => p[1])) : 0;
  const maxZ = Math.max(
    0,
    ...model.walls.map((w) => (w.base ?? 0) + w.height),
    ...(model.levels ?? []).map((l) => l.base + l.height),
    ...formBoxes.map(({ box }) => box.maxZ),
  );

  const counts = {
    error: findings.filter((f) => f.severity === "error").length,
    issue: findings.filter((f) => f.severity === "issue").length,
    note: findings.filter((f) => f.severity === "note").length,
  };

  // Architectural design-quality evaluation kept cleanly distinct from technical geometry defects.
  const intentionalSimplicity = /\b(?:minimal|monolithic|austere|restrained|pure|simple)\b/i.test(model.design?.intent ?? "");
  const storeyCount = model.levels?.length ?? 1;
  const occupiedSlabs = (model.slabs ?? []).filter((s) => !s.role);
  const hasCourtyardOrVoids = occupiedSlabs.some((s) => (s.holes?.length ?? 0) > 0) || (model.editableMasses?.length ?? 0) > 1;
  const hasFacadeArticulation = Boolean(
    model.facade?.reveal || model.facade?.fins || (model.facade?.cornice && model.facade.cornice !== "none") ||
    model.walls.some((w) => w.facade && (w.facade.reveal || w.facade.fins || (w.facade.cornice && w.facade.cornice !== "none"))) ||
    forms.some((f) => f.role === "screen" || f.role === "truss" || f.role === "arcade" || f.role === "colonnade"),
  );
  const hasEntranceSequence = model.openings.some((o) => o.kind !== "window" && o.sill < 0.1)
    && (forms.some((f) => f.role === "canopy" || f.role === "colonnade") || (model.assemblies ?? []).some((a) => a.role === "circulation"));
  const hasArticulatedRoof = model.roof.kind !== "flat" || forms.some((f) => isRoofReplacement(f) || f.role === "dome" || f.role === "shell" || f.role === "vault" || f.role === "roof");
  const distinctMaterials = new Set([
    model.materials.walls,
    model.materials.roof,
    ...(model.elementMaterials ?? []).map((m) => m.material),
  ]).size;
  const hasSiteContext = (model.slabs ?? []).some((s) => s.role === "site") || forms.some((f) => f.role === "landscape") || (model.pergolas?.length ?? 0) > 0;
  const technicalDefectCount = findings.filter((f) =>
    f.severity === "error" || (f.severity === "issue" && ["unintended-intersection", "unintended-repetition", "opening-host", "blocked-circulation", "inconsistent-levels", "roof-relationship"].includes(f.category)),
  ).length;
  const designCritique = findings
    .filter((f) => !["unintended-intersection", "unintended-repetition", "opening-host", "blocked-circulation", "inconsistent-levels"].includes(f.category))
    .slice(0, 6)
    .map(({ category, severity, message, elementIds }) => ({ category, severity, message, elementIds }));

  return {
    ok: counts.error === 0,
    ...(spatial ? { spatial } : {}),
    findings,
    counts,
    technicalDefectCount,
    designQuality: {
      intentionalSimplicity,
      massingHierarchy: hasCourtyardOrVoids || storeyCount > 1 || forms.length >= 4 ? "articulated" : "single-volume",
      facadeDepth: hasFacadeArticulation ? "developed" : intentionalSimplicity ? "restrained" : "flat",
      entranceComposition: hasEntranceSequence ? "articulated" : model.openings.some((o) => o.kind !== "window") ? "basic" : "missing",
      roofArticulation: hasArticulatedRoof ? "articulated" : hasRoofSlab || model.roof.kind === "flat" ? "flat-slab" : "missing",
      siteAndLandscape: hasSiteContext ? "integrated" : "minimal",
      materialTransitions: distinctMaterials >= 3 ? "layered" : "uniform",
      vectorReadiness: model.walls.length >= 4 && model.openings.length >= 2 ? "clear" : "sparse",
      critique: designCritique,
    },
    dimensions: {
      width: Number((maxX - minX).toFixed(2)),
      depth: Number((maxY - minY).toFixed(2)),
      height: Number(maxZ.toFixed(2)),
      storeys: model.levels?.length ?? 1,
      wallCount: model.walls.length,
      openingCount: model.openings.length,
      formCount: forms.length,
    },
  };
}
