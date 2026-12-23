import * as THREE from "three";

// Physically based surfaces for the 3D studio. Each canonical material name maps to roughness and metalness
// values typical of the real material, and to a small procedural texture: brick coursing, timber grain, stone
// and concrete grain, floor tiles. Textures are generated in code (no image files, no network) and are pale, so
// the element's own colour still decides its hue. Texture scale is in metres, set through the meshes' UVs.

export type SurfaceKind = "brick" | "stone" | "marble" | "sandstone" | "terracotta" | "timber" | "render" | "plaster" | "concrete"
  | "steel" | "aluminium" | "corten" | "glass" | "tile" | "roof" | "frame" | "metal" | "limestone" | "granite" | "copper" | "bronze" | "lead"
  | "polished-concrete" | "plywood" | "soil" | "grass" | "foliage" | "frosted-glass" | "water" | "curtain-wall";

const SURFACE: Record<SurfaceKind, { roughness: number; metalness: number; tile: number }> = {
  brick: { roughness: 0.86, metalness: 0, tile: 0.9 },
  stone: { roughness: 0.78, metalness: 0, tile: 1.2 },
  // Exterior marble is honed and weathered, not polished: slabs 0.8 m square with faint veins. Sandstone: coursed
  // ashlar blocks 0.45 m high.
  marble: { roughness: 0.5, metalness: 0, tile: 1.6 },
  sandstone: { roughness: 0.88, metalness: 0, tile: 0.9 },
  terracotta: { roughness: 0.72, metalness: 0, tile: 0.6 },
  steel: { roughness: 0.32, metalness: 0.95, tile: 1 },
  aluminium: { roughness: 0.43, metalness: 0.88, tile: 1 },
  corten: { roughness: 0.84, metalness: 0.16, tile: 1.4 },
  metal: { roughness: 0.5, metalness: 0.85, tile: 1 },
  timber: { roughness: 0.62, metalness: 0, tile: 1.2 },
  render: { roughness: 0.9, metalness: 0, tile: 2 },
  plaster: { roughness: 0.92, metalness: 0, tile: 2 },
  concrete: { roughness: 0.82, metalness: 0, tile: 2 },
  "polished-concrete": { roughness: 0.26, metalness: 0, tile: 1.6 },
  plywood: { roughness: 0.54, metalness: 0, tile: 1.22 },
  soil: { roughness: 0.96, metalness: 0, tile: 0.65 },
  grass: { roughness: 0.88, metalness: 0, tile: 0.85 },
  foliage: { roughness: 0.72, metalness: 0, tile: 1 },
  glass: { roughness: 0.04, metalness: 0, tile: 1 },
  "curtain-wall": { roughness: 0.19, metalness: 0.38, tile: 7.2 },
  "frosted-glass": { roughness: 0.36, metalness: 0, tile: 1 },
  water: { roughness: 0.1, metalness: 0, tile: 1 },
  tile: { roughness: 0.55, metalness: 0, tile: 1.2 },
  roof: { roughness: 0.75, metalness: 0.1, tile: 1.5 },
  frame: { roughness: 0.45, metalness: 0.6, tile: 1 },
  // Fine-grained limestone ashlar in larger blocks; speckled granite, honed rather than polished.
  limestone: { roughness: 0.84, metalness: 0, tile: 1.5 },
  granite: { roughness: 0.6, metalness: 0, tile: 0.8 },
  // Weathered metals: copper and lead roofs are matte with patina, not mirrors; bronze keeps a dull sheen.
  copper: { roughness: 0.78, metalness: 0.1, tile: 1.2 },
  lead: { roughness: 0.8, metalness: 0.08, tile: 0.7 },
  bronze: { roughness: 0.48, metalness: 0.75, tile: 1 },
};

/**
 * Photographed surfaces from Poly Haven (CC0, see public/materials/LICENSE.md): the folder and the real size one
 * image covers, in metres, as Poly Haven measured it. Kinds without a set keep the procedural pattern.
 */
