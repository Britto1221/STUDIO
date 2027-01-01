import * as THREE from "three";
import {
  type ArchitecturalLevel,
  type ArchitecturalModel,
  type ArchitecturalOpening,
  type ArchitecturalRoom,
  type ArchitecturalWall,
} from "./architectural-model";

export interface ExtractedMeasurement<T> {
  value: T;
  source: "floor-plan" | "front-elevation" | "side-elevation" | "section" | "dimension-table" | "inferred";
  confidence: number; // 0..1
}

export interface ReferenceRoomSpec {
  id: string;
  name: string;
  floor: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  source: "floor-plan" | "inferred";
  confidence: number;
}

export interface ReferenceOpeningSpec {
  id: string;
  floor: number;
  kind: "door" | "window";
  wall: "front" | "rear" | "left" | "right" | "partition-left" | "partition-right";
  offsetFromCenterM: number;
  widthM: number;
  heightM: number;
  sillHeightM: number;
  source: "floor-plan" | "front-elevation" | "side-elevation";
  confidence: number;
}

export interface ArchitecturalReferenceSpec {
  title: string;
  referenceImage: string;
  building: {
    lengthM: ExtractedMeasurement<number>;
    widthM: ExtractedMeasurement<number>;
    totalHeightM: ExtractedMeasurement<number>;
    floors: ExtractedMeasurement<number>;
    floorToFloorHeightM: ExtractedMeasurement<number>;
    wallThicknessM: ExtractedMeasurement<number>;
    upperWing: {
      widthM: number;
      depthM: number;
      offsetX: number;
      offsetZ: number;
      source: "front-elevation" | "side-elevation" | "section";
    };
  };
  rooms: ReferenceRoomSpec[];
  openings: ReferenceOpeningSpec[];
  staircase: {
    present: boolean;
    floorFrom: number;
    floorTo: number;
    x: number;
    z: number;
    source: "section" | "floor-plan";
  };
  materials: {
    walls: string;
    wood: string;
    glass: string;
    stone: string;
  };
  contradictions: string[];
  uncertainMeasurements: string[];
}

export interface ReferenceAdherenceReport {
  score: number; // 0..100
  passed: boolean;
  extractedDimensions: {
    lengthM: number;
    widthM: number;
    totalHeightM: number;
    floors: number;
    wallThicknessM: number;
  };
  generatedDimensions: {
    lengthM: number;
    widthM: number;
    totalHeightM: number;
    floors: number;
    wallThicknessM: number;
  };
  criteria: {
    dimensionalAccuracy: number;
    floorPlanCorrespondence: number;
    elevationCorrespondence: number;
    sectionCorrespondence: number;
    openingCorrespondence: number;
    materialCorrespondence: number;
    silhouetteCorrespondence: number;
  };
  differences: string[];
  missingFeatures: string[];
  uncertainMeasurements: string[];
}

/**
 * Canonical ArchitecturalReferenceSpec for `tests/fixtures/real-floor-plans/residential-12x8.png`:
 * - Ground floor: 12.00m x 8.00m, 0.30m walls
 * - Rooms: Bedroom (4x4), Bathroom (2x2.5), Bedroom (4x4), Living Room (4x4), Entrance (2x2.5), Kitchen (4x4)
 * - Front elevation: asymmetrical 2-storey right wing (4.0m wide x 6.0m high) + 1-storey left wing (8.0m wide x 3.0m high), recessed entry canopy
 * - Section A-A': 3.00m ground + 3.00m upper = 6.00m total height, interior stair
 * - Material palette: Concrete, Wood, Glass, Stone
 */
