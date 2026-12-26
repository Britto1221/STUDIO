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

  const trimColor = options.paintHex ?? "#27352D";
  const showEdges = options.showEdges ?? true;

  const wallMat = new THREE.MeshStandardMaterial({
    color: "#EFECE4",
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const slabMat = new THREE.MeshStandardMaterial({
    color: "#DFDBD0",
    roughness: 0.84,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const interiorFloorMat = new THREE.MeshStandardMaterial({
    color: "#D5CCB9",
    roughness: 0.8,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.45,
    metalness: 0.28,
    side: THREE.DoubleSide,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: "#E4E0D5",
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#7C8F89",
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });
  const furnitureMat = new THREE.MeshStandardMaterial({
    color: "#C5BEB0",
    roughness: 0.75,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: "#27352D",
    transparent: true,
    opacity: 0.65,
  });

  // Ground plinth / terrace apron
  const [totalW, , totalD] = model.overallDimensionsMetres;
  addArchitecturalBox(
    root,
    "ground-plinth",
    [totalW + 1.4, 0.2, totalD + 1.4],
    [0, 0.1, 0],
    slabMat,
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

  // Walls (exterior & interior partitions)
  for (const wall of model.walls) {
    const dx = wall.end[0] - wall.start[0];
    const dz = wall.end[1] - wall.start[1];
    const len = Math.max(0.2, Math.hypot(dx, dz));
    const midX = (wall.start[0] + wall.end[0]) / 2;
    const midZ = (wall.start[1] + wall.end[1]) / 2;
    const baseY = wall.floor === 0 ? 0.2 : 3.15;
    const horiz = Math.abs(dx) >= Math.abs(dz);
    const sx = horiz ? len : wall.thickness;
    const sz = horiz ? wall.thickness : len;
    const mat = wall.exterior ? wallMat : slabMat;
    addArchitecturalBox(
      root,
      wall.id,
      [sx, wall.height, sz],
      [midX, baseY + wall.height / 2, midZ],
      mat,
      edgeMat,
      wall.exterior ? "wall" : "partition",
      wall.floor,
      showEdges,
    );
  }

  // Entrance canopy & vertical architectural pilasters on front facade
  addArchitecturalBox(
    root,
    "entrance-canopy",
    [2.9, 0.16, 1.3],
    [0, 2.55, totalD / 2 + 0.5],
    trimMat,
    edgeMat,
    "frame",
    0,
    showEdges,
  );
  for (const px of [-1.25, 1.25]) {
    addArchitecturalBox(
      root,
      `entrance-pilaster-${px}`,
      [0.24, 2.45, 0.28],
      [px, 1.32, totalD / 2 + 0.18],
      wallMat,
      edgeMat,
      "wall",
      0,
      showEdges,
    );
  }

  // Openings (doors + multi-pane framed windows)
  for (const op of model.openings) {
    const [ox, oy, oz] = op.center;
    const isX = op.axis === "x";
    const frameW = isX ? op.width + 0.12 : 0.28;
    const frameD = isX ? 0.28 : op.width + 0.12;
    const glassW = isX ? op.width - 0.08 : 0.08;
    const glassD = isX ? 0.08 : op.width - 0.08;

    // Perimeter frame
    addArchitecturalBox(
      root,
      `${op.id}-frame`,
      [frameW, op.height + 0.08, frameD],
      [ox, oy, oz],
      trimMat,
      edgeMat,
      "frame",
      op.floor,
      showEdges,
    );
    // Glazing or door leaf
    addArchitecturalBox(
      root,
      `${op.id}-pane`,
      [glassW, op.height - 0.08, glassD],
      [ox, oy, oz],
      op.kind === "door" ? trimMat : glassMat,
      edgeMat,
      op.kind === "door" ? "door" : "glazing",
      op.floor,
      showEdges,
    );
  }

  // Ground floor roof / Upper floor slab
  addArchitecturalBox(
    root,
    "level-1-slab",
    [totalW + 0.3, 0.24, totalD + 0.3],
    [0, 3.12, 0],
    roofMat,
    edgeMat,
    model.floors >= 2 ? "slab" : "roof",
    0,
    showEdges,
  );
  // Parapet coping around ground-floor terrace/roof
  const parapetH = 0.28;
  addArchitecturalBox(
    root,
    "gf-parapet-south",
    [totalW + 0.3, parapetH, 0.18],
    [0, 3.38, totalD / 2 + 0.06],
    wallMat,
    edgeMat,
    "parapet",
    0,
    showEdges,
  );
  addArchitecturalBox(
    root,
    "gf-parapet-west",
    [0.18, parapetH, totalD + 0.3],
    [-totalW / 2 - 0.06, 3.38, 0],
    wallMat,
    edgeMat,
    "parapet",
    0,
    showEdges,
  );

  // Upper floor roof & parapet (when 2 floors)
  if (model.floors >= 2 && model.levels[1]) {
    const uf = model.levels[1].footprint;
    addArchitecturalBox(
      root,
      "upper-roof-slab",
      [uf.width + 0.4, 0.26, uf.depth + 0.4],
      [uf.offsetX, 6.22, uf.offsetZ],
      roofMat,
      edgeMat,
      "roof",
      1,
      showEdges,
    );
    addArchitecturalBox(
      root,
      "upper-parapet-box",
      [uf.width + 0.4, 0.24, uf.depth + 0.4],
      [uf.offsetX, 6.45, uf.offsetZ],
      trimMat,
      edgeMat,
      "parapet",
      1,
      showEdges,
    );
  }

  // Interior staircase (clearly visible in Section!)
  if (model.hasStairs) {
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      addArchitecturalBox(
        root,
        `stair-step-${i}`,
        [1.1, 0.28, 0.32],
        [0.6, 0.35 + i * 0.29, -0.4 + i * 0.28],
        slabMat,
        edgeMat,
        "stair",
        0,
        showEdges,
      );
    }
  }

  // Subtle interior furniture footprints (visible in Plan & Section)
  addArchitecturalBox(root, "furn-sofa", [2.2, 0.72, 0.9], [-4.8, 0.56, 2.0], furnitureMat, edgeMat, "furniture", 0, showEdges);
  addArchitecturalBox(root, "furn-bed-1", [1.8, 0.55, 2.0], [-4.8, 0.48, -2.4], furnitureMat, edgeMat, "furniture", 0, showEdges);
  addArchitecturalBox(root, "furn-dining", [1.8, 0.75, 1.0], [4.0, 0.58, 2.0], furnitureMat, edgeMat, "furniture", 0, showEdges);
  addArchitecturalBox(root, "furn-bed-2", [1.8, 0.55, 2.0], [4.8, 0.48, -2.4], furnitureMat, edgeMat, "furniture", 0, showEdges);

  // Optional contextual landscaping (only when requested / residential exterior)
  if (model.includeLandscaping) {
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

      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), foliageMat);
      canopy.name = `tree-canopy-${idx}`;
      canopy.position.set(tx, 2.35, tz);
      canopy.castShadow = true;
      canopy.userData = { archRole: "landscaping", floor: 0 };
      root.add(canopy);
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

  root.updateMatrixWorld(true);
  return root;
}
