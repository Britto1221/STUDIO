import * as T from "three";

type Vertex = [number, number, number];

const point3 = (xyz: Vertex) => new T.Vector3(...xyz);

/** Preserve profile creases. Subdivide twisted loft panels as ruled surfaces using their exact boundary edges. */
export function ruledSurface(rings: Vertex[][], closed: boolean, textureTile: number, loft = false, creases?: Set<number>) {
  const rows = rings.map((ring) => ring.map(point3));
  const n = rows[0].length;
  const vertices: number[] = [], indices: number[] = [], uvs: number[] = [];
  const profileEdges: number[] = [];
  const panelDiagonals: number[] = [];
  const seams: [number, number][] = [];
  const tile = Math.max(textureTile, 1e-6);
  const center = (row: T.Vector3[]) => row.reduce((sum, p) => sum.add(p), new T.Vector3()).multiplyScalar(1 / n);
  const centerline = rows.map(center);
  const ringNormal = (row: T.Vector3[]) => {
    const origin = row[0];
    return row.slice(1, -1).reduce((sum, p, i) =>
      sum.add(p.clone().sub(origin).cross(row[i + 2].clone().sub(origin))), new T.Vector3());
  };
  const forward = centerline[1].clone().sub(centerline[0]);
  const reverse = ringNormal(rows[0]).dot(forward) > 0;
  const add = (position: T.Vector3, u: number, v: number) => {
    const index = vertices.length / 3;
    vertices.push(position.x, position.y, position.z);
    uvs.push(u / tile, v / tile);
    return index;
  };
  const triangle = (a: number, b: number, c: number, flip = reverse) => indices.push(a, flip ? c : b, flip ? b : c);
  const grid = (start: number, width: number, xCount: number, yCount: number) => {
    for (let y = 0; y < yCount; y++) for (let x = 0; x < xCount; x++) {
      const a = start + y * width + x, b = a + width;
      if (loft && creases) panelDiagonals.push(a, b + 1);
      triangle(a, b, b + 1);
      triangle(a, b + 1, a + 1);
    }
  };
  const chain = closed ? [...rows, rows[0]] : rows;
  let maxTwist = 0;
  if (loft) for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    const [a, b, c, d] = [rows[j][i], rows[j][k], rows[j + 1][i], rows[j + 1][k]];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    maxTwist = Math.max(maxTwist, Math.abs(d.clone().sub(a).dot(normal)));
  }
  // Use the same subdivision at adjoining edges so they meet with identical samples.
  const steps = Math.min(12, Math.max(1, Math.ceil(Math.sqrt(maxTwist / 0.02))));
  const distance = [0];
  for (let j = 1; j < chain.length; j++) {
    distance.push(distance[j - 1] + centerline[(j - 1) % rows.length].distanceTo(centerline[j % rows.length]));
  }
  for (let edge = 0; edge < n; edge++) {
    const next = (edge + 1) % n;
    if (!loft) {
      let start = vertices.length / 3;
      let stripStart = 0;
      for (const [j, row] of chain.entries()) {
        const addRow = () => {
          add(row[edge], distance[j], 0);
          add(row[next], distance[j], row[edge].distanceTo(row[next]));
        };
        addRow();
        if (creases?.has(j)) {
          grid(start, 2, 1, j - stripStart);
          start = vertices.length / 3;
          stripStart = j;
          addRow();
        }
      }
      grid(start, 2, 1, chain.length - 1 - stripStart);
      if (closed && !creases) {
        const end = start + (chain.length - 1) * 2;
        seams.push([start, end], [start + 1, end + 1]);
      }
      continue;
    }
    if (creases) {
      let start = vertices.length / 3;
      let stripStart = 0;
      let travel = 0;
      const addRow = (row: T.Vector3[]) => {
        const width = row[edge].distanceTo(row[next]);
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          add(row[edge].clone().lerp(row[next], t), t * width, travel);
        }
      };
      for (const [j, row] of rows.entries()) {
        if (j > 0) travel += rows[j - 1][edge].distanceTo(row[edge]);
        const rowStart = vertices.length / 3;
        addRow(row);
        if (j === 0 || j === rows.length - 1 || creases.has(j)) {
          for (let k = 0; k < steps; k++) profileEdges.push(rowStart + k, rowStart + k + 1);
        }
        if (j > 0) profileEdges.push(rowStart - steps - 1, rowStart, rowStart - 1, rowStart + steps);
        if (creases.has(j)) {
          grid(start, steps + 1, steps, j - stripStart);
          start = vertices.length / 3;
          stripStart = j;
          addRow(row);
        }
      }
      grid(start, steps + 1, steps, rows.length - 1 - stripStart);
      continue;
    }
    let vOrigin = 0;
    for (let j = 0; j + 1 < rows.length; j++) {
      const [a, b, c, d] = [rows[j][edge], rows[j][next], rows[j + 1][edge], rows[j + 1][next]];
      const start = vertices.length / 3;
      for (let y = 0; y <= steps; y++) {
        const t = y / steps;
        const left = a.clone().lerp(c, t), right = b.clone().lerp(d, t);
        const width = left.distanceTo(right);
        for (let x = 0; x <= steps; x++) {
          const s = x / steps;
          add(left.clone().lerp(right, s), s * width, vOrigin + t * a.distanceTo(c));
        }
      }
      grid(start, steps + 1, steps, steps);
      vOrigin += a.distanceTo(c);
    }
  }
  if (!closed) for (const end of [0, rows.length - 1]) {
    const row = rows[end], normal = ringNormal(row).normalize();
    const tangent = row[1].clone().sub(row[0]).normalize();
    const bitangent = normal.clone().cross(tangent);
    const plane = row.map((p) => new T.Vector2(p.dot(tangent), p.dot(bitangent)));
    const start = vertices.length / 3;
    row.forEach((point, i) => add(point, plane[i].x, plane[i].y));
    const inward = centerline[end === 0 ? 1 : end - 1].clone().sub(centerline[end]);
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(plane, [])) {
      const face = row[b].clone().sub(row[a]).cross(row[c].clone().sub(row[a]));
      triangle(start + a, start + b, start + c, face.dot(inward) > 0);
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  mesh.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  if (profileEdges.length) mesh.userData.profileEdges = profileEdges;
  if (panelDiagonals.length) mesh.userData.panelDiagonals = panelDiagonals;
  mesh.computeVertexNormals();
  const normals = mesh.getAttribute("normal");
  for (const [a, b] of seams) {
    const normal = new T.Vector3().fromBufferAttribute(normals, a)
      .add(new T.Vector3().fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);
    normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  return mesh;
}

