import { exteriorSide } from "@/lib/geometry/exterior-side";
import type { Form } from "@/lib/geometry/form-schema";
import { polygonArea, segLength, segmentInsideRing } from "@/lib/geometry/validate";
import { roomOverlap, siteAreaFits } from "@/lib/geometry/room-boundary";
import { METRES_PER } from "@/lib/geometry/units";
import { wallPath } from "@/lib/geometry/wall-path";
import { materialColour, type MaterialName } from "@/lib/model/materials";
import type { Geometry } from "@/lib/vision/schemas";
import type { ArchShape, ComponentWire } from "@/lib/geometry/component-schema";
import { componentFromWire, SCREEN_PATTERNS } from "@/lib/geometry/component-schema";
import type { ConstructionPlan } from "@/lib/vision/construction-schema";

type Point = [number, number];
type Wall = Geometry["walls"][number];
type Side = "front" | "rear" | "left" | "right";
type Provenance = "confirmed" | "proposed";
type AssemblySystem =
  | "continuous-jaali"
  | "double-skin-envelope"
  | "courtyard-arcade"
  | "diagrid-exoskeleton"
  | "folded-plate-roof"
  | "sculptural-canopy"
  | "recessed-colonnade"
  | "civic-forecourt";

export type AssemblyOutcome =
  | { ok: true; model: Geometry; targets: string[]; summary: string }
  | { ok: false; message: string; needsConfirmation?: boolean; elementIds?: string[] };

const deg = (rad: number) => (rad * 180) / Math.PI;
const safeId = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

function usedIds(model: Geometry): Set<string> {
  return new Set([
    ...model.walls.map((w) => w.id),
    ...model.openings.map((o) => o.id),
    ...(model.slabs ?? []).map((s) => s.id),
    ...(model.stairs ?? []).map((s) => s.id),
    ...(model.columns ?? []).map((c) => c.id),
    ...(model.pergolas ?? []).map((p) => p.id),
    ...(model.forms ?? []).map((f) => f.id),
    ...(model.assemblies ?? []).map((a) => a.id),
    ...(model.rooms ?? []).map((r) => r.id),
  ]);
}

export function wallSide(wall: Wall, model: Geometry): Side | null {
  const outside = exteriorSide(wall, model);
  if (!outside || wall.curveOffset) return null;
  const path = wallPath(wall, model.units);
  const { tangent } = path.frame(0.5);
  const nx = outside * tangent.y;
  const ny = -outside * tangent.x;
  if (Math.abs(nx) >= Math.abs(ny)) return nx >= 0 ? "right" : "left";
  return ny >= 0 ? "rear" : "front";
}

export function selectExteriorWalls(
  model: Geometry,
  selector: { wallIds?: string[]; side?: Side; levelId?: string },
): Wall[] {
  if (selector.wallIds?.length) {
    const wanted = new Set(selector.wallIds);
    return model.walls.filter((w) => wanted.has(w.id) && !w.curveOffset && exteriorSide(w, model));
  }
  return model.walls.filter((w) => {
    if (selector.levelId && w.levelId !== selector.levelId) return false;
    const s = wallSide(w, model);
    return s !== null && (!selector.side || s === selector.side);
  });
}

function addMaterial(
  existing: Geometry["elementMaterials"],
  ids: string[],
  material: MaterialName,
): NonNullable<Geometry["elementMaterials"]> {
  const set = new Set(ids);
  const color = materialColour(material);
  return [
    ...(existing ?? []).filter((m) => !set.has(m.elementId)),
    ...ids.map((elementId) => ({ elementId, material, color })),
  ];
}

function appendFormsAndAssembly(
  model: Geometry,
  assemblyId: string,
  label: string,
  role: NonNullable<Geometry["assemblies"]>[number]["role"],
  forms: Form[],
  matMap: { ids: string[]; material: MaterialName }[],
  extra?: Partial<Geometry>,
): Geometry {
  let elementMaterials = model.elementMaterials ?? [];
  for (const entry of matMap) {
    elementMaterials = addMaterial(elementMaterials, entry.ids, entry.material);
  }
  return {
    ...model,
    ...extra,
    forms: [...(model.forms ?? []), ...forms],
    assemblies: [...(model.assemblies ?? []), { id: assemblyId, label, role }],
    elementMaterials,
  };
}

function wallFrame(wall: Wall, model: Geometry) {
  const path = wallPath(wall, model.units);
  const outside = exteriorSide(wall, model) || 1;
  const { point: mid, tangent } = path.frame(0.5);
  const rot = deg(Math.atan2(tangent.y, tangent.x));
  const atAlong = (offsetFromStart: number, outwardOffset: number): Point => {
    const { point, tangent: t } = path.frame(Math.max(0, Math.min(1, offsetFromStart / Math.max(path.length, 1e-6))));
    return [point[0] + outside * t.y * outwardOffset, point[1] - outside * t.x * outwardOffset];
  };
  return { path, outside, mid, rot, atAlong };
}

