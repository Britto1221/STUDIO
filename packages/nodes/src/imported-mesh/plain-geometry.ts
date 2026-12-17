import type { ImportedMeshNode } from '@pascal-app/core'
import type { PlainGeometryBuilder } from '@pascal-app/core/geometry'
import { BufferGeometry, Float32BufferAttribute, Group } from 'three'
import {
  finishGeometryDraft,
  GeometryMesh as Mesh,
  slotMaterial,
  standardMaterial,
} from '../shared/geometry-draft'
import type { RecipeDependencies } from '../shared/recipe-dependencies'

export function computeTriplanarUvs(geometry: BufferGeometry): Float32Array {
  const pos = geometry.getAttribute('position')
  const norm = geometry.getAttribute('normal')
  const count = pos.count
  const uvs = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const nx = norm ? Math.abs(norm.getX(i)) : 0
    const ny = norm ? Math.abs(norm.getY(i)) : 1
    const nz = norm ? Math.abs(norm.getZ(i)) : 0
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x
      uvs[i * 2 + 1] = z
    } else if (nx >= nz) {
      uvs[i * 2] = z
      uvs[i * 2 + 1] = y
    } else {
      uvs[i * 2] = x
      uvs[i * 2 + 1] = y
    }
  }
  return uvs
}

/** Build serialized imported triangle buffers without source-format coupling. */
function importedMeshDraft(node: ImportedMeshNode): Group {
  const group = new Group()
  const surfaceRef = node.slots?.surface
  const hasAssignedFinish = Boolean(surfaceRef || node.materialPreset || node.material)
  for (const [primitiveIndex, primitive] of node.primitives.entries()) {
    if (primitive.positions.length < 9) continue
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(primitive.positions, 3))
    // The index must be set first: computeVertexNormals reads triangles from it when present.
    if (primitive.indices.length >= 3) geometry.setIndex(primitive.indices)
    if (primitive.normals?.length === primitive.positions.length) {
      geometry.setAttribute('normal', new Float32BufferAttribute(primitive.normals, 3))
    } else {
      geometry.computeVertexNormals()
    }
    const vertexCount = primitive.positions.length / 3
    if (primitive.uvs?.length === vertexCount * 2) {
      geometry.setAttribute('uv', new Float32BufferAttribute(primitive.uvs, 2))
    } else {
      geometry.setAttribute('uv', new Float32BufferAttribute(computeTriplanarUvs(geometry), 2))
    }
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()

    const material = hasAssignedFinish
      ? slotMaterial(
          primitive.color,
          0.72,
          surfaceRef,
          node.material,
          node.materialPreset,
          primitive.opacity < 1 ? 'glazing' : undefined,
        )
      : standardMaterial({
          color: primitive.color,
          opacity: primitive.opacity,
          transparent: primitive.opacity < 1,
          depthWrite: primitive.opacity >= 1,
          metalness: 0.05,
          roughness: 0.8,
        })
    if (primitive.doubleSided) material.side = 2
    const mesh = new Mesh(geometry, material)
    mesh.userData.slotId = 'surface'
    mesh.name = `${node.name ?? 'Imported mesh'} primitive ${primitiveIndex + 1}`
    group.add(mesh)
  }
  return group
}

export const buildPlainImportedMeshGeometry: PlainGeometryBuilder<
  ImportedMeshNode,
  RecipeDependencies
> = (input) => finishGeometryDraft(importedMeshDraft(input.node), input)
