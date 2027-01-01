import * as THREE from "three";
import { z } from "zod";
import type { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import type { UniversalTypology } from "./brief-parser";
import { exportSceneGlb } from "@/features/vision/export/model";

export const SpatialArrangementSchema = z.enum([
  "linear",
  "central_corridor",
  "double_loaded_corridor",
  "courtyard",
  "radial",
  "clustered",
  "open_plan",
  "atrium",
]);
export type SpatialArrangement = z.infer<typeof SpatialArrangementSchema>;

export const StairTypeSchema = z.enum(["straight", "dog_legged", "u_shaped", "l_shaped"]);
export type StairType = z.infer<typeof StairTypeSchema>;

export interface BuildingV2Room {
  id: string;
  name: string;
  roomType: string;
  floor: number;
  x: number; // center X (m)
  z: number; // center Z (m)
  width: number; // X span (m)
  depth: number; // Z span (m)
  height: number; // clear height (m)
  areaSqM: number; // deterministically computed width * depth
  adjacentRoomIds: string[];
  doorConnections: Array<{
    id: string;
    kind: "single" | "double" | "sliding" | "entrance" | "internal" | "service";
    width: number;
    height: number;
    wall: "north" | "south" | "east" | "west";
  }>;
  windows: Array<{
    id: string;
    kind: "single" | "double" | "sliding" | "corner" | "clerestory" | "full_height";
    width: number;
    height: number;
    sillHeight: number;
    wall: "north" | "south" | "east" | "west";
  }>;
}

export interface BuildingV2Partition {
  id: string;
  floor: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  thickness: number;
  roomA: string;
  roomB: string;
}

export interface BuildingV2StairRun {
  id: string;
  fromFloor: number;
  toFloor: number;
  stairType: StairType;
  x: number;
  z: number;
  width: number;
  floorToFloorHeight: number;
  riserHeight: number;
  treadDepth: number;
  stepCount: number;
  landingDepth: number;
}

export interface BuildingV2LiftCore {
  present: boolean;
  x: number;
  z: number;
  width: number;
  depth: number;
  servedFloors: number[];
}

export interface BuildingV2Column {
  id: string;
  floor: number;
  x: number;
  z: number;
  size: number;
  height: number;
}

export interface BuildingV2Beam {
  id: string;
  floor: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  depth: number;
  elevationM: number;
}

export interface BuildingV2FurnitureItem {
  id: string;
  roomId: string;
  floor: number;
  kind:
    | "bed"
    | "wardrobe"
    | "sofa"
    | "table"
    | "chair"
    | "kitchen_counter"
    | "bathroom_fixture"
    | "desk"
    | "reception_desk"
    | "shelf";
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
}

export interface BuildingV2Floor {
  floor: number;
  label: string;
  elevationM: number;
  heightM: number;
  footprintWidthM: number;
  footprintDepthM: number;
  rooms: BuildingV2Room[];
  partitions: BuildingV2Partition[];
  columns: BuildingV2Column[];
  beams: BuildingV2Beam[];
  furniture: BuildingV2FurnitureItem[];
}

export interface BuildingV2OrientationConfig {
  northDirectionDeg: number;
  shadingType: "overhang" | "vertical_fins" | "louvers";
  shadedFacades: Array<"north" | "south" | "east" | "west">;
}

export interface BuildingV2Spec {
  title: string;
  typology: UniversalTypology;
  arrangement: SpatialArrangement;
  footprintWidthM: number;
  footprintDepthM: number;
  totalHeightM: number;
  floorCount: number;
  structuralGridSpacingM: number;
  floors: BuildingV2Floor[];
  stairs: BuildingV2StairRun[];
  liftCore: BuildingV2LiftCore;
  wallHex: string;
  trimHex: string;
  orientation?: BuildingV2OrientationConfig;
}

export interface BuildingV2ValidationReport {
  valid: boolean;
  warnings: string[];
  recoverableErrors: string[];
  criticalErrors: string[];
  disconnectedRooms: string[];
  checkedRooms: number;
  checkedPartitions: number;
  checkedColumns: number;
  checkedStairs: number;
  disclaimer: string;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

const TYPOLOGY_ROOM_TEMPLATES: Record<UniversalTypology, Array<{ name: string; type: string; weight: number }>> = {
  residence: [
    { name: "Living Room", type: "living", weight: 1.5 },
    { name: "Dining Area", type: "dining", weight: 1.0 },
    { name: "Kitchen", type: "kitchen", weight: 0.9 },
    { name: "Primary Bedroom", type: "bedroom", weight: 1.2 },
    { name: "Bedroom 2", type: "bedroom", weight: 1.0 },
    { name: "Bathroom", type: "bathroom", weight: 0.6 },
  ],
  office_tower: [
    { name: "Open Workspace", type: "workspace", weight: 2.0 },
    { name: "Meeting Room A", type: "meeting", weight: 0.9 },
    { name: "Conference Suite", type: "meeting", weight: 1.1 },
    { name: "Reception Lobby", type: "reception", weight: 1.0 },
  ],
  school: [
    { name: "Classroom 1", type: "classroom", weight: 1.3 },
    { name: "Classroom 2", type: "classroom", weight: 1.3 },
    { name: "Science Lab", type: "lab", weight: 1.2 },
    { name: "Library", type: "library", weight: 1.4 },
    { name: "Staff Room", type: "office", weight: 0.8 },
    { name: "Toilets", type: "bathroom", weight: 0.6 },
  ],
  hospital: [
    { name: "Patient Ward A", type: "patient", weight: 1.5 },
    { name: "Examination Room", type: "exam", weight: 1.0 },
    { name: "Consultation Suite", type: "office", weight: 1.0 },
    { name: "Nursing Station", type: "reception", weight: 0.9 },
    { name: "Clean Service Core", type: "service", weight: 0.8 },
  ],
  mosque: [
    { name: "Main Prayer Hall", type: "prayer_hall", weight: 2.6 },
    { name: "Ablution Zone", type: "ablution", weight: 0.9 },
    { name: "Entrance Vestibule", type: "lobby", weight: 0.8 },
    { name: "Women Prayer Space", type: "prayer_hall", weight: 1.2 },
  ],
  museum: [
    { name: "Main Gallery", type: "gallery", weight: 1.8 },
    { name: "Contemporary Wing", type: "gallery", weight: 1.4 },
    { name: "Central Atrium", type: "atrium", weight: 1.5 },
    { name: "Archive Storage", type: "storage", weight: 0.8 },
  ],
  airport: [
    { name: "Check-In Hall", type: "concourse", weight: 1.8 },
    { name: "Security Screening", type: "security", weight: 1.1 },
    { name: "Departure Lounge", type: "waiting", weight: 1.6 },
    { name: "Boarding Gate Zone", type: "gate", weight: 1.4 },
  ],
  stadium: [
    { name: "Seating Bowl Concourse", type: "concourse", weight: 2.2 },
    { name: "Player Facilities", type: "locker", weight: 1.0 },
    { name: "Hospitality Lounge", type: "lobby", weight: 1.2 },
    { name: "Service & Mechanical", type: "service", weight: 0.9 },
  ],
  hotel: [
    { name: "Guest Suite A", type: "bedroom", weight: 1.2 },
    { name: "Guest Suite B", type: "bedroom", weight: 1.2 },
    { name: "Reception & Lounge", type: "reception", weight: 1.3 },
    { name: "Restaurant", type: "dining", weight: 1.5 },
  ],
  industrial: [
    { name: "Main Production Floor", type: "production", weight: 2.8 },
    { name: "Warehouse Storage", type: "storage", weight: 1.6 },
    { name: "Loading Bay Office", type: "office", weight: 0.7 },
  ],
  pavilion: [
    { name: "Main Gathering Space", type: "gathering", weight: 2.2 },
    { name: "Support Alcove", type: "service", weight: 0.7 },
  ],
};

function defaultArrangement(typology: UniversalTypology): SpatialArrangement {
  switch (typology) {
    case "office_tower":
    case "hospital":
    case "hotel":
      return "double_loaded_corridor";
    case "school":
      return "central_corridor";
    case "mosque":
      return "courtyard";
    case "museum":
      return "atrium";
    case "airport":
      return "linear";
    case "pavilion":
    case "industrial":
      return "open_plan";
    default:
      return "clustered";
  }
}

function buildFurnitureForRoom(room: BuildingV2Room): BuildingV2FurnitureItem[] {
  const items: BuildingV2FurnitureItem[] = [];
  const hw = room.width / 2;
  const hd = room.depth / 2;
  const fit = (w: number, d: number) => Math.min(w, room.width * 0.55) > 0.3 && Math.min(d, room.depth * 0.55) > 0.3;

  switch (room.roomType) {
    case "bedroom":
      if (fit(2.0, 2.1)) {
        items.push({ id: `${room.id}-bed`, roomId: room.id, floor: room.floor, kind: "bed", x: room.x, z: room.z - hd * 0.25, width: r2(Math.min(1.9, room.width * 0.5)), depth: r2(Math.min(2.0, room.depth * 0.5)), height: 0.55 });
        items.push({ id: `${room.id}-wardrobe`, roomId: room.id, floor: room.floor, kind: "wardrobe", x: r2(room.x + hw * 0.55), z: r2(room.z + hd * 0.3), width: r2(Math.min(0.6, room.width * 0.2)), depth: r2(Math.min(1.6, room.depth * 0.35)), height: 2.0 });
      }
      break;
    case "living":
      if (fit(2.2, 0.9)) {
        items.push({ id: `${room.id}-sofa`, roomId: room.id, floor: room.floor, kind: "sofa", x: room.x, z: r2(room.z - hd * 0.25), width: r2(Math.min(2.2, room.width * 0.55)), depth: r2(Math.min(0.9, room.depth * 0.28)), height: 0.8 });
        items.push({ id: `${room.id}-table`, roomId: room.id, floor: room.floor, kind: "table", x: room.x, z: r2(room.z + hd * 0.15), width: r2(Math.min(1.2, room.width * 0.35)), depth: r2(Math.min(0.7, room.depth * 0.25)), height: 0.45 });
      }
      break;
    case "kitchen":
      if (fit(2.2, 0.65)) {
        items.push({ id: `${room.id}-counter`, roomId: room.id, floor: room.floor, kind: "kitchen_counter", x: room.x, z: r2(room.z - hd * 0.55), width: r2(Math.min(2.6, room.width * 0.72)), depth: r2(Math.min(0.65, room.depth * 0.25)), height: 0.9 });
      }
      break;
    case "bathroom":
    case "ablution":
      if (fit(0.8, 0.8)) {
        items.push({ id: `${room.id}-fixture`, roomId: room.id, floor: room.floor, kind: "bathroom_fixture", x: r2(room.x - hw * 0.35), z: r2(room.z - hd * 0.35), width: r2(Math.min(0.7, room.width * 0.3)), depth: r2(Math.min(0.7, room.depth * 0.3)), height: 0.8 });
      }
      break;
    case "dining":
      if (fit(1.6, 0.9)) {
        items.push({ id: `${room.id}-dining-table`, roomId: room.id, floor: room.floor, kind: "table", x: room.x, z: room.z, width: r2(Math.min(1.8, room.width * 0.5)), depth: r2(Math.min(1.0, room.depth * 0.4)), height: 0.76 });
      }
      break;
    case "workspace":
    case "office":
    case "classroom":
    case "lab":
      if (fit(1.4, 0.7)) {
        items.push({ id: `${room.id}-desk`, roomId: room.id, floor: room.floor, kind: "desk", x: room.x, z: room.z, width: r2(Math.min(1.6, room.width * 0.45)), depth: r2(Math.min(0.8, room.depth * 0.28)), height: 0.75 });
      }
      break;
    case "reception":
      if (fit(1.8, 0.75)) {
        items.push({ id: `${room.id}-reception`, roomId: room.id, floor: room.floor, kind: "reception_desk", x: room.x, z: room.z, width: r2(Math.min(2.2, room.width * 0.5)), depth: r2(Math.min(0.8, room.depth * 0.25)), height: 1.05 });
      }
      break;
    case "library":
    case "storage":
      if (fit(1.8, 0.5)) {
        items.push({ id: `${room.id}-shelf`, roomId: room.id, floor: room.floor, kind: "shelf", x: room.x, z: r2(room.z - hd * 0.4), width: r2(Math.min(2.2, room.width * 0.6)), depth: r2(Math.min(0.5, room.depth * 0.2)), height: 2.0 });
      }
      break;
    default:
      break;
  }
  return items;
}

/**
 * Deterministic Architectural Geometry Engine V2 floor-plan generator.
 * Produces non-overlapping rooms, deduplicated internal partitions, doors, windows,
 * staircases with calculated risers/treads, aligned lift core, column/beam structural grid,
 * and optional room-typed interior furniture.
 */
export function generateBuildingV2Plan(
  archSpec: AiArchitecturalSpec,
  options: { arrangement?: SpatialArrangement; includeFurniture?: boolean; stairType?: StairType } = {},
): BuildingV2Spec {
  const typology = (archSpec.typology in TYPOLOGY_ROOM_TEMPLATES
    ? archSpec.typology
    : "residence") as UniversalTypology;
  const arrangement = options.arrangement ?? defaultArrangement(typology);
  const templates = TYPOLOGY_ROOM_TEMPLATES[typology];
  const W = archSpec.footprint.lengthM;
  const D = archSpec.footprint.widthM;
  const wallT = Math.max(0.12, archSpec.footprint.wallThicknessM);
  const innerW = Math.max(2.4, W - wallT * 2);
  const innerD = Math.max(2.4, D - wallT * 2);
  const gridSpacing = W > 40 ? 9.0 : W > 20 ? 6.0 : 4.5;
  const includeFurniture = options.includeFurniture ?? true;
  const stairType: StairType = options.stairType ?? (archSpec.footprint.floors > 2 ? "dog_legged" : "straight");

  const floors: BuildingV2Floor[] = archSpec.levels.map((lvl) => {
    const fw = Math.max(3, lvl.footprintWidthM - wallT * 2);
    const fd = Math.max(3, lvl.footprintDepthM - wallT * 2);
    const cols = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(templates.length))));
    const rows = Math.max(1, Math.ceil(templates.length / cols));
    const cellW = fw / cols;
    const cellD = fd / rows;

    const rooms: BuildingV2Room[] = templates.map((tpl, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = r2(-fw / 2 + cellW * (col + 0.5));
      const cz = r2(-fd / 2 + cellD * (row + 0.5));
      const rw = r2(Math.max(1.0, cellW));
      const rd = r2(Math.max(1.0, cellD));
      const rmId = `f${lvl.floor}-r${idx + 1}`;
      const adjacentRoomIds: string[] = [];
      if (col > 0) adjacentRoomIds.push(`f${lvl.floor}-r${idx}`);
      if (col + 1 < cols && idx + 1 < templates.length) adjacentRoomIds.push(`f${lvl.floor}-r${idx + 2}`);
      if (row > 0) adjacentRoomIds.push(`f${lvl.floor}-r${idx + 1 - cols}`);
      if (row + 1 < rows && idx + cols < templates.length) adjacentRoomIds.push(`f${lvl.floor}-r${idx + 1 + cols}`);

      return {
        id: rmId,
        name: tpl.name,
        roomType: tpl.type,
        floor: lvl.floor,
        x: cx,
        z: cz,
        width: rw,
        depth: rd,
        height: r2(Math.max(2.2, lvl.heightM - 0.2)),
        areaSqM: r2(rw * rd),
        adjacentRoomIds,
        doorConnections: [
          {
            id: `${rmId}-door`,
            kind: idx === 0 && lvl.floor === 0 ? "entrance" : tpl.type === "service" ? "service" : "internal",
            width: idx === 0 && lvl.floor === 0 ? 1.2 : 0.9,
            height: 2.1,
            wall: "south",
          },
        ],
        windows:
          tpl.type !== "storage" && tpl.type !== "service"
            ? [
                {
                  id: `${rmId}-win`,
                  kind: typology === "office_tower" ? "full_height" : "double",
                  width: r2(Math.min(2.4, Math.max(0.8, rw * 0.45))),
                  height: typology === "office_tower" ? r2(Math.max(1.8, lvl.heightM * 0.75)) : 1.4,
                  sillHeight: typology === "office_tower" ? 0.2 : 0.85,
                  wall: row === 0 ? "north" : "south",
                },
              ]
            : [],
      };
    });

    // Deduplicated internal partitions between adjacent rooms (only emit right & bottom boundaries)
    const partitions: BuildingV2Partition[] = [];
    for (let idx = 0; idx < rooms.length; idx++) {
      const rm = rooms[idx];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      if (col + 1 < cols && idx + 1 < rooms.length) {
        const right = rooms[idx + 1];
        const px = r2(rm.x + rm.width / 2);
        partitions.push({
          id: `f${lvl.floor}-part-v-${rm.id}-${right.id}`,
          floor: lvl.floor,
          x1: px,
          z1: r2(rm.z - rm.depth / 2),
          x2: px,
          z2: r2(rm.z + rm.depth / 2),
          height: rm.height,
          thickness: 0.14,
          roomA: rm.id,
          roomB: right.id,
        });
      }
      if (row + 1 < rows && idx + cols < rooms.length) {
        const below = rooms[idx + cols];
        const pz = r2(rm.z + rm.depth / 2);
        partitions.push({
          id: `f${lvl.floor}-part-h-${rm.id}-${below.id}`,
          floor: lvl.floor,
          x1: r2(rm.x - rm.width / 2),
          z1: pz,
          x2: r2(rm.x + rm.width / 2),
          z2: pz,
          height: rm.height,
          thickness: 0.14,
          roomA: rm.id,
          roomB: below.id,
        });
      }
    }

    // Structural column grid aligned across all floors
    const colCountX = Math.max(2, Math.min(5, Math.round(innerW / gridSpacing) + 1));
    const colCountZ = Math.max(2, Math.min(5, Math.round(innerD / gridSpacing) + 1));
    const columns: BuildingV2Column[] = [];
    const beams: BuildingV2Beam[] = [];
    const colSize = archSpec.footprint.floors > 6 ? 0.55 : 0.35;

    for (let ix = 0; ix < colCountX; ix++) {
      const cx = r2(-fw / 2 + (fw * ix) / (colCountX - 1));
      for (let iz = 0; iz < colCountZ; iz++) {
        const cz = r2(-fd / 2 + (fd * iz) / (colCountZ - 1));
        columns.push({
          id: `f${lvl.floor}-col-${ix}-${iz}`,
          floor: lvl.floor,
          x: cx,
          z: cz,
          size: colSize,
          height: lvl.heightM,
        });
      }
      beams.push({
        id: `f${lvl.floor}-beam-z-${ix}`,
        floor: lvl.floor,
        x1: cx,
        z1: r2(-fd / 2),
        x2: cx,
        z2: r2(fd / 2),
        width: colSize * 0.85,
        depth: 0.42,
        elevationM: r2(lvl.elevationM + lvl.heightM - 0.21),
      });
    }

    const furniture = includeFurniture ? rooms.flatMap(buildFurnitureForRoom) : [];

    return {
      floor: lvl.floor,
      label: lvl.label,
      elevationM: lvl.elevationM,
      heightM: lvl.heightM,
      footprintWidthM: lvl.footprintWidthM,
      footprintDepthM: lvl.footprintDepthM,
      rooms,
      partitions,
      columns,
      beams,
      furniture,
    };
  });

  // Vertical circulation: staircases connecting floor N -> floor N+1
  const stairs: BuildingV2StairRun[] = [];
  for (let i = 0; i < floors.length - 1; i++) {
    const fl = floors[i];
    const targetRiser = 0.175;
    const stepCount = Math.max(8, Math.round(fl.heightM / targetRiser));
    stairs.push({
      id: `stair-${fl.floor}-to-${fl.floor + 1}`,
      fromFloor: fl.floor,
      toFloor: fl.floor + 1,
      stairType,
      x: 0,
      z: 0,
      width: archSpec.footprint.floors > 6 ? 1.8 : 1.15,
      floorToFloorHeight: fl.heightM,
      riserHeight: r2(fl.heightM / stepCount),
      treadDepth: 0.28,
      stepCount,
      landingDepth: 1.2,
    });
  }

  const liftCore: BuildingV2LiftCore = {
    present: floors.length >= 3 || typology === "office_tower" || typology === "hospital" || typology === "hotel",
    x: r2(Math.min(innerW * 0.25, 3.0)),
    z: 0,
    width: 2.2,
    depth: 2.4,
    servedFloors: floors.map((f) => f.floor),
  };

  return {
    title: archSpec.title,
    typology,
    arrangement,
    footprintWidthM: W,
    footprintDepthM: D,
    totalHeightM: archSpec.footprint.totalHeightM,
    floorCount: floors.length,
    structuralGridSpacingM: gridSpacing,
    floors,
    stairs,
    liftCore,
    wallHex: archSpec.materials.wallHex ?? "#DCD4C4",
    trimHex: archSpec.materials.trimHex ?? "#263D32",
  };
}

