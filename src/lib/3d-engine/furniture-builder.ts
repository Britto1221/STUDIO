import * as THREE from "three";
import { createBeveledProfileMesh, createPbrMaterial } from "./procedural-assembly";

export interface LoungeChairOptions {
  upholsteryHex?: string;
  frameHex?: string;
}

/**
 * Builds a procedural contemporary lounge chair `THREE.Group` with
 * ergonomic curved backrest, beveled seat cushion, armrests, and structural frame.
 */
export function buildLoungeChairAssembly(options: LoungeChairOptions = {}): THREE.Group {
  const upholsteryMat = createPbrMaterial("matte-dark", options.upholsteryHex ?? "#3b4252");
  const frameMat = createPbrMaterial("alloy-metal", options.frameHex ?? "#b89f7d");

  const root = new THREE.Group();
  root.name = "lounge-chair";

  // Ergonomic curved seat + backrest profile (extruded along Z, then rotated)
  const seatProfile: Array<[number, number]> = [
    [-0.36, 0.38],
    [0.32, 0.42],
    [0.36, 0.50],
    [-0.26, 0.48],
    [-0.42, 0.96],
    [-0.50, 0.94],
  ];
  const shell = createBeveledProfileMesh("seat-and-backrest", seatProfile, 0.68, upholsteryMat, 0.03);
  shell.rotation.y = Math.PI / 2;
  root.add(shell);

  // Seat cushion
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.09, 0.58), upholsteryMat);
  cushion.name = "seat-cushion";
  cushion.position.set(0, 0.49, 0.04);
  root.add(cushion);

  // Armrests & structural legs
  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? "l" : "r";
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.54), frameMat);
    arm.name = `armrest-${tag}`;
    arm.position.set(side * 0.37, 0.64, 0.02);
    root.add(arm);

    const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.42, 12), frameMat);
    frontLeg.name = `leg-front-${tag}`;
    frontLeg.position.set(side * 0.33, 0.21, 0.28);
    root.add(frontLeg);

    const rearLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.42, 12), frameMat);
    rearLeg.name = `leg-rear-${tag}`;
    rearLeg.position.set(side * 0.33, 0.21, -0.28);
    root.add(rearLeg);
  }

  root.updateMatrixWorld(true);
  return root;
}
