import * as THREE from "three";
import type { Geometry } from "@/lib/vision/schemas";
import type { ScenePlan } from "./scene-plan";

export interface ArchitecturalRoom {
  id: string;
  name: string;
  floor: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  areaSqM: number;
  dimensionsSource: "supplied" | "conceptual";
}

export interface ArchitecturalWall {
  id: string;
  floor: number;
  start: [number, number];
  end: [number, number];
  height: number;
  thickness: number;
  exterior: boolean;
}

export interface ArchitecturalOpening {
  id: string;
  floor: number;
  kind: "door" | "window";
  center: [number, number, number];
  width: number;
  height: number;
  axis: "x" | "z";
}

export interface ArchitecturalLevel {
  floor: number;
  label: string;
  elevationM: number;
  heightM: number;
  footprint: { width: number; depth: number; offsetX: number; offsetZ: number };
}

export interface ArchitecturalMassingVolume {
  id: string;
  name: string;
  floor: number;
  kind: "main" | "wing" | "cantilever" | "double-height" | "recess" | "pavilion" | "garage";
  x: number;
  z: number;
  width: number;
  depth: number;
  elevationM: number;
  heightM: number;
  roofType: "flat" | "sloped" | "gable" | "hip" | "shed" | "butterfly";
  roofOverhangM: number;
  materialRole: "primary" | "accent" | "stone" | "timber";
}

export interface ArchitecturalFacadeElement {
  id: string;
  kind:
    | "vertical-fin"
    | "horizontal-louver"
    | "curtain-wall"
    | "sliding-glass"
    | "balustrade"
    | "canopy"
    | "feature-wall"
    | "column"
    | "screen"
    | "recess-frame";
  floor: number;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  axis: "x" | "z";
  count: number;
  spacingM: number;
  material: "timber" | "metal" | "glass" | "stone" | "concrete";
}

export interface ArchitecturalSiteSpec {
  siteWidthM: number;
  siteDepthM: number;
  driveway?: { x: number; z: number; width: number; depth: number };
  walkway?: { x: number; z: number; width: number; depth: number };
  terrace?: { x: number; z: number; width: number; depth: number; elevationM?: number };
  boundaryWalls: boolean;
  plantingBeds: Array<{ x: number; z: number; width: number; depth: number }>;
  trees: Array<{ x: number; z: number; heightM: number; canopyRadiusM: number }>;
  landscapeLighting: boolean;
}

export interface ArchitecturalMaterialPalette {
  wallHex: string;
  accentHex: string;
  trimHex: string;
  woodHex: string;
  stoneHex: string;
  roofHex: string;
  glassTintHex: string;
}

export interface ArchitecturalModel {
  title: string;
  category: string;
  floors: number;
  overallDimensionsMetres: [number, number, number];
  dimensionsSource: "supplied" | "conceptual";
  levels: ArchitecturalLevel[];
  rooms: ArchitecturalRoom[];
  walls: ArchitecturalWall[];
  openings: ArchitecturalOpening[];
  volumes?: ArchitecturalMassingVolume[];
  facadeElements?: ArchitecturalFacadeElement[];
  roofType?: "flat" | "gabled" | "hipped" | "shed" | "butterfly" | "multi-level";
  roofOverhangM?: number;
  fasciaHeightM?: number;
  site?: ArchitecturalSiteSpec;
  materialPalette?: ArchitecturalMaterialPalette;
  hasStairs: boolean;
  hasTerrace: boolean;
  includeLandscaping: boolean;
  materials: {
    walls: string;
    trim: string;
    roof: string;
    floor: string;
    glazing: string;
  };
  assumptions: string[];
}

export interface ArchitecturalCompletenessReport {
  complete: boolean;
  score: number;
  checks: {
    hasFloorSlab: boolean;
    hasExteriorWalls: boolean;
    hasRoofAndParapet: boolean;
    hasWindowsAndGlazing: boolean;
    hasEntranceDoor: boolean;
    hasStructuralSupports: boolean;
    hasValidRooms: boolean;
    hasUpperFloorWhenMultiLevel: boolean;
  };
  missing: string[];
}

/**
 * Validates that an architectural model represents a complete recognizable building
 * rather than a bare roof slab and columns.
 */
export function validateArchitecturalCompleteness(
  model: ArchitecturalModel,
): ArchitecturalCompletenessReport {
  const exteriorWalls = model.walls.filter((w) => w.exterior);
  const windows = model.openings.filter((o) => o.kind === "window");
  const doors = model.openings.filter((o) => o.kind === "door");

  const checks = {
    hasFloorSlab: model.levels.length >= 1,
    hasExteriorWalls: exteriorWalls.length >= 4,
    hasRoofAndParapet: model.levels.length >= 1 && model.overallDimensionsMetres[1] >= 2.6,
    hasWindowsAndGlazing: windows.length >= 2,
    hasEntranceDoor: doors.length >= 1,
    hasStructuralSupports: model.levels.length >= 1 && exteriorWalls.length >= 4,
    hasValidRooms:
      model.rooms.length >= 1 &&
      model.rooms.every((r) => r.width > 0.5 && r.depth > 0.5 && r.areaSqM > 0.5),
    hasUpperFloorWhenMultiLevel: model.floors <= 1 || model.levels.length >= 2,
  };

  const entries = Object.entries(checks) as Array<[keyof typeof checks, boolean]>;
  const passed = entries.filter(([, ok]) => ok).length;
  const missing = entries.filter(([, ok]) => !ok).map(([k]) => k);

  return {
    complete: missing.length === 0,
    score: Math.round((passed / entries.length) * 100),
    checks,
    missing,
  };
}

/**
 * Derives a unified ArchitecturalModel from a persisted ScenePlan (and optional 2D Geometry).
 * All 6 architectural views (3D, Front, Side, Plan, Section, Rooms) read from this single model.
 */
