import * as THREE from "three";
import polygon, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { Geometry } from "@/lib/vision/schemas";
import { createReferenceCamera, createSectionPlane, defaultOrientation, type ReferenceView, type SectionPlane } from "@/lib/geometry/camera-views";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";

type Point = [number, number, number];
type Triangle = [Point, Point, Point];
type Edge = [Point, Point];
type Interval = [number, number];
type Face = {
  bounds: [number, number, number, number, number];
  planes: [number, number, number, number][];
};
const tolerance = 1e-5;

function at(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function clip(points: Point[], depth: number) {
  const result: Point[] = [];
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const inside = a[2] <= depth;
    if (inside) result.push(a);
    if (inside !== (b[2] <= depth)) result.push(at(a, b, (depth - a[2]) / (b[2] - a[2])));
  }
  return result;
}

const area = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Intersect the edge parameter with three triangle half planes and with the triangle depth plane. */
function hidden([a, b]: Edge, planes: Face["planes"]): Interval | undefined {
  let from = 0, to = 1;
  for (const [x, y, z, c] of planes) {
    const first = x * a[0] + y * a[1] + z * a[2] + c;
    const last = x * b[0] + y * b[1] + z * b[2] + c;
    if (first < 0 && last < 0) return;
    if (first < 0) from = Math.max(from, first / (first - last));
    if (last < 0) to = Math.min(to, first / (first - last));
    if (to - from <= tolerance) return;
  }
  if (to - from > tolerance) return [from, to];
}

function visibleEdges(edges: Edge[], finishes: Map<Edge, string>, triangles: Triangle[], width: number, height: number, signal?: AbortSignal) {
  const divisions = 64;
  const bins: number[][] = Array.from({ length: divisions ** 2 }, () => []);
  const cell = (n: number, span: number) => Math.max(0, Math.min(divisions - 1, Math.floor((n / span + 0.5) * divisions)));
  const cells = (points: Point[], visit: (bin: number[]) => void) => {
    const xs = points.map(([x]) => cell(x, width)), ys = points.map(([, y]) => cell(y, height));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y++) visit(bins[x * divisions + y]);
    }
  };
  const faces: Face[] = [];
  for (const triangle of triangles) {
    const determinant = area(...triangle);
    if (Math.abs(determinant) < tolerance ** 2) continue;
    cells(triangle, (bin) => bin.push(faces.length));
    const [[a, b, c], [d, e, f], [g, h, i]] = triangle;
    const planes: Face["planes"] = triangle.map((_, j) => {
      const p = triangle[(j + 1) % 3], q = triangle[(j + 2) % 3];
      return [(p[1] - q[1]) / determinant, (q[0] - p[0]) / determinant, 0, (p[0] * q[1] - p[1] * q[0]) / determinant];
    });
    const depthPlane: [number, number, number, number] = [0, 0, -1, -tolerance];
    for (const [j, [x, y, , k]] of planes.entries()) {
      const z = triangle[j][2];
      depthPlane[0] += x * z;
      depthPlane[1] += y * z;
      depthPlane[3] += k * z;
    }
    planes.push(depthPlane);
    faces.push({ planes,
      bounds: [Math.min(a, d, g), Math.max(a, d, g), Math.min(b, e, h), Math.max(b, e, h), Math.max(c, f, i)] });
  }
  const output: Edge[] = [];
  const visibleFinishes = new Set<string>();
  const seen = new Set<string>();
  const visited = new Int32Array(faces.length).fill(-1);
  for (const [i, edge] of edges.entries()) {
    if (i % 256 === 0) signal?.throwIfAborted();
    if (Math.hypot(edge[1][0] - edge[0][0], edge[1][1] - edge[0][1]) <= tolerance) continue;
    const finish = finishes.get(edge);
    const key = edge.map((point) => point.map((n) => Math.round(n / tolerance)).join(",")).sort().join("|") + (finish ?? "");
    if (seen.has(key)) continue;
    seen.add(key);
    const [a, b] = edge[0][0] <= edge[1][0] ? edge : edge.toReversed();
    const [left, right, low, high, near] = [a[0], b[0], Math.min(a[1], b[1]), Math.max(a[1], b[1]), Math.min(a[2], b[2])];
    const dx = right - left;
    const lowX = cell(left, width), highX = cell(right, width);
    const intervals: Interval[] = [];
    cells: for (let x = lowX; x <= highX; x++) {
      const yAt = (boundary: number) => a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, ((boundary / divisions - 0.5) * width - left) / dx));
      const boundsY = lowX === highX ? [low, high] : [yAt(x), yAt(x + 1)];
      const y0 = cell(Math.min(...boundsY), height), y1 = cell(Math.max(...boundsY), height);
      for (let y = y0; y <= y1; y++) {
        for (const index of bins[x * divisions + y]) {
          if (visited[index] === i) continue;
          visited[index] = i;
          const face = faces[index];
          const [x0, x1, y0, y1, z] = face.bounds;
          if (x1 < left || x0 > right || y1 < low || y0 > high || z <= near + tolerance) continue;
          const range = hidden(edge, face.planes);
          if (range) {
            intervals.push(range);
            if (range[0] <= tolerance && range[1] >= 1 - tolerance) break cells;
          }
        }
      }
    }
    intervals.sort((a, b) => a[0] - b[0]);
    const before = output.length;
    let end = 0;
    for (const [from, to] of intervals) {
      if (from - end > tolerance) output.push([at(...edge, end), at(...edge, from)]);
      end = Math.max(end, to);
    }
    if (1 - end > tolerance) output.push([at(...edge, end), edge[1]]);
    if (finish && output.length > before) visibleFinishes.add(finish);
  }
  return { edges: output, visibleFinishes: [...visibleFinishes].sort() };
}