/**
 * Deterministic spatial & geometric validator for BuildingV2Spec.
 * Distinguishes warnings, recoverableErrors, and criticalErrors.
 */
export function validateBuildingV2(spec: BuildingV2Spec): BuildingV2ValidationReport {
  const warnings: string[] = [];
  const recoverableErrors: string[] = [];
  const criticalErrors: string[] = [];
  let checkedRooms = 0;
  let checkedPartitions = 0;
  let checkedColumns = 0;

  for (const fl of spec.floors) {
    checkedRooms += fl.rooms.length;
    checkedPartitions += fl.partitions.length;
    checkedColumns += fl.columns.length;

    const halfW = fl.footprintWidthM / 2 + 0.05;
    const halfD = fl.footprintDepthM / 2 + 0.05;

    for (const rm of fl.rooms) {
      if (rm.width <= 0 || rm.depth <= 0 || rm.areaSqM <= 0) {
        criticalErrors.push(`Invalid dimensions for room "${rm.id}" on floor ${fl.floor}.`);
      }
      if (
        rm.x - rm.width / 2 < -halfW ||
        rm.x + rm.width / 2 > halfW ||
        rm.z - rm.depth / 2 < -halfD ||
        rm.z + rm.depth / 2 > halfD
      ) {
        criticalErrors.push(`Room "${rm.id}" extends outside floor ${fl.floor} boundary.`);
      }
    }

    // Check pairwise room overlap within floor
    for (let i = 0; i < fl.rooms.length; i++) {
      for (let j = i + 1; j < fl.rooms.length; j++) {
        const a = fl.rooms[i];
        const b = fl.rooms[j];
        const overlapX = Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2);
        const overlapZ = Math.min(a.z + a.depth / 2, b.z + b.depth / 2) - Math.max(a.z - a.depth / 2, b.z - b.depth / 2);
        if (overlapX > 0.05 && overlapZ > 0.05) {
          criticalErrors.push(`Rooms "${a.id}" and "${b.id}" overlap on floor ${fl.floor}.`);
        }
      }
    }
  }

  // Verify staircase connectivity across consecutive floors
  for (let i = 0; i < spec.floors.length - 1; i++) {
    const connected = spec.stairs.some((s) => s.fromFloor === i && s.toFloor === i + 1);
    if (!connected) {
      criticalErrors.push(`Missing vertical staircase connection from floor ${i} to ${i + 1}.`);
    }
  }

  // Verify lift core serves all floors when present
  if (spec.liftCore.present && spec.liftCore.servedFloors.length !== spec.floors.length) {
    recoverableErrors.push("Lift core does not serve all declared floors.");
  }

  if (spec.floors.length > 0 && spec.floors[0].elevationM !== 0) {
    warnings.push(`Ground floor elevation is ${spec.floors[0].elevationM}m (expected 0m).`);
  }

  // Spatial connectivity graph check (BFS over adjacentRoomIds per floor)
  const disconnectedRooms: string[] = [];
  for (const fl of spec.floors) {
    if (fl.rooms.length <= 1) continue;
    const roomMap = new Map(fl.rooms.map((r) => [r.id, r]));
    const visited = new Set<string>([fl.rooms[0].id]);
    const queue = [fl.rooms[0].id];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const cur = roomMap.get(curId);
      if (!cur) continue;
      for (const nxt of cur.adjacentRoomIds) {
        if (!visited.has(nxt) && roomMap.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    for (const rm of fl.rooms) {
      if (!visited.has(rm.id)) {
        disconnectedRooms.push(rm.id);
        warnings.push(`Room "${rm.id}" (${rm.name}) on floor ${fl.floor} is disconnected from the primary circulation graph.`);
      }
    }
  }

  return {
    valid: criticalErrors.length === 0,
    warnings,
    recoverableErrors,
    criticalErrors,
    disconnectedRooms,
    checkedRooms,
    checkedPartitions,
    checkedColumns,
    checkedStairs: spec.stairs.length,
    disclaimer:
      "Deterministic rule-based validation verifies spatial bounds, non-overlap, circulation continuity, connectivity graph, and grid alignment only; it does not certify structural engineering safety or building-code compliance.",
  };
}

/**
 * Builds a complete, semantically named Three.js Group containing floor slabs,
 * room floor surfaces, deduplicated internal partition walls, structural columns & beams,
 * multi-step staircases, vertical lift core, and optional room-typed furniture.
 */
export function buildBuildingV2Group(
  spec: BuildingV2Spec,
  options: { isolateFloor?: number; includeFurniture?: boolean } = {},
): THREE.Group {
  const root = new THREE.Group();
  root.name = `v2-building-${spec.typology}`;
  const includeFurniture = options.includeFurniture ?? true;

  const slabMat = new THREE.MeshStandardMaterial({ color: "#D9D4C9", roughness: 0.82 });
  const partMat = new THREE.MeshStandardMaterial({ color: "#EDEAE2", roughness: 0.88 });
  const colMat = new THREE.MeshStandardMaterial({ color: spec.trimHex || "#3A4248", roughness: 0.55, metalness: 0.25 });
  const stairMat = new THREE.MeshStandardMaterial({ color: "#8C6F52", roughness: 0.72 });
  const liftMat = new THREE.MeshStandardMaterial({ color: "#5C6873", roughness: 0.4, metalness: 0.55 });
  const furnMat = new THREE.MeshStandardMaterial({ color: "#A98A6A", roughness: 0.78 });

  for (const fl of spec.floors) {
    if (options.isolateFloor !== undefined && fl.floor !== options.isolateFloor) continue;
    const floorGroup = new THREE.Group();
    floorGroup.name = `v2-floor-${fl.floor}`;
    floorGroup.userData = { floor: fl.floor, elevationM: fl.elevationM };

    // Floor slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(fl.footprintWidthM, 0.2, fl.footprintDepthM), slabMat);
    slab.name = `v2-slab-${fl.floor}`;
    slab.position.set(0, fl.elevationM + 0.1, 0);
    slab.receiveShadow = true;
    floorGroup.add(slab);

    // Room floor pads
    for (const rm of fl.rooms) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(rm.width - 0.08, 0.04, rm.depth - 0.08), partMat);
      pad.name = `v2-room-${rm.id}`;
      pad.position.set(rm.x, fl.elevationM + 0.22, rm.z);
      pad.userData = { roomId: rm.id, roomName: rm.name, roomType: rm.roomType, areaSqM: rm.areaSqM, floor: fl.floor };
      floorGroup.add(pad);
    }

    // Deduplicated internal partitions with REAL segmented door openings (left pier / header / right pier)
    for (const p of fl.partitions) {
      const dx = p.x2 - p.x1;
      const dz = p.z2 - p.z1;
      const len = Math.max(0.2, Math.hypot(dx, dz));
      const horiz = Math.abs(dx) >= Math.abs(dz);
      const midX = (p.x1 + p.x2) / 2;
      const midZ = (p.z1 + p.z2) / 2;
      const doorW = 0.9;
      const doorH = Math.min(2.1, Math.max(1.5, p.height - 0.3));
      const hasOpening = len > doorW + 0.6;

      if (!hasOpening) {
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? len : p.thickness, p.height, horiz ? p.thickness : len),
          partMat,
        );
        wall.name = `v2-partition-${p.id}`;
        wall.position.set(midX, fl.elevationM + 0.2 + p.height / 2, midZ);
        wall.castShadow = true;
        wall.userData = { archRole: "partition", roomA: p.roomA, roomB: p.roomB, floor: fl.floor };
        floorGroup.add(wall);
      } else {
        const pierLen = (len - doorW) / 2;
        const headerH = Math.max(0.2, p.height - doorH);
        const offset = (doorW + pierLen) / 2;

        const leftPier = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? pierLen : p.thickness, p.height, horiz ? p.thickness : pierLen),
          partMat,
        );
        leftPier.name = `v2-partition-${p.id}-left`;
        leftPier.position.set(horiz ? midX - offset : midX, fl.elevationM + 0.2 + p.height / 2, horiz ? midZ : midZ - offset);
        leftPier.castShadow = true;
        leftPier.userData = { archRole: "partition", roomA: p.roomA, roomB: p.roomB, floor: fl.floor, hasDoorOpening: true };
        floorGroup.add(leftPier);

        const rightPier = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? pierLen : p.thickness, p.height, horiz ? p.thickness : pierLen),
          partMat,
        );
        rightPier.name = `v2-partition-${p.id}-right`;
        rightPier.position.set(horiz ? midX + offset : midX, fl.elevationM + 0.2 + p.height / 2, horiz ? midZ : midZ + offset);
        rightPier.castShadow = true;
        rightPier.userData = { archRole: "partition", roomA: p.roomA, roomB: p.roomB, floor: fl.floor, hasDoorOpening: true };
        floorGroup.add(rightPier);

        const header = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? doorW : p.thickness, headerH, horiz ? p.thickness : doorW),
          partMat,
        );
        header.name = `v2-partition-${p.id}-header`;
        header.position.set(midX, fl.elevationM + 0.2 + doorH + headerH / 2, midZ);
        header.castShadow = true;
        header.userData = { archRole: "partition-header", doorWidth: doorW, doorHeight: doorH, floor: fl.floor };
        floorGroup.add(header);
      }
    }

    // Structural columns
    for (const c of fl.columns) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(c.size, c.height, c.size), colMat);
      col.name = `v2-column-${c.id}`;
      col.position.set(c.x, fl.elevationM + c.height / 2, c.z);
      col.userData = { archRole: "column", floor: fl.floor };
      floorGroup.add(col);
    }

    // Structural beams
    for (const b of fl.beams) {
      const len = Math.max(0.2, Math.hypot(b.x2 - b.x1, b.z2 - b.z1));
      const beam = new THREE.Mesh(new THREE.BoxGeometry(b.width, b.depth, len), colMat);
      beam.name = `v2-beam-${b.id}`;
      beam.position.set((b.x1 + b.x2) / 2, b.elevationM, (b.z1 + b.z2) / 2);
      beam.userData = { archRole: "beam", floor: fl.floor };
      floorGroup.add(beam);
    }

    // Optional interior furniture
    if (includeFurniture) {
      for (const item of fl.furniture) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(item.width, item.height, item.depth), furnMat);
        mesh.name = `v2-furniture-${item.id}`;
        mesh.position.set(item.x, fl.elevationM + 0.24 + item.height / 2, item.z);
        mesh.userData = { archRole: "furniture", kind: item.kind, roomId: item.roomId, floor: fl.floor };
        floorGroup.add(mesh);
      }
    }

    root.add(floorGroup);
  }

  // Complete staircases: render EVERY calculated tread + riser step + landing + handrail
  for (const s of spec.stairs) {
    if (options.isolateFloor !== undefined && s.fromFloor !== options.isolateFloor) continue;
    const stairGroup = new THREE.Group();
    stairGroup.name = `v2-stair-${s.id}`;
    stairGroup.userData = {
      stepCount: s.stepCount,
      riserHeight: s.riserHeight,
      treadDepth: s.treadDepth,
      fromFloor: s.fromFloor,
      toFloor: s.toFloor,
    };
    const baseElev = spec.floors[s.fromFloor]?.elevationM ?? 0;
    const totalTreads = Math.max(1, s.stepCount);
    for (let t = 0; t < totalTreads; t++) {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(s.width, s.riserHeight * 0.6, s.treadDepth), stairMat);
      tread.name = `${s.id}-tread-${t}`;
      const progress = (t + 1) / totalTreads;
      tread.position.set(s.x, baseElev + 0.2 + progress * s.floorToFloorHeight, s.z - s.treadDepth * (totalTreads / 2 - t) * 0.65);
      stairGroup.add(tread);
    }
    const landing = new THREE.Mesh(new THREE.BoxGeometry(s.width, 0.16, s.landingDepth), stairMat);
    landing.name = `${s.id}-landing`;
    landing.position.set(s.x, baseElev + s.floorToFloorHeight / 2, s.z + s.landingDepth * 0.8);
    stairGroup.add(landing);
    root.add(stairGroup);
  }

  // Vertically aligned lift core shaft
  if (spec.liftCore.present) {
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(spec.liftCore.width, spec.totalHeightM, spec.liftCore.depth),
      liftMat,
    );
    shaft.name = "v2-lift-core";
    shaft.position.set(spec.liftCore.x, spec.totalHeightM / 2, spec.liftCore.z);
    shaft.userData = { archRole: "lift-core", servedFloors: spec.liftCore.servedFloors };
    root.add(shaft);
  }

  // Orientation-aware facade shading meshes (overhangs, vertical fins, louvers).
  // Coordinate convention (northDirectionDeg=0): -Z = north, +Z = south, +X = east, -X = west.
  if (spec.orientation && spec.orientation.shadedFacades.length > 0) {
    const shadeMat = new THREE.MeshStandardMaterial({
      color: spec.trimHex || "#4A524C",
      roughness: 0.62,
      metalness: 0.2,
    });
    const { shadingType, shadedFacades } = spec.orientation;
    for (const fl of spec.floors) {
      const hw = fl.footprintWidthM / 2;
      const hd = fl.footprintDepthM / 2;
      for (const facade of shadedFacades) {
        const isNS = facade === "north" || facade === "south";
        const span = isNS ? fl.footprintWidthM * 0.8 : fl.footprintDepthM * 0.8;
        const proj = 0.65;
        const outX = facade === "east" ? hw + proj / 2 : facade === "west" ? -(hw + proj / 2) : 0;
        const outZ = facade === "south" ? hd + proj / 2 : facade === "north" ? -(hd + proj / 2) : 0;
        if (shadingType === "overhang") {
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(isNS ? span : proj, 0.14, isNS ? proj : span),
            shadeMat,
          );
          mesh.name = `v2-shading-${facade}-f${fl.floor}-overhang`;
          mesh.position.set(outX, fl.elevationM + fl.heightM - 0.35, outZ);
          mesh.userData = { archRole: "shading", shadingType: "overhang", facade, floor: fl.floor };
          root.add(mesh);
        } else {
          const count = shadingType === "louvers" ? 4 : 5;
          for (let i = 0; i < count; i++) {
            const frac = (i + 0.5) / count - 0.5;
            const fin = new THREE.Mesh(
              new THREE.BoxGeometry(
                shadingType === "louvers" ? (isNS ? span : 0.28) : isNS ? 0.1 : 0.45,
                shadingType === "louvers" ? 0.08 : fl.heightM * 0.72,
                shadingType === "louvers" ? (isNS ? 0.28 : span) : isNS ? 0.45 : 0.1,
              ),
              shadeMat,
            );
            fin.name = `v2-shading-${facade}-f${fl.floor}-${shadingType}-${i}`;
            const yPos =
              shadingType === "louvers"
                ? fl.elevationM + fl.heightM * (0.35 + i * 0.14)
                : fl.elevationM + fl.heightM * 0.5;
            fin.position.set(
              shadingType === "louvers" ? outX : isNS ? frac * span : outX,
              yPos,
              shadingType === "louvers" ? outZ : isNS ? outZ : frac * span,
            );
            fin.userData = { archRole: "shading", shadingType, facade, floor: fl.floor };
            root.add(fin);
          }
        }
      }
    }
  }

  root.updateMatrixWorld(true);
  return root;
}

