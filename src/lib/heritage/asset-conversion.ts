import * as THREE from "three";

export type SupportedExternalFormat = "citygml" | "cityjson" | "obj" | "ply" | "glb" | "gltf";

export const MAX_CONVERTED_VERTICES = 500_000;
export const MAX_CONVERTED_TRIANGLES = 1_000_000;

export function detectExternalFormat(filenameOrContent: string): SupportedExternalFormat | "unknown" {
  const lower = filenameOrContent.toLowerCase().trim();
  if (lower.endsWith(".city.json") || lower.includes('"cityobjects"')) {
    return "cityjson";
  }
  if (lower.endsWith(".gml") || lower.endsWith(".xml") || lower.includes("<citymodel") || lower.includes("<bldg:building")) {
    return "citygml";
  }
  if (lower.endsWith(".obj")) return "obj";
  if (lower.endsWith(".ply") || lower.startsWith("ply\n") || lower.startsWith("ply\r\n")) return "ply";
  if (lower.endsWith(".glb")) return "glb";
  if (lower.endsWith(".gltf")) return "gltf";
  return "unknown";
}

export function assertSafeFilename(filename: string): void {
  if (!filename || filename.includes("\0")) {
    throw new Error("Unsafe filename: null byte or empty filename.");
  }
  if (filename.includes("..") || /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(filename)) {
    throw new Error(`Unsafe filename (path traversal or absolute path rejected): "${filename}".`);
  }
}

export function assertSafeXml(xmlText: string): void {
  if (/<!DOCTYPE\b|<!ENTITY\b/i.test(xmlText)) {
    throw new Error("Unsafe XML rejected: DOCTYPE and ENTITY declarations are disallowed.");
  }
}

function buildPolygonMesh(coords: number[], partTag: string, colorHex: number): THREE.Mesh | null {
  if (coords.length < 9) return null;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i + 2 < coords.length; i += 3) {
    // Normalize Z-up GIS coordinates (X, Y, Z) -> Three.js Y-up (X, Z, -Y)
    pts.push(new THREE.Vector3(coords[i], coords[i + 2], -coords[i + 1]));
  }
  if (pts.length < 3) return null;

  const positions: number[] = [];
  const p0 = pts[0];
  for (let i = 1; i + 1 < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  }
  if (positions.length === 0) return null;

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, side: THREE.DoubleSide, name: partTag });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = partTag;
  mesh.userData = { part: partTag };
  return mesh;
}

/**
 * Parses CityGML 1.0/2.0/3.0 semantic building surfaces (RoofSurface, WallSurface, GroundSurface)
 * into Studio-native Three.js meshes with Y-up coordinate normalization and XXE protection.
 */
export function convertCityGmlToGroup(xmlText: string): {
  group: THREE.Group;
  semanticSurfaces: number;
  metadata: { measuredHeightM?: number; storeysAboveGround?: number };
} {
  assertSafeXml(xmlText);
  const group = new THREE.Group();
  let semanticSurfaces = 0;

  const heightMatch = xmlText.match(/<(?:bldg:)?measuredHeight[^>]*>([\d.]+)<\/(?:bldg:)?measuredHeight>/i);
  const storeysMatch = xmlText.match(/<(?:bldg:)?storeysAboveGround[^>]*>(\d+)<\/(?:bldg:)?storeysAboveGround>/i);

  const surfacePatterns: Array<{ regex: RegExp; part: string; color: number }> = [
    { regex: /<(?:bldg:)?RoofSurface\b[\s\S]*?<\/(?:bldg:)?RoofSurface>/gi, part: "roof", color: 0x5c4033 },
    { regex: /<(?:bldg:)?WallSurface\b[\s\S]*?<\/(?:bldg:)?WallSurface>/gi, part: "wall", color: 0xe6dfd3 },
    { regex: /<(?:bldg:)?GroundSurface\b[\s\S]*?<\/(?:bldg:)?GroundSurface>/gi, part: "plinth", color: 0x8c877d },
  ];

  for (const { regex, part, color } of surfacePatterns) {
    const matches = xmlText.match(regex) ?? [];
    for (const block of matches) {
      const posLists = block.match(/<(?:gml:)?posList[^>]*>([\s\S]*?)<\/(?:gml:)?posList>/gi) ?? [];
      for (const pl of posLists) {
        const inner = pl.replace(/<[^>]+>/g, "").trim();
        const nums = inner.split(/\s+/).map(Number).filter((n) => Number.isFinite(n));
        const mesh = buildPolygonMesh(nums, part, color);
        if (mesh) {
          group.add(mesh);
          semanticSurfaces++;
        }
      }
    }
  }

  return {
    group,
    semanticSurfaces,
    metadata: {
      ...(heightMatch ? { measuredHeightM: Number(heightMatch[1]) } : {}),
      ...(storeysMatch ? { storeysAboveGround: Number(storeysMatch[1]) } : {}),
    },
  };
}

/**
 * Parses CityJSON 1.x/2.0 building objects into Studio-native Three.js meshes
 * with transform scale/translate support and semantic surface extraction.
 */