export function buildVectorDrawingScene(model: Geometry, visibleForms?: ReadonlySet<string>) {
  const { object, roof, ceiling, materials, textures } = buildReferenceScene(model, { detail: 2, textures: false });
  const roofPatches = roof.children.filter((part): part is THREE.Mesh => part instanceof THREE.Mesh && part.userData.kind === "roof");
  if (roofPatches.length > 1) {
    // Gable slopes are clipped one floor triangle at a time. Join their coplanar patches for edge detection.
    const vertices: number[] = [];
    const point = new THREE.Vector3();
    for (const part of roofPatches) {
      const position = part.geometry.getAttribute("position");
      part.updateMatrix();
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(part.matrix);
        vertices.push(point.x, point.y, point.z);
      }
      roof.remove(part);
      part.geometry.dispose();
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    const merged = new THREE.Mesh(geometry, roofPatches[0].material);
    merged.userData = { ...roofPatches[0].userData };
    roof.add(merged);
  }
  if (visibleForms) {
    for (const part of object.children) part.visible = part.userData.kind === "form" && visibleForms.has(part.userData.id);
  }
  const bounds = new THREE.Box3().setFromObject(object);
  const roofBounds = new THREE.Box3().setFromObject(roof);
  for (const item of object.children) if (item.userData.role === "roof") roofBounds.expandByObject(item);
  const finishByElement = new Map(model.elementMaterials?.map(({ elementId, material }) => [elementId, material]));
  const edgeCache = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
  return {
    bounds,
    roofHeight: roofBounds.isEmpty() ? undefined : roofBounds.max.y,
    hideRoof() {
      roof.visible = ceiling.visible = false;
      for (const part of object.children) if (part.userData.role === "roof") part.visible = false;
    },
    explodeStoreys() {
      const levels = model.levels?.toSorted((a, b) => a.base - b.base) ?? [];
      if (levels.length < 2) return false;
      roof.visible = ceiling.visible = true;
      for (const part of object.children) if (part.userData.role === "roof") part.visible = true;
      const hosts = new Map<string, string>();
      for (const { id, levelId } of [...model.walls, ...(model.slabs ?? []), ...(model.forms ?? []), ...(model.columns ?? []), ...(model.pergolas ?? [])]) {
        if (levelId) hosts.set(id, levelId);
      }
      for (const { id, fromLevelId, toLevelId } of model.stairs ?? []) {
        if (fromLevelId || toLevelId) hosts.set(id, (fromLevelId ?? toLevelId)!);
      }
      const span = bounds.getSize(new THREE.Vector3());
      const gap = Math.max(0.8, Math.min(span.x, span.z) * 0.18, ...levels.map(({ height }) => height * 0.3));
      const partBounds = new THREE.Box3();
      for (const item of object.children) {
        const id = item.userData.id ?? item.name;
        const hosted = levels.findIndex((level) => level.id === hosts.get(id));
        const bottom = partBounds.setFromObject(item).min.y;
        const index = item === roof || item === ceiling || item.userData.role === "roof" ? levels.length - 1 :
          hosted >= 0 ? hosted : Math.max(0, levels.findLastIndex(({ base }) => bottom >= base - 0.03));
        item.position.y += index * gap;
      }
      object.updateMatrixWorld(true);
      bounds.setFromObject(object);
      return true;
    },
    project(view: ReferenceView, cut?: SectionPlane, signal?: AbortSignal) {
      signal?.throwIfAborted();
      const { camera, extent } = createReferenceCamera(bounds, view, defaultOrientation(view, cut ?? { axis: "z", position: 50, flipped: false }));
      if (!extent || bounds.isEmpty()) throw new Error("The model has no geometry for this technical projection.");
      const plane = cut ? createSectionPlane(bounds, cut) : undefined;
      const depth = plane ? plane.coplanarPoint(new THREE.Vector3()).applyMatrix4(camera.matrixWorldInverse).z : Infinity;
      const triangles: Triangle[] = [];
      const lines: Edge[] = [];
      const finishes = new Map<Edge, string>();
      const caps: Polygon[] = [];
      const vector = new THREE.Vector3();

      function collect(mesh: THREE.Mesh, transform: THREE.Matrix4) {
        const geometry = mesh.geometry;
        const position = geometry.getAttribute("position");
        if (!position) return;
        const surfaces = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const detachedGlass = mesh.userData.section === false && surfaces.every((material) => material.transparent);
        const twoSided = surfaces.some((material) => material.side !== THREE.FrontSide);
        const mirrored = transform.determinant() < 0;
        const finish = finishByElement.get(mesh.userData.id ?? "") ?? finishByElement.get(mesh.parent?.userData.id ?? mesh.parent?.name ?? "");
        const matrix = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, transform);
        const project = (coordinates: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): Point => {
          vector.fromBufferAttribute(coordinates, i).applyMatrix4(matrix);
          return [vector.x, vector.y, vector.z];
        };
        const addEdge = (first: Point, last: Point) => {
          let a = first, b = last;
          if (a[2] > depth && b[2] > depth) return;
          if (a[2] > depth) a = at(a, b, (depth - a[2]) / (b[2] - a[2]));
          if (b[2] > depth) b = at(a, b, (depth - a[2]) / (b[2] - a[2]));
          const edge: Edge = [a, b];
          lines.push(edge);
          if (finish) finishes.set(edge, finish);
        };
        if (!detachedGlass) {
          const vertices = Array.from({ length: position.count }, (_, i) => project(position, i));
          const index = geometry.getIndex();
          const silhouettes = new Map<string, boolean>();
          const vertexKeys = vertices.map((point) => point.map((v) => Math.round(v / tolerance)).join(","));
          for (let i = 0, count = index?.count ?? vertices.length; i + 2 < count; i += 3) {
            const ids = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
            const corners = ids.map((id) => vertices[id]) as Triangle;
            const front = area(...corners) > 0;
            for (const [j, id] of ids.entries()) {
              const k = (j + 1) % 3;
              const key = [vertexKeys[id], vertexKeys[ids[k]]].sort().join("|");
              if (silhouettes.has(key) && silhouettes.get(key) !== front) addEdge(corners[j], corners[k]);
              silhouettes.set(key, front);
            }
            if (twoSided || front !== mirrored) {
              const clipped = plane ? clip(corners, depth) : corners;
              for (let j = 1; j + 1 < clipped.length; j++) triangles.push([clipped[0], clipped[j], clipped[j + 1]]);
            }
          }
        }
        let features = edgeCache.get(geometry);
        if (!features) {
          features = new THREE.EdgesGeometry(geometry, 18);
          edgeCache.set(geometry, features);
        }
        const endpoints = features.getAttribute("position");
        for (let i = 0; i + 1 < endpoints.count; i += 2) addEdge(project(endpoints, i), project(endpoints, i + 1));
      }

      const instance = new THREE.Matrix4();
      object.updateMatrixWorld(true);
      object.traverseVisible((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        if (node instanceof THREE.InstancedMesh) {
          for (let i = 0; i < node.count; i++) {
            node.getMatrixAt(i, instance);
            collect(node, instance.premultiply(node.matrixWorld));
          }
        } else collect(node, node.matrixWorld);
      });
      if (plane) {
        const cap = buildSectionFaces(object, plane, 0);
        try {
          const position = cap.getAttribute("position");
          const point = (i: number): Point => {
            vector.fromBufferAttribute(position, i).applyMatrix4(camera.matrixWorldInverse);
            return [vector.x, vector.y, vector.z];
          };
          for (let i = 0; i + 2 < position.count; i += 3) {
            const face: Triangle = [point(i), point(i + 1), point(i + 2)];
            if (Math.abs(area(...face)) < tolerance ** 2) continue;
            triangles.push(face);
            caps.push([face.map(([x, y]) => [x, y])]);
          }
        } finally {
          cap.dispose();
        }
      }
      const width = extent.x * 2, height = extent.y * 2;
      const cutFill: MultiPolygon = caps.length ? polygon.union(caps[0], ...caps.slice(1)) : [];
      return { ...visibleEdges(lines, finishes, triangles, width, height, signal), cutFill, width, height, datumY: -camera.position.y };
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      object.traverse((node) => {
        if (node instanceof THREE.Mesh) geometries.add(node.geometry);
        if (node instanceof THREE.InstancedMesh) node.dispose();
      });
      geometries.forEach((geometry) => geometry.dispose());
      edgeCache.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
    },
  };
}
