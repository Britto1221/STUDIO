import * as THREE from "three";
import polygon, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { Geometry } from "@/lib/vision/schemas";
import { createReferenceCamera, createSectionPlane, defaultOrientation, type ReferenceView, type SectionPlane } from "@/lib/geometry/camera-views";
import { buildReferenceScene, buildSectionFaces, type SceneDetail } from "@/lib/geometry/reference-scene";

type Point = [number, number, number];
type Triangle = [Point, Point, Point];
type Edge = [Point, Point];
type Interval = [number, number];
type Face = {
  bounds: [number, number, number, number, number];
  planes: [number, number, number, number][];
};
const tolerance = 1e-5;

function pointKey(point: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) {
  return [point.getX(i), point.getY(i), point.getZ(i)].map((value) => Math.round(value * 10_000)).join(",");
}

function profileKey(point: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, a: number, b: number) {
  return [pointKey(point, a), pointKey(point, b)].sort().join("|");
}

function meshKeys(cache: Map<THREE.BufferGeometry, Set<string>>, geometry: THREE.BufferGeometry,
  positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, pairs: number[] | undefined) {
  if (!pairs) return undefined;
  const seen = cache.get(geometry);
  if (seen) return seen;
  const keys = new Set<string>();
  for (let i = 0; i + 1 < pairs.length; i += 2) keys.add(profileKey(positions, pairs[i], pairs[i + 1]));
  cache.set(geometry, keys);
  return keys;
}