export function convertCityJsonToGroup(jsonText: string): {
  group: THREE.Group;
  semanticSurfaces: number;
  buildingCount: number;
} {
  const doc = JSON.parse(jsonText) as {
    type?: string;
    vertices?: number[][];
    transform?: { scale?: [number, number, number]; translate?: [number, number, number] };
    CityObjects?: Record<
      string,
      {
        type?: string;
        geometry?: Array<{
          type?: string;
          boundaries?: unknown[];
          semantics?: {
            surfaces?: Array<{ type?: string }>;
            values?: number[];
          };
        }>;
      }
    >;
  };

  if (doc.type !== "CityJSON" || !Array.isArray(doc.vertices) || !doc.CityObjects) {
    throw new Error("Invalid CityJSON payload: missing type='CityJSON', vertices, or CityObjects.");
  }

  const scale = doc.transform?.scale ?? [1, 1, 1];
  const translate = doc.transform?.translate ?? [0, 0, 0];
  const getV = (idx: number): [number, number, number] | null => {
    const raw = doc.vertices![idx];
    if (!raw || raw.length < 3) return null;
    return [
      raw[0] * scale[0] + translate[0],
      raw[1] * scale[1] + translate[1],
      raw[2] * scale[2] + translate[2],
    ];
  };

  const group = new THREE.Group();
  let semanticSurfaces = 0;
  let buildingCount = 0;

  for (const obj of Object.values(doc.CityObjects)) {
    if (obj.type === "Building" || obj.type === "BuildingPart") buildingCount++;
    for (const geom of obj.geometry ?? []) {
      const boundaries = geom.boundaries ?? [];
      const shells = geom.type === "Solid" ? (boundaries as number[][][][]) : [boundaries as number[][][]];
      const surfaces = geom.semantics?.surfaces ?? [];
      const semValues = geom.semantics?.values ?? [];

      let faceIdx = 0;
      for (const shell of shells) {
        for (const face of shell) {
          const outerRing = Array.isArray(face) && Array.isArray(face[0]) ? (face[0] as number[]) : (face as unknown as number[]);
          const flatCoords: number[] = [];
          for (const vi of outerRing) {
            const pt = getV(vi);
            if (pt) flatCoords.push(pt[0], pt[1], pt[2]);
          }
          const semType = surfaces[semValues[faceIdx] ?? -1]?.type ?? "Building";
          const part =
            semType === "RoofSurface"
              ? "roof"
              : semType === "WallSurface"
                ? "wall"
                : semType === "GroundSurface"
                  ? "plinth"
                  : "facade";
          const color = part === "roof" ? 0x5c4033 : part === "plinth" ? 0x8c877d : 0xe6dfd3;
          const mesh = buildPolygonMesh(flatCoords, part, color);
          if (mesh) {
            group.add(mesh);
            semanticSurfaces++;
          }
          faceIdx++;
        }
      }
    }
  }

  return { group, semanticSurfaces, buildingCount };
}

/**
 * Parses ASCII OBJ geometry (v / f / o / g) into a normalized Three.js Group with complexity guard.
 */
export function convertObjToGroup(objText: string): THREE.Group {
  const group = new THREE.Group();
  const vertices: number[][] = [];
  let currentPart = "mesh";
  let positions: number[] = [];
  let totalTriangles = 0;

  const flush = () => {
    if (positions.length === 0) return;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geom.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geom,
      new THREE.MeshStandardMaterial({ color: 0xd6cfc2, side: THREE.DoubleSide, name: currentPart }),
    );
    mesh.name = currentPart;
    mesh.userData = { part: currentPart };
    group.add(mesh);
    positions = [];
  };

  for (const rawLine of objText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === "v" && parts.length >= 4) {
      if (vertices.length >= MAX_CONVERTED_VERTICES) {
        throw new Error(`OBJ vertex count exceeds complexity limit (${MAX_CONVERTED_VERTICES}).`);
      }
      vertices.push([Number(parts[1]), Number(parts[2]), Number(parts[3])]);
    } else if ((parts[0] === "o" || parts[0] === "g") && parts[1]) {
      flush();
      currentPart = parts[1];
    } else if (parts[0] === "f" && parts.length >= 4) {
      const idx = parts.slice(1).map((tok) => Number(tok.split("/")[0]) - 1);
      for (let i = 1; i + 1 < idx.length; i++) {
        if (totalTriangles >= MAX_CONVERTED_TRIANGLES) {
          throw new Error(`OBJ triangle count exceeds complexity limit (${MAX_CONVERTED_TRIANGLES}).`);
        }
        const a = vertices[idx[0]];
        const b = vertices[idx[i]];
        const c = vertices[idx[i + 1]];
        if (a && b && c) {
          positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
          totalTriangles++;
        }
      }
    }
  }
  flush();
  return group;
}

export function validateGlbHeader(bytes: Uint8Array): { valid: boolean; version?: number; length?: number; error?: string } {
  if (bytes.byteLength < 12) return { valid: false, error: "GLB buffer shorter than 12-byte header." };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) return { valid: false, error: "Invalid GLB magic header (expected glTF)." };
  const version = view.getUint32(4, true);
  const length = view.getUint32(8, true);
  if (version !== 2) return { valid: false, error: `Unsupported GLB version ${version}.` };
  if (length > bytes.byteLength) return { valid: false, error: "GLB header length exceeds buffer size." };
  return { valid: true, version, length };
}
