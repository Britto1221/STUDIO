'use client'

import { emitter, getProjectFileSink, type ProjectFileSink } from '@pascal-app/core'
import { disposeObject3DResources, snapLevelsToTruePositions, useViewer } from '@pascal-app/viewer'
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { downloadProjectFile } from '../../lib/download-project-file'
import {
  prepareSceneForExport,
  prepareSceneForExportAsync,
  waitForExportGeometry,
} from '../../lib/glb-export'
import type { ModelExport, ModelExportArtifact } from '../../lib/model-export'
import {
  expandInstancedMeshes,
  fixReflectedMeshWinding,
  freezeDeformedMeshes,
} from '../../lib/portable-export'
import { getSavedSceneDocument } from '../../lib/scene'
import useEditor from '../../store/use-editor'

// prepareSceneForExport neutralises container meshes (door/window hitbox roots,
// material-less renderables) with an attribute-less geometry — GLTFExporter
// emits those as plain transform nodes, but STL/OBJExporter read
// `position.count` unconditionally and crash. Swap in a geometry with an empty
// (count-0) position so they iterate zero vertices instead. Each replacement
// is export-owned and disposed with its prepared scene.
function createEmptyPositionGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(0), 3))
  return geometry
}

function ensurePositionAttributes(root: THREE.Object3D) {
  root.traverse((object) => {
    const renderable = object as THREE.Mesh & { isLine?: boolean; isPoints?: boolean }
    if (!(renderable.isMesh || renderable.isLine || renderable.isPoints)) return
    if (!renderable.geometry?.getAttribute('position')) {
      renderable.geometry = createEmptyPositionGeometry()
    }
  })
}

