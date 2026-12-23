import { promisify } from "node:util";
import { deflate, deflateSync } from "node:zlib";
import * as THREE from "three";
const deflateAsync = promisify(deflate);
import type { Geometry } from "@/lib/vision/schemas";
import {
  createReferenceCamera,
  createSectionPlane,
  interiorStation,
  isReferenceView,
  referenceViews,
  sceneViewOptions,
  sizeReferenceCamera,
  type ReferenceView,
  type SectionPlane,
} from "./camera-views";
import { lightingPresetSpec, sunDirection } from "./lighting";
import { buildReferenceScene, type SceneDetail } from "./reference-scene";

export type RenderedModelView = {
  view: ReferenceView;
  label: string;
  width: number;
  height: number;
  pngBase64: string;
  sampled?: boolean;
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

/** Encode an RGBA buffer into a valid PNG synchronously or asynchronously using Node's zlib. */
function encodeRgbaRaw(rgba: Uint8Array, width: number, height: number): { raw: Uint8Array; ihdr: Uint8Array; signature: Uint8Array } {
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
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return { raw, ihdr, signature };
}

function buildPngBuffer(signature: Uint8Array, ihdr: Uint8Array, compressed: Uint8Array): Buffer {
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

export function encodeRgbaPng(rgba: Uint8Array, width: number, height: number): Buffer {
  const { raw, ihdr, signature } = encodeRgbaRaw(rgba, width, height);
  const compressed = deflateSync(raw, { level: 3 });
  return buildPngBuffer(signature, ihdr, compressed);
}

export async function encodeRgbaPngAsync(rgba: Uint8Array, width: number, height: number): Promise<Buffer> {
  const { raw, ihdr, signature } = encodeRgbaRaw(rgba, width, height);
  const compressed = (await deflateAsync(raw, { level: 3 })) as Uint8Array;
  return buildPngBuffer(signature, ihdr, compressed);
}

function extractMaterialAppearance(material: THREE.Material | THREE.Material[]) {
  const mat = Array.isArray(material) ? material[0] : material;
  const color = (mat as THREE.Material & { color?: THREE.Color })?.color ?? new THREE.Color("#d8d2c6");
  const isGlass = mat?.userData?.surface === "glass" || (mat as THREE.MeshPhysicalMaterial)?.transmission > 0.2 || mat?.transparent;
  const hasNamedOpacity = mat?.userData?.surface === "frosted-glass" || mat?.userData?.surface === "water";
  const alpha = isGlass && !hasNamedOpacity ? 0.36 : (mat?.opacity ?? 1);
  return { r: color.r, g: color.g, b: color.b, a: alpha };
}

function collectMeshTriangles(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  appearance: { r: number; g: number; b: number; a: number },
  target: TriangleDraw[],
  budgetRemaining: number,
): { total: number; sampled: boolean } {
  const pos = geometry.getAttribute("position");
  if (!pos || pos.count < 3) return { total: 0, sampled: false };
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
  return { total: triCount, sampled: step > 1 };
}

function edgeFn(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
  // Keep this orientation consistent with the per-pixel barycentric increments below.
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

type RenderOptions = {
  width?: number;
  height?: number;
  focusElementIds?: string[];
  section?: SectionPlane;
  signal?: AbortSignal;
};

type PreparedRender = {
  effectiveViews: ReferenceView[];
  width: number;
  height: number;
  lightSpec: ReturnType<typeof lightingPresetSpec>;
  bounds: THREE.Box3;
  frameBounds: THREE.Box3;
  sceneSettings?: Geometry["sceneSettings"];
  solidTris: TriangleDraw[];
  glassTris: TriangleDraw[];
  sunDir: THREE.Vector3;
  fillDir: THREE.Vector3;
  sunTint: THREE.Color;
  skyTopColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  sunScale: number;
  hemiBase: number;
  station: ReturnType<typeof interiorStation>;
  sectionPlane: THREE.Plane | null;
  sampled: boolean;
  dispose: () => void;
};

const MAX_PREVIEW_TRIANGLES = 60_000;
const MAX_PREVIEW_INSTANCES = 250;

function disposePreviewScene(scene: ReturnType<typeof buildReferenceScene>) {
  const geometries = new Set<THREE.BufferGeometry>();
  scene.object.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      if (node instanceof THREE.InstancedMesh) node.dispose();
      geometries.add(node.geometry);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of scene.materials) material.dispose();
  for (const texture of scene.textures) texture.dispose();
}

function previewScene(geometry: Geometry, initialDetail: SceneDetail) {
  let detail = initialDetail;
  let scene = buildReferenceScene(geometry, { textures: false, relief: false, detail });
  while (detail > 1) {
    let triangles = 2;
    scene.object.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !node.visible) return;
      const { index, attributes } = node.geometry;
      const count = node instanceof THREE.InstancedMesh ? Math.min(node.count, MAX_PREVIEW_INSTANCES) : 1;
      triangles += Math.floor((index?.count ?? attributes.position?.count ?? 0) / 3) * count;
    });
    if (triangles <= MAX_PREVIEW_TRIANGLES) break;
    disposePreviewScene(scene);
    detail = detail === 3 ? 2 : 1;
    scene = buildReferenceScene(geometry, { textures: false, relief: false, detail });
  }
  return { scene, detailReduced: detail !== initialDetail };
}