function at(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function clip(points: Point[], depth: number) {
  const result: Point[] = [];
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length];
    const za = a[2] - depth, zb = b[2] - depth;
    if (Math.abs(za) <= tolerance) result.push([a[0], a[1], depth]);
    else if (za < 0) result.push(a);
    if ((za < -tolerance && zb > tolerance) || (za > tolerance && zb < -tolerance)) {
      result.push(at(a, b, za / (za - zb)));
    }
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

function visibleEdges(edges: Edge[], finishes: Map<Edge, string>, silhouettes: Set<Edge>, hatch: Set<Edge>, triangles: Triangle[], width: number, height: number, signal?: AbortSignal) {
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
  const silhouetteEdges: Edge[] = [];
  const hatchEdges: Edge[] = [];
  const visibleFinishes = new Set<string>();
  const seen = new Set<string>();
  const visited = new Int32Array(faces.length).fill(-1);
  const ordered = [...silhouettes, ...edges.filter((edge) => !silhouettes.has(edge))];
  for (const [i, edge] of ordered.entries()) {
    if (i % 256 === 0) signal?.throwIfAborted();
    if (Math.hypot(edge[1][0] - edge[0][0], edge[1][1] - edge[0][1]) <= tolerance) continue;
    const finish = finishes.get(edge);
    const silhouette = silhouettes.has(edge);
    const isHatch = hatch.has(edge);
    const key = edge.map((point) => point.map((n) => Math.round(n / tolerance)).join(",")).sort().join("|") + (isHatch ? ":hatch" : "");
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
    const result = isHatch ? hatchEdges : output;
    const before = result.length;
    let end = 0;
    for (const [from, to] of intervals) {
      if (from - end > tolerance) result.push([at(...edge, end), at(...edge, from)]);
      end = Math.max(end, to);
    }
    if (1 - end > tolerance) result.push([at(...edge, end), edge[1]]);
    if (silhouette) for (let j = before; j < output.length; j++) silhouetteEdges.push(output[j]);
    if (finish && output.length > before) visibleFinishes.add(finish);
  }
  return { edges: output, silhouetteEdges, hatchEdges, visibleFinishes: [...visibleFinishes].sort() };
}

/** Intersect parallel paper-space strokes with a projected face and retain the real depth of each endpoint. */
function faceHatch(face: Triangle, finish: string, emit: (a: Point, b: Point) => void) {
  const pattern = /brick|terracotta/.test(finish) ? [[0, 0.035], [3, 0.17]]
    : /stone|limestone|sandstone|marble|granite/.test(finish) ? [[0.8, 0.065]]
      : /timber|wood|bamboo/.test(finish) ? [[0.18, 0.028]]
        : /metal|steel|aluminium/.test(finish) ? [[-1, 0.052]] : [];
  for (const [slope, spacing] of pattern) {
    const intercepts = face.map(([x, y]) => y - x * slope);
    const first = Math.ceil(Math.min(...intercepts) / spacing), last = Math.floor(Math.max(...intercepts) / spacing);
    if (last - first > 150) continue;
    for (let i = first; i <= last; i++) {
      const line = i * spacing;
      const hits: Point[] = [];
      for (let j = 0; j < 3; j++) {
        const k = (j + 1) % 3;
        if ((intercepts[j] <= line) === (intercepts[k] <= line)) continue;
        hits.push(at(face[j], face[k], (line - intercepts[j]) / (intercepts[k] - intercepts[j])));
      }
      if (hits.length === 2) emit(hits[0], hits[1]);
    }
  }
}

export function buildVectorDrawingScene(model: Geometry, visibleForms?: ReadonlySet<string>, detail: SceneDetail = 2) {
  const { object, roof, ceiling, materials, textures } = buildReferenceScene(model, { detail, textures: false });
  if (visibleForms) {
    for (const part of object.children) part.visible = part.userData.kind === "form" && visibleForms.has(part.userData.id);
  }
  const bounds = new THREE.Box3().setFromObject(object);
  const roofBounds = new THREE.Box3().setFromObject(roof);
  for (const item of object.children) if (item.userData.role === "roof" || item.userData.roofCover) roofBounds.expandByObject(item);
  const finishByElement = new Map(model.elementMaterials?.map(({ elementId, material }) => [elementId, material]));
  const edgeCache = new Map<THREE.BufferGeometry, THREE.EdgesGeometry>();
  const profileCache = new Map<THREE.BufferGeometry, Set<string>>();
  const diagonalsCache = new Map<THREE.BufferGeometry, Set<string>>();
  const smoothCurves = new Set(model.forms?.filter((form) => form.kind === "loft" && form.smooth).map(({ id }) => id));
  const planting = new Map((model.forms ?? []).flatMap((form) => form.kind === "component" && form.component.type === "landscape" &&
    (form.component.shape === "tree" || form.component.shape === "shrub") ? [[form.id, form.component] as const] : []));
  return {
    bounds,
    roofHeight: roofBounds.isEmpty() ? undefined : roofBounds.max.y,
    hideRoof() {
      roof.visible = ceiling.visible = false;
      for (const part of object.children) if (part.userData.role === "roof" || part.userData.roofCover) part.visible = false;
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
    project(view: ReferenceView, cut?: SectionPlane, signal?: AbortSignal, materialHatch = false) {
      signal?.throwIfAborted();
      const { camera, extent } = createReferenceCamera(bounds, view, defaultOrientation(view, cut ?? { axis: "z", position: 50, flipped: false }));
      if (bounds.isEmpty() || (!extent && cut)) throw new Error("The model has no geometry for this technical projection.");
      const plane = cut ? createSectionPlane(bounds, cut) : undefined;
      const depth = plane ? plane.coplanarPoint(new THREE.Vector3()).applyMatrix4(camera.matrixWorldInverse).z : Infinity;
      const triangles: Triangle[] = [];
      const lines: Edge[] = [];
      const finishes = new Map<Edge, string>();
      const silhouetteLines = new Set<Edge>();
      const hatch = new Set<Edge>();
      const caps: Polygon[] = [];
      const roofCuts = new Map<string, Edge>();
      const vector = new THREE.Vector3();
      const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const cameraUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const planView = Math.abs(camera.getWorldDirection(new THREE.Vector3()).y) > 0.99;
      object.updateMatrixWorld(true);

      for (const group of object.children) {
        const spec = planting.get(group.userData.id);
        if (!group.visible || !spec) continue;
        const tree = spec.shape === "tree", count = spec.count ?? 1;
        const w = spec.width ?? (spec.radius ? spec.radius * 2 : 2.5), d = spec.depth ?? w;
        const reach = tree ? spec.radius ?? Math.max(1.1, w * 0.45) : w / 2;
        const projectSymbol = (p: THREE.Vector3): Point => {
          p.applyMatrix4(camera.matrixWorldInverse);
          if (!extent) p.applyMatrix4(camera.projectionMatrix);
          return [p.x, p.y, extent ? p.z : -p.z * 1000];
        };
        for (let i = 0; i < count; i++) {
          const origin = new THREE.Vector3((i - (count - 1) / 2) * Math.max(w, d) * 1.35, 0, 0).applyMatrix4(group.matrixWorld);
          if (plane && projectSymbol(origin.clone())[2] > depth) continue;
          const point = (x: number, y: number) => {
            const p = origin.clone().addScaledVector(cameraRight, x);
            if (planView) p.addScaledVector(cameraUp, y);
            else p.y += y;
            return projectSymbol(p);
          };
          const crownY = planView ? 0 : spec.height * (tree ? 0.73 : 0.39);
          const rise = planView ? (tree ? reach : d / 2) : spec.height * (tree ? 0.27 : 0.39);
          const centre = point(0, crownY);
          const crown = Array.from({ length: 48 }, (_, j) => {
            const a = j * Math.PI / 24;
            const scallop = 0.93 + 0.045 * Math.cos(7 * a + i) + 0.025 * Math.sin(11 * a);
            return point(Math.cos(a) * reach * scallop, crownY + Math.sin(a) * rise * scallop);
          });
          for (const [j, a] of crown.entries()) {
            const b = crown[(j + 1) % crown.length];
            lines.push([a, b]);
            // A paper-space canopy hides building lines behind the tree while remaining an editable vector.
            triangles.push([centre, a, b]);
          }
          if (tree && !planView) {
            const trunk = Math.max(0.1, reach * 0.11);
            for (const side of [-1, 1]) {
              lines.push([point(side * trunk, 0), point(side * trunk * 0.62, spec.height * 0.48)]);
              lines.push([point(0, spec.height * 0.37), point(side * reach * 0.45, spec.height * 0.57)]);
            }
          }
        }
      }

      function collect(mesh: THREE.Mesh, transform: THREE.Matrix4) {
        const geometry = mesh.geometry;
        const position = geometry.getAttribute("position");
        if (!position) return;
        const surfaces = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const detachedGlass = mesh.userData.section === false && surfaces.every((material) => material.transparent);
        const openRoof = plane && mesh.userData.kind === "roof" && !mesh.userData.sectionSolid;
        const twoSided = surfaces.some((material) => material.side !== THREE.FrontSide);
        const mirrored = transform.determinant() < 0;
        const finish = finishByElement.get(mesh.userData.id ?? "") ?? finishByElement.get(mesh.parent?.userData.id ?? mesh.parent?.name ?? "");
        const smooth = smoothCurves.has(mesh.userData.id);
        const diagonals = smooth ? meshKeys(diagonalsCache, geometry, position, geometry.userData.panelDiagonals) : undefined;
        const matrix = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, transform);
        if (!extent) matrix.premultiply(camera.projectionMatrix);
        const project = (coordinates: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): Point => {
          vector.fromBufferAttribute(coordinates, i).applyMatrix4(matrix);
          // Screen-space depth is affine along projected edges. Near faces need larger depth for the occluder.
          return [vector.x, vector.y, extent ? vector.z : -vector.z * 1000];
        };
        const addEdge = (first: Point, last: Point, kind?: "silhouette" | "hatch") => {
          let a = first, b = last;
          if (a[2] > depth && b[2] > depth) return;
          if (a[2] > depth) a = at(a, b, (depth - a[2]) / (b[2] - a[2]));
          if (b[2] > depth) b = at(a, b, (depth - a[2]) / (b[2] - a[2]));
          const edge: Edge = [a, b];
          lines.push(edge);
          if (kind === "silhouette") silhouetteLines.add(edge);
          if (kind === "hatch") hatch.add(edge);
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
            const signedArea = area(...corners);
            const front = signedArea > 0;
            if (!smooth || Math.abs(signedArea) > tolerance) {
              for (const [j, id] of ids.entries()) {
                const k = (j + 1) % 3;
                if (diagonals?.has(profileKey(position, id, ids[k]))) continue;
                const key = [vertexKeys[id], vertexKeys[ids[k]]].sort().join("|");
                if (silhouettes.has(key) && silhouettes.get(key) !== front) addEdge(corners[j], corners[k], "silhouette");
                silhouettes.set(key, front);
              }
            }
            const facesCamera = twoSided || front !== mirrored;
            const clipped = plane && (facesCamera || openRoof) ? clip(corners, depth) : corners;
            if (openRoof && corners.some((point) => Math.abs(point[2] - depth) > tolerance)) {
              const [a, b] = clipped.filter((point) => Math.abs(point[2] - depth) <= tolerance);
              if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > tolerance) {
                const key = [a, b].map((point) => point.slice(0, 2).map((value) => Math.round(value / tolerance)).join(",")).sort().join("|");
                roofCuts.set(key, [a, b]);
              }
            }
            if (facesCamera) {
              for (let j = 1; j + 1 < clipped.length; j++) {
                const triangle: Triangle = [clipped[0], clipped[j], clipped[j + 1]];
                triangles.push(triangle);
                // Smooth skins use tone and silhouette. Hatch on their triangulated, grazing faces
                // creates a dense patch of overdraw where almost coplanar layers meet.
                if (materialHatch && !extent && !smooth && finish && !surfaces.some(({ transparent }) => transparent) && hatch.size < 16_000) {
                  faceHatch(triangle, finish, (a, b) => { if (hatch.size < 16_000) addEdge(a, b, "hatch"); });
                }
              }
            }
          }
        }
        let features = edgeCache.get(geometry);
        if (!features) {
          features = new THREE.EdgesGeometry(geometry, smooth ? 36 : 18);
          edgeCache.set(geometry, features);
        }
        const endpoints = features.getAttribute("position");
        const profile = smooth ? meshKeys(profileCache, geometry, position, geometry.userData.profileEdges) : undefined;
        // Dihedral tests can flag the diagonal inside a warped loft panel. Only its profile
        // boundaries and explicit creases can be features. View-dependent silhouettes remain separate.
        for (let i = 0; i + 1 < endpoints.count; i += 2) {
          if (!profile || profile.has(profileKey(endpoints, i, i + 1))) addEdge(project(endpoints, i), project(endpoints, i + 1));
        }
      }

      const instance = new THREE.Matrix4();
      object.traverseVisible((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        if (planting.has(node.userData.id)) return;
        // Seating tiers define the building section. Individual spectator chairs are below the scale of an exterior sheet.
        if (!visibleForms && node.userData.kind === "seat") return;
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
      const width = (extent?.x ?? 1) * 2, height = (extent?.y ?? 1) * 2;
      const cutFill: MultiPolygon = caps.length ? polygon.union(caps[0], ...caps.slice(1)) : [];
      return {
        ...visibleEdges(lines, finishes, silhouetteLines, hatch, triangles, width, height, signal),
        // For perspective washes, consistently wound subpaths fill the opaque silhouette using nonzero winding.
        tone: extent ? [] : triangles.map((face) => area(...face) >= 0 ? face : [face[0], face[2], face[1]] as Triangle),
        cutFill, cutEdges: [...roofCuts.values()], width, height, datumY: -camera.position.y,
      };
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
