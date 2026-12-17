import { resolveCdnUrl } from '@pascal-app/viewer'
import type { Group } from 'three'

const PREFIX = '/studio-monuments/367d134e375a/'
let prepared: { id: string; model: Group } | undefined

export function monumentAssetPath(id: string) {
  return PREFIX + id + '.glb'
}

export async function prepareMonument(id: string) {
  const { buildMonument } = await import('./model')
  const model = await buildMonument(id)
  prepared = { id, model }
  return model
}

export function loadMonumentAsset(url: string): Promise<Group> | undefined {
  const id = url.match(/\/studio-monuments\/367d134e375a\/([a-z0-9-]+)\.glb$/)?.[1]
  if (!id || url !== resolveCdnUrl(monumentAssetPath(id))) return
  if (prepared?.id === id) {
    const { model } = prepared
    prepared = undefined
    return Promise.resolve(model)
  }
  return import('./model').then(({ buildMonument }) => buildMonument(id))
}
