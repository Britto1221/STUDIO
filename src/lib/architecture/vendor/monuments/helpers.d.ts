import type { BufferGeometry, Group, Material, Mesh, Object3D } from "three";
export const M: Record<string, Material>;
export function onionDome(radius: number, material: Material, options?: { crown?: boolean; neck?: boolean }): Mesh;
export function at<T extends Object3D>(object: T, x?: number, y?: number, z?: number): T;
export function cyl(top: number, bottom: number, height: number, material: Material, x?: number, y?: number, z?: number, segments?: number): Mesh;
export function mesh(geometry: BufferGeometry, material: Material): Mesh;
export type UpstreamGroup = Group;