export function deriveArchitecturalModel(
  plan: ScenePlan,
  options: { paintHex?: string; geometry?: Geometry | null; prompt?: string } = {},
): ArchitecturalModel {
  const geom = options.geometry ?? null;
  const combinedText = `${plan.title} ${plan.summary} ${options.prompt ?? ""} ${plan.objects
    .map((o) => `${o.name} ${o.subcomponents.join(" ")}`)
    .join(" ")}`.toLowerCase();

  if (geom && geom.walls.length >= 3) {
    const xs = geom.floor.map((p) => p[0]);
    const zs = geom.floor.map((p) => p[1]);
    const minX = xs.length ? Math.min(...xs) : -6;
    const maxX = xs.length ? Math.max(...xs) : 6;
    const minZ = zs.length ? Math.min(...zs) : -4;
    const maxZ = zs.length ? Math.max(...zs) : 4;
    const width = Math.max(4, Number((maxX - minX).toFixed(2)));
    const depth = Math.max(4, Number((maxZ - minZ).toFixed(2)));
    const wallH = geom.walls[0]?.height ?? 3.0;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;

    const walls: ArchitecturalWall[] = geom.walls.map((w, idx) => ({
      id: w.id || `geom-wall-${idx}`,
      floor: 0,
      start: [w.a[0] - cx, w.a[1] - cz],
      end: [w.b[0] - cx, w.b[1] - cz],
      height: w.height,
      thickness: w.thickness,
      exterior: idx < 4,
    }));

    const wallMap = new Map(geom.walls.map((w) => [w.id, w]));
    const openings: ArchitecturalOpening[] = geom.openings.map((op, idx) => {
      const host = wallMap.get(op.wallId);
      const ax = host ? host.a[0] - cx : 0;
      const az = host ? host.a[1] - cz : 0;
      const bx = host ? host.b[0] - cx : 1;
      const bz = host ? host.b[1] - cz : 0;
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const t = Math.min(1, Math.max(0, op.offset / len));
      const axis: "x" | "z" = Math.abs(dx) >= Math.abs(dz) ? "x" : "z";
      return {
        id: op.id || `geom-opening-${idx}`,
        floor: 0,
        kind: op.kind === "door" ? "door" : "window",
        center: [ax + dx * t, op.sill + op.height / 2, az + dz * t],
        width: op.width,
        height: op.height,
        axis,
      };
    });

    const rooms: ArchitecturalRoom[] = (geom.rooms ?? []).map((r, idx) => {
      const outline = r.outline;
      if (outline && outline.length >= 3) {
        const rxs = outline.map((p) => p[0] - cx);
        const rzs = outline.map((p) => p[1] - cz);
        const rMinX = Math.min(...rxs);
        const rMaxX = Math.max(...rxs);
        const rMinZ = Math.min(...rzs);
        const rMaxZ = Math.max(...rzs);
        const rw = Math.max(0.8, Number((rMaxX - rMinX).toFixed(2)));
        const rd = Math.max(0.8, Number((rMaxZ - rMinZ).toFixed(2)));
        return {
          id: r.id || `geom-room-${idx}`,
          name: r.label,
          floor: 0,
          x: Number(((rMinX + rMaxX) / 2).toFixed(2)),
          z: Number(((rMinZ + rMaxZ) / 2).toFixed(2)),
          width: rw,
          depth: rd,
          areaSqM: Number((rw * rd).toFixed(1)),
          dimensionsSource: "supplied",
        };
      }
      const rw = Number((width / Math.max(1, (geom.rooms?.length ?? 1))).toFixed(2));
      const rd = Number((depth * 0.85).toFixed(2));
      return {
        id: r.id || `geom-room-${idx}`,
        name: r.label,
        floor: 0,
        x: Number((-width / 2 + rw * (idx + 0.5)).toFixed(2)),
        z: 0,
        width: rw,
        depth: rd,
        areaSqM: Number((rw * rd).toFixed(1)),
        dimensionsSource: "supplied",
      };
    });

    return {
      title: plan.title,
      category: plan.category,
      floors: 1,
      overallDimensionsMetres: [width, wallH, depth],
      dimensionsSource: "supplied",
      levels: [
        {
          floor: 0,
          label: "Ground Floor",
          elevationM: 0,
          heightM: wallH,
          footprint: { width, depth, offsetX: 0, offsetZ: 0 },
        },
      ],
      rooms:
        rooms.length > 0
          ? rooms
          : [
              {
                id: "supplied-main",
                name: "Main Interior",
                floor: 0,
                x: 0,
                z: 0,
                width: Number((width - 0.5).toFixed(2)),
                depth: Number((depth - 0.5).toFixed(2)),
                areaSqM: Number(((width - 0.5) * (depth - 0.5)).toFixed(1)),
                dimensionsSource: "supplied",
              },
            ],
      walls,
      openings,
      hasStairs: false,
      hasTerrace: false,
      includeLandscaping: /(garden|tree|shrub|landscape|courtyard|villa)/.test(combinedText),
      materials: {
        walls: geom.materials?.walls ?? "Warm limestone stucco",
        trim: options.paintHex ?? "#27352D",
        roof: geom.materials?.roof ?? options.paintHex ?? "#27352D",
        floor: geom.materials?.floor ?? "Honed stone & oak",
        glazing: "Low-E architectural glass",
      },
      assumptions: ["Dimensions derived directly from supplied 2D/3D geometry."],
    };
  }

  const singleStoryRequested = /\b(single[- ]story|one[- ]story|bungalow|pavilion|1[- ]floor)\b/.test(
    combinedText,
  );
  const floors = singleStoryRequested ? 1 : 2;
  const width = 12.0;
  const depth = 8.0;
  const floorHeight = 3.0;
  const totalHeight = floors * floorHeight;
  const trimHex = options.paintHex ?? "#27352D";

  const includeLandscaping =
    /(villa|house|residence|residential|garden|tree|shrub|landscape|courtyard|exterior)/.test(
      combinedText,
    );

  const levels: ArchitecturalLevel[] = [
    {
      floor: 0,
      label: "Ground Floor",
      elevationM: 0,
      heightM: floorHeight,
      footprint: { width: 12.0, depth: 8.0, offsetX: 0, offsetZ: 0 },
    },
  ];

  if (floors === 2) {
    levels.push({
      floor: 1,
      label: "Upper Floor",
      elevationM: floorHeight,
      heightM: floorHeight,
      footprint: { width: 6.4, depth: 7.4, offsetX: 2.6, offsetZ: 0 },
    });
  }

  // Ground floor walls: 12.0m (X: -6..+6) x 8.0m (Z: -4..+4)
  const walls: ArchitecturalWall[] = [
    // Ground exterior perimeter
    { id: "gf-south", floor: 0, start: [-6, 4], end: [6, 4], height: floorHeight, thickness: 0.24, exterior: true },
    { id: "gf-north", floor: 0, start: [-6, -4], end: [6, -4], height: floorHeight, thickness: 0.24, exterior: true },
    { id: "gf-west", floor: 0, start: [-6, -4], end: [-6, 4], height: floorHeight, thickness: 0.24, exterior: true },
    { id: "gf-east", floor: 0, start: [6, -4], end: [6, 4], height: floorHeight, thickness: 0.24, exterior: true },
    // Ground interior partitions matching reference plan
    { id: "gf-part-left", floor: 0, start: [-2, -4], end: [-2, 4], height: floorHeight, thickness: 0.14, exterior: false },
    { id: "gf-part-right", floor: 0, start: [2, -4], end: [2, 4], height: floorHeight, thickness: 0.14, exterior: false },
    { id: "gf-part-horiz-l", floor: 0, start: [-6, 0], end: [-2, 0], height: floorHeight, thickness: 0.14, exterior: false },
    { id: "gf-part-horiz-c", floor: 0, start: [-2, -1.2], end: [2, -1.2], height: floorHeight, thickness: 0.14, exterior: false },
    { id: "gf-part-horiz-r", floor: 0, start: [2, 0], end: [6, 0], height: floorHeight, thickness: 0.14, exterior: false },
  ];

  if (floors === 2) {
    // Upper floor enclosure (X: -0.6..5.8, Z: -3.7..3.7)
    walls.push(
      { id: "uf-south", floor: 1, start: [-0.6, 3.7], end: [5.8, 3.7], height: floorHeight, thickness: 0.22, exterior: true },
      { id: "uf-north", floor: 1, start: [-0.6, -3.7], end: [5.8, -3.7], height: floorHeight, thickness: 0.22, exterior: true },
      { id: "uf-west", floor: 1, start: [-0.6, -3.7], end: [-0.6, 3.7], height: floorHeight, thickness: 0.22, exterior: true },
      { id: "uf-east", floor: 1, start: [5.8, -3.7], end: [5.8, 3.7], height: floorHeight, thickness: 0.22, exterior: true },
      { id: "uf-part-hall", floor: 1, start: [1.8, -3.7], end: [1.8, 3.7], height: floorHeight, thickness: 0.14, exterior: false },
    );
  }

  const openings: ArchitecturalOpening[] = [
    // Front entrance door (south facade)
    { id: "gf-front-door", floor: 0, kind: "door", center: [0, 1.15, 4.0], width: 1.2, height: 2.3, axis: "x" },
    // Ground floor front windows
    { id: "gf-win-front-l", floor: 0, kind: "window", center: [-4.0, 1.5, 4.0], width: 2.1, height: 1.8, axis: "x" },
    { id: "gf-win-front-r", floor: 0, kind: "window", center: [4.0, 1.5, 4.0], width: 2.1, height: 1.8, axis: "x" },
    // Ground floor side & rear windows
    { id: "gf-win-west-1", floor: 0, kind: "window", center: [-6.0, 1.5, 2.0], width: 1.8, height: 1.6, axis: "z" },
    { id: "gf-win-west-2", floor: 0, kind: "window", center: [-6.0, 1.5, -2.0], width: 1.8, height: 1.6, axis: "z" },
    { id: "gf-win-east-1", floor: 0, kind: "window", center: [6.0, 1.5, 2.0], width: 1.8, height: 1.6, axis: "z" },
    { id: "gf-win-east-2", floor: 0, kind: "window", center: [6.0, 1.5, -2.0], width: 1.8, height: 1.6, axis: "z" },
    { id: "gf-win-rear-l", floor: 0, kind: "window", center: [-4.0, 1.5, -4.0], width: 2.0, height: 1.6, axis: "x" },
    { id: "gf-win-rear-r", floor: 0, kind: "window", center: [4.0, 1.5, -4.0], width: 2.0, height: 1.6, axis: "x" },
  ];

  if (floors === 2) {
    openings.push(
      { id: "uf-win-front", floor: 1, kind: "window", center: [3.6, 4.5, 3.7], width: 2.1, height: 1.8, axis: "x" },
      { id: "uf-win-east", floor: 1, kind: "window", center: [5.8, 4.5, 0.0], width: 2.2, height: 1.6, axis: "z" },
      { id: "uf-door-terrace", floor: 1, kind: "door", center: [-0.6, 4.15, 0.8], width: 1.4, height: 2.2, axis: "z" },
      { id: "uf-win-rear", floor: 1, kind: "window", center: [3.6, 4.5, -3.7], width: 2.0, height: 1.6, axis: "x" },
    );
  }

  const rooms: ArchitecturalRoom[] = [
    { id: "rm-living", name: "Living Room", floor: 0, x: -4.0, z: 2.0, width: 4.0, depth: 4.0, areaSqM: 16.0, dimensionsSource: "conceptual" },
    { id: "rm-bed-1", name: "Bedroom 1", floor: 0, x: -4.0, z: -2.0, width: 4.0, depth: 4.0, areaSqM: 16.0, dimensionsSource: "conceptual" },
    { id: "rm-entrance", name: "Entrance", floor: 0, x: 0.0, z: 1.4, width: 4.0, depth: 5.2, areaSqM: 20.8, dimensionsSource: "conceptual" },
    { id: "rm-bath", name: "Bathroom", floor: 0, x: 0.0, z: -2.6, width: 4.0, depth: 2.8, areaSqM: 11.2, dimensionsSource: "conceptual" },
    { id: "rm-kitchen", name: "Kitchen", floor: 0, x: 4.0, z: 2.0, width: 4.0, depth: 4.0, areaSqM: 16.0, dimensionsSource: "conceptual" },
    { id: "rm-bed-2", name: "Bedroom 2", floor: 0, x: 4.0, z: -2.0, width: 4.0, depth: 4.0, areaSqM: 16.0, dimensionsSource: "conceptual" },
  ];

  if (floors === 2) {
    rooms.push(
      { id: "rm-terrace", name: "Roof Terrace", floor: 1, x: -3.3, z: 0.0, width: 5.0, depth: 7.4, areaSqM: 37.0, dimensionsSource: "conceptual" },
      { id: "rm-upper-hall", name: "Upper Hall & Stair", floor: 1, x: 0.6, z: 0.0, width: 2.4, depth: 7.4, areaSqM: 17.8, dimensionsSource: "conceptual" },
      { id: "rm-master", name: "Master Suite", floor: 1, x: 3.8, z: 0.0, width: 4.0, depth: 7.4, areaSqM: 29.6, dimensionsSource: "conceptual" },
    );
  }

  return {
    title: plan.title,
    category: plan.category,
    floors,
    overallDimensionsMetres: [width, totalHeight, depth],
    dimensionsSource: "conceptual",
    levels,
    rooms,
    walls,
    openings,
    hasStairs: floors === 2,
    hasTerrace: floors === 2,
    includeLandscaping,
    materials: {
      walls: "Warm limestone stucco (#EFECE4)",
      trim: `Architectural forest-green / slate (${trimHex})`,
      roof: `Flat membrane roof with parapet (${trimHex})`,
      floor: "Warm oak & honed travertine",
      glazing: "Double-glazed architectural glass",
    },
    assumptions: [
      `Conceptual ${floors}-story residential massing (${width.toFixed(2)} m × ${depth.toFixed(2)} m × ${totalHeight.toFixed(2)} m) synthesized from ScenePlan.`,
      "Room partitions and furniture footprints are architectural layout estimates unless explicit CAD/BIM dimensions are supplied.",
    ],
  };
}