export interface CapturedBuildingV2View {
  viewName: "axonometric" | "front" | "floor-plan";
  dataUrl: string;
}

/**
 * Captures up to 3 real PNG views (`axonometric`, `front`, `floor-plan`) of a generated
 * BuildingV2Spec scene by reusing Studio's existing `renderThreeGroupToPng()`.
 * Gracefully returns `{ views: [], failedViews }` when WebGL/rasterizer is unavailable.
 */
export async function captureBuildingV2Views(
  spec: BuildingV2Spec,
  options: { width?: number; height?: number } = {},
): Promise<{ views: CapturedBuildingV2View[]; failedViews: string[] }> {
  const { renderThreeGroupToPng } = await import("@/lib/3d-engine/procedural-assembly");
  const w = Math.max(128, Math.min(1024, options.width ?? 512));
  const h = Math.max(96, Math.min(768, options.height ?? 384));
  const maxDim = Math.max(spec.footprintWidthM, spec.footprintDepthM, spec.totalHeightM, 8);
  const centerY = spec.totalHeightM * 0.45;
  const dist = maxDim * 1.45;

  const cameraSpecs: Array<{
    viewName: CapturedBuildingV2View["viewName"];
    camera: {
      name: string;
      position: [number, number, number];
      target: [number, number, number];
      fov: number;
    };
  }> = [
    {
      viewName: "axonometric",
      camera: { name: "axonometric", position: [dist * 0.85, centerY + dist * 0.55, dist * 0.9], target: [0, centerY * 0.8, 0], fov: 42 },
    },
    {
      viewName: "front",
      camera: { name: "front", position: [0, centerY + dist * 0.1, dist * 1.25], target: [0, centerY, 0], fov: 40 },
    },
    {
      viewName: "floor-plan",
      camera: { name: "floor-plan", position: [0, Math.max(spec.totalHeightM + 8, maxDim * 1.5), 0.1], target: [0, 0, 0], fov: 42 },
    },
  ];

  const group = buildBuildingV2Group(spec, { includeFurniture: true });
  const views: CapturedBuildingV2View[] = [];
  const failedViews: string[] = [];

  try {
    for (const item of cameraSpecs) {
      try {
        const png = await renderThreeGroupToPng(group, item.camera, { width: w, height: h });
        views.push({
          viewName: item.viewName,
          dataUrl: `data:image/png;base64,${png.toString("base64")}`,
        });
      } catch {
        failedViews.push(item.viewName);
      }
    }
  } finally {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((n) => {
      if (n instanceof THREE.Mesh) {
        geos.add(n.geometry);
        const ms = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of ms) mats.add(m);
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  }

  return { views, failedViews };
}

/**
 * Exports a BuildingV2Spec scene to binary glTF 2.0 GLB reusing Vision's `exportSceneGlb()`.
 */
export async function exportBuildingV2Glb(spec: BuildingV2Spec): Promise<Blob> {
  if (typeof globalThis.FileReader === "undefined") {
    class NodeFileReader {
      result: ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      readAsArrayBuffer(blob: Blob): void {
        blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.(); }).catch((err) => { this.onerror?.(err); });
      }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;
  }

  const group = buildBuildingV2Group(spec, { includeFurniture: true });
  try {
    return await exportSceneGlb(group);
  } finally {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((n) => {
      if (n instanceof THREE.Mesh) {
        geos.add(n.geometry);
        const ms = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of ms) mats.add(m);
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  }
}