export function ExportManager() {
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    const provide = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          receive: (
            loader: Promise<{
              scene: THREE.Scene
              camera: THREE.Camera
              dispose: () => void
            }>,
          ) => void
        }>
      ).detail
      detail.receive(
        (async () => {
          const sceneGroup = scene.getObjectByName('scene-renderer')
          if (!sceneGroup) throw new Error('Open the 3D viewport first')
          useViewer.getState().setExporting(true)
          let prepared: Awaited<ReturnType<typeof prepareSceneForExportAsync>> | undefined
          emitter.emit('thumbnail:before-capture', undefined)
          const restoreLevels = snapLevelsToTruePositions()
          try {
            const { nodes } = getSavedSceneDocument()
            await waitForExportGeometry(nodes, { onlyVisible: true })
            prepared = await prepareSceneForExportAsync(sceneGroup, nodes, {
              onlyVisible: true,
              animations: 'none',
              purpose: 'portable',
            })
            expandInstancedMeshes(prepared.scene)
            prepared.scene.updateMatrixWorld(true)
            freezeDeformedMeshes(prepared.scene)
            fixReflectedMeshWinding(prepared.scene)
            ensurePositionAttributes(prepared.scene)
          } finally {
            restoreLevels()
            emitter.emit('thumbnail:after-capture', undefined)
            useViewer.getState().setExporting(false)
          }
          const sourceScene = new THREE.Scene()
          sourceScene.add(prepared.scene)
          if (scene.background instanceof THREE.Color) {
            sourceScene.background = scene.background.clone()
          }
          sourceScene.environmentIntensity = scene.environmentIntensity
          scene.updateMatrixWorld(true)
          scene.traverse((obj) => {
            if (
              obj instanceof THREE.DirectionalLight ||
              obj instanceof THREE.PointLight ||
              obj instanceof THREE.SpotLight
            ) {
              if (!obj.visible || obj.intensity <= 0) return
              const light = obj.clone()
              obj.getWorldPosition(light.position)
              if ('target' in obj && 'target' in light) {
                ;(obj as THREE.DirectionalLight).target.getWorldPosition(
                  (light as THREE.DirectionalLight).target.position,
                )
                ;(light as THREE.DirectionalLight).target.updateMatrixWorld(true)
                sourceScene.add((light as THREE.DirectionalLight).target)
              }
              sourceScene.add(light)
            }
          })
          return {
            scene: sourceScene,
            camera: camera.clone(),
            dispose: prepared.dispose,
          }
        })(),
      )
    }
    window.addEventListener('studio:still-source', provide)
    return () => window.removeEventListener('studio:still-source', provide)
  }, [scene, camera])
  const setExportScene = useViewer((state) => state.setExportScene)
  const setModelExport = useEditor((state) => state.setModelExport)

  useEffect(() => {
    const exportFn: ModelExport = async (format = 'glb', requested = {}) => {
      const finishArtifact = artifactFinisher(getProjectFileSink())
      // Resolve once: scene preparation prunes hidden nodes by default, and the
      // IFC writer must drop the same nodes it rebuilds parametrically.
      const options = { ...requested, onlyVisible: requested.onlyVisible ?? true }
      // Find the scene renderer group by name
      const sceneGroup = scene.getObjectByName('scene-renderer')
      if (!sceneGroup) {
        console.error('scene-renderer group not found')
        return null
      }

      const date = new Date().toISOString().split('T')[0]

      // Signal export so instanced kinds (trees/flowers/grass) swap their
      // invisible proxy for real, exportable geometry, then wait for the
      // commit before cloning the scene graph (same dance as BakeExporter —
      // without it every plant exports as its raycast collider, a white box).
      useViewer.getState().setExporting(true)
      try {
        await waitForExportGeometry(getSavedSceneDocument().nodes, options)
        const { nodes, collections } = getSavedSceneDocument()

        if (format === 'glb') {
          const { exportSceneToGlb } = await import('../../lib/glb-export')
          const warnings: string[] = []
          const buffer = await exportSceneToGlb(sceneGroup, nodes, {
            ...options,
            onWarning: (warning) => warnings.push(warning),
          })
          const blob = new Blob([buffer], { type: 'model/gltf-binary' })
          return finishArtifact(blob, `model_${date}.glb`, options.download, undefined, warnings)
        }

        if (format === 'usdz') {
          const { exportSceneToUsdz } = await import('../../lib/usdz-export')
          const warnings: string[] = []
          const data = await exportSceneToUsdz(sceneGroup, nodes, {
            ...options,
            onWarning: (warning) => warnings.push(warning),
          })
          const blob = new Blob([data], { type: 'model/vnd.usdz+zip' })
          return finishArtifact(blob, `model_${date}.usdz`, options.download, undefined, warnings)
        }

        // Hide editor affordances that live on the scene layer (selection handles,
        // ceiling/site brackets) and let wall-cutout reveal all walls — the same
        // synchronous capture path thumbnails use. We clone the scene inside the
        // window, so the export snapshots the clean building, then restore.
        emitter.emit('thumbnail:before-capture', undefined)
        const restoreLevels = snapLevelsToTruePositions()
        let prepared: ReturnType<typeof prepareSceneForExport>
        try {
          prepared = prepareSceneForExport(sceneGroup, nodes, {
            ...options,
            requireSynchronousBake: format === 'stl' || format === 'obj' || format === 'ifc',
          })
        } finally {
          restoreLevels()
          emitter.emit('thumbnail:after-capture', undefined)
        }
        try {
          let { scene: exportScene } = prepared
          const printContent = options.printContent ?? 'structure'
          const isPrintFormat = format === 'print-stl' || format === 'print-3mf'
          if (isPrintFormat) {
            const { filterPreparedSceneForPrintContent } = await import(
              '../../lib/print-content-scope'
            )
            exportScene = filterPreparedSceneForPrintContent(exportScene, nodes, printContent)
          }
          if (!isPrintFormat) {
            expandInstancedMeshes(exportScene)
            exportScene.updateMatrixWorld(true)
            freezeDeformedMeshes(exportScene)
            fixReflectedMeshWinding(exportScene)
          }
          ensurePositionAttributes(exportScene)

          if (isPrintFormat) {
            const [
              { compileSemanticPrintShellWithManifold },
              { exportSceneLevelsForPrint },
              { exportSceneToPrint3mf },
              { exportSceneToPrintStl, mergePrintExportDiagnostics },
              { applySemanticPrintFeatureThickness },
            ] = await Promise.all([
              import('../../lib/print-shell-compiler-manifold-worker'),
              import('../../lib/level-print-export'),
              import('../../lib/print-3mf'),
              import('../../lib/print-export'),
              import('../../lib/print-feature-thickness'),
            ])
            const printFormat = format === 'print-3mf' ? '3mf' : 'stl'
            const scale = options.printScale ?? 100
            const compileShells = printContent === 'structure'
            const minimumFeatureMm = compileShells ? options.printMinimumFeatureMm : undefined
            if (options.printScope === 'levels') {
              const plinth =
                options.printBase === 'plinth'
                  ? {
                      marginMm: options.printPlinthMarginMm ?? 2,
                      thicknessMm: options.printPlinthThicknessMm ?? 2,
                    }
                  : undefined
              const { data, report } = await exportSceneLevelsForPrint(exportScene, nodes, {
                scale,
                format: printFormat,
                plinth,
                minimumFeatureMm,
                compileShells,
                compileShell: compileShells ? compileSemanticPrintShellWithManifold : undefined,
              })
              const blob = new Blob([data], {
                type: printFormat === '3mf' ? 'model/3mf' : 'application/zip',
              })
              return finishArtifact(
                blob,
                `print_levels_1-${scale}_${date}.${printFormat === '3mf' ? '3mf' : 'zip'}`,
                options.download,
                report,
              )
            }
            if (options.printBase === 'plinth') {
              throw new Error('Plinth generation is available only for per-level print packages.')
            }
            const compiled = compileShells
              ? await compileSemanticPrintShellWithManifold(exportScene, nodes)
              : null
            try {
              const printSource = compiled ? (compiled.scene ?? new THREE.Group()) : exportScene
              const printOptions = {
                scale,
                compiled: compiled?.status === 'compiled',
                indexedTopology: compiled?.backend === 'manifold-3d',
              }
              const output =
                printFormat === '3mf'
                  ? exportSceneToPrint3mf(printSource, printOptions)
                  : exportSceneToPrintStl(printSource, printOptions)
              let report = compiled
                ? mergePrintExportDiagnostics(
                    output.report,
                    compiled.diagnostics,
                    new Set(['compiler_pending']),
                  )
                : output.report
              if (compiled) {
                report = applySemanticPrintFeatureThickness(
                  report,
                  nodes,
                  compiled.sourceNodeIds,
                  minimumFeatureMm,
                )
              }
              const { buffer } = output
              const blob = new Blob([buffer], {
                type: printFormat === '3mf' ? 'model/3mf' : 'model/stl',
              })
              return finishArtifact(
                blob,
                `print_model_1-${scale}_${date}.${printFormat}`,
                options.download,
                report,
              )
            } finally {
              if (compiled?.scene) disposeObject3DResources(compiled.scene)
            }
          }

          if (format === 'stl') {
            const { STLExporter } = await import('three/examples/jsm/exporters/STLExporter.js')
            const exporter = new STLExporter()
            const result = exporter.parse(exportScene, { binary: true })
            const blob = new Blob([result], { type: 'model/stl' })
            return finishArtifact(blob, `model_${date}.stl`, options.download)
          }

          if (format === 'ifc') {
            const { exportPreparedSceneToIfc, ifcFileName } = await import('../../lib/ifc-export')
            const { data, warnings } = exportPreparedSceneToIfc(exportScene, nodes, {
              collections,
              projectName: options.projectName,
              onlyVisible: options.onlyVisible,
              excludedNodeTypes: options.excludedNodeTypes,
            })
            const blob = new Blob([data], { type: 'application/x-step' })
            return finishArtifact(
              blob,
              ifcFileName(options.projectName, `model_${date}`),
              options.download,
              undefined,
              warnings,
            )
          }

          if (format === 'obj') {
            const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js')
            const exporter = new OBJExporter()
            const result = exporter.parse(exportScene)
            const blob = new Blob([result], { type: 'model/obj' })
            return finishArtifact(blob, `model_${date}.obj`, options.download)
          }

          return null
        } finally {
          prepared.dispose()
        }
      } finally {
        useViewer.getState().setExporting(false)
      }
    }

    setModelExport(exportFn)
    setExportScene(async (format = 'glb') => {
      await exportFn(format, { onlyVisible: true })
    })

    return () => {
      setModelExport(null)
      setExportScene(null)
    }
  }, [scene, setExportScene, setModelExport])

  return null
}

function artifactFinisher(sink: ProjectFileSink | null) {
  return async (
    blob: Blob,
    filename: string,
    download: boolean | undefined,
    metadata?: unknown,
    warnings?: readonly string[],
  ): Promise<ModelExportArtifact> => {
    if (download !== false) await downloadProjectFile(blob, filename, sink)
    return { blob, filename, metadata, warnings: warnings?.length ? warnings : undefined }
  }
}
