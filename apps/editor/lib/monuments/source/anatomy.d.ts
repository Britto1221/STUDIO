import type { Box3, Group, Object3D } from "three";
export function resetParts(): void;
export function partId(key: string): number;
export function tag<T extends Object3D>(object: T, key: string, options?: { keep?: boolean }): T;
export function tagged(key: string, ...objects: Object3D[]): Group;
export function join<T extends Object3D>(object: T, key: string): T;
export function collectParts(root: Object3D): { boxes: Map<string, Box3[]> } | null;
