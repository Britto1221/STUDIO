import * as THREE from 'three'

/** Bound geometry and texture memory and count triangles across every visible instance. */
function checkBudget(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const buffers = new Set<ArrayBufferLike>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  let meshes = 0
  let triangles = 0
  let bytes = 0
  const addBuffer = (
    attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null,
  ) => {
    if (!attribute) return
    const array =
      attribute instanceof THREE.InterleavedBufferAttribute ? attribute.data.array : attribute.array
    if (!buffers.has(array.buffer)) {
      buffers.add(array.buffer)
      bytes += array.buffer.byteLength
    }
  }
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    meshes++
    const geometry = node.geometry
    if (!geometries.has(geometry)) {
      geometries.add(geometry)
      addBuffer(geometry.index)
      for (const attribute of Object.values(geometry.attributes) as (
        | THREE.BufferAttribute
        | THREE.InterleavedBufferAttribute
      )[])
        addBuffer(attribute)
      for (const attributes of Object.values(geometry.morphAttributes) as THREE.BufferAttribute[][])
        for (const attribute of attributes) addBuffer(attribute)
    }
    const copies = node instanceof THREE.InstancedMesh ? node.count : 1
    if (node instanceof THREE.InstancedMesh) {
      addBuffer(node.instanceMatrix)
      addBuffer(node.instanceColor)
    }
    const available = geometry.index?.count ?? geometry.attributes.position?.count ?? 0
    const count = Math.max(
      0,
      Math.min(available - geometry.drawRange.start, geometry.drawRange.count),
    )
    triangles += Math.floor(count / 3) * copies
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (materials.has(material)) continue
      materials.add(material)
      for (const value of Object.values(material))
        if (value instanceof THREE.Texture && !textures.has(value)) {
          textures.add(value)
          const image = value.image as { width?: number; height?: number } | undefined
          if (image?.width && image.height) bytes += image.width * image.height * 4
        }
    }
  })
  if (meshes > 4000 || triangles > 300_000 || bytes > 128 * 1024 * 1024) {
    throw new Error(
      `Monument exceeds resource budget: ${meshes} meshes, ${triangles} triangles, ${bytes} bytes.`,
    )
  }
}

type SourceEntry = {
  id: string
  fn: string
  load: () => Promise<Record<string, () => { group: THREE.Group }>>
}

export async function buildMonument(id: string): Promise<THREE.Group> {
  const [{ detail }, { resetParts }, { MONUMENTS }] = await Promise.all([
    import('./source/detail.js'),
    import('./source/anatomy.js'),
    import('./source/data.js'),
  ])
  const entry = (MONUMENTS as unknown as SourceEntry[]).find((item) => item.id === id)
  if (!entry) throw Error('Unknown monument')
  const build = (await entry.load())[entry.fn]
  if (!build) throw Error('Monument builder unavailable')
  detail.level = 'low'
  resetParts()
  const { group } = build()
  checkBudget(group)
  group.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(group)
  const center = bounds.getCenter(new THREE.Vector3())
  const placement = new THREE.Group()
  placement.position.set(-center.x, -bounds.min.y, -center.z)
  placement.add(group)
  const root = new THREE.Group()
  root.add(placement)
  root.updateMatrixWorld(true)
  return root
}