/** Clear span intervals along a wall avoiding door/passage thresholds. */
function wallScreenSpans(wall: Wall, openings: Geometry["openings"], length: number, minSpan: number): [number, number][] {
  const doors = openings
    .filter((o) => o.wallId === wall.id && o.kind !== "window")
    .map((o) => [Math.max(0, o.offset - 0.15), Math.min(length, o.offset + o.width + 0.15)] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const spans: [number, number][] = [];
  let cursor = 0;
  for (const [start, end] of doors) {
    if (start - cursor >= minSpan) spans.push([cursor, start]);
    cursor = Math.max(cursor, end);
  }
  if (length - cursor >= minSpan) spans.push([cursor, length]);
  return spans;
}

export function buildArchitecturalAssembly(
  model: Geometry,
  op: {
    id: string;
    system: AssemblySystem;
    wallIds?: string[];
    side?: Side;
    levelId?: string;
    outline?: Point[];
    standOff?: number;
    depth?: number;
    height?: number;
    bays?: number;
    pattern?: (typeof SCREEN_PATTERNS)[number];
    cellSize?: number;
    arch?: ArchShape;
    material?: MaterialName;
    secondaryMaterial?: MaterialName;
    saveRecipe?: boolean;
    acknowledge?: boolean;
  },
  provenance: Provenance,
): AssemblyOutcome {
  const metre = 1 / METRES_PER[model.units];
  const taken = usedIds(model);
  if (taken.has(op.id)) return { ok: false, message: `Assembly ID "${op.id}" is already in use.` };

  const targetWalls = selectExteriorWalls(model, {
    wallIds: op.wallIds,
    side: op.side ?? (op.wallIds?.length ? undefined : undefined),
    levelId: op.levelId,
  });

  switch (op.system) {
    case "continuous-jaali":
    case "double-skin-envelope": {
      const walls = targetWalls.length ? targetWalls : selectExteriorWalls(model, { side: op.side ?? "front", levelId: op.levelId });
      if (!walls.length) return { ok: false, message: "Select straight exterior walls or a building side for the envelope assembly." };
      const standOff = op.standOff ?? (op.system === "double-skin-envelope" ? 0.55 * metre : 0.28 * metre);
      const depth = op.depth ?? 0.08 * metre;
      const cell = op.cellSize ?? 0.28 * metre;
      const pattern = op.pattern ?? (op.system === "continuous-jaali" ? "star-cross" : "grid");
      const primaryMat: MaterialName = op.material ?? (op.system === "continuous-jaali" ? "terracotta" : "metal");
      const strutMat: MaterialName = op.secondaryMaterial ?? "metal";

      const forms: Form[] = [];
      const primaryIds: string[] = [];
      const strutIds: string[] = [];

      for (const wall of walls) {
        const frame = wallFrame(wall, model);
        const spans = wallScreenSpans(wall, model.openings, frame.path.length, 0.8 * metre);
        for (const [sIdx, [start, end]] of spans.entries()) {
          const spanLen = end - start;
          const bayCount = Math.max(1, Math.min(6, Math.ceil(spanLen / (4.5 * metre))));
          const bayW = spanLen / bayCount;
          const panelH = Math.min(op.height ?? wall.height - 0.35 * metre, wall.height - 0.15 * metre);
          const sillBase = (wall.base ?? 0) + 0.15 * metre;
          for (let b = 0; b < bayCount; b++) {
            const alongMid = start + (b + 0.5) * bayW;
            const center = frame.atAlong(alongMid, wall.thickness / 2 + standOff + depth / 2);
            const id = safeId(`${op.id}-${wall.id}-${sIdx + 1}-${b + 1}`);
            if (taken.has(id)) return { ok: false, message: `Generated panel ID "${id}" already exists.` };
            taken.add(id);
            const spec = componentFromWire({
              type: "screen",
              width: Math.max(0.4 * metre, bayW - 0.06 * metre),
              height: Math.max(0.6 * metre, panelH),
              depth,
              shape: pattern,
              cell: Math.min(cell, Math.max(0.12 * metre, bayW / 3)),
              ...(op.arch ? { arch: op.arch } : {}),
            });
            if (!spec.ok) return { ok: false, message: spec.message };
            forms.push({
              id,
              label: op.system === "continuous-jaali" ? "Continuous jaali bay" : "Double-skin envelope panel",
              role: "screen",
              kind: "component",
              base: sillBase,
              center,
              rotation: ((frame.rot % 360) + 360) % 360,
              assemblyId: op.id,
              provenance,
              component: spec.spec,
            });
            primaryIds.push(id);
          }
          if (op.system === "double-skin-envelope") {
            const strutEnds = [start + 0.08 * metre, end - 0.08 * metre];
            for (const [k, pos] of strutEnds.entries()) {
              const p0 = frame.atAlong(pos, wall.thickness / 2);
              const p1 = frame.atAlong(pos, wall.thickness / 2 + standOff);
              const sid = safeId(`${op.id}-strut-${wall.id}-${sIdx + 1}-${k + 1}`);
              if (!taken.has(sid)) {
                taken.add(sid);
                forms.push({
                  id: sid,
                  label: "Envelope stand-off strut",
                  role: "truss",
                  kind: "sweep",
                  spine: { curve: "polyline", points: [p0, p1] },
                  width: 0.08 * metre,
                  height: 0.12 * metre,
                  base: (wall.base ?? 0) + wall.height - 0.35 * metre,
                  assemblyId: op.id,
                  provenance,
                });
                strutIds.push(sid);
              }
            }
          }
        }
      }

      if (!forms.length) return { ok: false, message: "No unobstructed façade spans fit on the selected walls." };
      if ((model.forms?.length ?? 0) + forms.length > 160) {
        return { ok: false, message: "This assembly would exceed the model's form limit. Apply it to fewer walls at once." };
      }

      const programs = op.saveRecipe !== false ? recordAssemblyRecipe(model.programs, op.id, primaryMat, op.system, cell, depth) : model.programs;
      const next = appendFormsAndAssembly(
        model,
        op.id,
        op.system === "continuous-jaali" ? "Continuous jaali façade" : "Double-skin envelope",
        "envelope",
        forms,
        [
          { ids: primaryIds, material: primaryMat },
          ...(strutIds.length ? [{ ids: strutIds, material: strutMat }] : []),
        ],
        programs ? { programs } : undefined,
      );
      return {
        ok: true,
        model: next,
        targets: [op.id, ...primaryIds, ...strutIds, ...(programs && programs !== model.programs ? ["programs"] : [])],
        summary: `Composed ${op.system} (${primaryIds.length} bays) across ${walls.length} exterior wall${walls.length === 1 ? "" : "s"}.`,
      };
    }

    case "diagrid-exoskeleton": {
      const walls = targetWalls.length ? targetWalls : selectExteriorWalls(model, { side: op.side, levelId: op.levelId });
      if (!walls.length) return { ok: false, message: "Select straight exterior walls or a side for the diagrid exoskeleton." };
      const standOff = op.standOff ?? 0.25 * metre;
      const depth = op.depth ?? 0.24 * metre;
      const mat: MaterialName = op.material ?? "metal";
      const forms: Form[] = [];
      const ids: string[] = [];

      for (const wall of walls) {
        const frame = wallFrame(wall, model);
        if (frame.path.length < 2 * metre) continue;
        const bays = Math.max(2, Math.min(16, op.bays ?? Math.round(frame.path.length / (3 * metre))));
        const id = safeId(`${op.id}-diagrid-${wall.id}`);
        if (taken.has(id)) return { ok: false, message: `Diagrid ID "${id}" already exists.` };
        taken.add(id);
        const spec = componentFromWire({
          type: "truss",
          shape: "diagrid",
          length: frame.path.length,
          span: depth,
          depth,
          height: op.height ?? wall.height,
          count: bays,
        });
        if (!spec.ok) return { ok: false, message: spec.message };
        forms.push({
          id,
          label: "Diagrid exoskeleton bay",
          role: "truss",
          kind: "component",
          base: wall.base ?? 0,
          center: frame.atAlong(frame.path.length / 2, wall.thickness / 2 + standOff + depth / 2),
          rotation: ((frame.rot % 360) + 360) % 360,
          levelId: wall.levelId,
          assemblyId: op.id,
          provenance,
          component: spec.spec,
        });
        ids.push(id);
      }
      if (!ids.length) return { ok: false, message: "No straight exterior wall was long enough for a diagrid panel." };
      const next = appendFormsAndAssembly(model, op.id, "Diagrid exoskeleton", "envelope", forms, [{ ids, material: mat }]);
      return {
        ok: true,
        model: next,
        targets: [op.id, ...ids],
        summary: `Added diagrid exoskeleton across ${ids.length} façade zone${ids.length === 1 ? "" : "s"}.`,
      };
    }

    case "courtyard-arcade":
    case "recessed-colonnade": {
      const mat: MaterialName = op.material ?? "sandstone";
      const forms: Form[] = [];
      const ids: string[] = [];
      const depth = op.depth ?? 2.2 * metre;

      if (op.system === "courtyard-arcade" && op.outline?.length && op.outline.length >= 3) {
        const ring = polygonArea(op.outline) < 0 ? [...op.outline].reverse() : op.outline;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          const len = segLength(a, b);
          if (len < 2.5 * metre) continue;
          const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
          // Inward normal of CCW ring points into the courtyard.
          const nx = -dy, ny = dx;
          const mid: Point = [(a[0] + b[0]) / 2 + nx * (depth / 2), (a[1] + b[1]) / 2 + ny * (depth / 2)];
          const bays = Math.max(2, Math.min(16, op.bays ?? Math.round(len / (3 * metre))));
          const height = op.height ?? (model.levels?.[0]?.height ?? 3.6 * metre);
          const id = safeId(`${op.id}-arcade-${i + 1}`);
          if (taken.has(id)) return { ok: false, message: `Arcade ID "${id}" already exists.` };
          taken.add(id);
          const spec = componentFromWire({
            type: "arcade",
            length: len,
            count: bays,
            depth,
            height,
            springing: height * 0.58,
            pierWidth: Math.min(0.7 * metre, len / (bays * 4)),
            arch: op.arch ?? "semicircular",
            columns: true,
          });
          if (!spec.ok) return { ok: false, message: spec.message };
          forms.push({
            id,
            label: `Courtyard arcade side ${i + 1}`,
            role: "arcade",
            kind: "component",
            base: 0,
            center: mid,
            rotation: ((deg(Math.atan2(dy, dx)) % 360) + 360) % 360,
            assemblyId: op.id,
            provenance,
            component: spec.spec,
          });
          ids.push(id);
        }
      } else {
        const walls = targetWalls.length ? targetWalls : selectExteriorWalls(model, { side: op.side ?? "front", levelId: op.levelId ?? model.levels?.[0]?.id });
        if (!walls.length) return { ok: false, message: "Supply a courtyard outline or select straight exterior walls." };
        for (const wall of walls) {
          const frame = wallFrame(wall, model);
          if (frame.path.length < 3 * metre) continue;
          const height = op.height ?? wall.height;
          const center = frame.atAlong(frame.path.length / 2, wall.thickness / 2 + depth * 0.55);
          const id = safeId(`${op.id}-${op.system === "courtyard-arcade" ? "arc" : "col"}-${wall.id}`);
          if (taken.has(id)) return { ok: false, message: `Component ID "${id}" already exists.` };
          taken.add(id);
          const bays = Math.max(2, Math.min(16, op.bays ?? Math.round(frame.path.length / (3 * metre))));
          const wire: ComponentWire = op.system === "courtyard-arcade"
            ? {
                type: "arcade",
                length: frame.path.length,
                count: bays,
                depth,
                height,
                springing: height * 0.58,
                pierWidth: Math.min(0.7 * metre, frame.path.length / (bays * 4)),
                arch: op.arch ?? "semicircular",
                columns: true,
              }
            : {
                type: "colonnade",
                length: frame.path.length - 0.6 * metre,
                count: bays + 1,
                radius: 0.24 * metre,
                height,
                shape: "plain",
                entablature: 0.42 * metre,
                depth,
              };
          const spec = componentFromWire(wire);
          if (!spec.ok) return { ok: false, message: spec.message };
          forms.push({
            id,
            label: op.system === "courtyard-arcade" ? "Courtyard arcade" : "Recessed colonnade",
            role: op.system === "courtyard-arcade" ? "arcade" : "colonnade",
            kind: "component",
            base: wall.base ?? 0,
            center,
            rotation: ((frame.rot % 360) + 360) % 360,
            levelId: wall.levelId,
            assemblyId: op.id,
            provenance,
            component: spec.spec,
          });
          ids.push(id);
        }
      }
      if (!ids.length) return { ok: false, message: "No edge was long enough for an arcade or colonnade." };
      const next = appendFormsAndAssembly(
        model,
        op.id,
        op.system === "courtyard-arcade" ? "Courtyard arcade" : "Ground-floor colonnade",
        "envelope",
        forms,
        [{ ids, material: mat }],
      );
      return { ok: true, model: next, targets: [op.id, ...ids], summary: `Composed ${op.system} across ${ids.length} run${ids.length === 1 ? "" : "s"}.` };
    }

    case "folded-plate-roof": {
      const outline = op.outline ?? model.roof.outline ?? model.floor;
      if (outline.length < 3) return { ok: false, message: "Provide a roof outline for the folded-plate roof." };
      if ((model.roof.provenance === "confirmed" || model.roof.provenance === "observed") && !op.acknowledge) {
        return { ok: false, message: "The existing roof is confirmed. Confirm the replacement first.", needsConfirmation: true, elementIds: ["roof"] };
      }
      const xs = outline.map((p) => p[0]);
      const ys = outline.map((p) => p[1]);
      const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const spanX = maxX - minX, spanY = maxY - minY;
      const alongX = spanX >= spanY;
      const folds = Math.max(2, Math.min(8, op.bays ?? 4));
      const rise = op.height ?? Math.min(3.5 * metre, Math.max(1.0 * metre, Math.min(spanX, spanY) * 0.16));
      const thickness = op.depth ?? 0.24 * metre;
      const topDatum = Math.max(...(model.levels ?? []).map((l) => l.base + l.height), ...(model.walls ?? []).map((w) => (w.base ?? 0) + w.height));
      const overhang = 0.6 * metre;
      const start = (alongX ? minY : minX) - overhang;
      const end = (alongX ? maxY : maxX) + overhang;
      const lenStart = (alongX ? minX : minY) - overhang;
      const lenEnd = (alongX ? maxX : maxY) + overhang;

      const profiles: { elevation: number; outline: Point[]; crease?: boolean }[] = [];
      const steps = folds * 2;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const coord = start + (end - start) * t;
        const elev = i % 2 === 1 ? rise : 0;
        const profOutline: Point[] = alongX
          ? [[lenStart, coord - 0.05 * metre], [lenEnd, coord - 0.05 * metre], [lenEnd, coord + 0.05 * metre], [lenStart, coord + 0.05 * metre]]
          : [[coord - 0.05 * metre, lenStart], [coord + 0.05 * metre, lenStart], [coord + 0.05 * metre, lenEnd], [coord - 0.05 * metre, lenEnd]];
        profiles.push({ elevation: elev, outline: profOutline, crease: true });
      }
      const id = safeId(`${op.id}-folded-roof`);
      const form: Form = {
        id,
        label: "Folded plate roof",
        role: "roof",
        kind: "loft",
        base: topDatum,
        smooth: false,
        openEnds: true,
        thickness,
        assemblyId: op.id,
        provenance,
        profiles,
      };
      const mat: MaterialName = op.material ?? "concrete";
      const roofSlabs = (model.slabs ?? []).filter((s) => s.role === "roof" && s.spaceId === "roof").map((s) => s.id);
      const removedSet = new Set(roofSlabs);
      const next = appendFormsAndAssembly(
        {
          ...model,
          roof: { ...model.roof, kind: "none", pitchDeg: 0, provenance },
          slabs: model.slabs?.filter((s) => !removedSet.has(s.id)),
          elementMaterials: model.elementMaterials?.filter((m) => !removedSet.has(m.elementId)),
          materials: { ...model.materials, roof: materialColour(mat) },
        },
        op.id,
        "Folded plate roof",
        "roof-system",
        [form],
        [{ ids: [id], material: mat }],
      );
      return {
        ok: true,
        model: next,
        targets: [op.id, id, "roof", "surface:roof", ...roofSlabs],
        summary: `Built a ${folds}-fold parametric folded-plate roof over the building.`,
      };
    }

    case "sculptural-canopy": {
      const walls = targetWalls.length ? targetWalls : selectExteriorWalls(model, { side: op.side ?? "front", levelId: model.levels?.[0]?.id });
      const wall = walls[0];
      const outline = op.outline;
      if (!wall && !outline?.length) return { ok: false, message: "Supply a target wall/side or canopy outline." };
      const mat: MaterialName = op.material ?? "timber";
      const strutMat: MaterialName = op.secondaryMaterial ?? "metal";
      const depth = op.depth ?? 3.6 * metre;
      const thickness = 0.18 * metre;

      let profs: { elevation: number; outline: Point[]; crease?: boolean }[];
      let base: number;
      let supportPoints: Point[];

      if (wall) {
        const frame = wallFrame(wall, model);
        const span = Math.min(frame.path.length, op.bays ? op.bays * 2.5 * metre : frame.path.length * 0.6);
        const mid = frame.path.length / 2;
        const p0 = frame.atAlong(mid - span / 2, wall.thickness / 2);
        const p1 = frame.atAlong(mid + span / 2, wall.thickness / 2);
        const q0 = frame.atAlong(mid - span / 2, wall.thickness / 2 + depth);
        const q1 = frame.atAlong(mid + span / 2, wall.thickness / 2 + depth);
        const midBack = frame.atAlong(mid, wall.thickness / 2 + depth * 0.5);
        const midFront = frame.atAlong(mid, wall.thickness / 2 + depth);
        base = (wall.base ?? 0) + Math.min(wall.height - 0.3 * metre, op.height ?? 3.4 * metre);
        profs = [
          { elevation: 0, outline: [p0, p1, [midFront[0], midFront[1]], q0] },
          { elevation: 0.45 * metre, outline: [p0, p1, q1, q0] },
          { elevation: 0.12 * metre, outline: [p0, p1, midBack, q0] },
        ];
        supportPoints = [q0, q1];
      } else {
        const xs = outline!.map((p) => p[0]), ys = outline!.map((p) => p[1]);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const shrink = (k: number): Point[] => outline!.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
        base = op.height ?? 3.6 * metre;
        profs = [
          { elevation: 0, outline: shrink(1) },
          { elevation: 0.6 * metre, outline: shrink(0.92) },
          { elevation: 0.25 * metre, outline: shrink(0.84) },
        ];
        supportPoints = [outline![0], outline![Math.floor(outline!.length / 2)]];
      }

      const canopyId = safeId(`${op.id}-shell`);
      const forms: Form[] = [{
        id: canopyId,
        label: "Sculptural canopy",
        role: "canopy",
        kind: "loft",
        base,
        smooth: true,
        thickness,
        assemblyId: op.id,
        provenance,
        profiles: profs,
      }];
      const postIds: string[] = [];
      supportPoints.forEach((pt, idx) => {
        const pid = safeId(`${op.id}-strut-${idx + 1}`);
        if (!taken.has(pid)) {
          taken.add(pid);
          forms.push({
            id: pid,
            label: `Canopy support ${idx + 1}`,
            role: "colonnade",
            kind: "extrude",
            base: 0,
            height: base,
            outline: [
              [pt[0] - 0.14 * metre, pt[1] - 0.14 * metre],
              [pt[0] + 0.14 * metre, pt[1] - 0.14 * metre],
              [pt[0] + 0.14 * metre, pt[1] + 0.14 * metre],
              [pt[0] - 0.14 * metre, pt[1] + 0.14 * metre],
            ],
            assemblyId: op.id,
            provenance,
          });
          postIds.push(pid);
        }
      });

      const next = appendFormsAndAssembly(
        model,
        op.id,
        "Sculptural canopy",
        "circulation",
        forms,
        [{ ids: [canopyId], material: mat }, ...(postIds.length ? [{ ids: postIds, material: strutMat }] : [])],
      );
      return { ok: true, model: next, targets: [op.id, canopyId, ...postIds], summary: "Added sculptural canopy assembly." };
    }

    case "civic-forecourt": {
      const walls = targetWalls.length ? targetWalls : selectExteriorWalls(model, { side: op.side ?? "front", levelId: model.levels?.[0]?.id });
      const frontWall = walls[0];
      let outline = op.outline;
      if (!outline?.length) {
        if (!frontWall) return { ok: false, message: "Supply a forecourt outline or a front exterior wall." };
        const frame = wallFrame(frontWall, model);
        const depth = op.depth ?? 7 * metre;
        const p0 = frame.atAlong(0, frontWall.thickness / 2 + 0.25 * metre);
        const p1 = frame.atAlong(frame.path.length, frontWall.thickness / 2 + 0.25 * metre);
        const q1 = frame.atAlong(frame.path.length, frontWall.thickness / 2 + depth);
        const q0 = frame.atAlong(0, frontWall.thickness / 2 + depth);
        outline = [p0, p1, q1, q0];
      }
      const spaceId = safeId(`${op.id}-forecourt`).slice(0, 40);
      if (model.rooms?.some((r) => r.programSpaceId === spaceId) || !siteAreaFits(model, spaceId, outline)) {
        return { ok: false, message: "The forecourt outline overlaps an occupied floor plate or existing site zone." };
      }
      const siteId = safeId(`${op.id}-plaza`);
      const pavingMat: MaterialName = op.material ?? "sandstone";
      const accentMat: MaterialName = op.secondaryMaterial ?? "timber";

      const forms: Form[] = [];
      const accentIds: string[] = [];
      const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const alongX = (maxX - minX) >= (maxY - minY);

      // Shade trees at opposite corners/edges if they stay strictly inside the forecourt and clear of slabs.
      const treeRadius = 1.4 * metre;
      const candidateTrees: Point[] = alongX
        ? [[minX + treeRadius + 0.5 * metre, cy], [maxX - treeRadius - 0.5 * metre, cy]]
        : [[cx, minY + treeRadius + 0.5 * metre], [cx, maxY - treeRadius - 0.5 * metre]];

      candidateTrees.forEach((center, idx) => {
        const crown: Point[] = Array.from({ length: 12 }, (_, j) => [
          center[0] + treeRadius * Math.cos((j * Math.PI) / 6),
          center[1] + treeRadius * Math.sin((j * Math.PI) / 6),
        ]);
        const inside = crown.every((pt, j) => segmentInsideRing(pt, crown[(j + 1) % crown.length], outline!, 0.01 * metre));
        const hitsSlab = (model.slabs ?? []).some((s) => !s.role && Math.abs(s.base) < 0.05 * metre && roomOverlap(crown, s.outline, s.holes) > 0.01 * metre ** 2);
        if (inside && !hitsSlab) {
          const tid = safeId(`${op.id}-tree-${idx + 1}`);
          if (!taken.has(tid)) {
            taken.add(tid);
            forms.push({
              id: tid,
              label: `Forecourt shade tree ${idx + 1}`,
              role: "landscape",
              kind: "component",
              base: 0,
              center,
              rotation: 0,
              assemblyId: op.id,
              provenance,
              component: { type: "landscape", shape: "tree", radius: treeRadius, width: treeRadius * 2, height: 4.8 * metre },
            });
          }
        }
      });

      // Bench near the forecourt edge if space allows.
      const benchId = safeId(`${op.id}-bench`);
      if (!taken.has(benchId) && Math.min(maxX - minX, maxY - minY) >= 3 * metre) {
        taken.add(benchId);
        forms.push({
          id: benchId,
          label: "Forecourt seating bench",
          role: "fixture",
          kind: "component",
          base: 0.08 * metre,
          center: [cx, cy],
          rotation: alongX ? 0 : 90,
          assemblyId: op.id,
          provenance,
          component: { type: "furniture", shape: "bench", width: 2.2 * metre, depth: 0.6 * metre, height: 0.45 * metre, count: 1 },
        });
        accentIds.push(benchId);
      }

      const siteSlab: NonNullable<Geometry["slabs"]>[number] = {
        id: siteId,
        spaceId,
        label: "Civic forecourt",
        outline,
        role: "site",
        base: 0,
        thickness: 0.08 * metre,
        provenance,
      };
      const next = appendFormsAndAssembly(
        { ...model, slabs: [...(model.slabs ?? []), siteSlab] },
        op.id,
        "Civic forecourt",
        "landscape",
        forms,
        [
          { ids: [siteId], material: pavingMat },
          ...(accentIds.length ? [{ ids: accentIds, material: accentMat }] : []),
        ],
      );
      return {
        ok: true,
        model: next,
        targets: [op.id, siteId, ...forms.map((f) => f.id)],
        summary: `Composed landscaped civic forecourt with ${forms.length} site elements.`,
      };
    }
  }
}