export const PHOTO_SURFACES: Partial<Record<SurfaceKind, { folder: string; size: number; normal: number; albedo: number; rough: number }>> = {
  // albedo and rough: the mean of the diffuse (sRGB) and roughness maps, measured from the files, so the element's
  // own colour and the surface's roughness stay the averages and the photograph only adds variation.
  marble: { folder: "marble", size: 1.5, normal: 0.25, albedo: 0.9, rough: 0.51 },
  sandstone: { folder: "sandstone", size: 3, normal: 0.5, albedo: 0.58, rough: 0.51 },
  limestone: { folder: "limestone", size: 1.5, normal: 0.35, albedo: 0.62, rough: 0.51 },
  stone: { folder: "stone", size: 2.5, normal: 0.55, albedo: 0.26, rough: 0.84 },
  concrete: { folder: "concrete", size: 2.71, normal: 0.4, albedo: 0.52, rough: 0.74 },
  brick: { folder: "brick", size: 1, normal: 0.6, albedo: 0.35, rough: 0.53 },
  timber: { folder: "timber", size: 1, normal: 0.45, albedo: 0.58, rough: 0.93 },
  plaster: { folder: "plaster", size: 2, normal: 0.3, albedo: 0.65, rough: 0.92 },
  render: { folder: "plaster", size: 2, normal: 0.3, albedo: 0.65, rough: 0.92 },
  granite: { folder: "granite", size: 1.9, normal: 0.4, albedo: 0.39, rough: 0.84 },
  roof: { folder: "roof", size: 4, normal: 0.6, albedo: 0.24, rough: 0.93 },
};

/** Texture scale of a surface: the metres one texture repeat covers. */
export const tileSize = (kind: SurfaceKind) => SURFACE[kind].tile;

const MATERIAL_SURFACE: Record<string, SurfaceKind> = {
  "perforated-metal": "metal",
  "ceramic-tile": "tile", "clay-roof-tile": "roof", "tensile-fabric": "render", gfrc: "concrete",
  "exposed-concrete": "concrete", "lime-finish": "plaster", "rammed-earth": "terracotta",
};

