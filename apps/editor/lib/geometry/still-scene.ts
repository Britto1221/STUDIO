import {
  Color,
  type HemisphereLight,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  type Texture,
  Vector2,
} from 'three'

/** Prune a cloned scene before Three.js traverses it. Removing children during traverse skips siblings. */
export function pruneStillScene(parent: Object3D) {
  for (const child of [...parent.children]) {
    if (!child.visible || (child as HemisphereLight).isHemisphereLight) child.removeFromParent()
    else pruneStillScene(child)
  }
}

function readyTexture(tex: Texture | null | undefined): Texture | undefined {
  if (!tex) return undefined
  const hasImage = Boolean((tex as { image?: unknown }).image)
  const hasMipmaps =
    Array.isArray((tex as { mipmaps?: unknown[] }).mipmaps) &&
    (tex as { mipmaps: unknown[] }).mipmaps.length > 0
  return hasImage || hasMipmaps ? tex : undefined
}

/**
 * Convert standard, physical, and WebGPU NodeMaterials into clean MeshStandardMaterial / MeshPhysicalMaterial
 * instances that WebGPUPathTracer's material packer reads reliably. Preserves textures, roughness, metalness,
 * normal maps, emissive lights, and upgrades transparent architectural glazing into dielectric transmission.
 */
export function cloneStillPbr(material: Material): Material {
  const mat = material as Material & {
    color?: Color
    roughness?: number
    metalness?: number
    ior?: number
    transmission?: number
    thickness?: number
    attenuationColor?: Color
    attenuationDistance?: number
    clearcoat?: number
    clearcoatRoughness?: number
    emissive?: Color
    emissiveIntensity?: number
    map?: Texture | null
    normalMap?: Texture | null
    normalScale?: Vector2
    roughnessMap?: Texture | null
    metalnessMap?: Texture | null
    aoMap?: Texture | null
    aoMapIntensity?: number
    bumpMap?: Texture | null
    bumpScale?: number
    emissiveMap?: Texture | null
    alphaMap?: Texture | null
  }

  const isGlassSurface =
    mat.userData?.surface === 'glass' ||
    mat.userData?.surfaceRole === 'glazing' ||
    (mat.transparent && mat.opacity > 0.05 && mat.opacity < 0.78)

  if (isGlassSurface) {
    const glass = new MeshPhysicalMaterial({
      color: '#ffffff',
      transmission: Math.max(0.88, mat.transmission ?? 0.92),
      roughness: Math.max(0.05, Math.min(0.25, mat.roughness ?? 0.075)),
      metalness: 0,
      ior: mat.ior ?? 1.52,
      thickness: mat.thickness ?? 0.015,
      side: mat.side,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    })
    if (mat.attenuationColor instanceof Color) glass.attenuationColor.copy(mat.attenuationColor)
    else if (mat.color instanceof Color) glass.attenuationColor.copy(mat.color)
    glass.attenuationDistance = mat.attenuationDistance ?? 0.16
    return glass
  }

  const map = readyTexture(mat.map)
  const normalMap = readyTexture(mat.normalMap)
  const roughnessMap = readyTexture(mat.roughnessMap)
  const metalnessMap = readyTexture(mat.metalnessMap)
  const aoMap = readyTexture(mat.aoMap)
  const bumpMap = readyTexture(mat.bumpMap)
  const emissiveMap = readyTexture(mat.emissiveMap)
  const alphaMap = readyTexture(mat.alphaMap)

  const needsPhysical =
    (mat.transmission ?? 0) > 0 ||
    (mat.clearcoat ?? 0) > 0 ||
    (mat.ior !== undefined && mat.ior !== 1.5)

  const shared = {
    color: mat.color instanceof Color ? mat.color.clone() : new Color('#d8d2c4'),
    roughness: mat.roughness ?? 0.78,
    metalness: mat.metalness ?? 0,
    vertexColors: Boolean(mat.vertexColors),
    side: mat.side,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaTest: mat.alphaTest,
    depthWrite: mat.depthWrite,
    ...(map ? { map } : {}),
    ...(normalMap
      ? {
          normalMap,
          normalScale:
            mat.normalScale instanceof Vector2 ? mat.normalScale.clone() : new Vector2(1, 1),
        }
      : {}),
    ...(roughnessMap ? { roughnessMap } : {}),
    ...(metalnessMap ? { metalnessMap } : {}),
    ...(aoMap ? { aoMap, aoMapIntensity: mat.aoMapIntensity ?? 1 } : {}),
    ...(bumpMap ? { bumpMap, bumpScale: mat.bumpScale ?? 1 } : {}),
    ...(mat.emissive instanceof Color ? { emissive: mat.emissive.clone() } : {}),
    ...(mat.emissiveIntensity !== undefined ? { emissiveIntensity: mat.emissiveIntensity } : {}),
    ...(emissiveMap ? { emissiveMap } : {}),
    ...(alphaMap ? { alphaMap } : {}),
  }

  if (needsPhysical) {
    return new MeshPhysicalMaterial({
      ...shared,
      ior: mat.ior ?? 1.5,
      transmission: mat.transmission ?? 0,
      thickness: mat.thickness ?? 0,
      clearcoat: mat.clearcoat ?? 0,
      clearcoatRoughness: mat.clearcoatRoughness ?? 0.1,
    })
  }
  return new MeshStandardMaterial(shared)
}