function recordAssemblyRecipe(
  existing: Geometry["programs"],
  id: string,
  material: MaterialName,
  system: "continuous-jaali" | "double-skin-envelope",
  cell: number,
  depth: number,
): Geometry["programs"] {
  const key = id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 9) || "screen";
  const defKey = /^[a-z]/.test(key) ? key : `s${key}`.slice(0, 9);
  const defs = existing?.definitions ?? [];
  if (defs.some((d) => d.key === defKey)) return existing;
  const def: NonNullable<ConstructionPlan["programs"]>["definitions"][number] = {
    key: defKey,
    label: system === "continuous-jaali" ? "Jaali screen module" : "Double-skin module",
    role: "envelope",
    variables: [
      { name: "cell", initial: cell, min: 0.08, max: 1.5 },
      { name: "depth", initial: depth, min: 0.04, max: 0.6 },
    ],
    components: [{
      key: "panel",
      component: {
        type: "screen",
        label: `${system} bay`,
        at: [0, 0],
        width: 3,
        height: 2.8,
        depth,
        cell,
        shape: system === "continuous-jaali" ? "star-cross" : "grid",
      },
    }],
  };
  return {
    definitions: [...defs, def].slice(0, 12),
    instances: existing?.instances ?? [],
  };
}

export function buildEntranceAssembly(
  model: Geometry,
  op: {
    id: string;
    wallId?: string;
    side?: Side;
    openingId?: string;
    width?: number;
    height?: number;
    offsetFraction?: number;
    canopyDepth?: number;
    canopyThickness?: number;
    postSize?: number;
    ramp?: boolean;
    material?: MaterialName;
    acknowledge?: boolean;
  },
  origin: Geometry,
  provenance: Provenance,
  isConfirmedFn: (m: Geometry, id: string) => boolean,
): AssemblyOutcome {
  const metre = 1 / METRES_PER[model.units];
  const taken = usedIds(model);
  if (taken.has(op.id)) return { ok: false, message: `Entrance assembly ID "${op.id}" is already in use.` };

  let portal = op.openingId ? model.openings.find((o) => o.id === op.openingId && o.kind !== "window") : undefined;
  const wall = portal ? model.walls.find((w) => w.id === portal!.wallId)
    : op.wallId ? model.walls.find((w) => w.id === op.wallId)
      : selectExteriorWalls(model, { side: op.side ?? "front", levelId: model.levels?.[0]?.id })
        .sort((a, b) => wallPath(b, model.units).length - wallPath(a, model.units).length)[0];

  if (!wall || wall.curveOffset || !exteriorSide(wall, model)) {
    return { ok: false, message: "Select a straight ground-floor exterior wall or door for the entrance." };
  }
  if (isConfirmedFn(origin, wall.id) && !op.acknowledge) {
    return { ok: false, message: `${wall.id} is confirmed. Confirm the entrance change first.`, needsConfirmation: true, elementIds: [wall.id] };
  }

  const frame = wallFrame(wall, model);
  const nextWalls = [...model.walls];
  const nextOpenings = [...model.openings];
  const targets: string[] = [op.id, wall.id];

  if (!portal) {
    // Reuse an existing ground door on this wall if one is already present, else cut a centered entrance door.
    portal = nextOpenings.find((o) => o.wallId === wall!.id && o.kind !== "window" && o.sill < 0.08 * metre);
    if (!portal) {
      const doorW = Math.min(op.width ?? 2.2 * metre, frame.path.length - 0.8 * metre);
      const doorH = Math.min(op.height ?? 2.8 * metre, wall.height - 0.3 * metre);
      if (doorW < 1.0 * metre || doorH < 2.1 * metre) {
        return { ok: false, message: "The selected wall is too small for an architectural entrance door." };
      }
      const frac = Math.max(0.15, Math.min(0.85, op.offsetFraction ?? 0.5));
      const offset = Math.max(0.3 * metre, Math.min(frame.path.length - doorW - 0.3 * metre, frame.path.length * frac - doorW / 2));
      const overlapping = nextOpenings.filter((o) => o.wallId === wall!.id && offset < o.offset + o.width && o.offset < offset + doorW);
      if (overlapping.some((o) => o.kind !== "window")) {
        return { ok: false, message: `A door or passage already occupies that span on wall ${wall.id}.` };
      }
      for (const win of overlapping) {
        if (isConfirmedFn(origin, win.id) && !op.acknowledge) {
          return { ok: false, message: `Window ${win.id} on ${wall.id} is confirmed. Confirm replacing it with the entrance door.`, needsConfirmation: true, elementIds: [win.id] };
        }
        const idx = nextOpenings.indexOf(win);
        if (idx >= 0) nextOpenings.splice(idx, 1);
        targets.push(win.id);
      }
      const doorId = safeId(`${op.id}-door`);
      portal = {
        id: doorId,
        wallId: wall.id,
        kind: "door",
        offset,
        width: doorW,
        height: doorH,
        sill: 0,
        assembly: "glazed",
        recess: Math.min(wall.thickness * 0.4, 0.28 * metre),
        levelId: wall.levelId,
        provenance,
      };
      nextOpenings.push(portal);
      targets.push(doorId);
    }
  }

  // Emphasise the entrance wall surround without overwriting confirmed walls.
  const wallIdx = nextWalls.findIndex((w) => w.id === wall!.id);
  nextWalls[wallIdx] = {
    ...wall,
    facade: { ...wall.facade, doorSurround: wall.facade?.doorSurround === "none" || !wall.facade?.doorSurround ? "frame" : wall.facade.doorSurround, reveal: Math.max(wall.facade?.reveal ?? 0, 0.22 * metre), provenance },
  };

  const mid = portal.offset + portal.width / 2;
  const canopySpan = Math.min(frame.path.length, Math.max(portal.width + 1.4 * metre, op.width ? op.width + 1.2 * metre : portal.width + 1.6 * metre));
  const depth = op.canopyDepth ?? 2.4 * metre;
  const thickness = op.canopyThickness ?? 0.22 * metre;
  const underside = Math.min(wall.height - thickness - 0.05 * metre, portal.height + portal.sill + 0.3 * metre);
  const post = op.postSize ?? 0.22 * metre;
  const front = wall.thickness / 2 + depth;
  const atLocal = (x: number, y: number): Point => frame.atAlong(mid + x, y);
  const rect = (l: number, r: number, b: number, f: number): Point[] => [atLocal(l, b), atLocal(r, b), atLocal(r, f), atLocal(l, f)];

  const forms: Form[] = [];
  const matIds: string[] = [];
  const base = wall.base ?? 0;

  const postIds: string[] = [];
  if (post > 0) {
    for (const [idx, side] of [-1, 1].entries()) {
      const pid = safeId(`${op.id}-post-${idx + 1}`);
      const left = side < 0 ? -canopySpan / 2 : canopySpan / 2 - post;
      forms.push({
        id: pid,
        label: `Entrance column ${idx + 1}`,
        role: "colonnade",
        kind: "extrude",
        base,
        height: underside,
        levelId: wall.levelId,
        assemblyId: op.id,
        provenance,
        outline: rect(left, left + post, front - 1.8 * post, front - 0.8 * post),
      });
      postIds.push(pid);
      matIds.push(pid);
    }
  }

  const coverId = safeId(`${op.id}-canopy`);
  forms.push({
    id: coverId,
    label: "Entrance canopy",
    role: "canopy",
    kind: "extrude",
    base: base + underside,
    height: thickness,
    ...(postIds[0] ? { restsOn: postIds[0] } : {}),
    assemblyId: op.id,
    provenance,
    outline: rect(-canopySpan / 2, canopySpan / 2, wall.thickness / 2 - 0.05 * metre, front),
  });
  matIds.push(coverId);

  const padId = safeId(`${op.id}-threshold`);
  forms.push({
    id: padId,
    label: "Entrance threshold pad",
    role: "landscape",
    kind: "extrude",
    base: 0,
    height: 0.08 * metre,
    assemblyId: op.id,
    provenance,
    outline: rect(-canopySpan / 2 - 0.4 * metre, canopySpan / 2 + 0.4 * metre, wall.thickness / 2, front + 1.2 * metre),
  });
  matIds.push(padId);

  if (op.ramp) {
    const rampId = safeId(`${op.id}-ramp`);
    const rampCenter = atLocal(canopySpan / 2 + 1.2 * metre, front + 0.6 * metre);
    const spec = componentFromWire({
      type: "ramp",
      width: 1.5 * metre,
      height: 0.16 * metre,
      length: 2.4 * metre,
      railing: true,
    });
    if (spec.ok) {
      forms.push({
        id: rampId,
        label: "Entrance accessible ramp",
        role: "landscape",
        kind: "component",
        base: 0,
        center: rampCenter,
        rotation: ((frame.rot % 360) + 360) % 360,
        assemblyId: op.id,
        provenance,
        component: spec.spec,
      });
      matIds.push(rampId);
    }
  }

  const mat: MaterialName = op.material ?? "timber";
  const next = appendFormsAndAssembly(
    { ...model, walls: nextWalls, openings: nextOpenings },
    op.id,
    "Architectural entrance",
    "circulation",
    forms,
    [{ ids: matIds, material: mat }],
  );
  return {
    ok: true,
    model: next,
    targets: [...targets, ...matIds],
    summary: `Developed entrance threshold and shelter on ${wall.id} (${portal.id}).`,
  };
}