/** A canonical material name (or a surface role) as a surface kind. Unknown names read as plaster. */
export function surfaceKind(name: string | undefined, role: "wall" | "floor" | "roof" | "ceiling" = "wall"): SurfaceKind {
  if (name && Object.hasOwn(SURFACE, name)) return name as SurfaceKind;
  if (name && Object.hasOwn(MATERIAL_SURFACE, name)) return MATERIAL_SURFACE[name];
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
const PATTERN_BYTES = new Map<SurfaceKind, Uint8Array>();
const NORMAL_BYTES = new Map<SurfaceKind, Uint8Array | null>();

/** Greyscale pattern for one surface kind, 0..255, mostly near white so the colour is kept. */
export function surfacePattern(kind: SurfaceKind): Uint8Array {
  const cached = PATTERN_BYTES.get(kind);
  if (cached) return cached;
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
      } else if (kind === "timber" || kind === "plywood") {
        const grain = 0.5 + 0.5 * Math.sin((x / SIZE) * Math.PI * 18 + Math.sin((y / SIZE) * Math.PI * 2) * 2);
        v = kind === "plywood" ? 218 + grain * 21 + n * 9 : 205 + grain * 30 + n * 15;
      } else if (kind === "curtain-wall") {
        // Two bands of backed glazing per tile, with subtle differences between coated panels.
        const panel = (Math.floor(x / 32) * 5 + Math.floor(y / 64) * 3) % 7;
        v = y % 64 < 7 ? 175 + panel * 3 : 218 + panel * 4 + n * 3;
      } else if (kind === "tile") {
        const joint = x % (SIZE / 2) < 2 || y % (SIZE / 2) < 2;
        v = joint ? 190 : 238 + n * 14;
      } else if (kind === "lead" || kind === "copper") {
        // Sheet roofing laid in strips with raised rolls or standing seams: on a lathe the strips follow the meridians.
        const seam = x % (SIZE / 4) < 3;
        const lap = y % (SIZE / 2) < 2;
        v = seam ? 250 : lap ? 214 : 226 + n * 22;
      } else if (kind === "granite") {
        v = n > 0.9 ? 170 + n * 40 : n < 0.08 ? 252 : 214 + n * 30;
      } else if (kind === "stone" || kind === "sandstone" || kind === "limestone") {
        // Coursed ashlar: two courses per tile, blocks staggered by half, fine recessed joints.
        const course = Math.floor(y / (SIZE / 2));
        const shift = course % 2 ? SIZE / 4 : 0;
        const joint = y % (SIZE / 2) < 2 || (x + shift) % (SIZE / 2) < 2;
        const block = (Math.floor((x + shift) / (SIZE / 2)) * 31 + course * 17) % 7;
        v = joint ? (kind === "limestone" ? 212 : 196) : 222 + block * 3 + n * (kind === "sandstone" ? 22 : kind === "limestone" ? 10 : 16) + (kind === "sandstone" ? 6 * Math.sin(y / 3.1) : 0);
      } else if (kind === "marble") {
        // Cladding slabs with hairline joints and faint, varied veins.
        const joint = x % (SIZE / 2) < 1 || y % (SIZE / 2) < 1;
        const slab = (Math.floor(x / (SIZE / 2)) * 3 + Math.floor(y / (SIZE / 2)) * 5) % 4;
        const warp = Math.sin((x / SIZE) * Math.PI * (5 + slab) + Math.sin((y / SIZE) * Math.PI * 7) * 1.4) + 0.4 * Math.sin((y / SIZE) * Math.PI * 17);
        v = joint ? 222 : 240 - slab * 2 + n * 8 - Math.max(0, 1 - Math.abs(warp) * 12) * 12;
      } else if (kind === "terracotta") {
        // Modular terracotta louvers / kiln-fired blocks with subtle horizontal and staggered vertical joints.
        const row = Math.floor(y / (SIZE / 4));
        const shift = (row % 2) * (SIZE / 4);
        const joint = y % (SIZE / 4) < 2 || (x + shift) % (SIZE / 2) < 1;
        v = joint ? 202 : 224 + (row % 3) * 4 + n * 24;
      } else if (kind === "concrete") {
        // Architectural concrete with soft formwork lift lines and aggregate variation.
        const lift = y % (SIZE / 2) < 1 ? -14 : 0;
        v = 216 + lift + n * 38;
      } else if (kind === "polished-concrete") {
        v = n < 0.12 ? 196 + n * 90 : 231 + n * 17;
      } else if (kind === "soil" || kind === "grass") {
        const patch = Math.sin(x * 2 * Math.PI / 32) * Math.sin(y * 2 * Math.PI / 64);
        v = kind === "soil" ? 203 + patch * 11 + n * 30 : 208 + patch * 14 + n * 28;
      } else if (kind === "roof") {
        v = y % (SIZE / 8) < 3 ? 190 : 225 + n * 25;
      }
      const i = (y * SIZE + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, Math.round(v)));
      data[i + 3] = 255;
    }
  }
  PATTERN_BYTES.set(kind, data);
  return data;
}

const RELIEF: Partial<Record<SurfaceKind, number>> = { brick: 2.2, stone: 1.6, sandstone: 1.8, limestone: 1.2, granite: 0.4, tile: 1.2, timber: 0.6, roof: 1.4, terracotta: 1, concrete: 0.5, lead: 2, copper: 1.6 };
/** Per-surface normal map scale so smooth finishes stay subtle while masonry/seams catch grazing daylight. */
const NORMAL_SCALE: Partial<Record<SurfaceKind, number>> = {
  brick: 0.72,
  stone: 0.68,
  sandstone: 0.65,
  limestone: 0.45,
  granite: 0.28,
  tile: 0.42,
  timber: 0.34,
  roof: 0.68,
  terracotta: 0.52,
  concrete: 0.32,
  lead: 0.55,
  copper: 0.48,
};

