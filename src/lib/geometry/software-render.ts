import { deflateSync } from "node:zlib";
import * as THREE from "three";
import type { Geometry } from "@/lib/vision/schemas";
import {
  createReferenceCamera,
  defaultOrientation,
  interiorStation,
  referenceViews,
  sizeReferenceCamera,
  type ReferenceView,
} from "./camera-views";
import { lightingPresetSpec, sunDirection } from "./lighting";
import { buildReferenceScene } from "./reference-scene";

export type RenderedModelView = {
  view: ReferenceView;
  label: string;
  width: number;
  height: number;
  pngBase64: string;
};

type TriangleDraw = {
  v0: THREE.Vector3;
  v1: THREE.Vector3;
  v2: THREE.Vector3;
  r: number;
  g: number;
  b: number;
  a: number;
};

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

/** Encode an RGBA buffer into a valid PNG synchronously using Node's zlib. */
export function encodeRgbaPng(rgba: Uint8Array, width: number, height: number): Buffer {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const compressed = deflateSync(raw, { level: 3 });
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

function extractMaterialAppearance(material: THREE.Material | THREE.Material[]) {
  const mat = Array.isArray(material) ? material[0] : material;
  const color = (mat as THREE.Material & { color?: THREE.Color })?.color ?? new THREE.Color("#d8d2c6");
  const isGlass = mat?.userData?.surface === "glass" || (mat as THREE.MeshPhysicalMaterial)?.transmission > 0.2 || mat?.transparent;
  const alpha = isGlass ? 0.36 : (mat?.opacity ?? 1);
  return { r: color.r, g: color.g, b: color.b, a: alpha };
}

function collectMeshTriangles(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  appearance: { r: number; g: number; b: number; a: number },
  target: TriangleDraw[],
  budgetRemaining: number,
) {
  const pos = geometry.getAttribute("position");
  if (!pos || pos.count < 3) return;
  const index = geometry.getIndex();
  const triCount = Math.floor((index ? index.count : pos.count) / 3);
  const step = triCount > budgetRemaining ? Math.ceil(triCount / Math.max(1, budgetRemaining)) : 1;
  for (let t = 0; t < triCount; t += step) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const v0 = new THREE.Vector3().fromBufferAttribute(pos, i0).applyMatrix4(matrix);
    const v1 = new THREE.Vector3().fromBufferAttribute(pos, i1).applyMatrix4(matrix);
    const v2 = new THREE.Vector3().fromBufferAttribute(pos, i2).applyMatrix4(matrix);
    target.push({ v0, v1, v2, ...appearance });
  }
}

function edgeFn(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  return (cx - ax) * (by - ay) - (cy - ay) * (bx - ax);
}

/**
 * Deterministic pure-CPU z-buffer renderer for server-side visual inspection of canonical Geometry.
 * Produces real projected shaded PNGs from any ReferenceView without WebGL or browser dependencies.
 */