export const RESIDENTIAL_12X8_REFERENCE_SPEC: ArchitecturalReferenceSpec = {
  title: "Modern Residential Building (12m x 8m Reference)",
  referenceImage: "tests/fixtures/real-floor-plans/residential-12x8.png",
  building: {
    lengthM: { value: 12.0, source: "dimension-table", confidence: 0.99 },
    widthM: { value: 8.0, source: "dimension-table", confidence: 0.99 },
    totalHeightM: { value: 6.0, source: "dimension-table", confidence: 0.99 },
    floors: { value: 2, source: "section", confidence: 0.99 },
    floorToFloorHeightM: { value: 3.0, source: "dimension-table", confidence: 0.99 },
    wallThicknessM: { value: 0.3, source: "dimension-table", confidence: 0.98 },
    upperWing: {
      widthM: 4.0,
      depthM: 8.0,
      offsetX: 4.0, // right 1/3 bay (X: +2.0 to +6.0)
      offsetZ: 0.0,
      source: "front-elevation",
    },
  },
  rooms: [
    { id: "rm-bedroom-nw", name: "Bedroom", floor: 0, x: -4.0, z: -2.0, width: 4.0, depth: 4.0, source: "floor-plan", confidence: 0.98 },
    { id: "rm-bathroom-n", name: "Bathroom", floor: 0, x: 0.0, z: -2.75, width: 2.0, depth: 2.5, source: "floor-plan", confidence: 0.97 },
    { id: "rm-bedroom-ne", name: "Bedroom", floor: 0, x: 4.0, z: -2.0, width: 4.0, depth: 4.0, source: "floor-plan", confidence: 0.98 },
    { id: "rm-living-sw", name: "Living Room", floor: 0, x: -4.0, z: 2.0, width: 4.0, depth: 4.0, source: "floor-plan", confidence: 0.98 },
    { id: "rm-entrance-s", name: "Entrance", floor: 0, x: 0.0, z: 2.75, width: 2.0, depth: 2.5, source: "floor-plan", confidence: 0.97 },
    { id: "rm-kitchen-se", name: "Kitchen", floor: 0, x: 4.0, z: 2.0, width: 4.0, depth: 4.0, source: "floor-plan", confidence: 0.98 },
  ],
  openings: [
    { id: "gf-front-door", floor: 0, kind: "door", wall: "front", offsetFromCenterM: 0.0, widthM: 1.2, heightM: 2.2, sillHeightM: 0.0, source: "front-elevation", confidence: 0.96 },
    { id: "gf-win-living", floor: 0, kind: "window", wall: "front", offsetFromCenterM: -4.0, widthM: 2.0, heightM: 1.6, sillHeightM: 0.7, source: "front-elevation", confidence: 0.96 },
    { id: "gf-win-kitchen", floor: 0, kind: "window", wall: "front", offsetFromCenterM: 4.0, widthM: 2.0, heightM: 1.6, sillHeightM: 0.7, source: "front-elevation", confidence: 0.96 },
    { id: "gf-win-west-1", floor: 0, kind: "window", wall: "left", offsetFromCenterM: -2.0, widthM: 1.8, heightM: 1.5, sillHeightM: 0.8, source: "side-elevation", confidence: 0.94 },
    { id: "gf-win-west-2", floor: 0, kind: "window", wall: "left", offsetFromCenterM: 2.0, widthM: 1.8, heightM: 1.5, sillHeightM: 0.8, source: "side-elevation", confidence: 0.94 },
    { id: "gf-win-east-1", floor: 0, kind: "window", wall: "right", offsetFromCenterM: -2.0, widthM: 1.8, heightM: 1.5, sillHeightM: 0.8, source: "side-elevation", confidence: 0.92 },
    { id: "gf-win-east-2", floor: 0, kind: "window", wall: "right", offsetFromCenterM: 2.0, widthM: 1.8, heightM: 1.5, sillHeightM: 0.8, source: "side-elevation", confidence: 0.92 },
    { id: "uf-win-front", floor: 1, kind: "window", wall: "front", offsetFromCenterM: 4.0, widthM: 2.0, heightM: 1.8, sillHeightM: 0.6, source: "front-elevation", confidence: 0.96 },
    // Interior connecting doors from floor plan
    { id: "gf-door-living", floor: 0, kind: "door", wall: "partition-left", offsetFromCenterM: 1.6, widthM: 0.95, heightM: 2.1, sillHeightM: 0.0, source: "floor-plan", confidence: 0.92 },
    { id: "gf-door-kitchen", floor: 0, kind: "door", wall: "partition-right", offsetFromCenterM: 1.6, widthM: 0.95, heightM: 2.1, sillHeightM: 0.0, source: "floor-plan", confidence: 0.92 },
  ],
  staircase: {
    present: true,
    floorFrom: 0,
    floorTo: 1,
    x: 1.2,
    z: -0.4,
    source: "section",
  },
  materials: {
    walls: "Concrete",
    wood: "Wood",
    glass: "Glass",
    stone: "Stone",
  },
  contradictions: [],
  uncertainMeasurements: [
    "Rear elevation not explicitly drawn; rear window placement inferred from bedroom plan symmetry.",
    "Upper floor interior room layout not drawn as a separate plan; upper volume footprint derived from front elevation and section.",
  ],
};

