/**
 * contours.js — pure polygon math helpers used by geometry.js.
 * No DOM, no three.js dependency.
 */

/**
 * Signed area of a closed polygon (CCW positive, CW negative).
 * points: [[x,y], ...] — implicitly closed (last point need not equal first).
 * @param {Array<[number, number]>} points
 * @returns {number}
 */
export function signedArea(points) {
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % n];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

/**
 * Ray-casting point-in-polygon test. Boundary behavior is unspecified.
 * @param {[number, number]} pt
 * @param {Array<[number, number]>} points
 * @returns {boolean}
 */
export function pointInPolygon(pt, points) {
  const [px, py] = pt;
  let inside = false;
  const n = points.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const crosses =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

const DEGENERATE_AREA_THRESHOLD = 1e-12;

/**
 * Normalize a group of raw closed rings into Contour[]: drop degenerate
 * (near-zero area) rings, classify outer/hole by even-odd containment depth,
 * and unify winding (outer=CCW, hole=CW).
 * @param {Array<Array<[number, number]>>} rings
 * @returns {Array<{points: Array<[number, number]>, isHole: boolean}>}
 */
export function normalizeContours(rings) {
  const kept = rings.filter(
    (ring) => Math.abs(signedArea(ring)) >= DEGENERATE_AREA_THRESHOLD
  );

  return kept.map((ring, i) => {
    const testPoint = ring[0];
    let depth = 0;
    for (let j = 0; j < kept.length; j++) {
      if (j === i) continue;
      if (pointInPolygon(testPoint, kept[j])) depth++;
    }

    const isHole = depth % 2 === 1;
    const area = signedArea(ring);
    const needsReverse = isHole ? area > 0 : area < 0;
    const points = needsReverse ? [...ring].reverse() : ring;

    return { points, isHole };
  });
}
