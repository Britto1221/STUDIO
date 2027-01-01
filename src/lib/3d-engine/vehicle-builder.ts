import * as THREE from "three";
import { createBeveledProfileMesh, createPbrMaterial, createRoundedBoxMesh } from "./procedural-assembly";

export interface VehicleBuildOptions {
  paintHex?: string;
  rimHex?: string;
  length?: number;
  width?: number;
  height?: number;
}

export interface VehicleValidationResult {
  valid: boolean;
  wheelCount: number;
  componentCount: number;
  issues: string[];
  worldBounds: { min: [number, number, number]; max: [number, number, number] };
}

function createDetailedWheelAssembly(
  id: string,
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  brakeMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  group.name = id;

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tireMat);
  tire.name = `${id}-tire`;
  tire.rotation.z = Math.PI / 2;
  group.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width * 1.02, 22), rimMat);
  rim.name = `${id}-rim`;
  rim.rotation.z = Math.PI / 2;
  group.add(rim);

  // 5-spoke alloy pattern
  for (let s = 0; s < 5; s++) {
    const angle = (s * Math.PI * 2) / 5;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width * 1.04, radius * 0.56, 0.045), rimMat);
    spoke.name = `${id}-spoke-${s}`;
    spoke.rotation.x = angle;
    group.add(spoke);
  }

  const brakeDisc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.4, 20), brakeMat);
  brakeDisc.name = `${id}-brake-disc`;
  brakeDisc.rotation.z = Math.PI / 2;
  group.add(brakeDisc);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width * 1.07, 14), rimMat);
  hub.name = `${id}-hub`;
  hub.rotation.z = Math.PI / 2;
  group.add(hub);

  return group;
}

/**
 * Builds a procedural modern luxury sports coupe `THREE.Group` with
 * sculpted multi-point body, fender arches, 5-spoke wheels + brake discs,
 * glass cabin, lights, mirrors, doors, grille, and dual exhaust.
 */