/**
 * Maps an ArchitecturalReferenceSpec into the single canonical building coordinate system
 * (X = [-length/2..+length/2], Z = [-width/2..+width/2], Y = [0..totalHeight]).
 */
export function buildArchitecturalModelFromReferenceSpec(
  spec: ArchitecturalReferenceSpec,
): ArchitecturalModel {
  const L = spec.building.lengthM.value;
  const W = spec.building.widthM.value;
  const H = spec.building.totalHeightM.value;
  const fH = spec.building.floorToFloorHeightM.value;
  const t = spec.building.wallThicknessM.value;
  const floors = spec.building.floors.value;
  const uw = spec.building.upperWing;

  const halfL = L / 2;
  const halfW = W / 2;

  const levels: ArchitecturalLevel[] = [
    {
      floor: 0,
      label: "Ground Floor",
      elevationM: 0,
      heightM: fH,
      footprint: { width: L, depth: W, offsetX: 0, offsetZ: 0 },
    },
  ];
  if (floors >= 2) {
    levels.push({
      floor: 1,
      label: "Upper Floor",
      elevationM: fH,
      heightM: fH,
      footprint: { width: uw.widthM, depth: uw.depthM, offsetX: uw.offsetX, offsetZ: uw.offsetZ },
    });
  }

  const walls: ArchitecturalWall[] = [
    { id: "gf-south", floor: 0, start: [-halfL, halfW], end: [halfL, halfW], height: fH, thickness: t, exterior: true },
    { id: "gf-north", floor: 0, start: [-halfL, -halfW], end: [halfL, -halfW], height: fH, thickness: t, exterior: true },
    { id: "gf-west", floor: 0, start: [-halfL, -halfW], end: [-halfL, halfW], height: fH, thickness: t, exterior: true },
    { id: "gf-east", floor: 0, start: [halfL, -halfW], end: [halfL, halfW], height: fH, thickness: t, exterior: true },
    // Ground interior partitions matching 4m / 4m / 4m bay grid
    { id: "gf-part-left", floor: 0, start: [-2, -halfW], end: [-2, halfW], height: fH, thickness: 0.16, exterior: false },
    { id: "gf-part-right", floor: 0, start: [2, -halfW], end: [2, halfW], height: fH, thickness: 0.16, exterior: false },
    { id: "gf-part-horiz-l", floor: 0, start: [-halfL, 0], end: [-2, 0], height: fH, thickness: 0.16, exterior: false },
    { id: "gf-part-horiz-c", floor: 0, start: [-2, -1.5], end: [2, -1.5], height: fH, thickness: 0.16, exterior: false },
    { id: "gf-part-horiz-r", floor: 0, start: [2, 0], end: [halfL, 0], height: fH, thickness: 0.16, exterior: false },
  ];

  if (floors >= 2) {
    const uxMin = uw.offsetX - uw.widthM / 2;
    const uxMax = uw.offsetX + uw.widthM / 2;
    const uzMin = uw.offsetZ - uw.depthM / 2;
    const uzMax = uw.offsetZ + uw.depthM / 2;
    walls.push(
      { id: "uf-south", floor: 1, start: [uxMin, uzMax], end: [uxMax, uzMax], height: fH, thickness: t, exterior: true },
      { id: "uf-north", floor: 1, start: [uxMin, uzMin], end: [uxMax, uzMin], height: fH, thickness: t, exterior: true },
      { id: "uf-west", floor: 1, start: [uxMin, uzMin], end: [uxMin, uzMax], height: fH, thickness: t, exterior: true },
      { id: "uf-east", floor: 1, start: [uxMax, uzMin], end: [uxMax, uzMax], height: fH, thickness: t, exterior: true },
    );
  }

  const openings: ArchitecturalOpening[] = spec.openings.map((op) => {
    const baseY = op.floor === 0 ? 0.2 : 3.15;
    const cy = baseY + op.sillHeightM + op.heightM / 2;
    let cx = 0;
    let cz = 0;
    let axis: "x" | "z" = "x";

    if (op.wall === "front") {
      cx = op.offsetFromCenterM;
      cz = halfW;
      axis = "x";
    } else if (op.wall === "rear") {
      cx = op.offsetFromCenterM;
      cz = -halfW;
      axis = "x";
    } else if (op.wall === "left") {
      cx = -halfL;
      cz = op.offsetFromCenterM;
      axis = "z";
    } else if (op.wall === "partition-left") {
      cx = -2.0;
      cz = op.offsetFromCenterM;
      axis = "z";
    } else if (op.wall === "partition-right") {
      cx = 2.0;
      cz = op.offsetFromCenterM;
      axis = "z";
    } else {
      cx = halfL;
      cz = op.offsetFromCenterM;
      axis = "z";
    }

    return {
      id: op.id,
      floor: op.floor,
      kind: op.kind,
      center: [cx, cy, cz],
      width: op.widthM,
      height: op.heightM,
      axis,
    };
  });

  const rooms: ArchitecturalRoom[] = spec.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    floor: r.floor,
    x: r.x,
    z: r.z,
    width: r.width,
    depth: r.depth,
    areaSqM: Number((r.width * r.depth).toFixed(1)),
    dimensionsSource: r.source === "floor-plan" ? "supplied" : "conceptual",
  }));

  return {
    title: spec.title,
    category: "residential-architecture",
    floors,
    overallDimensionsMetres: [L, H, W],
    dimensionsSource: "supplied",
    levels,
    rooms,
    walls,
    openings,
    hasStairs: spec.staircase.present,
    hasTerrace: floors >= 2,
    includeLandscaping: true,
    materials: {
      walls: spec.materials.walls,
      trim: "#34403a",
      roof: "Flat concrete membrane roof with parapet",
      floor: `${spec.materials.wood} & ${spec.materials.stone}`,
      glazing: spec.materials.glass,
    },
    assumptions: spec.uncertainMeasurements,
  };
}

