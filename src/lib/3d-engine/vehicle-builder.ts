import * as THREE from "three";
import { createBeveledProfileMesh, createPbrMaterial } from "./procedural-assembly";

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
  const height = options.height ?? 1.28;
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
  const bodyProfile: Array<[number, number]> = [
    [-halfL, 0.24],
    [-halfL + 0.08, 0.44],
    [-halfL + 0.35, 0.56],
    [-halfL + 0.95, 0.68], // sculpted hood
    [-halfL + 1.35, 0.74],
    [-0.45, 1.12],         // windshield slope
    [0.05, 1.23],          // roof crown
    [0.68, 1.21],          // roof rear
    [1.35, 0.96],          // fastback rear glass
    [1.82, 0.82],          // rear deck
    [halfL - 0.06, 0.74],
    [halfL, 0.36],
    [halfL - 0.1, 0.20],
    [-halfL + 0.1, 0.20],
  ];
  const lowerBody = createBeveledProfileMesh("chassis-and-body", bodyProfile, width - 0.12, paintMat, 0.05);
  lowerBody.rotation.y = Math.PI / 2;
  bodyGroup.add(lowerBody);

  // Front splitter & rear diffuser
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.16, 0.24), darkMat);
  frontBumper.name = "front-bumper";
  frontBumper.position.set(0, 0.24, halfL - 0.06);
  bodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.20, 0.24), darkMat);
  rearBumper.name = "rear-bumper";
  rearBumper.position.set(0, 0.26, -halfL + 0.06);
  bodyGroup.add(rearBumper);

  // Cabin glass, windshield, and rear glass
  const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.78, 0.34, 1.55), glassMat);
  cabinGlass.name = "cabin-windows";
  cabinGlass.position.set(0, height * 0.78, -0.06);
  bodyGroup.add(cabinGlass);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.76, 0.06, 0.92), glassMat);
  windshield.name = "windshield";
  windshield.position.set(0, 0.97, 0.66);
  windshield.rotation.x = 0.50;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.05, 0.86), glassMat);
  rearGlass.name = "rear-glass";
  rearGlass.position.set(0, 0.98, -0.92);
  rearGlass.rotation.x = -0.38;
  bodyGroup.add(rearGlass);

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
  }
  root.add(wheelsGroup);

  // 3. Details Group (lights, mirrors, doors, handles, grille, exhaust)
  const detailsGroup = new THREE.Group();
  detailsGroup.name = "details";

  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? "l" : "r";

    const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.14), headlightMat);
    headlight.name = `headlight-${tag}`;
    headlight.position.set(side * (width * 0.34), 0.52, halfL - 0.05);
    detailsGroup.add(headlight);

    const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.1), taillightMat);
    taillight.name = `taillight-${tag}`;
    taillight.position.set(side * (width * 0.32), 0.64, -halfL + 0.04);
    detailsGroup.add(taillight);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.14), paintMat);
    mirror.name = `mirror-${tag}`;
    mirror.position.set(side * (width * 0.52), 0.84, 0.42);
    detailsGroup.add(mirror);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 1.18), paintMat);
    door.name = `door-${tag}`;
    door.position.set(side * (width * 0.48), 0.56, 0.0);
    detailsGroup.add(door);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.14), chromeMat);
    handle.name = `door-handle-${tag}`;
    handle.position.set(side * (width * 0.50), 0.68, -0.32);
    detailsGroup.add(handle);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 14), chromeMat);
    exhaust.name = `exhaust-${tag}`;
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(side * 0.48, 0.22, -halfL - 0.02);
    detailsGroup.add(exhaust);
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.56, 0.16, 0.08), darkMat);
  grille.name = "front-grille";
  grille.position.set(0, 0.34, halfL - 0.02);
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
