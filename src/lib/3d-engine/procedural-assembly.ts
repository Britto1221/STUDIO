import * as THREE from "three";

export type PbrMaterialKind =
  | "metallic-paint"
  | "glass"
  | "rubber"
  | "alloy-metal"
  | "chrome"
  | "headlight-emissive"
  | "taillight-emissive"
  | "matte-dark"
  | "studio-ground"
  | "concrete"
  | "plaster"
  | "wood"
  | "metal"
  | "fabric"
  | "stone"
  | "vegetation";

export function createPbrMaterial(kind: PbrMaterialKind, colorHex?: string): THREE.MeshPhysicalMaterial {
  switch (kind) {
    case "metallic-paint":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#1e4d8c",
        metalness: 0.86,
        roughness: 0.2,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      });
    case "glass":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#6b8ba4",
        metalness: 0.12,
        roughness: 0.06,
        transmission: 0.55,
        transparent: true,
        opacity: 0.76,
      });
    case "rubber":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#1e2024",
        metalness: 0.04,
        roughness: 0.88,
      });
    case "alloy-metal":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#d5dce4",
        metalness: 0.92,
        roughness: 0.18,
      });
    case "chrome":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#eef2f6",
        metalness: 0.98,
        roughness: 0.08,
      });
    case "headlight-emissive":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#f8fafc",
        emissive: new THREE.Color("#e0f2fe"),
        emissiveIntensity: 0.95,
        roughness: 0.08,
      });
    case "taillight-emissive":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#dc2626",
        emissive: new THREE.Color("#ef4444"),
        emissiveIntensity: 0.9,
        roughness: 0.12,
      });
    case "matte-dark":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#262a32",
        metalness: 0.25,
        roughness: 0.72,
      });
    case "studio-ground":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#d8dee6",
        metalness: 0.0,
        roughness: 0.92,
      });
    case "concrete":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#c5c3bc",
        metalness: 0.02,
        roughness: 0.9,
      });
    case "plaster":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#edeae1",
        metalness: 0.0,
        roughness: 0.84,
      });
    case "wood":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#9b7248",
        metalness: 0.03,
        roughness: 0.64,
      });
    case "metal":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#4b5563",
        metalness: 0.88,
        roughness: 0.26,
      });
    case "fabric":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#334155",
        metalness: 0.0,
        roughness: 0.94,
        sheen: 0.55,
      });
    case "stone":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#8f8b82",
        metalness: 0.02,
        roughness: 0.86,
      });
    case "vegetation":
      return new THREE.MeshPhysicalMaterial({
        color: colorHex ?? "#6c8c69",
        metalness: 0.0,
        roughness: 0.88,
      });
  }
}

export function createRoundedBoxMesh(
  name: string,
  width: number,
  height: number,
  depth: number,
  material: THREE.Material,
  bevel = 0.02,
): THREE.Mesh {
  const b = Math.min(bevel, width * 0.2, height * 0.2, depth * 0.2);
  const hw = Math.max(0.01, width / 2 - b);
  const hh = Math.max(0.01, height / 2 - b);
  const d = Math.max(0.01, depth - 2 * b);
  return createBeveledProfileMesh(
    name,
    [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ],
    d,
    material,
    b,
  );
}

export function createBeveledProfileMesh(
  name: string,
  points: Array<[number, number]>,
  depth: number,
  material: THREE.Material,
  bevelSize = 0.035,
): THREE.Mesh {
  const shape = new THREE.Shape();
  points.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
  });
  geom.translate(0, 0, -depth / 2);

  const mesh = new THREE.Mesh(geom, material);
  mesh.name = name;
  return mesh;
}

/**
 * Adds a Three.js automotive studio lighting rig (key, fill, rim, hemisphere)
 * and a studio ground plane to a scene or root group.
 */
