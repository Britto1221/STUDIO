import {
  type AnyNodeDefinition,
  discoverPlugins,
  extendPluginDiscovery,
  loadPlugin,
  nodeRegistry,
  registerNode,
} from '@pascal-app/core'
import { sdfChecksFromEnv, setSdfChecks } from '@pascal-app/core/usage-field'
import { registerEditorHostPanel } from '@pascal-app/editor'
import { builtinPlugin } from '@pascal-app/nodes'
import { configureViewer, registerViewerPresentation } from '@pascal-app/viewer'
import { loadMonumentAsset } from './monuments/assets'

configureViewer({
  loadItemModel: loadMonumentAsset,
  sfxBaseUrl: '/audios/sfx',
  iconsBaseUrl: '/icons',
  assetsBaseUrl: process.env.NEXT_PUBLIC_ASSETS_CDN_URL,
  storageUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
})

// Usage checks (passages, turning circles, flow widths) are off unless the build says so; Next
// inlines the NEXT_PUBLIC_ mirror of the server's PASCAL_SDF_CHECKS.
setSdfChecks(sdfChecksFromEnv(process.env.NEXT_PUBLIC_PASCAL_SDF_CHECKS))

let builtinsLoaded = false
let externalPluginsPromise: Promise<void> | null = null

function isDev(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env
  return env?.NODE_ENV !== 'production'
}

/**
 * Synchronously register every built-in node kind before any Editor/Viewer renders
 * so deserialization sees a populated registry on first paint.
 */
export function loadBuiltinsSync(): void {
  if (builtinsLoaded) return
  builtinsLoaded = true
  for (const def of builtinPlugin.nodes ?? []) {
    if (nodeRegistry.has((def as AnyNodeDefinition).kind)) continue
    registerNode(def as AnyNodeDefinition)
  }

  if (isDev()) {
    const kinds = Array.from(nodeRegistry.entries(), ([k]) => k)
    if (typeof console !== 'undefined') {
      console.info(
        `[pascal:registry] loaded ${builtinPlugin.id} v${builtinPlugin.apiVersion} (${kinds.length} kinds: ${kinds.join(', ') || '∅'})`,
      )
    }
    if (typeof globalThis !== 'undefined') {
      ;(globalThis as { __pascalNodeRegistry?: typeof nodeRegistry }).__pascalNodeRegistry =
        nodeRegistry
    }
  }
}

let discoveryRegistered = false
function registerPluginDiscoverySources(): void {
  if (discoveryRegistered) return
  discoveryRegistered = true

  extendPluginDiscovery(async () => {
    const { treesHostPanel, treesPlugin } = await import('@pascal-app/plugin-trees')
    registerEditorHostPanel({ ...treesHostPanel, builtIn: true, defaultInstalled: true })
    return [treesPlugin]
  })
  extendPluginDiscovery(async () => {
    const { environmentHostPanel, environmentPlugin, environmentPresentation } = await import(
      '@pascal-app/plugin-environment'
    )
    registerEditorHostPanel({ ...environmentHostPanel, builtIn: true, defaultInstalled: true })
    registerViewerPresentation(environmentPresentation)
    return [environmentPlugin]
  })
  extendPluginDiscovery(async () => {
    const { bonesHostPanel, bonesPlugin } = await import('@pascal-app/plugin-bones')
    registerEditorHostPanel({ ...bonesHostPanel, defaultInstalled: false })
    return [bonesPlugin]
  })
  extendPluginDiscovery(async () => {
    const { mintHostPanel, mintPlugin } = await import('@mint/pascal-plugin')
    registerEditorHostPanel(mintHostPanel)
    return [mintPlugin]
  })
  extendPluginDiscovery(async () => {
    const { poolHostPanel, poolPlugin } = await import('@pascal-app/plugin-pool')
    registerEditorHostPanel({ ...poolHostPanel, builtIn: true, defaultInstalled: true })
    return [poolPlugin]
  })
  extendPluginDiscovery(async () => {
    const { landscapeHostPanel, landscapePlugin } = await import('@pascal-app/plugin-landscape')
    registerEditorHostPanel({ ...landscapeHostPanel, builtIn: true, defaultInstalled: true })
    return [landscapePlugin]
  })
  extendPluginDiscovery(async () => {
    const { bathSpaceHostPanel, bathSpacePlugin } = await import('@pascal-app/plugin-bath-space')
    registerEditorHostPanel({ ...bathSpaceHostPanel, builtIn: true, defaultInstalled: true })
    return [bathSpacePlugin]
  })
  extendPluginDiscovery(async () => {
    const { streetscapeHostPanel, streetscapePlugin } = await import(
      '@pascal-app/plugin-streetscape'
    )
    registerEditorHostPanel({
      ...streetscapeHostPanel,
      builtIn: true,
      defaultInstalled: true,
      creator: { name: 'Sudhir Yadav', url: 'https://github.com/sudhir9297' },
    })
    return [streetscapePlugin]
  })
}

/**
 * Dynamically imports and registers all external node plugins once per runtime.
 * `SceneLoader` / `EmbedViewer` can await this before hydrating scenes with plugin nodes.
 */
export function loadExternalPlugins(): Promise<void> {
  if (externalPluginsPromise) return externalPluginsPromise
  registerPluginDiscoverySources()
  externalPluginsPromise = (async () => {
    const externals = await discoverPlugins()
    for (const plugin of externals) {
      await loadPlugin(plugin)
    }
    if (isDev() && externals.length > 0 && typeof console !== 'undefined') {
      console.info(`[pascal:registry] + ${externals.length} discovered plugin(s)`)
    }
  })().catch((err) => {
    externalPluginsPromise = null
    throw err
  })
  return externalPluginsPromise
}

loadBuiltinsSync()
void loadExternalPlugins()