export function buildDoubleHeightSpace(
  model: Geometry,
  op: {
    id: string;
    fromLevelId: string;
    toLevelId?: string;
    outline: Point[];
    skylight?: boolean;
    guardrail?: boolean;
    label?: string;
    acknowledge?: boolean;
  },
  origin: Geometry,
  provenance: Provenance,
  isConfirmedFn: (m: Geometry, id: string) => boolean,
): AssemblyOutcome {
  const metre = 1 / METRES_PER[model.units];
  const taken = usedIds(model);
  if (taken.has(op.id)) return { ok: false, message: `ID "${op.id}" is already in use.` };
  const levels = [...(model.levels ?? [])].sort((a, b) => a.base - b.base);
  const fromIdx = levels.findIndex((l) => l.id === op.fromLevelId);
  if (fromIdx < 0 || fromIdx >= levels.length - 1) {
    return { ok: false, message: "A double-height space requires a lower storey with at least one storey above it." };
  }
  const toIdx = op.toLevelId ? levels.findIndex((l) => l.id === op.toLevelId) : fromIdx + 1;
  if (toIdx <= fromIdx || toIdx >= levels.length) {
    return { ok: false, message: "Choose an upper storey above the base storey for the double-height volume." };
  }
  if (Math.abs(polygonArea(op.outline)) < 4 * metre ** 2) {
    return { ok: false, message: "A double-height void needs at least 4 m² of clear area." };
  }

  const nextSlabs = [...(model.slabs ?? [])];
  const targets: string[] = [op.id];
  const forms: Form[] = [];

  for (let idx = fromIdx + 1; idx <= toIdx; idx++) {
    const level = levels[idx];
    const roomsOnLevel = (model.rooms ?? []).filter((r) => r.levelId === level.id && r.outline);
    if (roomsOnLevel.some((r) => roomOverlap(op.outline, r.outline!) > 0.05 * metre ** 2)) {
      return { ok: false, message: `The void overlaps a mapped room on ${level.name}. Adjust the outline.` };
    }
    const upperSlabs = nextSlabs.filter((s) => !s.role && Math.abs(s.base - level.base) < 0.05 * metre);
    let cutAny = false;
    for (const slab of upperSlabs) {
      if (roomOverlap(op.outline, slab.outline, slab.holes) < 0.05 * metre ** 2) continue;
      if (isConfirmedFn(origin, slab.id) && !op.acknowledge) {
        return { ok: false, message: `Upper slab ${slab.id} is confirmed. Confirm the void cut first.`, needsConfirmation: true, elementIds: [slab.id] };
      }
      if (op.outline.some((a, i) => !segmentInsideRing(a, op.outline[(i + 1) % op.outline.length], slab.outline, 0.02 * metre, slab.holes))) {
        return { ok: false, message: `The double-height void must fit cleanly inside upper slab ${slab.id}.` };
      }
      const sIdx = nextSlabs.indexOf(slab);
      nextSlabs[sIdx] = { ...slab, holes: [...(slab.holes ?? []), op.outline] };
      targets.push(slab.id);
      cutAny = true;
    }
    if (!cutAny) return { ok: false, message: `No occupied upper slab on ${level.name} encloses that outline.` };

    if (op.guardrail !== false) {
      const railId = safeId(`${op.id}-rail-${idx + 1}`);
      forms.push({
        id: railId,
        label: `${op.label ?? "Double-height"} gallery balustrade`,
        role: "rail",
        kind: "sweep",
        spine: { curve: "polyline", points: [...op.outline, op.outline[0]] },
        width: 0.08 * metre,
        height: 1.05 * metre,
        base: level.base,
        levelId: level.id,
        assemblyId: op.id,
        provenance,
      });
      targets.push(railId);
    }
  }

  if (op.skylight) {
    const xs = op.outline.map((p) => p[0]), ys = op.outline.map((p) => p[1]);
    const w = Math.max(1.2 * metre, (Math.max(...xs) - Math.min(...xs)) * 0.65);
    const l = Math.max(1.2 * metre, (Math.max(...ys) - Math.min(...ys)) * 0.65);
    const skyId = safeId(`${op.id}-skylight`);
    const topLevel = levels[toIdx];
    const spec = componentFromWire({ type: "skylight", shape: "gable", width: w, length: l, height: 0.9 * metre, count: 3 });
    if (spec.ok) {
      forms.push({
        id: skyId,
        label: "Atrium daylight lantern",
        role: "roof",
        kind: "component",
        base: topLevel.base + topLevel.height,
        center: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2],
        rotation: 0,
        assemblyId: op.id,
        provenance,
        component: spec.spec,
      });
      targets.push(skyId);
    }
  }

  const next = appendFormsAndAssembly(
    { ...model, slabs: nextSlabs },
    op.id,
    op.label ?? "Double-height atrium",
    "secondary-mass",
    forms,
    [],
  );
  return {
    ok: true,
    model: next,
    targets,
    summary: `Carved double-height space "${op.label ?? op.id}" with upper gallery protection.`,
  };
}

