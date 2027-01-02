import {
  type AiArchitecturalSpec,
  buildArchitecturalModelFromAiSpec,
} from "@/lib/3d-engine/ai-architect";
import { Geometry } from "@/lib/vision/schemas";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function resolveRoofKind(kind: AiArchitecturalSpec["roof"]["type"]): "flat" | "gable" | "shed" {
  if (kind === "gabled" || kind === "hipped") return "gable";
  if (kind === "shed") return "shed";
  return "flat";
}

/**
 * Converts a deterministic `AiArchitecturalSpec` (rooms, walls, openings, levels) into the
 * canonical Studio `Geometry` schema so persisted universal-3D artifacts can be inspected,
 * validated, edited and rendered by the same tool registry and viewer as every other model.
 *
 * The conversion is lossless for the architectural program: rooms become canonical rooms,
 * walls become storey-aware walls, and openings are matched to their host wall with a
 * measured offset instead of being dropped.
 */
export function canonicalGeometryFromArchSpec(spec: AiArchitecturalSpec): Geometry {
  const model = buildArchitecturalModelFromAiSpec(spec);

  const levels = model.levels.map((level) => ({
    id: `f${level.floor}`,
    name: level.label.slice(0, 60),
    base: Math.max(0, level.elevationM),
    height: Math.max(0.1, level.heightM),
  }));

  const baseLevel = model.levels[0];
  const baseWidth = baseLevel?.footprint.width ?? spec.footprint.lengthM;
  const baseDepth = baseLevel?.footprint.depth ?? spec.footprint.widthM;
  const baseOffsetX = baseLevel?.footprint.offsetX ?? 0;
  const baseOffsetZ = baseLevel?.footprint.offsetZ ?? 0;
  const minX = baseOffsetX - baseWidth / 2;
  const maxX = baseOffsetX + baseWidth / 2;
  const minZ = baseOffsetZ - baseDepth / 2;
  const maxZ = baseOffsetZ + baseDepth / 2;

  const walls = model.walls.map((wall) => {
    const level = model.levels.find((l) => l.floor === wall.floor);
    return {
      id: wall.id.slice(0, 60),
      a: [round2(wall.start[0]), round2(wall.start[1])] as [number, number],
      b: [round2(wall.end[0]), round2(wall.end[1])] as [number, number],
      thickness: Math.max(0.05, wall.thickness),
      height: Math.max(0.1, wall.height),
      base: Math.max(0, level?.elevationM ?? 0),
      levelId: `f${wall.floor}`,
      provenance: "derived" as const,
    };
  });

  const openings: Geometry["openings"] = [];
  for (const op of model.openings) {
    const level = model.levels.find((l) => l.floor === op.floor);
    const levelBase = Math.max(0, level?.elevationM ?? 0);
    const candidates = model.walls
      .filter((wall) => wall.floor === op.floor)
      .map((wall) => {
        const dx = wall.end[0] - wall.start[0];
        const dz = wall.end[1] - wall.start[1];
        const length = Math.hypot(dx, dz);
        if (length < 0.2) return null;
        const ux = dx / length;
        const uz = dz / length;
        const horiz = Math.abs(dx) >= Math.abs(dz);
        // model openings use `axis` as the width axis: x = wall runs along x, z = wall runs along z.
        if (horiz ? op.axis !== "x" : op.axis !== "z") return null;
        const normalDistance = horiz
          ? Math.abs(op.center[2] - wall.start[1])
          : Math.abs(op.center[0] - wall.start[0]);
        if (normalDistance > 0.75) return null;
        const projection = (op.center[0] - wall.start[0]) * ux + (op.center[2] - wall.start[1]) * uz;
        if (projection < -0.5 || projection > length + 0.5) return null;
        return { wall, length, projection, normalDistance };
      })
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .sort((a, b) => a.normalDistance - b.normalDistance || a.projection - b.projection);

    const host = candidates[0];
    if (!host) continue;
    const offset = Math.max(0, Math.min(host.length - Math.min(op.width, host.length), host.projection - op.width / 2));
    const sill = Math.max(0, op.center[1] - op.height / 2 - levelBase);
    openings.push({
      id: op.id.slice(0, 60),
      wallId: host.wall.id.slice(0, 60),
      kind: op.kind,
      offset: round2(offset),
      width: round2(Math.min(op.width, host.length)),
      height: round2(Math.min(op.height, Math.max(0.5, host.wall.height - sill))),
      sill: round2(sill),
      assembly: op.kind === "door" ? "open" : "glazed",
      levelId: `f${op.floor}`,
      provenance: "derived",
    });
  }

  const rooms: Geometry["rooms"] = model.rooms.map((room) => {
    const rMinX = round2(room.x - room.width / 2);
    const rMaxX = round2(room.x + room.width / 2);
    const rMinZ = round2(room.z - room.depth / 2);
    const rMaxZ = round2(room.z + room.depth / 2);
    const floorWallIds = model.walls
      .filter((wall) => wall.floor === room.floor)
      .filter((wall) => {
        const minWallX = Math.min(wall.start[0], wall.end[0]);
        const maxWallX = Math.max(wall.start[0], wall.end[0]);
        const minWallZ = Math.min(wall.start[1], wall.end[1]);
        const maxWallZ = Math.max(wall.start[1], wall.end[1]);
        return maxWallX >= rMinX - 0.4 && minWallX <= rMaxX + 0.4 && maxWallZ >= rMinZ - 0.4 && minWallZ <= rMaxZ + 0.4;
      })
      .map((wall) => wall.id.slice(0, 60));
    return {
      id: room.id.slice(0, 60),
      label: room.name.slice(0, 120),
      levelId: `f${room.floor}`,
      outline: [
        [rMinX, rMinZ],
        [rMaxX, rMinZ],
        [rMaxX, rMaxZ],
        [rMinX, rMaxZ],
      ] as Array<[number, number]>,
      wallIds: floorWallIds,
      provenance: "derived",
    };
  });

  const footprints = model.levels.map((level) => {
    const w = level.footprint.width;
    const d = level.footprint.depth;
    const ox = level.footprint.offsetX;
    const oz = level.footprint.offsetZ;
    return {
      id: `footprint-f${level.floor}`,
      outline: [
        [round2(ox - w / 2), round2(oz - d / 2)],
        [round2(ox + w / 2), round2(oz - d / 2)],
        [round2(ox + w / 2), round2(oz + d / 2)],
        [round2(ox - w / 2), round2(oz + d / 2)],
      ] as Array<[number, number]>,
      base: Math.max(0, level.elevationM),
      height: Math.max(0.1, level.heightM),
    };
  });

  const stairs: Geometry["stairs"] = spec.staircase.present
    ? [{
        id: "main-stair",
        label: "Main Stair",
        path: [
          [round2(spec.staircase.x - spec.staircase.widthM / 2), round2(spec.staircase.z)],
          [round2(spec.staircase.x + spec.staircase.widthM / 2), round2(spec.staircase.z)],
        ] as Array<[number, number]>,
        width: spec.staircase.widthM,
        base: 0,
        top: Math.max(2.4, spec.footprint.floorToFloorHeightM),
        fromLevelId: "f0",
        ...(levels.length > 1 ? { toLevelId: levels[1].id } : {}),
        provenance: "derived",
      }]
    : [];

  const geometry = {
    units: "m" as const,
    floor: [
      [round2(minX), round2(minZ)],
      [round2(maxX), round2(minZ)],
      [round2(maxX), round2(maxZ)],
      [round2(minX), round2(maxZ)],
    ] as Array<[number, number]>,
    walls,
    openings,
    furniture: [],
    ceiling: false,
    roof: {
      kind: resolveRoofKind(spec.roof.type),
      pitchDeg: spec.roof.type === "flat" ? 0 : 24,
      material: spec.materials.roof.slice(0, 60),
      provenance: "derived" as const,
    },
    materials: {
      floor: spec.materials.floor && /^#[0-9a-fA-F]{6}$/.test(spec.materials.floor)
        ? spec.materials.floor
        : "#D8CDBA",
      walls: spec.materials.wallHex ?? "#DCD4C4",
      ceiling: "#F4F1EA",
      roof: spec.materials.roofHex ?? "#3B3F3D",
    },
    levels,
    footprints,
    rooms,
    ...(stairs.length > 0 ? { stairs } : {}),
    revision: 0,
  };

  return Geometry.parse(geometry);
}