/**
 * Evaluates a generated ArchitecturalModel + Three.js Group against the supplied ArchitecturalReferenceSpec.
 */
export function evaluateReferenceAdherence(
  spec: ArchitecturalReferenceSpec,
  model: ArchitecturalModel,
  group: THREE.Group,
): ReferenceAdherenceReport {
  group.updateMatrixWorld(true);
  const [genL, genH, genW] = model.overallDimensionsMetres;
  const refL = spec.building.lengthM.value;
  const refW = spec.building.widthM.value;
  const refH = spec.building.totalHeightM.value;
  const refWallT = spec.building.wallThicknessM.value;
  const genWallT = model.walls[0]?.thickness ?? 0;

  const differences: string[] = [];
  const missingFeatures: string[] = [];

  const dimErr =
    Math.abs(genL - refL) / refL +
    Math.abs(genW - refW) / refW +
    Math.abs(genH - refH) / refH +
    Math.abs(genWallT - refWallT) / refWallT;
  const dimensionalAccuracy = Math.max(0, Math.round((1 - Math.min(1, dimErr / 2)) * 100));
  if (Math.abs(genWallT - refWallT) > 0.04) {
    differences.push(`Wall thickness ${genWallT.toFixed(2)}m differs from reference ${refWallT.toFixed(2)}m`);
  }

  // Floor plan correspondence
  const matchedRooms = spec.rooms.filter((r) =>
    model.rooms.some((mr) => mr.name.toLowerCase().includes(r.name.toLowerCase()) && Math.abs(mr.width - r.width) <= 0.5),
  );
  const floorPlanCorrespondence = Math.round((matchedRooms.length / Math.max(1, spec.rooms.length)) * 100);
  if (matchedRooms.length < spec.rooms.length) {
    missingFeatures.push(`Missing or mismatched rooms: ${spec.rooms.length - matchedRooms.length}`);
  }

  // Elevation correspondence (upper wing offset & width)
  const uf = model.levels[1]?.footprint;
  const elevationCorrespondence = uf
    ? Math.max(
        0,
        Math.round(
          (1 -
            Math.min(
              1,
              (Math.abs(uf.width - spec.building.upperWing.widthM) +
                Math.abs(uf.offsetX - spec.building.upperWing.offsetX)) /
                refL,
            )) *
            100,
        ),
      )
    : 40;
  if (!uf || Math.abs(uf.offsetX - spec.building.upperWing.offsetX) > 0.5) {
    differences.push("Upper floor wing offset does not match front elevation asymmetry");
  }

  // Section correspondence (floor heights + stairs)
  let stairCount = 0;
  group.traverse((o) => {
    if (o.userData?.archRole === "stair") stairCount++;
  });
  const sectionCorrespondence =
    model.floors === spec.building.floors.value && (!spec.staircase.present || stairCount >= 6) ? 100 : 55;
  if (spec.staircase.present && stairCount < 6) {
    missingFeatures.push("Interior staircase missing or incomplete relative to Section A-A'");
  }

  // Opening correspondence
  const matchedOpenings = spec.openings.filter((so) =>
    model.openings.some((mo) => mo.id === so.id || (mo.kind === so.kind && mo.floor === so.floor)),
  );
  const openingCorrespondence = Math.round((matchedOpenings.length / Math.max(1, spec.openings.length)) * 100);

  // Material correspondence
  const matText = `${model.materials.walls} ${model.materials.floor} ${model.materials.glazing}`.toLowerCase();
  const matHits = ["concrete", "wood", "glass", "stone"].filter((m) => matText.includes(m)).length;
  const materialCorrespondence = Math.round((matHits / 4) * 100);

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);
  const silhouetteCorrespondence =
    size.x >= refL * 0.9 && size.z >= refW * 0.9 && size.y >= refH * 0.9 ? 100 : 70;

  // Measure actual upper-wing mesh bounds (verify upper-roof-slab is positioned over the right wing)
  const upperRoof = group.getObjectByName("upper-roof-slab");
  let upperWingPositionedCorrectly = false;
  if (upperRoof) {
    const roofBox = new THREE.Box3().setFromObject(upperRoof);
    const roofCenter = new THREE.Vector3();
    roofBox.getCenter(roofCenter);
    upperWingPositionedCorrectly = Math.abs(roofCenter.x - spec.building.upperWing.offsetX) <= 0.6;
  }
  const adjustedElevation = upperWingPositionedCorrectly
    ? elevationCorrespondence
    : Math.min(elevationCorrespondence, 55);

  const score = Math.round(
    dimensionalAccuracy * 0.2 +
      floorPlanCorrespondence * 0.2 +
      adjustedElevation * 0.15 +
      sectionCorrespondence * 0.15 +
      openingCorrespondence * 0.15 +
      materialCorrespondence * 0.075 +
      silhouetteCorrespondence * 0.075,
  );

  return {
    score,
    passed: score >= 85 && missingFeatures.length === 0 && upperWingPositionedCorrectly,
    extractedDimensions: {
      lengthM: refL,
      widthM: refW,
      totalHeightM: refH,
      floors: spec.building.floors.value,
      wallThicknessM: refWallT,
    },
    generatedDimensions: {
      lengthM: genL,
      widthM: genW,
      totalHeightM: genH,
      floors: model.floors,
      wallThicknessM: genWallT,
    },
    criteria: {
      dimensionalAccuracy,
      floorPlanCorrespondence,
      elevationCorrespondence: adjustedElevation,
      sectionCorrespondence,
      openingCorrespondence,
      materialCorrespondence,
      silhouetteCorrespondence,
    },
    differences,
    missingFeatures,
    uncertainMeasurements: spec.uncertainMeasurements,
  };
}
