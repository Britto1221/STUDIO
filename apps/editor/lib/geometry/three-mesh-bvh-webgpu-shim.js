// The 0.9.18 package barrel re-exports two WGSL modules that both export
// `closestPointToTriangle`, which bundlers reject as an ambiguous star export.
// Keep the path tracer's actual WebGPU dependencies explicit and version-pinned.
export { BVHComputeData } from 'three-mesh-bvh/src/webgpu/BVHComputeData.js'
export { intersectsTriangle } from 'three-mesh-bvh/src/webgpu/bvh_ray_functions.wgsl.js'
export {
  contextProxy,
  contextProxyFn,
  proxy,
  proxyFn,
} from 'three-mesh-bvh/src/webgpu/nodes/NodeProxy.js'
export { wgslTagCode, wgslTagFn } from 'three-mesh-bvh/src/webgpu/nodes/WGSLTagFnNode.js'
export { intersectRayTriangle, ndcToCameraRay } from 'three-mesh-bvh/src/webgpu/tsl/fns.js'
export {
  bvhNodeBoundsStruct,
  bvhNodeStruct,
  rayStruct,
} from 'three-mesh-bvh/src/webgpu/tsl/structs.js'
