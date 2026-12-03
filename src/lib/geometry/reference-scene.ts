import * as THREE from "three";
import type { Geometry } from "@/lib/vision/schemas";
import { convertGeometry } from "./units";

export function buildReferenceScene(input: Geometry) {
  const geometry = convertGeometry(input, "m");
  const object = new THREE.Group();
  const material = (color: string) => new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide });
  const wallMaterial = material(geometry.materials.walls);
  const floorMaterial = material(geometry.materials.floor);
  const ceilingMaterial = material(geometry.materials.ceiling);
  const roofMaterial = material(geometry.materials.roof);
  const contour = geometry.floor.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(contour);
  const cap = new THREE.ShapeGeometry(shape);
  cap.rotateX(-Math.PI / 2);
  object.add(new THREE.Mesh(cap, floorMaterial));

  for (const wall of geometry.walls) {
    const [x, y] = wall.a;
    const dx = wall.b[0] - x;
    const dy = wall.b[1] - y;
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const assembly = new THREE.Group();
    assembly.position.set(x, 0, -y);
    assembly.rotation.y = angle;
    object.add(assembly);

    function panel(from: number, to: number, bottom: number, top: number) {
      if (to - from <= 1e-8 || top - bottom <= 1e-8) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(to - from, top - bottom, wall.thickness), wallMaterial);
      mesh.position.set((from + to) / 2, (bottom + top) / 2, 0);
      assembly.add(mesh);
    }
    const openings = geometry.openings.filter(({ wallId }) => wallId === wall.id).sort((a, b) => a.offset - b.offset);
    let start = 0;
    for (const { offset, width, height, sill } of openings) {
      panel(start, offset, 0, wall.height);
      panel(offset, offset + width, 0, sill);
      panel(offset, offset + width, sill + height, wall.height);
      start = offset + width;
    }
    panel(start, length, 0, wall.height);
  }

  for (const furniture of geometry.furniture) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(furniture.w, furniture.h, furniture.d), material(furniture.color));
    mesh.position.set(furniture.x, furniture.h / 2, -furniture.y);
    mesh.rotation.y = THREE.MathUtils.degToRad(furniture.rotation);
    object.add(mesh);
  }

  const wallTop = Math.max(0, ...geometry.walls.map(({ height }) => height));
  const ceiling = new THREE.Mesh(cap, ceilingMaterial);
  ceiling.position.y = wallTop;
  const roof = new THREE.Group();
  if (geometry.ceiling && wallTop > 0) object.add(ceiling);
  if (geometry.roof.kind !== "none" && wallTop > 0) {
    const height = wallTop + 0.07;
    if (geometry.roof.kind === "flat") {
      const mesh = new THREE.Mesh(cap, roofMaterial);
      mesh.position.y = height;
      roof.add(mesh);
    } else {
      const ys = geometry.floor.map(([, y]) => y);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const faces = geometry.roof.kind === "gable"
        ? splitAtRidge(contour, (minY + maxY) / 2)
        : [contour];
      const pitch = Math.tan(THREE.MathUtils.degToRad(geometry.roof.pitchDeg));
      for (const face of faces) {
        const vertices: number[] = [];
        const heights = (y: number) => height + pitch *
          (geometry.roof.kind === "gable" ? Math.min(y - minY, maxY - y) : y - minY);
        for (const triangle of THREE.ShapeUtils.triangulateShape(face, []))
          for (const index of triangle) vertices.push(face[index].x, heights(face[index].y), -face[index].y);
        const mesh = new THREE.BufferGeometry();
        mesh.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
        mesh.computeVertexNormals();
        roof.add(new THREE.Mesh(mesh, roofMaterial));
      }
    }
    object.add(roof);
  }

  return { object, ceiling, roof, wallTop, materials: [floorMaterial, wallMaterial, ceilingMaterial, roofMaterial] };
}

export function buildSectionFaces(model: THREE.Group, plane: THREE.Plane, offset: number) {
  const positions: number[] = [];
  const u = plane.normal.x === 0 ? "x" : "z";
  const v = plane.normal.y === 0 ? "y" : "z";
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    // Walls and furniture are solid boxes. Roof, ceiling and floor surfaces have no modeled thickness.
    if (!(node instanceof THREE.Mesh) || !(node.geometry instanceof THREE.BoxGeometry)) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox!;
    const corners = Array.from({ length: 8 }, (_, index) => new THREE.Vector3(
      (index & 1 ? box.max : box.min).x,
      (index & 2 ? box.max : box.min).y,
      (index & 4 ? box.max : box.min).z,
    ).applyMatrix4(node.matrixWorld));
    const distances = corners.map((corner) => plane.distanceToPoint(corner));
    if (Math.min(...distances) >= 0 || Math.max(...distances) <= 0) return;

    const points = corners.filter((_, index) => distances[index] === 0);
    for (const [index, start] of corners.entries()) {
      for (const direction of [1, 2, 4]) {
        if (index & direction) continue;
        const next = index | direction;
        const a = distances[index];
        const b = distances[next];
        if (a * b < 0) points.push(start.clone().lerp(corners[next], a / (a - b)));
      }
    }
    const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).divideScalar(points.length);
    const angle = (point: THREE.Vector3) => Math.atan2(point[v] - center[v], point[u] - center[u]);
    points.sort((a, b) => angle(a) - angle(b));
    points.forEach((point) => point.addScaledVector(plane.normal, offset));
    for (let index = 1; index < points.length - 1; index++) {
      for (const point of [points[0], points[index], points[index + 1]]) positions.push(point.x, point.y, point.z);
    }
  });
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
}

// Clip each floor triangle before raising its vertices. This also handles
// concave floor polygons whose intersection with one roof slope is disconnected.
function splitAtRidge(contour: THREE.Vector2[], ridge: number) {
  function clip(points: THREE.Vector2[], above: boolean) {
    const result: THREE.Vector2[] = [];
    const inside = ({ y }: THREE.Vector2) => above ? y >= ridge : y <= ridge;
    for (let i = 0; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length], b = points[i];
      if (inside(a) !== inside(b) && a.y !== ridge && b.y !== ridge) {
        result.push(new THREE.Vector2(a.x + (b.x - a.x) * (ridge - a.y) / (b.y - a.y), ridge));
      }
      if (inside(b)) result.push(b);
    }
    return result;
  }
  return THREE.ShapeUtils.triangulateShape(contour, []).flatMap((triangle) => {
    const vertices = triangle.map((index) => contour[index]);
    return [clip(vertices, true), clip(vertices, false)].filter((polygon) => polygon.length >= 3);
  });
}