export function renderModelViews(
  geometry: Geometry,
  views?: ReferenceView[],
  options: { width?: number; height?: number } = {},
): RenderedModelView[] {
  const preferred = geometry.sceneSettings?.preferredView;
  const preferredView = preferred && preferred in referenceViews ? (preferred as ReferenceView) : undefined;
  const effectiveViews: ReferenceView[] = views?.length
    ? views
    : preferredView
      ? [...new Set<ReferenceView>([preferredView, "perspective", "front", "top"])]
      : ["perspective", "front", "top"];
  const width = Math.max(160, Math.min(options.width ?? 420, 800));
  const height = Math.max(120, Math.min(options.height ?? 280, 600));
  const lightSpec = lightingPresetSpec(geometry.sceneSettings);
  const built = buildReferenceScene(geometry, { textures: false, relief: false, detail: 3 });
  const object = built.object;
  object.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 3, 4));
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 4);
  const center = bounds.getCenter(new THREE.Vector3());

  // Add subtle ground pad so elevations and perspectives read grounded.
  const groundGeom = new THREE.PlaneGeometry(span * 3.2, span * 3.2).rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({ color: lightSpec.groundColor });
  const groundMesh = new THREE.Mesh(groundGeom, groundMat);
  groundMesh.position.set(center.x, bounds.min.y - 0.02, center.z);
  groundMesh.updateMatrixWorld(true);

  const solidTris: TriangleDraw[] = [];
  const glassTris: TriangleDraw[] = [];
  const maxTris = 60_000;
  const instanceMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();

  const ingest = (mesh: THREE.Mesh) => {
    const remaining = maxTris - (solidTris.length + glassTris.length);
    if (remaining <= 0) return;
    const appearance = extractMaterialAppearance(mesh.material);
    const bucket = appearance.a < 0.99 ? glassTris : solidTris;
    if (mesh instanceof THREE.InstancedMesh) {
      const step = mesh.count > 250 ? Math.ceil(mesh.count / 250) : 1;
      for (let i = 0; i < mesh.count; i += step) {
        mesh.getMatrixAt(i, instanceMat);
        worldMat.multiplyMatrices(mesh.matrixWorld, instanceMat);
        collectMeshTriangles(mesh.geometry, worldMat, appearance, bucket, Math.max(24, Math.floor(remaining / 4)));
      }
      return;
    }
    collectMeshTriangles(mesh.geometry, mesh.matrixWorld, appearance, bucket, remaining);
  };

  object.traverse((node) => {
    if (node instanceof THREE.Mesh && node.visible) ingest(node);
  });
  ingest(groundMesh);

  const sunDir = sunDirection(lightSpec.azimuthDeg, lightSpec.elevationDeg);
  const fillDir = sunDirection((lightSpec.azimuthDeg + 180) % 360, Math.max(20, lightSpec.elevationDeg * 0.65));
  const sunTint = new THREE.Color(lightSpec.sunColor);
  const skyTopColor = new THREE.Color(lightSpec.skyTop);
  const skyHorizonColor = new THREE.Color(lightSpec.skyHorizon);
  const sunScale = Math.min(1.15, lightSpec.sunIntensity / 2.9);
  const hemiBase = lightSpec.preset === "twilight" ? 0.3 : lightSpec.preset === "overcast" ? 0.62 : 0.48;
  const station = interiorStation(geometry);
  const results: RenderedModelView[] = [];

  try {
    for (const viewId of effectiveViews.slice(0, 4)) {
      const orientation = defaultOrientation(viewId, { axis: "x", position: 50, flipped: false });
      const { camera, halfFrame, extent } = createReferenceCamera(
        bounds,
        viewId,
        orientation,
        null,
        viewId === "interior" ? station : null,
      );
      sizeReferenceCamera(camera, width / height, halfFrame, extent);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();

      const rgba = new Uint8Array(width * height * 4);
      const zbuf = new Float32Array(width * height);
      zbuf.fill(Infinity);

      // Soft preset sky gradient background
      for (let y = 0; y < height; y++) {
        const t = y / Math.max(1, height - 1);
        const r = Math.round((skyTopColor.r + (skyHorizonColor.r - skyTopColor.r) * t) * 255);
        const g = Math.round((skyTopColor.g + (skyHorizonColor.g - skyTopColor.g) * t) * 255);
        const b = Math.round((skyTopColor.b + (skyHorizonColor.b - skyTopColor.b) * t) * 255);
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
          rgba[idx + 3] = 255;
        }
      }

      const p0 = new THREE.Vector4();
      const p1 = new THREE.Vector4();
      const p2 = new THREE.Vector4();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const normal = new THREE.Vector3();
      const viewProj = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const isOrtho = camera instanceof THREE.OrthographicCamera;

      const clipNear = (verts: THREE.Vector4[]): THREE.Vector4[] => {
        if (isOrtho) return verts;
        const out: THREE.Vector4[] = [];
        for (let i = 0; i < verts.length; i++) {
          const a = verts[i];
          const b = verts[(i + 1) % verts.length];
          const da = a.z + a.w;
          const db = b.z + b.w;
          if (da >= 0) out.push(a);
          if ((da >= 0) !== (db >= 0)) {
            const t = da / (da - db);
            out.push(new THREE.Vector4(
              a.x + (b.x - a.x) * t,
              a.y + (b.y - a.y) * t,
              a.z + (b.z - a.z) * t,
              a.w + (b.w - a.w) * t,
            ));
          }
        }
        return out;
      };

      const drawClippedTri = (a: THREE.Vector4, b: THREE.Vector4, c: THREE.Vector4, sr: number, sg: number, sb: number, alpha: number, blend: boolean) => {
        if (a.w <= 1e-5 || b.w <= 1e-5 || c.w <= 1e-5) return;
        const x0 = (a.x / a.w * 0.5 + 0.5) * width;
        const y0 = (-a.y / a.w * 0.5 + 0.5) * height;
        const z0 = a.z / a.w;
        const x1 = (b.x / b.w * 0.5 + 0.5) * width;
        const y1 = (-b.y / b.w * 0.5 + 0.5) * height;
        const z1 = b.z / b.w;
        const x2 = (c.x / c.w * 0.5 + 0.5) * width;
        const y2 = (-c.y / c.w * 0.5 + 0.5) * height;
        const z2 = c.z / c.w;
        if (Math.min(z0, z1, z2) > 1 || Math.max(z0, z1, z2) < -1) return;

        const area = edgeFn(x0, y0, x1, y1, x2, y2);
        if (Math.abs(area) < 1e-4) return;

        const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
        const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
        const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
        const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
        if (minX > maxX || minY > maxY) return;

        for (let py = minY; py <= maxY; py++) {
          const cy = py + 0.5;
          for (let px = minX; px <= maxX; px++) {
            const cx = px + 0.5;
            const w0 = edgeFn(x1, y1, x2, y2, cx, cy) / area;
            const w1 = edgeFn(x2, y2, x0, y0, cx, cy) / area;
            const w2 = edgeFn(x0, y0, x1, y1, cx, cy) / area;
            if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
            const z = w0 * z0 + w1 * z1 + w2 * z2;
            const idx = py * width + px;
            if (z < -1 || z > 1 || z >= zbuf[idx]) continue;
            const pIdx = idx * 4;
            if (blend) {
              rgba[pIdx] = Math.round(sr * alpha + rgba[pIdx] * (1 - alpha));
              rgba[pIdx + 1] = Math.round(sg * alpha + rgba[pIdx + 1] * (1 - alpha));
              rgba[pIdx + 2] = Math.round(sb * alpha + rgba[pIdx + 2] * (1 - alpha));
            } else {
              zbuf[idx] = z;
              rgba[pIdx] = sr;
              rgba[pIdx + 1] = sg;
              rgba[pIdx + 2] = sb;
            }
          }
        }
      };

      const rasterize = (tri: TriangleDraw, blend: boolean) => {
        p0.set(tri.v0.x, tri.v0.y, tri.v0.z, 1).applyMatrix4(viewProj);
        p1.set(tri.v1.x, tri.v1.y, tri.v1.z, 1).applyMatrix4(viewProj);
        p2.set(tri.v2.x, tri.v2.y, tri.v2.z, 1).applyMatrix4(viewProj);
        const clipped = clipNear([p0, p1, p2]);
        if (clipped.length < 3) return;

        e1.subVectors(tri.v1, tri.v0);
        e2.subVectors(tri.v2, tri.v0);
        normal.crossVectors(e1, e2).normalize();
        const sun = Math.max(0, normal.dot(sunDir)) * sunScale;
        const backSun = Math.max(0, -normal.dot(sunDir)) * 0.25;
        const fill = Math.max(0, Math.abs(normal.dot(fillDir))) * 0.28;
        const hemi = hemiBase + 0.2 * Math.max(-1, Math.min(1, normal.y));
        const light = Math.min(1.3, (hemi + sun * 0.58 + backSun + fill) * lightSpec.exposure);

        const sr = Math.min(255, Math.round(Math.pow(Math.min(1, tri.r * light * (0.75 + 0.25 * sunTint.r)), 1 / 2.2) * 255));
        const sg = Math.min(255, Math.round(Math.pow(Math.min(1, tri.g * light * (0.75 + 0.25 * sunTint.g)), 1 / 2.2) * 255));
        const sb = Math.min(255, Math.round(Math.pow(Math.min(1, tri.b * light * (0.75 + 0.25 * sunTint.b)), 1 / 2.2) * 255));

        for (let i = 1; i + 1 < clipped.length; i++) {
          drawClippedTri(clipped[0], clipped[i], clipped[i + 1], sr, sg, sb, tri.a, blend);
        }
      };

      for (const tri of solidTris) rasterize(tri, false);
      for (const tri of glassTris) rasterize(tri, true);

      const png = encodeRgbaPng(rgba, width, height);
      results.push({
        view: viewId,
        label: referenceViews[viewId].label,
        width,
        height,
        pngBase64: png.toString("base64"),
      });
    }
  } finally {
    const geometries = new Set<THREE.BufferGeometry>();
    object.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        if (node instanceof THREE.InstancedMesh) node.dispose();
        geometries.add(node.geometry);
      }
    });
    for (const geom of geometries) geom.dispose();
    for (const mat of built.materials) mat.dispose();
    for (const tex of built.textures) tex.dispose();
    groundGeom.dispose();
    groundMat.dispose();
  }

  return results;
}