function prepareRenderContext(
  geometry: Geometry,
  views: ReferenceView[] | undefined,
  options: RenderOptions,
): PreparedRender {
  options.signal?.throwIfAborted();
  const preferred = geometry.sceneSettings?.preferredView;
  const preferredView = isReferenceView(preferred) ? preferred : undefined;
  const effectiveViews: ReferenceView[] = views?.length
    ? views
    : preferredView
      ? [...new Set<ReferenceView>([preferredView, "perspective", "front", "top"])]
      : ["perspective", "front", "top"];
  const width = Math.max(160, Math.min(options.width ?? 420, 800));
  const height = Math.max(120, Math.min(options.height ?? 280, 600));
  const lightSpec = lightingPresetSpec(geometry.sceneSettings);
  const { scene: built, detailReduced } = previewScene(geometry, width > 480 ? 3 : 2);
  const object = built.object;
  object.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 3, 4));
  let frameBounds = bounds;
  if (options.focusElementIds?.length) {
    const focusSet = new Set(options.focusElementIds);
    const matching = new THREE.Box3();
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const id = String(node.userData?.id ?? node.name ?? "");
      if (focusSet.has(id) || focusSet.has(String(node.userData?.assemblyId ?? ""))) {
        matching.expandByObject(node);
      }
    });
    if (!matching.isEmpty()) {
      const mSize = matching.getSize(new THREE.Vector3());
      const pad = Math.max(0.8, Math.max(mSize.x, mSize.y, mSize.z) * 0.25);
      frameBounds = matching.clone().expandByScalar(pad);
    }
  }
  const size = bounds.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 4);
  const center = bounds.getCenter(new THREE.Vector3());

  // Add subtle ground pad so elevations and perspectives read grounded with crisp horizon contrast.
  const groundGeom = new THREE.PlaneGeometry(span * 3.2, span * 3.2).rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(lightSpec.groundColor).multiplyScalar(0.8) });
  const groundMesh = new THREE.Mesh(groundGeom, groundMat);
  groundMesh.position.set(center.x, bounds.min.y - 0.02, center.z);
  groundMesh.updateMatrixWorld(true);

  const solidTris: TriangleDraw[] = [];
  const glassTris: TriangleDraw[] = [];
  let sampled = detailReduced;
  const instanceMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();
  const budgetRemaining = () => MAX_PREVIEW_TRIANGLES - solidTris.length - glassTris.length;

  const ingest = (mesh: THREE.Mesh) => {
    const remaining = budgetRemaining();
    if (remaining <= 0) {
      sampled = true;
      return;
    }
    const appearance = extractMaterialAppearance(mesh.material);
    const bucket = appearance.a < 0.99 ? glassTris : solidTris;
    if (mesh instanceof THREE.InstancedMesh) {
      const step = Math.max(1, Math.ceil(mesh.count / MAX_PREVIEW_INSTANCES));
      if (step > 1) sampled = true;
      const instanceBudget = Math.max(1, Math.floor(remaining / Math.ceil(mesh.count / step)));
      for (let i = 0; i < mesh.count; i += step) {
        const available = budgetRemaining();
        if (available <= 0) { sampled = true; break; }
        mesh.getMatrixAt(i, instanceMat);
        worldMat.multiplyMatrices(mesh.matrixWorld, instanceMat);
        const info = collectMeshTriangles(mesh.geometry, worldMat, appearance, bucket, Math.min(available, instanceBudget));
        if (info.sampled) sampled = true;
      }
      return;
    }
    const info = collectMeshTriangles(mesh.geometry, mesh.matrixWorld, appearance, bucket, remaining);
    if (info.sampled) sampled = true;
  };

  // Reserve ground pad first (2 triangles) so capped scenes keep ground reference framing.
  ingest(groundMesh);
  // Subtle contact-shadow apron beneath the building footprint so headless captures read grounded.
  const footW = Math.max(1, size.x * 1.06);
  const footD = Math.max(1, size.z * 1.06);
  const contactGeom = new THREE.PlaneGeometry(footW, footD).rotateX(-Math.PI / 2);
  const contactColor = new THREE.Color(lightSpec.groundColor).multiplyScalar(0.58);
  const contactMat = new THREE.MeshStandardMaterial({ color: contactColor });
  const contactMesh = new THREE.Mesh(contactGeom, contactMat);
  contactMesh.position.set(center.x, bounds.min.y - 0.008, center.z);
  contactMesh.updateMatrixWorld(true);
  ingest(contactMesh);
  object.traverse((node) => {
    if (node instanceof THREE.Mesh && node.visible) ingest(node);
  });

  const sunDir = sunDirection(lightSpec.azimuthDeg, lightSpec.elevationDeg);
  const fillDir = sunDirection((lightSpec.azimuthDeg + 180) % 360, Math.max(20, lightSpec.elevationDeg * 0.65));
  const sunTint = new THREE.Color(lightSpec.sunColor);
  const skyTopColor = new THREE.Color(lightSpec.skyTop);
  const skyHorizonColor = new THREE.Color(lightSpec.skyHorizon);
  const sunScale = Math.min(1.15, lightSpec.sunIntensity / 2.9);
  const hemiBase = lightSpec.preset === "twilight" ? 0.3 : lightSpec.preset === "overcast" ? 0.62 : 0.48;
  const station = interiorStation(geometry);

  const sectionPlane = options.section
    ? createSectionPlane(bounds, options.section)
    : effectiveViews.some((v) => v === "section" || v === "sectional-perspective")
      ? createSectionPlane(bounds, { axis: "z", position: 50, flipped: false })
      : null;

  const dispose = () => {
    disposePreviewScene(built);
    groundGeom.dispose();
    groundMat.dispose();
    contactGeom.dispose();
    contactMat.dispose();
  };

  return {
    effectiveViews, width, height, lightSpec, bounds, frameBounds, solidTris, glassTris,
    sunDir, fillDir, sunTint, skyTopColor, skyHorizonColor, sunScale, hemiBase, station, sectionPlane, sampled, dispose,
    sceneSettings: geometry.sceneSettings,
  };
}

