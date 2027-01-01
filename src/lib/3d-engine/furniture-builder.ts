import * as THREE from "three";
import { createBeveledProfileMesh, createPbrMaterial, createRoundedBoxMesh } from "./procedural-assembly";

export interface LoungeChairOptions {
  upholsteryHex?: string;
  frameHex?: string;
}

/**
 * Builds a procedural contemporary upholstered armchair `THREE.Group` with
 * sculpted ergonomic shell, beveled seat & backrest cushions, timber armrests
 * & stretcher frame, four tapered legs, and brushed-metal ferrules.
 */
export function buildLoungeChairAssembly(options: LoungeChairOptions = {}): THREE.Group {
  const upholsteryMat = createPbrMaterial("fabric", options.upholsteryHex ?? "#334155");
  const cushionAccentMat = createPbrMaterial("fabric", options.upholsteryHex ?? "#3e4c63");
  const woodMat = createPbrMaterial("wood", options.frameHex ?? "#9b7248");
  const metalMat = createPbrMaterial("alloy-metal", "#b9c2cc");

  const root = new THREE.Group();
  root.name = "lounge-chair";

  // 1. Ergonomic curved seat + backrest shell (rotation.y = +PI/2 maps +X -> -Z rear, -X -> +Z front)
  const seatProfile: Array<[number, number]> = [
    [-0.31, 0.40], // front seat lip (+Z)
    [0.24, 0.36],  // rear seat pocket (-Z)
    [0.42, 0.90],  // raked backrest top (-Z)
    [0.49, 0.88],  // backrest outer shell (-Z)
    [0.31, 0.32],  // lower rear corner
    [-0.30, 0.35], // front underside
  ];
  const shell = createBeveledProfileMesh("seat-and-backrest", seatProfile, 0.62, upholsteryMat, 0.032);
  shell.rotation.y = Math.PI / 2;
  root.add(shell);

  // 2. Beveled upholstered seat cushion & lumbar backrest cushion (aligned with -Z backrest)
  const cushion = createRoundedBoxMesh("seat-cushion", 0.58, 0.10, 0.54, cushionAccentMat, 0.028);
  cushion.position.set(0, 0.45, 0.03);
  cushion.rotation.x = -0.06;
  root.add(cushion);

  const lumbar = createRoundedBoxMesh("backrest-cushion", 0.56, 0.42, 0.095, cushionAccentMat, 0.026);
  lumbar.position.set(0, 0.67, -0.26);
  lumbar.rotation.x = -0.28;
  root.add(lumbar);

  // 3. Under-seat timber apron & cross stretchers for structural joinery
  const frontApron = createRoundedBoxMesh("frame-apron-front", 0.66, 0.048, 0.048, woodMat, 0.008);
  frontApron.position.set(0, 0.34, 0.27);
  root.add(frontApron);

  const rearApron = createRoundedBoxMesh("frame-apron-rear", 0.66, 0.048, 0.048, woodMat, 0.008);
  rearApron.position.set(0, 0.31, -0.27);
  root.add(rearApron);

  // 4. Sculpted armrests, uprights, splayed tapered timber legs & metal ferrules
  for (const side of [-1, 1] as const) {
    const tag = side < 0 ? "l" : "r";

    const arm = createRoundedBoxMesh(`armrest-${tag}`, 0.072, 0.046, 0.58, woodMat, 0.015);
    arm.position.set(side * 0.365, 0.61, 0.0);
    arm.rotation.x = -0.04;
    root.add(arm);

    const armPad = createRoundedBoxMesh(`armrest-pad-${tag}`, 0.062, 0.026, 0.40, cushionAccentMat, 0.009);
    armPad.position.set(side * 0.365, 0.64, 0.01);
    armPad.rotation.x = -0.04;
    root.add(armPad);

    const frontPost = createRoundedBoxMesh(`arm-post-front-${tag}`, 0.042, 0.27, 0.042, woodMat, 0.008);
    frontPost.position.set(side * 0.355, 0.47, 0.25);
    root.add(frontPost);

    const rearPost = createRoundedBoxMesh(`arm-post-rear-${tag}`, 0.042, 0.30, 0.042, woodMat, 0.008);
    rearPost.position.set(side * 0.355, 0.46, -0.25);
    root.add(rearPost);

    const sideRail = createRoundedBoxMesh(`side-rail-${tag}`, 0.044, 0.046, 0.56, woodMat, 0.008);
    sideRail.position.set(side * 0.335, 0.325, 0);
    sideRail.rotation.x = -0.05;
    root.add(sideRail);

    const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.016, 0.34, 18), woodMat);
    frontLeg.name = `leg-front-${tag}`;
    frontLeg.position.set(side * 0.345, 0.17, 0.275);
    frontLeg.rotation.z = side * -0.07;
    frontLeg.rotation.x = 0.05;
    root.add(frontLeg);

    const rearLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.016, 0.32, 18), woodMat);
    rearLeg.name = `leg-rear-${tag}`;
    rearLeg.position.set(side * 0.345, 0.16, -0.275);
    rearLeg.rotation.z = side * -0.07;
    rearLeg.rotation.x = -0.06;
    root.add(rearLeg);

    const frontFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.042, 16), metalMat);
    frontFoot.name = `ferrule-front-${tag}`;
    frontFoot.position.set(side * 0.356, 0.021, 0.283);
    root.add(frontFoot);

    const rearFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.042, 16), metalMat);
    rearFoot.name = `ferrule-rear-${tag}`;
    rearFoot.position.set(side * 0.356, 0.021, -0.284);
    root.add(rearFoot);
  }

  root.updateMatrixWorld(true);
  return root;
}
