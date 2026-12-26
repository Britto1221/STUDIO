import * as THREE from "three";
import { createPbrMaterial } from "./procedural-assembly";

export interface PavilionOptions {
  roofHex?: string;
  stoneHex?: string;
}

/**
 * Builds a procedural contemporary architectural pavilion `THREE.Group` with
 * raised floor plinth, cantilevered roof, structural columns, glazed enclosure, and entry steps.
 */
export function buildPavilionAssembly(options: PavilionOptions = {}): THREE.Group {
  const stoneMat = createPbrMaterial("studio-ground", options.stoneHex ?? "#d6cfc2");
  const roofMat = createPbrMaterial("matte-dark", options.roofHex ?? "#2f3540");
  const glassMat = createPbrMaterial("glass");
  const metalMat = createPbrMaterial("alloy-metal", "#4b5563");

  const root = new THREE.Group();
  root.name = "architectural-pavilion";

  // Raised floor plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.24, 4.8), stoneMat);
  plinth.name = "floor-plinth";
  plinth.position.set(0, 0.12, 0);
  root.add(plinth);

  // Entry steps
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.6), stoneMat);
  step.name = "entry-steps";
  step.position.set(0, 0.06, 2.7);
  root.add(step);

  // Cantilevered flat roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, 5.4), roofMat);
  roof.name = "cantilever-roof";
  roof.position.set(0, 2.95, 0);
  root.add(roof);

  // 4 structural columns
  const colOffsets: Array<[string, number, number]> = [
    ["col-fl", -2.8, 2.0],
    ["col-fr", 2.8, 2.0],
    ["col-rl", -2.8, -2.0],
    ["col-rr", 2.8, -2.0],
  ];
  for (const [id, cx, cz] of colOffsets) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 16), metalMat);
    col.name = id;
    col.position.set(cx, 1.54, cz);
    root.add(col);
  }

  // Glazed enclosure panels
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 0.06), glassMat);
  backGlass.name = "rear-glazing";
  backGlass.position.set(0, 1.44, -2.0);
  root.add(backGlass);

  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 3.6), glassMat);
  sideGlass.name = "west-glazing";
  sideGlass.position.set(-2.8, 1.44, 0);
  root.add(sideGlass);

  root.updateMatrixWorld(true);
  return root;
}