function addArchitecturalBox(
  parent: THREE.Group,
  name: string,
  size: [number, number, number],
  pos: [number, number, number],
  material: THREE.Material,
  edgeMaterial: THREE.LineBasicMaterial,
  archRole: string,
  floor: number,
  addEdges = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { archRole, floor };
  if (addEdges) {
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMaterial);
    edges.userData = { archRole, floor, isEdge: true };
    mesh.add(edges);
  }
  parent.add(mesh);
  return mesh;
}

function addSegmentedWallWithOpenings(
  root: THREE.Group,
  wall: ArchitecturalWall,
  wallOpenings: ArchitecturalOpening[],
  mat: THREE.Material,
  edgeMat: THREE.LineBasicMaterial,
  showEdges: boolean,
  levelElevationM?: number,
): void {
  const dx = wall.end[0] - wall.start[0];
  const dz = wall.end[1] - wall.start[1];
  const len = Math.max(0.2, Math.hypot(dx, dz));
  const midX = (wall.start[0] + wall.end[0]) / 2;
  const midZ = (wall.start[1] + wall.end[1]) / 2;
  const baseY =
    typeof levelElevationM === "number"
      ? levelElevationM + 0.2
      : wall.floor === 0
        ? 0.2
        : 3.2;
  const effectiveHeight = Math.max(0.5, wall.height - 0.20);
  const horiz = Math.abs(dx) >= Math.abs(dz);
  const archRole = wall.exterior ? "wall" : "partition";

  if (wallOpenings.length === 0) {
    const sx = horiz ? len : wall.thickness;
    const sz = horiz ? wall.thickness : len;
    addArchitecturalBox(
      root,
      wall.id,
      [sx, effectiveHeight, sz],
      [midX, baseY + effectiveHeight / 2, midZ],
      mat,
      edgeMat,
      archRole,
      wall.floor,
      showEdges,
    );
    return;
  }

  const startCoord = horiz ? Math.min(wall.start[0], wall.end[0]) : Math.min(wall.start[1], wall.end[1]);
  const endCoord = horiz ? Math.max(wall.start[0], wall.end[0]) : Math.max(wall.start[1], wall.end[1]);

  const sorted = [...wallOpenings]
    .map((op) => {
      const c = horiz ? op.center[0] : op.center[2];
      return {
        op,
        minC: Math.max(startCoord, c - op.width / 2),
        maxC: Math.min(endCoord, c + op.width / 2),
      };
    })
    .filter((item) => item.maxC > item.minC + 0.05)
    .sort((a, b) => a.minC - b.minC);

  let cursor = startCoord;
  let pierIdx = 0;

  for (const { op, minC, maxC } of sorted) {
    if (minC > cursor + 0.04) {
      const pierLen = minC - cursor;
      const pierMid = (cursor + minC) / 2;
      addArchitecturalBox(
        root,
        `${wall.id}-pier-${pierIdx++}`,
        [horiz ? pierLen : wall.thickness, effectiveHeight, horiz ? wall.thickness : pierLen],
        [horiz ? pierMid : midX, baseY + effectiveHeight / 2, horiz ? midZ : pierMid],
        mat,
        edgeMat,
        archRole,
        wall.floor,
        showEdges,
      );
    }

    const spanLen = maxC - minC;
    const spanMid = (minC + maxC) / 2;
    const opBottom = op.center[1] - op.height / 2;
    const opTop = op.center[1] + op.height / 2;

    // Sill wall below opening
    if (opBottom > baseY + 0.04) {
      const sillH = opBottom - baseY;
      addArchitecturalBox(
        root,
        `${wall.id}-sill-${op.id}`,
        [horiz ? spanLen : wall.thickness, sillH, horiz ? wall.thickness : spanLen],
        [horiz ? spanMid : midX, baseY + sillH / 2, horiz ? midZ : spanMid],
        mat,
        edgeMat,
        archRole,
        wall.floor,
        showEdges,
      );
    }

    // Lintel wall above opening
    const wallTop = baseY + effectiveHeight;
    if (opTop < wallTop - 0.04) {
      const lintelH = wallTop - opTop;
      addArchitecturalBox(
        root,
        `${wall.id}-lintel-${op.id}`,
        [horiz ? spanLen : wall.thickness, lintelH, horiz ? wall.thickness : spanLen],
        [horiz ? spanMid : midX, opTop + lintelH / 2, horiz ? midZ : spanMid],
        mat,
        edgeMat,
        archRole,
        wall.floor,
        showEdges,
      );
    }

    cursor = Math.max(cursor, maxC);
  }

  if (endCoord > cursor + 0.04) {
    const pierLen = endCoord - cursor;
    const pierMid = (cursor + endCoord) / 2;
    addArchitecturalBox(
      root,
      `${wall.id}-pier-${pierIdx}`,
      [horiz ? pierLen : wall.thickness, effectiveHeight, horiz ? wall.thickness : pierLen],
      [horiz ? pierMid : midX, baseY + effectiveHeight / 2, horiz ? midZ : pierMid],
      mat,
      edgeMat,
      archRole,
      wall.floor,
      showEdges,
    );
  }
}

/**
 * Builds the single shared Three.js architectural building group used across all 6 views
 * (3D, Front, Side, Plan, Section, Rooms).
 */