/** Tangent-space normals from a pattern's brightness: joints and grain read as relief under grazing light. */
export function surfaceNormals(kind: SurfaceKind): Uint8Array | null {
  if (NORMAL_BYTES.has(kind)) return NORMAL_BYTES.get(kind) ?? null;
  const strength = RELIEF[kind];
  if (!strength) {
    NORMAL_BYTES.set(kind, null);
    return null;
  }
  const height = surfacePattern(kind);
  const at = (x: number, y: number) => height[(((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4] / 255;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength * 4, dy = (at(x, y + 1) - at(x, y - 1)) * strength * 4;
    const length = Math.hypot(dx, dy, 1);
    const i = (y * SIZE + x) * 4;
    data[i] = Math.round((-dx / length * 0.5 + 0.5) * 255);
    data[i + 1] = Math.round((dy / length * 0.5 + 0.5) * 255);
    data[i + 2] = Math.round((1 / length * 0.5 + 0.5) * 255);
    data[i + 3] = 255;
  }
  NORMAL_BYTES.set(kind, data);
  return data;
}

export type SurfaceFactory = {
  /** One shared material per kind and colour. */
  get(kind: SurfaceKind, color: string): THREE.Material;
  materials: THREE.Material[];
  textures: THREE.Texture[];
  /** Resolves when every photographed map has loaded (or failed and fallen back to its tint). */
  ready(): Promise<void>;
};

/**
 * Creates and caches surfaces. `textures: false` gives plain PBR colours (low-quality devices); `relief: false`
 * keeps the colour patterns but leaves out normal maps.
 */
export function surfaceFactory(options: { textures?: boolean; relief?: boolean; library?: string; exportTransmission?: boolean } = {}): SurfaceFactory {
  const pending: Promise<void>[] = [];
  const photos = new Map<string, THREE.Texture>();
  /** A photographed map, scaled so the mesh's UVs (in units of the kind's procedural tile) give its real size. */
  const photo = (kind: SurfaceKind, map: "diff" | "nor" | "rough") => {
    const set = PHOTO_SURFACES[kind]!;
    const url = `${options.library}/${set.folder}/${map}.jpg`;
    const key = `${url}|${SURFACE[kind].tile}`;
    const existing = photos.get(key);
    if (existing) return existing;
    let texture!: THREE.Texture;
    pending.push(new Promise<void>((resolve) => { texture = new THREE.TextureLoader().load(url, () => resolve(), undefined, () => resolve()); }));
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = map === "diff" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = 8;
    const repeat = SURFACE[kind].tile / set.size;
    texture.repeat.set(repeat, repeat);
    photos.set(key, texture);
    return texture;
  };
  const textures = new Map<SurfaceKind, THREE.DataTexture>();
  const cache = new Map<string, THREE.Material>();
  const normals = new Map<SurfaceKind, THREE.DataTexture | null>();
  const normalMap = (kind: SurfaceKind) => {
    if (!normals.has(kind)) {
      const data = surfaceNormals(kind);
      const map = data ? new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat) : null;
      if (map) {
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.colorSpace = THREE.NoColorSpace;
        map.magFilter = THREE.LinearFilter;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.generateMipmaps = true;
        // Walls are seen at grazing angles; without anisotropic filtering their joints alias into moiré arcs.
        map.anisotropy = 8;
        map.needsUpdate = true;
      }
      normals.set(kind, map);
    }
    return normals.get(kind) ?? undefined;
  };
  const texture = (kind: SurfaceKind) => {
    let map = textures.get(kind);
    if (!map) {
      map = new THREE.DataTexture(surfacePattern(kind), SIZE, SIZE, THREE.RGBAFormat);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.colorSpace = THREE.SRGBColorSpace;
      map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearMipmapLinearFilter;
      map.generateMipmaps = true;
      map.anisotropy = 8;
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
        // Architectural glass: a faint green-grey tint that transmits the (darker) interior and reflects the sky
        // strongly at grazing angles, as float glass does. A 30 %-opaque pale blend read as milky plastic, and 92 %
        // transmission read as no glass at all (the sky straight through a tower); 60 % through a grey tint keeps the
        // pane present, with the interior darker than the reflection, as tinted low-e glazing is in daylight. Devices
        // without textures get a darker blended pane instead of transmission, which costs an extra pass.
        material = options.textures === false && !options.exportTransmission
          ? new THREE.MeshPhysicalMaterial({ color: "#5d6f76", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.62,
            ior: 1.52, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false })
          : new THREE.MeshPhysicalMaterial({ color: "#839eab", roughness: 0.085, metalness: 0, transmission: 0.6, thickness: 0.012,
            ior: 1.52, specularIntensity: 1, envMapIntensity: 1.65, side: THREE.FrontSide, attenuationColor: new THREE.Color("#c8ddd6"), attenuationDistance: 0.6 });
      } else if (kind === "foliage") {
        material = new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
      } else if (kind === "curtain-wall") {
        material = new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: 0.85, clearcoatRoughness: 0.1,
          envMapIntensity: 1.35, side: THREE.DoubleSide, ...(options.textures !== false ? { map: texture(kind) } : {}),
        });
      } else if (kind === "frosted-glass" || kind === "water") {
        const water = kind === "water";
        material = options.textures === false && !options.exportTransmission
          ? new THREE.MeshPhysicalMaterial({
            color, roughness, ior: water ? 1.333 : 1.52, transparent: true,
            opacity: water ? 0.66 : 0.8, depthWrite: false, side: THREE.DoubleSide,
          })
          : new THREE.MeshPhysicalMaterial({
            color: "#ffffff", roughness, ior: water ? 1.333 : 1.52,
            transmission: water ? 0.85 : 0.65, thickness: water ? 0.09 : 0.012,
            attenuationColor: new THREE.Color(color), attenuationDistance: water ? 0.35 : 0.08,
          });
      } else {
        const textured = options.textures !== false && kind !== "frame" && kind !== "metal" && kind !== "steel" && kind !== "aluminium" && kind !== "bronze";
        const set = textured && options.library ? PHOTO_SURFACES[kind] : undefined;
        if (set) {
          // Photographed albedo, roughness and relief at real scale; the element's colour tints it.
          const tint = new THREE.Color(color).multiplyScalar(1 / Math.pow(set.albedo, 2.2));
          material = new THREE.MeshStandardMaterial({
            color: tint, roughness: Math.min(1, roughness / set.rough), metalness, side: THREE.DoubleSide,
            map: photo(kind, "diff"), roughnessMap: photo(kind, "rough"),
            ...(options.relief !== false ? { normalMap: photo(kind, "nor"), normalScale: new THREE.Vector2(set.normal, set.normal) } : {}),
          });
        } else {
          const relief = textured && options.relief !== false ? normalMap(kind) : undefined;
          const nScale = NORMAL_SCALE[kind] ?? 0.5;
          material = new THREE.MeshStandardMaterial({
            color, roughness, metalness, side: THREE.DoubleSide,
            ...(textured ? { map: texture(kind) } : {}),
            ...(relief ? { normalMap: relief, normalScale: new THREE.Vector2(nScale, nScale) } : {}),
          });
        }
      }
      material.userData = { surface: kind };
      cache.set(key, material);
      return material;
    },
    get materials() { return [...cache.values()]; },
    get textures() { return [...textures.values(), ...photos.values(), ...[...normals.values()].filter((map): map is THREE.DataTexture => map !== null)]; },
    ready: () => Promise.all(pending).then(() => undefined),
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
