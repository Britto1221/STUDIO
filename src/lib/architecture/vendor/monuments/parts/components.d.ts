import type { Group, Material, Mesh } from "three";
export function archSlab(width: number, height: number, pointed: boolean, material: Material, depth?: number): Mesh;
export function aroundCircle(radius: number, count: number, height: number): [number, number, number, number][];
export function crescentFinial(height: number, material?: Material): Group;
export function petalRing(radius: number, count: number, length: number, width: number, tilt: number, material: Material, thickness?: number): Group;