export function attachAutomotiveStudioRig(scene: THREE.Scene): void {
  const hemi = new THREE.HemisphereLight("#f8fafc", "#94a3b8", 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight("#fffaf0", 1.8);
  keyLight.position.set(6, 9, 7);
  keyLight.castShadow = true;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight("#dbeafe", 0.85);
  fillLight.position.set(-7, 4, 5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight("#f1f5f9", 1.1);
  rimLight.position.set(-3, 5, -8);
  scene.add(rimLight);
}

export interface CameraViewSpec {
  position: [number, number, number];
  target: [number, number, number];
  fovDeg?: number;
  orthographic?: boolean;
  orthoHeight?: number;
  clipPlane?: { axis: "x" | "y" | "z"; max: number };
}

/**
 * Deterministic multi-light software triangle rasterizer for any `THREE.Object3D` hierarchy.
 * Uses key, fill, rim, hemisphere ambient, and specular highlights to produce studio-lit PNGs.
 */
export async function renderThreeGroupToPng(
  root: THREE.Object3D,
  cameraSpec: CameraViewSpec,
  options: { width?: number; height?: number; backgroundHex?: string } = {},
): Promise<Buffer> {
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  const bg = new THREE.Color(options.backgroundHex ?? "#e2e8f0");

  root.updateMatrixWorld(true);

  const aspect = width / height;
  const camera = cameraSpec.orthographic
    ? (() => {
        const halfH = (cameraSpec.orthoHeight ?? 12) / 2;
        const halfW = halfH * aspect;
        return new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 200);
      })()
    : new THREE.PerspectiveCamera(cameraSpec.fovDeg ?? 34, aspect, 0.1, 200);

  camera.position.set(...cameraSpec.position);
  if (cameraSpec.orthographic && Math.abs(cameraSpec.position[0] - cameraSpec.target[0]) < 0.01 && Math.abs(cameraSpec.position[2] - cameraSpec.target[2]) < 0.05) {
    camera.up.set(0, 0, -1);
  }
  camera.lookAt(...cameraSpec.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const viewProj = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

  const pixels = new Uint8Array(width * height * 4);
  const bgR = Math.round(bg.r * 255);
  const bgG = Math.round(bg.g * 255);
  const bgB = Math.round(bg.b * 255);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    pixels[idx] = bgR;
    pixels[idx + 1] = bgG;
    pixels[idx + 2] = bgB;
    pixels[idx + 3] = 255;
  }

  const zBuffer = new Float32Array(width * height);
  zBuffer.fill(Infinity);

  const keyDir = new THREE.Vector3(0.55, 0.8, 0.45).normalize();
  const fillDir = new THREE.Vector3(-0.65, 0.4, 0.4).normalize();
  const rimDir = new THREE.Vector3(-0.2, 0.5, -0.85).normalize();
  const viewDir = new THREE.Vector3(...cameraSpec.position).sub(new THREE.Vector3(...cameraSpec.target)).normalize();
  const halfVec = new THREE.Vector3().addVectors(keyDir, viewDir).normalize();

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  const interpNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  const opaqueMeshes: THREE.Mesh[] = [];
  const transparentMeshes: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const isTransparent = Boolean(mat && "transparent" in mat && mat.transparent && "opacity" in mat && typeof mat.opacity === "number" && mat.opacity < 0.99);
    if (isTransparent) transparentMeshes.push(obj);
    else opaqueMeshes.push(obj);
  });

  const rasterizeMesh = (obj: THREE.Mesh, isTransparentPass: boolean) => {
    const geom = obj.geometry as THREE.BufferGeometry;
    const pos = geom.getAttribute("position");
    if (!pos) return;
    const normAttr = geom.getAttribute("normal");
    normalMatrix.getNormalMatrix(obj.matrixWorld);

    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const baseColor = mat && "color" in mat && mat.color instanceof THREE.Color ? mat.color : new THREE.Color("#88929e");
    const emissive =
      mat && "emissive" in mat && mat.emissive instanceof THREE.Color ? mat.emissive : new THREE.Color("#000000");
    const metalness = mat && "metalness" in mat && typeof mat.metalness === "number" ? mat.metalness : 0.2;
    const roughness = mat && "roughness" in mat && typeof mat.roughness === "number" ? mat.roughness : 0.6;
    const opacity =
      isTransparentPass && mat && "opacity" in mat && typeof mat.opacity === "number"
        ? Math.max(0.15, Math.min(0.95, mat.opacity))
        : 1.0;

    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    let meshSlicesClip = false;
    if (cameraSpec.clipPlane) {
      const mBox = new THREE.Box3().setFromObject(obj);
      const { axis, max } = cameraSpec.clipPlane;
      if (mBox.min[axis] > max) return;
      meshSlicesClip = mBox.max[axis] > max;
    }

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(obj.matrixWorld);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(obj.matrixWorld);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(obj.matrixWorld);

      let isCutCap = false;
      if (cameraSpec.clipPlane) {
        const { axis, max } = cameraSpec.clipPlane;
        if (Math.min(vA[axis], vB[axis], vC[axis]) > max) {
          if (!meshSlicesClip) continue;
          isCutCap = true;
        }
        if (vA[axis] > max) vA[axis] = max;
        if (vB[axis] > max) vB[axis] = max;
        if (vC[axis] > max) vC[axis] = max;
      }

      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      faceNormal.crossVectors(e1, e2).normalize();

      if (normAttr) {
        nA.fromBufferAttribute(normAttr, i0).applyMatrix3(normalMatrix).normalize();
        nB.fromBufferAttribute(normAttr, i1).applyMatrix3(normalMatrix).normalize();
        nC.fromBufferAttribute(normAttr, i2).applyMatrix3(normalMatrix).normalize();
      } else {
        nA.copy(faceNormal);
        nB.copy(faceNormal);
        nC.copy(faceNormal);
      }

      const pA = vA.clone().applyMatrix4(viewProj);
      const pB = vB.clone().applyMatrix4(viewProj);
      const pC = vC.clone().applyMatrix4(viewProj);

      if (pA.z < -1 || pA.z > 1 || pB.z < -1 || pB.z > 1 || pC.z < -1 || pC.z > 1) continue;

      const x0 = (pA.x * 0.5 + 0.5) * width;
      const y0 = (1 - (pA.y * 0.5 + 0.5)) * height;
      const x1 = (pB.x * 0.5 + 0.5) * width;
      const y1 = (1 - (pB.y * 0.5 + 0.5)) * height;
      const x2 = (pC.x * 0.5 + 0.5) * width;
      const y2 = (1 - (pC.y * 0.5 + 0.5)) * height;

      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));

      const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (Math.abs(area) < 1e-4) continue;

      const specPower = Math.max(6, (1 - roughness) * 64);

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const w0 = ((x1 - px - 0.5) * (y2 - py - 0.5) - (y1 - py - 0.5) * (x2 - px - 0.5)) / area;
          const w1 = ((x2 - px - 0.5) * (y0 - py - 0.5) - (y2 - py - 0.5) * (x0 - px - 0.5)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;

          const z = w0 * pA.z + w1 * pB.z + w2 * pC.z;
          const pIdx = py * width + px;
          if (z >= zBuffer[pIdx]) continue;

          interpNormal
            .set(
              w0 * nA.x + w1 * nB.x + w2 * nC.x,
              w0 * nA.y + w1 * nB.y + w2 * nC.y,
              w0 * nA.z + w1 * nB.z + w2 * nC.z,
            )
            .normalize();

          const keyDiff = Math.max(0, interpNormal.dot(keyDir));
          const fillDiff = Math.max(0, interpNormal.dot(fillDir));
          const rimDiff = Math.max(0, interpNormal.dot(rimDir));
          const bounce = 0.14 * (0.5 + 0.5 * interpNormal.y);
          const hemi = 0.24 + bounce;
          const spec =
            Math.pow(Math.max(0, Math.abs(interpNormal.dot(halfVec))), specPower) *
            (0.28 + metalness * 0.55);
          const lightIntensity = Math.min(1.38, hemi + keyDiff * 0.72 + fillDiff * 0.30 + rimDiff * 0.24);

          const sr = isCutCap ? 47 : Math.min(255, Math.round((baseColor.r * lightIntensity + spec + emissive.r * 0.55) * 255));
          const sg = isCutCap ? 58 : Math.min(255, Math.round((baseColor.g * lightIntensity + spec + emissive.g * 0.55) * 255));
          const sb = isCutCap ? 52 : Math.min(255, Math.round((baseColor.b * lightIntensity + spec + emissive.b * 0.55) * 255));

          const cIdx = pIdx * 4;
          if (!isTransparentPass) {
            zBuffer[pIdx] = z;
            pixels[cIdx] = sr;
            pixels[cIdx + 1] = sg;
            pixels[cIdx + 2] = sb;
            pixels[cIdx + 3] = 255;
          } else {
            // Fresnel-boosted glass alpha blend over existing background/interior pixels
            const fresnel = 1 - Math.abs(interpNormal.dot(viewDir));
            const alpha = Math.min(0.88, opacity + fresnel * 0.24);
            pixels[cIdx] = Math.round(sr * alpha + pixels[cIdx] * (1 - alpha));
            pixels[cIdx + 1] = Math.round(sg * alpha + pixels[cIdx + 1] * (1 - alpha));
            pixels[cIdx + 2] = Math.round(sb * alpha + pixels[cIdx + 2] * (1 - alpha));
          }
        }
      }
    }
  };

  for (const mesh of opaqueMeshes) rasterizeMesh(mesh, false);
  for (const mesh of transparentMeshes) rasterizeMesh(mesh, true);

  const { default: sharp } = await import(/* webpackIgnore: true */ "sharp");
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}
