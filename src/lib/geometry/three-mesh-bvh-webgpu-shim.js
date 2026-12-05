// The 0.9.18 package barrel re-exports two WGSL modules that both export
// `closestPointToTriangle`, which webpack rejects as an ambiguous star export.
// Keep the path tracer's actual WebGPU dependencies explicit and version-pinned.
export { BVHComputeData } from "three-mesh-bvh/src/webgpu/BVHComputeData.js";
export { intersectRayTriangle, ndcToCameraRay } from "three-mesh-bvh/src/webgpu/tsl/fns.js";
export { bvhNodeBoundsStruct, bvhNodeStruct, rayStruct } from "three-mesh-bvh/src/webgpu/tsl/structs.js";
export { proxy, proxyFn, contextProxy, contextProxyFn } from "three-mesh-bvh/src/webgpu/nodes/NodeProxy.js";
export { wgslTagFn, wgslTagCode } from "three-mesh-bvh/src/webgpu/nodes/WGSLTagFnNode.js";
export { intersectsTriangle } from "three-mesh-bvh/src/webgpu/bvh_ray_functions.wgsl.js";