export function buildArchitecturalBuildingGroup(
  model: ArchitecturalModel,
  options: { paintHex?: string; showEdges?: boolean } = {},
): THREE.Group {
  const root = new THREE.Group();
  root.name = "architectural-building";

  const pal = model.materialPalette;
  const trimColor = options.paintHex ?? pal?.trimHex ?? "#2A332F";
  const showEdges = options.showEdges ?? true;

  const wallMat = new THREE.MeshPhysicalMaterial({
    color: pal?.wallHex ?? "#F0ECE1",
    roughness: 0.78,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const accentWallMat = new THREE.MeshPhysicalMaterial({
    color: pal?.accentHex ?? "#3A3F3C",
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const slabMat = new THREE.MeshPhysicalMaterial({
    color: "#DFDBD0",
    roughness: 0.84,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const stonePlinthMat = new THREE.MeshPhysicalMaterial({
    color: pal?.stoneHex ?? "#C4BDB0",
    roughness: 0.86,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const woodAccentMat = new THREE.MeshPhysicalMaterial({
    color: pal?.woodHex ?? "#9E744A",
    roughness: 0.6,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const interiorFloorMat = new THREE.MeshPhysicalMaterial({
    color: "#D5CCB9",
    roughness: 0.8,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: trimColor,
    roughness: 0.36,
    metalness: 0.42,
    clearcoat: 0.18,
    side: THREE.DoubleSide,
  });
  const roofMat = new THREE.MeshPhysicalMaterial({
    color: pal?.roofHex ?? "#3B3F3D",
    roughness: 0.72,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: pal?.glassTintHex ?? "#799CAD",
    roughness: 0.06,
    metalness: 0.12,
    transmission: 0.45,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
  });
  const furnitureMat = new THREE.MeshPhysicalMaterial({
    color: "#C5BEB0",
    roughness: 0.75,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: "#27352D",
    transparent: true,
    opacity: 0.48,
  });

  // Ground plinth / terrace apron
  const [totalW, , totalD] = model.overallDimensionsMetres;
  addArchitecturalBox(
    root,
    "ground-plinth",
    [totalW + 1.4, 0.2, totalD + 1.4],
    [0, 0.1, 0],
    stonePlinthMat,
    edgeMat,
    "slab",
    0,
    showEdges,
  );
  addArchitecturalBox(
    root,
    "ground-interior-floor",
    [totalW - 0.3, 0.06, totalD - 0.3],
    [0, 0.23, 0],
    interiorFloorMat,
    edgeMat,
    "interior",
    0,
    false,
  );

  // Walls (carved around exterior openings for true recessed reveals)
  for (const wall of model.walls) {
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const midX = (wall.start[0] + wall.end[0]) / 2;
    const midZ = (wall.start[1] + wall.end[1]) / 2;
    const horiz = Math.abs(dx) >= Math.abs(dz);
    const mat = wall.exterior ? wallMat : slabMat;

    const matchingOpenings = model.openings.filter((op) => {
      if (op.floor !== wall.floor) return false;
      if (horiz && op.axis === "x") {
        return Math.abs(op.center[2] - midZ) < 0.35;
      }
      if (!horiz && op.axis === "z") {
        return Math.abs(op.center[0] - midX) < 0.35;
      }
      return false;
    });

    const wallLevel = model.levels.find((lvl) => lvl.floor === wall.floor);
    addSegmentedWallWithOpenings(
      root,
      wall,
      matchingOpenings,
      mat,
      edgeMat,
      showEdges,
      wallLevel?.elevationM,
    );
  }

  // Entrance canopy, wood soffit & slender support columns aligned with main door
  const mainDoor = model.openings.find((op) => op.kind === "door" && op.floor === 0);
  const doorX = mainDoor ? mainDoor.center[0] : 0;
  const doorZ = mainDoor ? mainDoor.center[2] : totalD / 2;
  addArchitecturalBox(
    root,
    "entrance-canopy",
    [2.8, 0.14, 1.35],
    [doorX, 2.58, doorZ + 0.56],
    trimMat,
    edgeMat,
    "frame",
    0,
    showEdges,
  );
  addArchitecturalBox(
    root,
    "entrance-soffit",
    [2.64, 0.04, 1.20],
    [doorX, 2.49, doorZ + 0.56],
    woodAccentMat,
    edgeMat,
    "frame",
    0,
    false,
  );
  for (const px of [-1.22, 1.22]) {
    addArchitecturalBox(
      root,
      `entrance-pilaster-${px}`,
      [0.14, 2.38, 0.14],
      [doorX + px, 1.35, doorZ + 1.12],
      trimMat,
      edgeMat,
      "frame",
      0,
      showEdges,
    );
  }

  // Openings (doors with handles + multi-pane perimeter-framed windows with mullions & sills)
  for (const op of model.openings) {
    const [ox, oy, oz] = op.center;
    const isX = op.axis === "x";
    const barT = 0.06;
    const frameDepth = 0.28;
    const glassW = isX ? Math.max(0.2, op.width - barT * 2) : 0.06;
    const glassD = isX ? 0.06 : Math.max(0.2, op.width - barT * 2);

    // Top & bottom frame bars (and projecting sill for windows)
    addArchitecturalBox(
      root,
      `${op.id}-frame-top`,
      [isX ? op.width + 0.08 : frameDepth, barT, isX ? frameDepth : op.width + 0.08],
      [ox, oy + op.height / 2, oz],
      trimMat,
      edgeMat,
      "frame",
      op.floor,
      showEdges,
    );
    addArchitecturalBox(
      root,
      `${op.id}-sill`,
      [isX ? op.width + 0.14 : frameDepth + 0.06, barT, isX ? frameDepth + 0.06 : op.width + 0.14],
      [ox, oy - op.height / 2, oz],
      trimMat,
      edgeMat,
      "frame",
      op.floor,
      showEdges,
    );
    // Left & right jambs
    const jambOffset = op.width / 2;
    for (const side of [-1, 1] as const) {
      addArchitecturalBox(
        root,
        `${op.id}-frame-jamb-${side > 0 ? "r" : "l"}`,
        [isX ? barT : frameDepth, op.height, isX ? frameDepth : barT],
        [isX ? ox + side * jambOffset : ox, oy, isX ? oz : oz + side * jambOffset],
        trimMat,
        edgeMat,
        "frame",
        op.floor,
        showEdges,
      );
    }

    if (op.kind === "window") {
      // Center vertical mullion
      addArchitecturalBox(
        root,
        `${op.id}-mullion`,
        [isX ? 0.04 : 0.12, op.height - barT, isX ? 0.12 : 0.04],
        [ox, oy, oz],
        trimMat,
        edgeMat,
        "frame",
        op.floor,
        showEdges,
      );
    } else {
      // Door handle
      addArchitecturalBox(
        root,
        `${op.id}-handle`,
        [isX ? 0.04 : 0.14, 0.14, isX ? 0.14 : 0.04],
        [isX ? ox + op.width * 0.34 : ox, oy - 0.08, isX ? oz : oz + op.width * 0.34],
        slabMat,
        edgeMat,
        "frame",
        op.floor,
        showEdges,
      );
    }

    // Glazing or door leaf
    addArchitecturalBox(
      root,
      `${op.id}-pane`,
      [glassW, Math.max(0.2, op.height - barT), glassD],
      [ox, oy, oz],
      op.kind === "door" ? trimMat : glassMat,
      edgeMat,
      op.kind === "door" ? "door" : "glazing",
      op.floor,
      showEdges,
    );
  }

  // Roof & Multi-Volume Massing Assembly
  if (model.volumes && model.volumes.length > 0) {
    for (const vol of model.volumes) {
      const baseY = vol.elevationM + 0.2;
      const topY = baseY + vol.heightM;
      const volMat =
        vol.materialRole === "timber"
          ? woodAccentMat
          : vol.materialRole === "stone"
            ? stonePlinthMat
            : vol.materialRole === "accent"
              ? accentWallMat
              : wallMat;

      // Floor / soffit slab for upper or cantilevered volumes
      if (vol.elevationM > 0.05) {
        addArchitecturalBox(
          root,
          `${vol.id}-floor-slab`,
          [vol.width + 0.16, 0.2, vol.depth + 0.16],
          [vol.x, baseY - 0.1, vol.z],
          vol.kind === "cantilever" ? trimMat : slabMat,
          edgeMat,
          "slab",
          vol.floor,
          showEdges,
        );
      }

      // Cantilever support beam
      if (vol.kind === "cantilever") {
        addArchitecturalBox(
          root,
          `${vol.id}-cantilever-beam`,
          [vol.width * 0.85, 0.22, 0.24],
          [vol.x, baseY - 0.28, vol.z],
          trimMat,
          edgeMat,
          "slab",
          vol.floor,
          showEdges,
        );
      }

      const ov = vol.roofOverhangM;
      const rw = vol.width + ov * 2;
      const rd = vol.depth + ov * 2;
      const fasciaH = model.fasciaHeightM ?? 0.22;

      if (vol.roofType === "shed" || vol.roofType === "sloped") {
        const shedAngle = 0.1;
        const slopeGeo = new THREE.BoxGeometry(rw, 0.16, rd);
        const slopeMesh = new THREE.Mesh(slopeGeo, roofMat);
        slopeMesh.name = `${vol.id}-shed-roof`;
        // Seat the lowest eave edge at topY so the roof never dips below topY into wall/adjacent fascia
        slopeMesh.position.set(vol.x, topY + 0.08 + (rd / 2) * Math.sin(shedAngle), vol.z);
        slopeMesh.rotation.x = -shedAngle;
        slopeMesh.castShadow = true;
        slopeMesh.receiveShadow = true;
        slopeMesh.userData = { archRole: "roof", floor: vol.floor };
        root.add(slopeMesh);
      } else if (vol.roofType === "butterfly") {
        const bAngle = 0.14;
        const riseAtWall = (vol.width / 2) * Math.tan(bAngle);
        for (const side of [-1, 1] as const) {
          const wingLen = rw / 2 + 0.12;
          const wingGeo = new THREE.BoxGeometry(wingLen, 0.14, rd);
          const wing = new THREE.Mesh(wingGeo, roofMat);
          wing.name = `${vol.id}-butterfly-${side > 0 ? "e" : "w"}`;
          // Seat the valley soffit at topY and extend wall-top infill to eliminate any gap
          wing.position.set(
            vol.x + side * (rw / 4),
            topY + 0.07 + (rw / 4) * Math.sin(bAngle),
            vol.z,
          );
          wing.rotation.z = side * bAngle;
          wing.castShadow = true;
          wing.receiveShadow = true;
          wing.userData = { archRole: "roof", floor: vol.floor };
          root.add(wing);

          // Triangular wall-top infill on front and back elevations so walls meet the sloped soffit
          const infillShape = new THREE.Shape();
          infillShape.moveTo(0, 0);
          infillShape.lineTo(side * (vol.width / 2), 0);
          infillShape.lineTo(side * (vol.width / 2), riseAtWall);
          infillShape.closePath();
          const infillGeo = new THREE.ExtrudeGeometry(infillShape, { depth: 0.18, bevelEnabled: false });
          for (const zSide of [-1, 1] as const) {
            const infill = new THREE.Mesh(infillGeo, volMat);
            infill.name = `${vol.id}-butterfly-infill-${side > 0 ? "e" : "w"}-${zSide > 0 ? "s" : "n"}`;
            infill.position.set(vol.x, topY, vol.z + zSide * (vol.depth / 2 - 0.09) - 0.09);
            infill.castShadow = true;
            infill.receiveShadow = true;
            infill.userData = { archRole: "wall", floor: vol.floor };
            root.add(infill);
          }
        }
      } else if (vol.roofType === "gable" || vol.roofType === "hip") {
        const pitchH = Math.min(2.2, Math.max(0.9, Math.min(rw, rd) * 0.22));
        const slopeAngle = Math.atan2(pitchH, rd / 2);
        // Seat the soffit directly on topY at the wall line (depth/2) so overhangs project cleanly without a wall gap
        const eaveDrop = ov * (pitchH / (rd / 2));
        for (const side of [-1, 1] as const) {
          const slopeLen = rd / 2 + 0.2;
          const panelGeo = new THREE.BoxGeometry(rw, 0.14, slopeLen);
          const panel = new THREE.Mesh(panelGeo, roofMat);
          panel.name = `${vol.id}-gable-${side > 0 ? "s" : "n"}`;
          panel.position.set(vol.x, topY + pitchH * 0.5 - eaveDrop + 0.07, vol.z + side * (rd / 4));
          panel.rotation.x = side * slopeAngle;
          panel.castShadow = true;
          panel.receiveShadow = true;
          panel.userData = { archRole: "roof", floor: vol.floor };
          root.add(panel);
        }
      } else {
        // Flat roof with overhang fascia & parapet coping
        addArchitecturalBox(
          root,
          `${vol.id}-roof-slab`,
          [rw, fasciaH, rd],
          [vol.x, topY + fasciaH / 2, vol.z],
          roofMat,
          edgeMat,
          "roof",
          vol.floor,
          showEdges,
        );
        const pH = 0.24;
        const pT = 0.16;
        const pY = topY + fasciaH + pH / 2;
        addArchitecturalBox(root, `${vol.id}-parapet-n`, [rw, pH, pT], [vol.x, pY, vol.z - rd / 2 + pT / 2], volMat, edgeMat, "parapet", vol.floor, showEdges);
        addArchitecturalBox(root, `${vol.id}-parapet-s`, [rw, pH, pT], [vol.x, pY, vol.z + rd / 2 - pT / 2], volMat, edgeMat, "parapet", vol.floor, showEdges);
        addArchitecturalBox(root, `${vol.id}-parapet-w`, [pT, pH, rd], [vol.x - rw / 2 + pT / 2, pY, vol.z], volMat, edgeMat, "parapet", vol.floor, showEdges);
        addArchitecturalBox(root, `${vol.id}-parapet-e`, [pT, pH, rd], [vol.x + rw / 2 - pT / 2, pY, vol.z], volMat, edgeMat, "parapet", vol.floor, showEdges);
        addArchitecturalBox(root, `${vol.id}-coping-s`, [rw + 0.04, 0.04, pT + 0.04], [vol.x, pY + pH / 2 + 0.02, vol.z + rd / 2 - pT / 2], trimMat, edgeMat, "parapet", vol.floor, showEdges);
      }
    }
  } else {
    // Legacy single-footprint ground floor roof / Upper floor slab (3.00m .. 3.20m)
    addArchitecturalBox(
      root,
      "level-1-slab",
      [totalW + 0.16, 0.20, totalD + 0.16],
      [0, 3.10, 0],
      roofMat,
      edgeMat,
      model.floors >= 2 ? "slab" : "roof",
      0,
      showEdges,
    );
    const parapetH = 0.28;
    addArchitecturalBox(
      root,
      "gf-parapet-south",
      [totalW + 0.16, parapetH, 0.18],
      [0, 3.34, totalD / 2 - 0.01],
      wallMat,
      edgeMat,
      "parapet",
      0,
      showEdges,
    );
    addArchitecturalBox(
      root,
      "gf-parapet-west",
      [0.18, parapetH, totalD + 0.16],
      [-totalW / 2 + 0.01, 3.34, 0],
      wallMat,
      edgeMat,
      "parapet",
      0,
      showEdges,
    );

    if (model.floors >= 2 && model.levels[model.levels.length - 1]) {
      const topLevel = model.levels[model.levels.length - 1];
      const uf = topLevel.footprint;
      const roofY = model.floors === 2 ? 6.12 : topLevel.elevationM + topLevel.heightM + 0.12;
      const rw = uf.width + 0.24;
      const rd = uf.depth + 0.24;
      addArchitecturalBox(
        root,
        "upper-roof-slab",
        [rw, 0.24, rd],
        [uf.offsetX, roofY, uf.offsetZ],
        roofMat,
        edgeMat,
        "roof",
        topLevel.floor,
        showEdges,
      );
      const pH = 0.22;
      const pT = 0.18;
      const pY = roofY + 0.23;
      addArchitecturalBox(root, "upper-parapet-north", [rw, pH, pT], [uf.offsetX, pY, uf.offsetZ - rd / 2 + pT / 2], wallMat, edgeMat, "parapet", topLevel.floor, showEdges);
      addArchitecturalBox(root, "upper-parapet-south", [rw, pH, pT], [uf.offsetX, pY, uf.offsetZ + rd / 2 - pT / 2], wallMat, edgeMat, "parapet", topLevel.floor, showEdges);
      addArchitecturalBox(root, "upper-parapet-west", [pT, pH, rd], [uf.offsetX - rw / 2 + pT / 2, pY, uf.offsetZ], wallMat, edgeMat, "parapet", topLevel.floor, showEdges);
      addArchitecturalBox(root, "upper-parapet-east", [pT, pH, rd], [uf.offsetX + rw / 2 - pT / 2, pY, uf.offsetZ], wallMat, edgeMat, "parapet", topLevel.floor, showEdges);
      addArchitecturalBox(root, "upper-coping-south", [rw + 0.06, 0.05, pT + 0.06], [uf.offsetX, pY + pH / 2 + 0.025, uf.offsetZ + rd / 2 - pT / 2], trimMat, edgeMat, "parapet", topLevel.floor, showEdges);
      addArchitecturalBox(root, "upper-coping-east", [pT + 0.06, 0.05, rd + 0.06], [uf.offsetX + rw / 2 - pT / 2, pY + pH / 2 + 0.025, uf.offsetZ], trimMat, edgeMat, "parapet", topLevel.floor, showEdges);
      addArchitecturalBox(root, "roof-scupper-e", [0.16, 0.08, 0.14], [uf.offsetX + rw / 2 + 0.06, roofY + 0.2, uf.offsetZ - rd * 0.25], trimMat, edgeMat, "parapet", topLevel.floor, showEdges);

      if (model.hasTerrace) {
        const leftEdge = -totalW / 2 + 0.2;
        const wingLeft = uf.offsetX - uf.width / 2 - 0.15;
        const railW = Math.max(2.0, wingLeft - leftEdge);
        const railX = leftEdge + railW / 2;
        addArchitecturalBox(root, "gf-balcony-rail-top", [railW, 0.045, 0.06], [railX, 4.18, totalD / 2 - 0.05], trimMat, edgeMat, "parapet", 1, showEdges);
        addArchitecturalBox(root, "gf-balcony-rail-glass", [railW, 0.72, 0.025], [railX, 3.80, totalD / 2 - 0.05], glassMat, edgeMat, "glazing", 1, showEdges);
        const postCount = Math.max(2, Math.round(railW / 1.8) + 1);
        for (let i = 0; i < postCount; i++) {
          const px = leftEdge + (railW * i) / (postCount - 1);
          addArchitecturalBox(root, `gf-balcony-post-${i}`, [0.04, 0.78, 0.05], [px, 3.80, totalD / 2 - 0.05], trimMat, edgeMat, "parapet", 1, showEdges);
        }
      }
    }
  }

  // AI-Directed Facade Elements (fins, louvers, curtain walls, sliding glass, balustrades, canopies, feature walls)
  if (model.facadeElements && model.facadeElements.length > 0) {
    for (const el of model.facadeElements) {
      const mat =
        el.material === "timber"
          ? woodAccentMat
          : el.material === "stone"
            ? stonePlinthMat
            : el.material === "glass"
              ? glassMat
              : el.material === "concrete"
                ? wallMat
                : trimMat;

      if (el.kind === "vertical-fin" || el.kind === "screen") {
        const count = Math.max(1, el.count);
        const totalSpan = (count - 1) * el.spacingM;
        for (let i = 0; i < count; i++) {
          const offset = count === 1 ? 0 : -totalSpan / 2 + i * el.spacingM;
          addArchitecturalBox(
            root,
            `${el.id}-fin-${i}`,
            [el.axis === "x" ? 0.06 : el.depth, el.height, el.axis === "x" ? el.depth : 0.06],
            [el.axis === "x" ? el.x + offset : el.x, el.y + el.height / 2, el.axis === "x" ? el.z : el.z + offset],
            mat,
            edgeMat,
            "frame",
            el.floor,
            showEdges,
          );
        }
      } else if (el.kind === "horizontal-louver") {
        const count = Math.max(1, el.count);
        const stepY = el.height / Math.max(1, count);
        for (let i = 0; i < count; i++) {
          addArchitecturalBox(
            root,
            `${el.id}-louver-${i}`,
            [el.axis === "x" ? el.width : el.depth, 0.04, el.axis === "x" ? el.depth : el.width],
            [el.x, el.y + i * stepY + 0.05, el.z],
            mat,
            edgeMat,
            "frame",
            el.floor,
            showEdges,
          );
        }
      } else if (el.kind === "curtain-wall" || el.kind === "sliding-glass") {
        const isX = el.axis === "x";
        addArchitecturalBox(
          root,
          `${el.id}-glass`,
          [isX ? el.width : 0.05, el.height, isX ? 0.05 : el.width],
          [el.x, el.y + el.height / 2, el.z],
          glassMat,
          edgeMat,
          "glazing",
          el.floor,
          showEdges,
        );
        const bays = Math.max(2, el.count);
        for (let i = 0; i <= bays; i++) {
          const offset = -el.width / 2 + (el.width * i) / bays;
          addArchitecturalBox(
            root,
            `${el.id}-mullion-${i}`,
            [isX ? 0.05 : 0.12, el.height, isX ? 0.12 : 0.05],
            [isX ? el.x + offset : el.x, el.y + el.height / 2, isX ? el.z : el.z + offset],
            trimMat,
            edgeMat,
            "frame",
            el.floor,
            showEdges,
          );
        }
      } else if (el.kind === "balustrade") {
        const isX = el.axis === "x";
        addArchitecturalBox(
          root,
          `${el.id}-glass`,
          [isX ? el.width : 0.03, el.height, isX ? 0.03 : el.width],
          [el.x, el.y + el.height / 2, el.z],
          glassMat,
          edgeMat,
          "glazing",
          el.floor,
          showEdges,
        );
        addArchitecturalBox(
          root,
          `${el.id}-rail`,
          [isX ? el.width + 0.04 : 0.06, 0.05, isX ? 0.06 : el.width + 0.04],
          [el.x, el.y + el.height + 0.02, el.z],
          trimMat,
          edgeMat,
          "frame",
          el.floor,
          showEdges,
        );
      } else if (el.kind === "column") {
        const colMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.max(0.08, el.width / 2), Math.max(0.08, el.width / 2), el.height, 14),
          mat,
        );
        colMesh.name = `${el.id}-col`;
        colMesh.position.set(el.x, el.y + el.height / 2, el.z);
        colMesh.castShadow = true;
        colMesh.receiveShadow = true;
        colMesh.userData = { archRole: "frame", floor: el.floor };
        root.add(colMesh);
      } else {
        // canopy, feature-wall, recess-frame
        addArchitecturalBox(
          root,
          el.id,
          [el.width, el.height, el.depth],
          [el.x, el.y + el.height / 2, el.z],
          mat,
          edgeMat,
          "frame",
          el.floor,
          showEdges,
        );
      }
    }
  }

  // Interior staircase aligned with upper-floor access (clearly visible in Section & Plan)
  if (model.hasStairs) {
    const steps = 10;
    const stairX = model.levels[1]?.footprint.offsetX ? model.levels[1].footprint.offsetX - 1.15 : 2.6;
    for (let i = 0; i < steps; i++) {
      addArchitecturalBox(
        root,
        `stair-step-${i}`,
        [1.05, 0.26, 0.32],
        [stairX, 0.34 + i * 0.275, -1.6 + i * 0.30],
        woodAccentMat,
        edgeMat,
        "stair",
        0,
        showEdges,
      );
    }
    addArchitecturalBox(
      root,
      "stair-landing-top",
      [1.1, 0.16, 0.85],
      [stairX, 3.08, 1.55],
      woodAccentMat,
      edgeMat,
      "stair",
      1,
      showEdges,
    );
  }

  // Room-driven interior furniture footprints (visible in Plan, Rooms, & Section)
  for (const rm of model.rooms) {
    if (rm.floor !== 0) continue;
    const lower = rm.name.toLowerCase();
    if (lower.includes("living")) {
      addArchitecturalBox(root, `furn-${rm.id}-sofa`, [2.1, 0.72, 0.88], [rm.x, 0.56, rm.z], furnitureMat, edgeMat, "furniture", 0, showEdges);
    } else if (lower.includes("bed")) {
      addArchitecturalBox(root, `furn-${rm.id}-bed`, [1.75, 0.52, 2.0], [rm.x, 0.46, rm.z], furnitureMat, edgeMat, "furniture", 0, showEdges);
    } else if (lower.includes("kitchen")) {
      addArchitecturalBox(root, `furn-${rm.id}-table`, [1.6, 0.74, 0.95], [rm.x, 0.57, rm.z], woodAccentMat, edgeMat, "furniture", 0, showEdges);
    } else if (lower.includes("bath")) {
      addArchitecturalBox(root, `furn-${rm.id}-vanity`, [1.2, 0.80, 0.55], [rm.x, 0.60, rm.z - 0.6], furnitureMat, edgeMat, "furniture", 0, showEdges);
    }
  }

  // Intentional Site Composition & Contextual Landscaping
  if (model.site) {
    const lawnMat = new THREE.MeshPhysicalMaterial({ color: "#9EB08D", roughness: 0.94, metalness: 0.0 });
    const pavingMat = new THREE.MeshPhysicalMaterial({ color: "#BEB8AB", roughness: 0.88, metalness: 0.02 });
    const bedMat = new THREE.MeshPhysicalMaterial({ color: "#5E5245", roughness: 0.96, metalness: 0.0 });
    const foliageMat = new THREE.MeshPhysicalMaterial({ color: "#6F8A68", roughness: 0.84, metalness: 0.02 });
    const trunkMat = new THREE.MeshPhysicalMaterial({ color: "#4B4237", roughness: 0.92 });
    const bollardGlowMat = new THREE.MeshPhysicalMaterial({
      color: "#FFF6D6",
      emissive: new THREE.Color("#FDE68A"),
      emissiveIntensity: 0.7,
      roughness: 0.2,
    });

    const sw = model.site.siteWidthM;
    const sd = model.site.siteDepthM;
    addArchitecturalBox(root, "site-lawn", [sw, 0.06, sd], [0, -0.02, 0], lawnMat, edgeMat, "landscaping", 0, false);

    if (model.site.driveway) {
      const d = model.site.driveway;
      addArchitecturalBox(root, "site-driveway", [d.width, 0.07, d.depth], [d.x, 0.015, d.z], pavingMat, edgeMat, "landscaping", 0, showEdges);
    }
    if (model.site.walkway) {
      const w = model.site.walkway;
      const steps = Math.max(2, Math.floor(w.depth / 1.1));
      for (let i = 0; i < steps; i++) {
        const sz = w.z - w.depth / 2 + (w.depth * (i + 0.5)) / steps;
        addArchitecturalBox(root, `site-walk-step-${i}`, [w.width, 0.08, 0.85], [w.x, 0.03, sz], stonePlinthMat, edgeMat, "landscaping", 0, showEdges);
      }
      if (model.site.landscapeLighting) {
        addArchitecturalBox(root, "site-bollard-l", [0.1, 0.55, 0.1], [w.x - w.width / 2 - 0.22, 0.28, w.z], trimMat, edgeMat, "landscaping", 0, false);
        addArchitecturalBox(root, "site-bollard-l-glow", [0.08, 0.12, 0.08], [w.x - w.width / 2 - 0.22, 0.5, w.z], bollardGlowMat, edgeMat, "landscaping", 0, false);
      }
    }
    if (model.site.terrace) {
      const t = model.site.terrace;
      addArchitecturalBox(root, "site-terrace", [t.width, 0.18, t.depth], [t.x, (t.elevationM ?? 0) + 0.09, t.z], woodAccentMat, edgeMat, "slab", 0, showEdges);
    }
    if (model.site.boundaryWalls) {
      const bwH = 0.75;
      addArchitecturalBox(root, "site-boundary-w", [0.18, bwH, sd], [-sw / 2 + 0.09, bwH / 2, 0], stonePlinthMat, edgeMat, "landscaping", 0, showEdges);
      addArchitecturalBox(root, "site-boundary-e", [0.18, bwH, sd], [sw / 2 - 0.09, bwH / 2, 0], stonePlinthMat, edgeMat, "landscaping", 0, showEdges);
      addArchitecturalBox(root, "site-boundary-n", [sw, bwH, 0.18], [0, bwH / 2, -sd / 2 + 0.09], stonePlinthMat, edgeMat, "landscaping", 0, showEdges);
    }
    model.site.plantingBeds.forEach((bed, idx) => {
      addArchitecturalBox(root, `site-bed-${idx}`, [bed.width, 0.14, bed.depth], [bed.x, 0.07, bed.z], bedMat, edgeMat, "landscaping", 0, false);
      const shrubCount = Math.max(2, Math.floor(Math.max(bed.width, bed.depth) / 1.1));
      for (let s = 0; s < shrubCount; s++) {
        const sx = bed.width >= bed.depth ? bed.x - bed.width / 2 + (bed.width * (s + 0.5)) / shrubCount : bed.x;
        const sz = bed.depth > bed.width ? bed.z - bed.depth / 2 + (bed.depth * (s + 0.5)) / shrubCount : bed.z;
        const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), foliageMat);
        shrub.name = `site-shrub-${idx}-${s}`;
        shrub.position.set(sx, 0.34, sz);
        shrub.scale.set(1.1, 0.75, 0.95);
        shrub.castShadow = true;
        shrub.userData = { archRole: "landscaping", floor: 0 };
        root.add(shrub);
      }
    });
    model.site.trees.forEach((tr, idx) => {
      const trunkH = tr.heightM * 0.45;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, trunkH, 10), trunkMat);
      trunk.name = `site-tree-trunk-${idx}`;
      trunk.position.set(tr.x, trunkH / 2, tr.z);
      trunk.castShadow = true;
      trunk.userData = { archRole: "landscaping", floor: 0 };
      root.add(trunk);

      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(tr.canopyRadiusM, 1), foliageMat);
      canopy.name = `site-tree-canopy-${idx}`;
      canopy.position.set(tr.x, trunkH + tr.canopyRadiusM * 0.65, tr.z);
      canopy.castShadow = true;
      canopy.userData = { archRole: "landscaping", floor: 0 };
      root.add(canopy);

      const upper = new THREE.Mesh(new THREE.DodecahedronGeometry(tr.canopyRadiusM * 0.68, 1), foliageMat);
      upper.name = `site-tree-canopy-top-${idx}`;
      upper.position.set(tr.x + tr.canopyRadiusM * 0.22, trunkH + tr.canopyRadiusM * 1.25, tr.z - tr.canopyRadiusM * 0.14);
      upper.castShadow = true;
      upper.userData = { archRole: "landscaping", floor: 0 };
      root.add(upper);
    });
  } else if (model.includeLandscaping) {
    const foliageMat = new THREE.MeshStandardMaterial({
      color: "#8FA88B",
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const trunkMat = new THREE.MeshStandardMaterial({
      color: "#4B453C",
      roughness: 0.9,
    });

    const treePositions: Array<[number, number]> = [
      [-totalW / 2 - 1.3, totalD / 2 - 0.6],
      [totalW / 2 + 1.3, -totalD / 2 + 0.6],
    ];
    treePositions.forEach(([tx, tz], idx) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.7, 10), trunkMat);
      trunk.name = `tree-trunk-${idx}`;
      trunk.position.set(tx, 0.85, tz);
      trunk.userData = { archRole: "landscaping", floor: 0 };
      root.add(trunk);

      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), foliageMat);
      canopy.name = `tree-canopy-${idx}`;
      canopy.position.set(tx, 2.35, tz);
      canopy.castShadow = true;
      canopy.userData = { archRole: "landscaping", floor: 0 };
      root.add(canopy);

      const canopyTop = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 1), foliageMat);
      canopyTop.name = `tree-canopy-top-${idx}`;
      canopyTop.position.set(tx + 0.22, 2.95, tz - 0.15);
      canopyTop.userData = { archRole: "landscaping", floor: 0 };
      root.add(canopyTop);
    });

    for (const sx of [-4.6, -3.4, 3.4, 4.6]) {
      const shrub = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), foliageMat);
      shrub.name = `shrub-${sx}`;
      shrub.position.set(sx, 0.42, totalD / 2 + 0.45);
      shrub.scale.set(1.1, 0.75, 0.9);
      shrub.userData = { archRole: "landscaping", floor: 0 };
      root.add(shrub);
    }
  }

  // Specialist typology-specific architectural components derived from model dimensions.
  const typologyHint = `${model.category} ${model.title}`.toLowerCase();
  const topLevelForSpec = model.levels[model.levels.length - 1];
  const specRoofY = topLevelForSpec
    ? topLevelForSpec.elevationM + topLevelForSpec.heightM
    : model.overallDimensionsMetres[1];

  if (/\b(mosque|masjid)\b/.test(typologyHint)) {
    const domeRadius = Math.max(2.4, Math.min(totalW, totalD) * 0.24);
    const domeHeight = domeRadius * 1.25;
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const rad =
        t < 0.14
          ? domeRadius * (0.86 + 0.14 * Math.sin((t / 0.14) * Math.PI * 0.5))
          : t < 0.5
            ? domeRadius * (1 + 0.08 * Math.sin(((t - 0.14) / 0.36) * Math.PI))
            : domeRadius * Math.max(0.01, Math.pow(1 - (t - 0.5) / 0.5, 1.35));
      pts.push(new THREE.Vector2(rad, t * domeHeight));
    }
    const brassMat = new THREE.MeshStandardMaterial({ color: "#C79C48", roughness: 0.28, metalness: 0.82 });
    const waterMat = new THREE.MeshStandardMaterial({ color: "#4E8EA8", roughness: 0.12, metalness: 0.22 });

    const domeDrum = new THREE.Mesh(new THREE.CylinderGeometry(domeRadius * 0.88, domeRadius * 0.92, 1.1, 24), wallMat);
    domeDrum.name = "mosque-dome-drum";
    domeDrum.position.set(0, specRoofY + 0.55, 0);
    domeDrum.userData = { archRole: "mosque-dome", floor: model.floors - 1 };
    root.add(domeDrum);

    const dome = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), wallMat);
    dome.name = "mosque-onion-dome";
    dome.position.set(0, specRoofY + 1.0, 0);
    dome.castShadow = true;
    dome.userData = { archRole: "mosque-dome", floor: model.floors - 1 };
    root.add(dome);

    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.9, 10), brassMat);
    finial.name = "mosque-dome-finial";
    finial.position.set(0, specRoofY + 1.0 + domeHeight + 0.95, 0);
    finial.userData = { archRole: "mosque-finial", floor: model.floors - 1 };
    root.add(finial);

    const minaretH = Math.max(14, specRoofY * 2.1);
    const mx = totalW / 2 + 1.6;
    const mz = totalD / 2 + 1.6;
    const corners: Array<[number, number]> = [[-mx, -mz], [mx, -mz], [-mx, mz], [mx, mz]];
    corners.forEach(([cx, cz], idx) => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, minaretH, 16), wallMat);
      shaft.name = `mosque-minaret-shaft-${idx}`;
      shaft.position.set(cx, minaretH / 2, cz);
      shaft.castShadow = true;
      shaft.userData = { archRole: "mosque-minaret", floor: 0 };
      root.add(shaft);

      const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.05, 0.45, 16), trimMat);
      balcony.name = `mosque-minaret-balcony-${idx}`;
      balcony.position.set(cx, minaretH * 0.78, cz);
      balcony.userData = { archRole: "mosque-minaret", floor: 0 };
      root.add(balcony);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.4, 16), brassMat);
      cap.name = `mosque-minaret-cap-${idx}`;
      cap.position.set(cx, minaretH + 1.2, cz);
      cap.userData = { archRole: "mosque-minaret", floor: 0 };
      root.add(cap);
    });

    const pool = new THREE.Mesh(new THREE.BoxGeometry(totalW * 0.34, 0.24, Math.max(3.5, totalD * 0.24)), waterMat);
    pool.name = "mosque-courtyard-pool";
    pool.position.set(0, 0.14, totalD / 2 + Math.max(3.0, totalD * 0.18));
    pool.userData = { archRole: "courtyard-water", floor: 0 };
    root.add(pool);
  } else if (/\b(stadium|arena)\b/.test(typologyHint)) {
    const turfMat = new THREE.MeshStandardMaterial({ color: "#2F7034", roughness: 0.92, metalness: 0.0 });
    const pitch = new THREE.Mesh(new THREE.BoxGeometry(totalW * 0.56, 0.25, totalD * 0.48), turfMat);
    pitch.name = "stadium-central-field";
    pitch.position.set(0, 0.32, 0);
    pitch.receiveShadow = true;
    pitch.userData = { archRole: "stadium-field", floor: 0 };
    root.add(pitch);

    const aspectZ = Math.max(0.5, totalD / Math.max(1, totalW));
    for (let tier = 0; tier < 3; tier++) {
      const ringR = Math.max(6, totalW * (0.34 + tier * 0.055));
      const bowl = new THREE.Mesh(new THREE.TorusGeometry(ringR, 2.2, 10, 36), wallMat);
      bowl.name = `stadium-seating-tier-${tier}`;
      bowl.rotation.x = Math.PI / 2;
      bowl.scale.set(1, aspectZ, 1);
      bowl.position.set(0, 2.4 + tier * 3.4, 0);
      bowl.castShadow = true;
      bowl.userData = { archRole: "stadium-seating", floor: tier };
      root.add(bowl);
    }

    const canopyRing = new THREE.Mesh(new THREE.TorusGeometry(totalW * 0.46, 1.8, 8, 36), trimMat);
    canopyRing.name = "stadium-roof-ring";
    canopyRing.rotation.x = Math.PI / 2;
    canopyRing.scale.set(1, aspectZ, 0.42);
    canopyRing.position.set(0, specRoofY + 1.8, 0);
    canopyRing.userData = { archRole: "stadium-canopy", floor: model.floors - 1 };
    root.add(canopyRing);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, specRoofY + 1.8, 8), trimMat);
      col.name = `stadium-perimeter-column-${i}`;
      col.position.set(Math.cos(ang) * totalW * 0.49, (specRoofY + 1.8) / 2, Math.sin(ang) * totalD * 0.49);
      col.userData = { archRole: "stadium-structure", floor: 0 };
      root.add(col);
    }
  } else if (/\b(airport|terminal)\b/.test(typologyHint)) {
    const canopyGeo = new THREE.CylinderGeometry(totalD * 0.62, totalD * 0.62, totalW * 1.12, 24, 1, true, -Math.PI * 0.32, Math.PI * 0.64);
    const canopyMat = new THREE.MeshStandardMaterial({ color: "#C8D1D7", roughness: 0.38, metalness: 0.45, side: THREE.DoubleSide });
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.name = "airport-terminal-canopy";
    canopy.rotation.z = Math.PI / 2;
    canopy.rotation.x = Math.PI / 2;
    canopy.scale.set(1, 1, 0.35);
    canopy.position.set(0, specRoofY + 1.6, 0);
    canopy.castShadow = true;
    canopy.userData = { archRole: "airport-canopy", floor: model.floors - 1 };
    root.add(canopy);

    for (let i = -2; i <= 2; i++) {
      const xPos = i * (totalW * 0.22);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.55, specRoofY + 1.2, 8), trimMat);
      col.name = `airport-concourse-column-${i + 2}`;
      col.position.set(xPos, (specRoofY + 1.2) / 2, totalD * 0.52);
      col.userData = { archRole: "airport-structure", floor: 0 };
      root.add(col);
    }
  } else if (/\b(museum|gallery)\b/.test(typologyHint)) {
    const waterMat = new THREE.MeshStandardMaterial({ color: "#4E8EA8", roughness: 0.12, metalness: 0.22 });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(totalW * 0.55, Math.max(3.6, specRoofY * 0.45), totalD * 0.44), wallMat);
    wing.name = "museum-cantilever-gallery";
    wing.position.set(totalW * 0.22, specRoofY + Math.max(1.8, specRoofY * 0.225), totalD * 0.14);
    wing.castShadow = true;
    wing.userData = { archRole: "museum-gallery", floor: model.floors - 1 };
    root.add(wing);

    const skylight = new THREE.Mesh(new THREE.BoxGeometry(totalW * 0.34, 0.9, totalD * 0.26), trimMat);
    skylight.name = "museum-atrium-skylight";
    skylight.position.set(-totalW * 0.12, specRoofY + 0.45, 0);
    skylight.userData = { archRole: "museum-skylight", floor: model.floors - 1 };
    root.add(skylight);

    const pool = new THREE.Mesh(new THREE.BoxGeometry(totalW * 0.42, 0.2, Math.max(3.0, totalD * 0.2)), waterMat);
    pool.name = "museum-reflecting-pool";
    pool.position.set(0, 0.12, totalD / 2 + Math.max(2.6, totalD * 0.16));
    pool.userData = { archRole: "courtyard-water", floor: 0 };
    root.add(pool);
  } else if (/\b(industrial|warehouse|factory)\b/.test(typologyHint)) {
    const steelMat = new THREE.MeshStandardMaterial({ color: "#58626B", roughness: 0.45, metalness: 0.65 });
    for (let i = 0; i < 3; i++) {
      const zOff = (i - 1) * (totalD * 0.28);
      const monitor = new THREE.Mesh(new THREE.BoxGeometry(totalW * 0.88, 1.3, totalD * 0.14), steelMat);
      monitor.name = `industrial-roof-monitor-${i}`;
      monitor.position.set(0, specRoofY + 0.65, zOff);
      monitor.userData = { archRole: "industrial-monitor", floor: model.floors - 1 };
      root.add(monitor);
    }
    for (let b = -1; b <= 1; b += 2) {
      const bayDoor = new THREE.Mesh(new THREE.BoxGeometry(Math.max(3.8, totalW * 0.12), Math.min(4.6, specRoofY * 0.6), 0.28), steelMat);
      bayDoor.name = `industrial-loading-bay-${b > 0 ? "east" : "west"}`;
      bayDoor.position.set(b * totalW * 0.24, Math.min(2.3, specRoofY * 0.3) + 0.2, totalD / 2 + 0.08);
      bayDoor.userData = { archRole: "industrial-loading-bay", floor: 0 };
      root.add(bayDoor);
    }
  }

  root.updateMatrixWorld(true);
  return root;
}
