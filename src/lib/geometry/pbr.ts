import * as THREE from "three";

// Physically based surfaces for the 3D studio. Each canonical material name maps to roughness and metalness
// values typical of the real material, and to a small procedural texture: brick coursing, timber grain, stone
// and concrete grain, floor tiles. Textures are generated in code (no image files, no network) and are pale, so
// the element's own colour still decides its hue. Texture scale is in metres, set through the meshes' UVs.

export type SurfaceKind = "brick" | "stone" | "timber" | "render" | "plaster" | "concrete" | "glass" | "tile" | "roof" | "frame";

const SURFACE: Record<SurfaceKind, { roughness: number; metalness: number; tile: number }> = {
  brick: { roughness: 0.86, metalness: 0, tile: 0.9 },
  stone: { roughness: 0.78, metalness: 0, tile: 1.2 },
  timber: { roughness: 0.62, metalness: 0, tile: 1.2 },
  render: { roughness: 0.9, metalness: 0, tile: 2 },
  plaster: { roughness: 0.92, metalness: 0, tile: 2 },
  concrete: { roughness: 0.82, metalness: 0, tile: 2 },
  glass: { roughness: 0.04, metalness: 0, tile: 1 },
  tile: { roughness: 0.55, metalness: 0, tile: 1.2 },
  roof: { roughness: 0.75, metalness: 0.1, tile: 1.5 },
  frame: { roughness: 0.45, metalness: 0.6, tile: 1 },
};

/** Texture scale of a surface: the metres one texture repeat covers. */
export const tileSize = (kind: SurfaceKind) => SURFACE[kind].tile;

/** A canonical material name (or a surface role) as a surface kind. Unknown names read as plaster. */
export function surfaceKind(name: string | undefined, role: "wall" | "floor" | "roof" | "ceiling" = "wall"): SurfaceKind {
  if (name && name in SURFACE) return name as SurfaceKind;
  return role === "floor" ? "tile" : role === "roof" ? "roof" : "plaster";
}

// Deterministic value noise, so every build of one model looks the same.
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const SIZE = 128;

/** Greyscale pattern for one surface kind, 0..255, mostly near white so the colour is kept. */
export function surfacePattern(kind: SurfaceKind): Uint8Array {
  const data = new Uint8Array(SIZE * SIZE * 4);
  const rand = random(kind.length * 7919 + kind.charCodeAt(0));
  const grain = Array.from({ length: SIZE * SIZE }, () => rand());
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = grain[y * SIZE + x];
      let v = 235 + n * 20;
      if (kind === "brick") {
        // Running bond: four courses per tile, each brick half a tile long, mortar joints light.
        const course = Math.floor(y / (SIZE / 4));
        const shift = course % 2 ? SIZE / 4 : 0;
        const bed = y % (SIZE / 4) < 3;
        const head = (x + shift) % (SIZE / 2) < 3;
        v = bed || head ? 252 : 200 + n * 35;
      } else if (kind === "timber") {
        v = 205 + 30 * (0.5 + 0.5 * Math.sin((x / SIZE) * Math.PI * 18 + Math.sin((y / SIZE) * Math.PI * 2) * 2)) + n * 15;
      } else if (kind === "tile") {
        const joint = x % (SIZE / 2) < 2 || y % (SIZE / 2) < 2;
        v = joint ? 190 : 238 + n * 14;
      } else if (kind === "stone" || kind === "concrete") {
        v = 215 + n * 40;
      } else if (kind === "roof") {
        v = y % (SIZE / 8) < 3 ? 190 : 225 + n * 25;
      }
      const i = (y * SIZE + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, Math.round(v)));
      data[i + 3] = 255;
    }
  }
  return data;
}

export type SurfaceFactory = {
  /** One shared material per kind and colour. */
  get(kind: SurfaceKind, color: string): THREE.Material;
  materials: THREE.Material[];
  textures: THREE.Texture[];
};

/** Creates and caches surfaces. `textures: false` gives plain PBR colours (low-quality devices). */
export function surfaceFactory(options: { textures?: boolean } = {}): SurfaceFactory {
  const textures = new Map<SurfaceKind, THREE.DataTexture>();
  const cache = new Map<string, THREE.Material>();
  const texture = (kind: SurfaceKind) => {
    let map = textures.get(kind);
    if (!map) {
      map = new THREE.DataTexture(surfacePattern(kind), SIZE, SIZE, THREE.RGBAFormat);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.colorSpace = THREE.SRGBColorSpace;
      map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearMipmapLinearFilter;
      map.generateMipmaps = true;
      map.needsUpdate = true;
      textures.set(kind, map);
    }
    return map;
  };
  return {
    get(kind, color) {
      const key = `${kind}|${color}`;
      const existing = cache.get(key);
      if (existing) return existing;
      const { roughness, metalness } = SURFACE[kind];
      let material: THREE.Material;
      if (kind === "glass") {
        material = new THREE.MeshPhysicalMaterial({
          color, roughness, metalness, transparent: true, opacity: 0.3, ior: 1.5, reflectivity: 0.6,
          envMapIntensity: 1.4, side: THREE.DoubleSide, depthWrite: false,
        });
      } else {
        material = new THREE.MeshStandardMaterial({
          color, roughness, metalness, side: THREE.DoubleSide,
          ...(options.textures !== false && kind !== "frame" ? { map: texture(kind) } : {}),
        });
      }
      material.userData = { surface: kind };
      cache.set(key, material);
      return material;
    },
    get materials() { return [...cache.values()]; },
    get textures() { return [...textures.values()]; },
  };
}

/** Rewrites a box's UVs so one texture repeat covers `tile` metres on every face, whatever the box's size. */
export function worldScaleBoxUv(geometry: THREE.BoxGeometry, tile: number) {
  const { width, height, depth } = geometry.parameters;
  // BoxGeometry faces in order: +x, -x, +y, -y, +z, -z; four vertices each.
  const sizes: [number, number][] = [[depth, height], [depth, height], [width, depth], [width, depth], [width, height], [width, height]];
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      uv.setXY(i, (uv.getX(i) * sizes[face][0]) / tile, (uv.getY(i) * sizes[face][1]) / tile);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

/** ExtrudeGeometry UVs are plan coordinates in metres; this sets their repeat to `tile` metres. */
export function scaleUv(geometry: THREE.BufferGeometry, tile: number) {
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  uv.needsUpdate = true;
  return geometry;
}