export function buildSportsCoupeAssembly(options: VehicleBuildOptions = {}): THREE.Group {
  const length = options.length ?? 4.55;
  const width = options.width ?? 1.92;
  const wheelRadius = 0.34;
  const wheelWidth = 0.26;
  const wheelbase = length * 0.6;
  const track = width - wheelWidth * 0.9;

  const paintMat = createPbrMaterial("metallic-paint", options.paintHex ?? "#1e4d8c");
  const glassMat = createPbrMaterial("glass");
  const tireMat = createPbrMaterial("rubber");
  const rimMat = createPbrMaterial("alloy-metal", options.rimHex ?? "#d5dce4");
  const chromeMat = createPbrMaterial("chrome");
  const headlightMat = createPbrMaterial("headlight-emissive");
  const taillightMat = createPbrMaterial("taillight-emissive");
  const darkMat = createPbrMaterial("matte-dark");

  const root = new THREE.Group();
  root.name = "sports-coupe";

  // 1. Main Body Group
  const bodyGroup = new THREE.Group();
  bodyGroup.name = "main-body";

  const halfL = length / 2;
  // 2D profile in XY plane, rotated +90deg around Y so -X -> +Z (front) and +X -> -Z (rear)
  const bodyProfile: Array<[number, number]> = [
    [-halfL + 0.04, 0.23], // front splitter nose
    [-halfL + 0.08, 0.42], // front fascia
    [-halfL + 0.34, 0.56], // hood leading edge
    [-halfL + 0.98, 0.69], // sculpted hood
    [-halfL + 1.38, 0.75], // cowl
    [-0.42, 1.15],         // windshield A-pillar slope
    [0.05, 1.24],          // roof crown
    [0.64, 1.21],          // roof rear
    [1.36, 0.93],          // fastback rear glass
    [1.86, 0.80],          // rear deck
    [halfL - 0.05, 0.73],  // rear fascia top
    [halfL, 0.38],         // rear bumper
    [halfL - 0.12, 0.20],  // rear diffuser
    [-halfL + 0.12, 0.20], // flat underbody
  ];
  const lowerBody = createBeveledProfileMesh("chassis-and-body", bodyProfile, width - 0.20, paintMat, 0.065);
  lowerBody.rotation.y = Math.PI / 2;
  bodyGroup.add(lowerBody);

  // Sculpted side shoulder / fender haunches (flush with main body)
  const haunchProfile: Array<[number, number]> = [
    [-halfL + 0.18, 0.24],
    [-halfL + 0.32, 0.54],
    [-halfL + 1.05, 0.66],
    [0.20, 0.68],
    [1.35, 0.75],
    [halfL - 0.10, 0.70],
    [halfL - 0.08, 0.26],
  ];
  for (const side of [-1, 1] as const) {
    const haunch = createBeveledProfileMesh(
      `body-haunch-${side < 0 ? "l" : "r"}`,
      haunchProfile,
      0.11,
      paintMat,
      0.035,
    );
    haunch.rotation.y = Math.PI / 2;
    haunch.position.set(side * (width * 0.41), 0, 0);
    bodyGroup.add(haunch);
  }

  // Hood center power-bulge
  const hoodCrease = createRoundedBoxMesh("hood-sculpture", width * 0.42, 0.035, 1.05, paintMat, 0.014);
  hoodCrease.position.set(0, 0.66, 1.38);
  hoodCrease.rotation.x = 0.13;
  bodyGroup.add(hoodCrease);

  // Front splitter & rear diffuser
  const frontBumper = createRoundedBoxMesh("front-bumper", width * 0.94, 0.11, 0.26, darkMat, 0.02);
  frontBumper.position.set(0, 0.23, halfL - 0.10);
  bodyGroup.add(frontBumper);

  const rearBumper = createRoundedBoxMesh("rear-bumper", width * 0.94, 0.16, 0.24, darkMat, 0.02);
  rearBumper.position.set(0, 0.26, -halfL + 0.09);
  bodyGroup.add(rearBumper);

  // Underbody floorpan & side rocker skirts
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.06, length * 0.84), darkMat);
  underbody.name = "underbody-pan";
  underbody.position.set(0, 0.18, 0);
  bodyGroup.add(underbody);

  for (const side of [-1, 1] as const) {
    const skirt = createRoundedBoxMesh(
      `side-skirt-${side < 0 ? "l" : "r"}`,
      0.08,
      0.09,
      wheelbase - wheelRadius * 1.9,
      darkMat,
      0.015,
    );
    skirt.position.set(side * (width * 0.45), 0.22, 0);
    bodyGroup.add(skirt);
  }

  // Sculpted rear deck lip spoiler
  const spoiler = createRoundedBoxMesh("rear-spoiler", width * 0.78, 0.04, 0.15, darkMat, 0.012);
  spoiler.position.set(0, 0.80, -halfL + 0.18);
  spoiler.rotation.x = -0.16;
  bodyGroup.add(spoiler);

  // Flush sloped windshield, rear fastback glass, and side cabin windows
  const windshield = createRoundedBoxMesh("windshield", width * 0.72, 0.025, 0.80, glassMat, 0.008);
  windshield.position.set(0, 0.96, 0.66);
  windshield.rotation.x = 0.54;
  bodyGroup.add(windshield);

  const rearGlass = createRoundedBoxMesh("rear-glass", width * 0.68, 0.025, 0.84, glassMat, 0.008);
  rearGlass.position.set(0, 0.99, -0.94);
  rearGlass.rotation.x = -0.40;
  bodyGroup.add(rearGlass);

  const cabinGlass = createRoundedBoxMesh("cabin-windows", width * 0.79, 0.28, 1.24, glassMat, 0.012);
  cabinGlass.position.set(0, 0.99, -0.06);
  bodyGroup.add(cabinGlass);

  // Dark B-pillars on cabin sides
  for (const side of [-1, 1] as const) {
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.30, 0.08), darkMat);
    bPillar.name = `b-pillar-${side < 0 ? "l" : "r"}`;
    bPillar.position.set(side * (width * 0.395), 0.99, -0.04);
    bodyGroup.add(bPillar);
  }

  root.add(bodyGroup);

  // 2. Wheels Group (4 detailed wheels grounded at y = wheelRadius)
  const wheelsGroup = new THREE.Group();
  wheelsGroup.name = "wheels";
  const wheelPositions: Array<[string, number, number]> = [
    ["wheel-fl", -track / 2, wheelbase / 2],
    ["wheel-fr", track / 2, wheelbase / 2],
    ["wheel-rl", -track / 2, -wheelbase / 2],
    ["wheel-rr", track / 2, -wheelbase / 2],
  ];
  for (const [id, wx, wz] of wheelPositions) {
    const w = createDetailedWheelAssembly(id, wheelRadius, wheelWidth, tireMat, rimMat, darkMat);
    w.position.set(wx, wheelRadius, wz);
    wheelsGroup.add(w);

    // Flush integrated fender arch eyebrow
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(wheelRadius + 0.045, 0.032, 10, 20, Math.PI),
      paintMat,
    );
    arch.name = `${id}-arch`;
    arch.rotation.y = Math.PI / 2;
    arch.position.set(wx < 0 ? -width * 0.445 : width * 0.445, wheelRadius + 0.015, wz);
    bodyGroup.add(arch);
  }
  root.add(wheelsGroup);

  // 3. Details Group (recessed lights, mirrors, doors, handles, grille, exhaust)
  const detailsGroup = new THREE.Group();
  detailsGroup.name = "details";

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? "l" : "r";

    const headlight = createRoundedBoxMesh(`headlight-${tag}`, 0.28, 0.055, 0.10, headlightMat, 0.012);
    headlight.position.set(side * (width * 0.31), 0.49, halfL - 0.10);
    headlight.rotation.y = side * -0.18;
    detailsGroup.add(headlight);

    const taillight = createRoundedBoxMesh(`taillight-${tag}`, 0.34, 0.055, 0.07, taillightMat, 0.01);
    taillight.position.set(side * (width * 0.28), 0.63, -halfL + 0.05);
    detailsGroup.add(taillight);

    const mirror = createRoundedBoxMesh(`mirror-${tag}`, 0.15, 0.065, 0.11, paintMat, 0.015);
    mirror.position.set(side * (width * 0.49), 0.82, 0.46);
    detailsGroup.add(mirror);

    const door = createRoundedBoxMesh(`door-${tag}`, 0.035, 0.42, 1.10, paintMat, 0.012);
    door.position.set(side * (width * 0.46), 0.54, 0.02);
    detailsGroup.add(door);

    const handle = createRoundedBoxMesh(`door-handle-${tag}`, 0.035, 0.024, 0.13, chromeMat, 0.006);
    handle.position.set(side * (width * 0.475), 0.66, -0.28);
    detailsGroup.add(handle);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 14), chromeMat);
    exhaust.name = `exhaust-${tag}`;
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(side * 0.46, 0.22, -halfL - 0.01);
    detailsGroup.add(exhaust);
  }

  const grille = createRoundedBoxMesh("front-grille", width * 0.52, 0.13, 0.06, darkMat, 0.012);
  grille.position.set(0, 0.34, halfL - 0.04);
  detailsGroup.add(grille);

  root.add(detailsGroup);
  root.updateMatrixWorld(true);
  return root;
}

export function validateVehicleAssembly(root: THREE.Group): VehicleValidationResult {
  root.updateMatrixWorld(true);
  const issues: string[] = [];
  const wheelIds = ["wheel-fl", "wheel-fr", "wheel-rl", "wheel-rr"];
  let wheelCount = 0;

  for (const id of wheelIds) {
    const w = root.getObjectByName(id);
    if (!w) {
      issues.push(`Missing wheel: ${id}`);
    } else {
      wheelCount++;
      if (w.position.y < 0.2 || w.position.y > 0.6) {
        issues.push(`Wheel ${id} has invalid ground-clearance Y=${w.position.y.toFixed(2)}`);
      }
    }
  }

  let componentCount = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) componentCount++;
  });

  const box = new THREE.Box3().setFromObject(root);
  if (box.min.y < -0.05 || box.min.y > 0.08) {
    issues.push(`Vehicle root not grounded (min.y=${box.min.y.toFixed(3)})`);
  }

  return {
    valid: issues.length === 0 && wheelCount === 4 && componentCount >= 36,
    wheelCount,
    componentCount,
    issues,
    worldBounds: {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    },
  };
}