function renderSingleViewRgba(ctx: PreparedRender, viewId: ReferenceView, options: RenderOptions): Uint8Array {
  const { width, height, lightSpec, frameBounds, solidTris, glassTris, sunDir, fillDir, sunTint, skyTopColor, skyHorizonColor, sunScale, hemiBase, station, sectionPlane } = ctx;
  const activeSection = options.section ?? { axis: "z", position: 50, flipped: false };
  const { orientation, eyeHeight, fov } = sceneViewOptions(ctx.sceneSettings, viewId, activeSection);
  const { camera, halfFrame, extent } = createReferenceCamera(
    frameBounds,
    viewId,
    orientation,
    eyeHeight,
    viewId === "interior" ? station : null,
    fov,
  );
  sizeReferenceCamera(camera, width / height, halfFrame, extent);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const rgba = new Uint8Array(width * height * 4);
  const zbuf = new Float32Array(width * height);
  zbuf.fill(Infinity);

  // Soft preset sky gradient background (linear-to-sRGB encoded so twilight/golden-hour match WebGL presets)
  const skyByte = (linear: number) => Math.min(255, Math.max(0, Math.round(Math.pow(Math.min(1, Math.max(0, linear)), 1 / 2.2) * 255)));
  for (let y = 0; y < height; y++) {
    const t = y / Math.max(1, height - 1);
    const r = skyByte(skyTopColor.r + (skyHorizonColor.r - skyTopColor.r) * t);
    const g = skyByte(skyTopColor.g + (skyHorizonColor.g - skyTopColor.g) * t);
    const b = skyByte(skyTopColor.b + (skyHorizonColor.b - skyTopColor.b) * t);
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

    const invArea = 1 / area;
    const dw0dx = (y1 - y2) * invArea, dw0dy = (x2 - x1) * invArea;
    const dw1dx = (y2 - y0) * invArea, dw1dy = (x0 - x2) * invArea;
    const dw2dx = (y0 - y1) * invArea, dw2dy = (x1 - x0) * invArea;
    const startX = minX + 0.5, startY = minY + 0.5;
    let rowW0 = edgeFn(x1, y1, x2, y2, startX, startY) * invArea;
    let rowW1 = edgeFn(x2, y2, x0, y0, startX, startY) * invArea;
    let rowW2 = edgeFn(x0, y0, x1, y1, startX, startY) * invArea;

    for (let py = minY; py <= maxY; py++) {
      let w0 = rowW0, w1 = rowW1, w2 = rowW2;
      let idx = py * width + minX;
      for (let px = minX; px <= maxX; px++) {
        if (w0 >= -1e-4 && w1 >= -1e-4 && w2 >= -1e-4) {
          const z = w0 * z0 + w1 * z1 + w2 * z2;
          if (z >= -1 && z <= 1 && z < zbuf[idx]) {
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
        w0 += dw0dx;
        w1 += dw1dx;
        w2 += dw2dx;
        idx++;
      }
      rowW0 += dw0dy;
      rowW1 += dw1dy;
      rowW2 += dw2dy;
    }
  };

  const clipWorldSection = (verts: THREE.Vector3[]): THREE.Vector3[] => {
    if (!sectionPlane || (viewId !== "section" && viewId !== "sectional-perspective" && !options.section)) return verts;
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i], b = verts[(i + 1) % verts.length];
      const da = sectionPlane.distanceToPoint(a), db = sectionPlane.distanceToPoint(b);
      // Three clips negative signed distances. Keep the far half facing the same camera as the viewer.
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push(new THREE.Vector3().lerpVectors(a, b, t));
      }
    }
    return out;
  };

  const rasterize = (tri: TriangleDraw, blend: boolean) => {
    const wVerts = clipWorldSection([tri.v0, tri.v1, tri.v2]);
    if (wVerts.length < 3) return;
    e1.subVectors(tri.v1, tri.v0);
    e2.subVectors(tri.v2, tri.v0);
    normal.crossVectors(e1, e2).normalize();
    const sun = Math.max(0, normal.dot(sunDir)) * sunScale;
    const backSun = Math.max(0, -normal.dot(sunDir)) * 0.26;
    const fill = Math.max(0, Math.abs(normal.dot(fillDir))) * 0.3;
    const hemi = hemiBase + 0.22 * Math.max(-1, Math.min(1, normal.y));
    const light = Math.min(1.32, (hemi + sun * 0.64 + backSun + fill) * lightSpec.exposure);

    const sr = Math.min(255, Math.round(Math.pow(Math.min(1, tri.r * light * (0.75 + 0.25 * sunTint.r)), 1 / 2.2) * 255));
    const sg = Math.min(255, Math.round(Math.pow(Math.min(1, tri.g * light * (0.75 + 0.25 * sunTint.g)), 1 / 2.2) * 255));
    const sb = Math.min(255, Math.round(Math.pow(Math.min(1, tri.b * light * (0.75 + 0.25 * sunTint.b)), 1 / 2.2) * 255));

    for (let w = 1; w + 1 < wVerts.length; w++) {
      p0.set(wVerts[0].x, wVerts[0].y, wVerts[0].z, 1).applyMatrix4(viewProj);
      p1.set(wVerts[w].x, wVerts[w].y, wVerts[w].z, 1).applyMatrix4(viewProj);
      p2.set(wVerts[w + 1].x, wVerts[w + 1].y, wVerts[w + 1].z, 1).applyMatrix4(viewProj);
      const clipped = clipNear([p0, p1, p2]);
      if (clipped.length < 3) continue;
      for (let i = 1; i + 1 < clipped.length; i++) {
        drawClippedTri(clipped[0], clipped[i], clipped[i + 1], sr, sg, sb, tri.a, blend);
      }
    }
  };

  for (let i = 0; i < solidTris.length; i++) {
    if (options.signal && (i & 2047) === 0) options.signal.throwIfAborted();
    rasterize(solidTris[i], false);
  }
  if (glassTris.length > 1) {
    const camPos = camera.position;
    const distSq = (t: TriangleDraw) => {
      const cx = (t.v0.x + t.v1.x + t.v2.x) / 3 - camPos.x;
      const cy = (t.v0.y + t.v1.y + t.v2.y) / 3 - camPos.y;
      const cz = (t.v0.z + t.v1.z + t.v2.z) / 3 - camPos.z;
      return cx * cx + cy * cy + cz * cz;
    };
    const sortedGlass = glassTris.slice().sort((a, b) => distSq(b) - distSq(a));
    for (let i = 0; i < sortedGlass.length; i++) {
      if (options.signal && (i & 2047) === 0) options.signal.throwIfAborted();
      rasterize(sortedGlass[i], true);
    }
  } else {
    for (const tri of glassTris) rasterize(tri, true);
  }

  return rgba;
}

