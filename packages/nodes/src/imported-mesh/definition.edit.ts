import type { NodeEditContribution } from '../definition-contributions'
import { surfacePaintCapability } from '../shared/surface-paint'
import type { ImportedMeshNode } from './schema'

export const importedMeshEditContribution: NodeEditContribution<typeof ImportedMeshNode> = {
  snapProfile: 'item',
  capabilities: {
    paint: surfacePaintCapability,
  },
  parametrics: {
    groups: [
      {
        label: 'Transform',
        fields: [
          { key: 'position', label: 'Position', kind: 'vec3' },
          { key: 'rotation', label: 'Rotation', kind: 'vec3' },
        ],
      },
    ],
  },
}