export function buildConnectingBridge(
  model: Geometry,
  op: {
    id: string;
    label?: string;
    from: Point;
    to: Point;
    levelId: string;
    width: number;
    clearHeight?: number;
    thickness?: number;
    glazed?: boolean;
    material?: MaterialName;
  },
  provenance: Provenance,
): AssemblyOutcome {
  const metre = 1 / METRES_PER[model.units];
  const taken = usedIds(model);
  if (taken.has(op.id)) return { ok: false, message: `Bridge ID "${op.id}" is already in use.` };
  const level = model.levels?.find((l) => l.id === op.levelId);
  if (!level) return { ok: false, message: `No storey "${op.levelId}" for the connecting bridge.` };
  const span = segLength(op.from, op.to);
  if (span < 1.5 * metre || op.width < 1.2 * metre || op.width > 12 * metre) {
    return { ok: false, message: "Bridge span must be at least 1.5 m and width between 1.2 m and 12 m." };
  }

  const dx = (op.to[0] - op.from[0]) / span, dy = (op.to[1] - op.from[1]) / span;
  const nx = -dy, ny = dx;
  const halfW = op.width / 2;
  const offsetEdge = (sign: 1 | -1): [Point, Point] => [
    [op.from[0] + nx * halfW * sign, op.from[1] + ny * halfW * sign],
    [op.to[0] + nx * halfW * sign, op.to[1] + ny * halfW * sign],
  ];
  const deckH = op.thickness ?? 0.35 * metre;
  const deckId = safeId(`${op.id}-deck`);
  const railAId = safeId(`${op.id}-rail-a`);
  const railBId = safeId(`${op.id}-rail-b`);
  const roofId = safeId(`${op.id}-roof`);
  const edgeA = offsetEdge(1);
  const edgeB = offsetEdge(-1);
  const clearH = op.clearHeight ?? Math.min(3.2 * metre, level.height - deckH);

  const forms: Form[] = [
    {
      id: deckId,
      label: `${op.label ?? "Connecting bridge"} deck`,
      role: "bridge",
      kind: "sweep",
      spine: { curve: "polyline", points: [op.from, op.to] },
      width: op.width,
      height: deckH,
      base: level.base - deckH,
      assemblyId: op.id,
      provenance,
    },
    {
      id: railAId,
      label: "Bridge enclosure A",
      role: op.glazed ? "screen" : "rail",
      kind: "sweep",
      spine: { curve: "polyline", points: edgeA },
      width: 0.08 * metre,
      height: op.glazed ? clearH : 1.05 * metre,
      base: level.base,
      levelId: level.id,
      assemblyId: op.id,
      provenance,
    },
    {
      id: railBId,
      label: "Bridge enclosure B",
      role: op.glazed ? "screen" : "rail",
      kind: "sweep",
      spine: { curve: "polyline", points: edgeB },
      width: 0.08 * metre,
      height: op.glazed ? clearH : 1.05 * metre,
      base: level.base,
      levelId: level.id,
      assemblyId: op.id,
      provenance,
    },
  ];
  const ids = [deckId, railAId, railBId];
  if (op.glazed) {
    forms.push({
      id: roofId,
      label: "Bridge canopy roof",
      role: "roof",
      kind: "sweep",
      spine: { curve: "polyline", points: [op.from, op.to] },
      width: op.width + 0.3 * metre,
      height: 0.16 * metre,
      base: level.base + clearH,
      assemblyId: op.id,
      provenance,
    });
    ids.push(roofId);
  }
  const mat: MaterialName = op.material ?? "metal";
  const next = appendFormsAndAssembly(
    model,
    op.id,
    op.label ?? "Connecting bridge",
    "circulation",
    forms,
    [{ ids, material: mat }],
  );
  return {
    ok: true,
    model: next,
    targets: [op.id, ...ids],
    summary: `Added connecting bridge "${op.label ?? op.id}" (${span.toFixed(1)} ${model.units}) on ${level.name}.`,
  };
}