/**
 * Deterministic pure-CPU z-buffer renderer for server-side visual inspection of canonical Geometry.
 * Produces real projected shaded PNGs from any ReferenceView without WebGL or browser dependencies.
 */
export function renderModelViews(
  geometry: Geometry,
  views?: ReferenceView[],
  options: RenderOptions = {},
): RenderedModelView[] {
  const ctx = prepareRenderContext(geometry, views, options);
  const results: RenderedModelView[] = [];
  try {
    for (const viewId of ctx.effectiveViews.slice(0, 4)) {
      const rgba = renderSingleViewRgba(ctx, viewId, options);
      const png = encodeRgbaPng(rgba, ctx.width, ctx.height);
      results.push({
        view: viewId,
        label: referenceViews[viewId].label,
        width: ctx.width,
        height: ctx.height,
        pngBase64: png.toString("base64"),
        ...(ctx.sampled ? { sampled: true } : {}),
      });
    }
  } finally {
    ctx.dispose();
  }
  return results;
}

/**
 * Cooperative async wrapper for API routes: yields between view passes, checks AbortSignal,
 * and compresses PNGs asynchronously to prevent blocking concurrent HTTP/keep-alive requests.
 */
export async function renderModelViewsAsync(
  geometry: Geometry,
  views?: ReferenceView[],
  options: RenderOptions = {},
): Promise<RenderedModelView[]> {
  const ctx = prepareRenderContext(geometry, views, options);
  const results: RenderedModelView[] = [];
  try {
    for (const viewId of ctx.effectiveViews.slice(0, 4)) {
      options.signal?.throwIfAborted();
      await new Promise<void>((r) => setImmediate(r));
      options.signal?.throwIfAborted();
      const rgba = renderSingleViewRgba(ctx, viewId, options);
      const png = await encodeRgbaPngAsync(rgba, ctx.width, ctx.height);
      results.push({
        view: viewId,
        label: referenceViews[viewId].label,
        width: ctx.width,
        height: ctx.height,
        pngBase64: png.toString("base64"),
        ...(ctx.sampled ? { sampled: true } : {}),
      });
    }
  } finally {
    ctx.dispose();
  }
  return results;
}
