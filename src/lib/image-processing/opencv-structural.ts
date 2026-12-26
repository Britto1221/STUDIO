import type cvType from "@techstark/opencv-js";
import { grayscale, lineEnhance, paperCleanup, type Img } from "./ops";
import { prepareSketchPhoto } from "./sketch";
import type { StructuralEvidence, StructuralLine, StructuralRole } from "./structural-plan";
import { buildWallJunctionGraphStageB, filterWallCandidatesStageA } from "./wall-extraction";

type OpenCV = typeof cvType;
type Output = { role: StructuralRole; image: Img };
export type StructuralImages = { outputs: Output[]; evidence: StructuralEvidence; planRegions?: Uint8Array };

/**
 * For photographed sheets: clean the page first, then derive every other reference from the clean
 * sheet so ruled lines and the table do not leak into line art or edge maps.
 */
export function withSketchBase(image: Img, roles: StructuralRole[], removeRuledLines: boolean, run: (base: Img, roles: StructuralRole[]) => StructuralImages): StructuralImages {
  if (!roles.includes("sketch_clean")) return run(image, roles);
  const rest = roles.filter((role) => role !== "sketch_clean");
  const { image: clean, report } = prepareSketchPhoto(image, { removeRules: removeRuledLines });
  const photographed = Boolean(report.ruled || report.page || report.surroundingsRemoved > 0.02);
  if (!photographed) return run(image, rest);
  const result = run(clean, rest);
  result.outputs.unshift({ role: "sketch_clean", image: clean });
  result.evidence.references.unshift("sketch_clean");
  result.evidence.sketch = {
    ruledLinesRemoved: Boolean(report.ruled && removeRuledLines),
    ...(report.ruled ? { ruledLineSpacingPx: report.ruled.spacingPx } : {}),
    surroundingsRemoved: report.surroundingsRemoved > 0.02,
    perspectiveCorrected: Boolean(report.page),
  };
  return result;
}

export function prepareWithoutOpenCV(image: Img, roles: StructuralRole[]): StructuralImages {
  const outputs: Output[] = [];
  if (roles.includes("cleaned") || roles.includes("line_art")) {
    outputs.push({ role: "cleaned", image: lineEnhance(paperCleanup(grayscale(image), 0.65), 0.9) });
  }
  return { outputs, evidence: { source: "canvas", references: outputs.map(({ role }) => role) } };
}

export function processOpenCV(cv: OpenCV, image: Img, roles: StructuralRole[]): StructuralImages {
  const { width, height } = image;
  const resources: { delete(): void }[] = [];
  function track<T extends { delete(): void }>(resource: T): T {
    resources.push(resource);
    return resource;
  }
  const outputs: Output[] = [];
  const evidence: StructuralEvidence = { source: "opencv", references: [] };
  function save(role: StructuralRole, mat: InstanceType<OpenCV["Mat"]>) {
    const rgba = track(new cv.Mat());
    cv.cvtColor(mat, rgba, cv.COLOR_GRAY2RGBA);
    outputs.push({ role, image: { width, height, data: new Uint8ClampedArray(rgba.data) } });
    evidence.references.push(role);
  }

  try {
    const source = track(cv.matFromImageData(image as ImageData));
    const gray = track(new cv.Mat());
    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
    const size = Math.min(width, height);

    if (roles.includes("cleaned")) {
      // Preserve faint pencil strokes in the paper reference. Its binary alternative is separate.
      const cleaned = paperCleanup(grayscale(image), 0.55);
      outputs.push({ role: "cleaned", image: lineEnhance(cleaned, 0.8) });
      evidence.references.push("cleaned");
    }
    let lineArtImg: Img | undefined;
    if ((roles.includes("line_art") || roles.includes("straight_lines")) && size >= 3) {
      const threshold = track(new cv.Mat());
      const block = Math.min(51, Math.max(3, Math.round(size / 50) * 2 + 1), size % 2 ? size : size - 1);
      cv.adaptiveThreshold(gray, threshold, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, block, 5);
      const kernel = track(cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(2, 2)));
      const bridged = track(new cv.Mat());
      // Keep thresholded strokes where closing would shift their positions.
      cv.morphologyEx(threshold, bridged, cv.MORPH_CLOSE, kernel, new cv.Point(0, 0));
      cv.bitwise_or(threshold, bridged, threshold);
      cv.bitwise_not(threshold, threshold);
      if (roles.includes("line_art")) {
        save("line_art", threshold);
        lineArtImg = outputs[outputs.length - 1].image;
      } else {
        const rgba = track(new cv.Mat());
        cv.cvtColor(threshold, rgba, cv.COLOR_GRAY2RGBA);
        lineArtImg = { width, height, data: new Uint8ClampedArray(rgba.data) };
      }
    }
    if ((roles.includes("edge_map") || roles.includes("straight_lines")) && size >= 3) {
      const blurred = track(new cv.Mat());
      const edges = track(new cv.Mat());
      cv.GaussianBlur(gray, blurred, new cv.Size(3, 3), 0.65);
      cv.Canny(blurred, edges, 40, 120);
      if (roles.includes("edge_map")) {
        save("edge_map", edges);
        const contours = track(new cv.MatVector());
        const hierarchy = track(new cv.Mat());
        cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
        let count = 0;
        for (let i = 0; i < contours.size(); i++) {
          const contour = contours.get(i);
          try {
            if (cv.contourArea(contour) > width * height * 0.005) count++;
          } finally {
            contour.delete();
          }
        }
        evidence.majorContourCount = count;
      }

      if (roles.includes("straight_lines")) {
        const detected = track(new cv.Mat());
        const side = Math.max(width, height);
        cv.HoughLinesP(edges, detected, 1, Math.PI / 180, Math.max(15, Math.round(side / 45)), side * 0.04, side * 0.008);
        const coords = detected.data32S;
        const segments = new Array<{ x1: number; y1: number; x2: number; y2: number; length: number }>();
        for (let i = 0; i + 3 < coords.length; i += 4) {
          const [x1, y1, x2, y2] = coords.subarray(i, i + 4);
          segments.push({ x1, y1, x2, y2, length: Math.hypot(x2 - x1, y2 - y1) });
        }
        evidence.straightLineCount = segments.length;
        if (segments.length) {
          segments.sort((a, b) => b.length - a.length);
          const allLines: StructuralLine[] = segments.map(({ x1, y1, x2, y2 }) => ({
            from: [x1 / (width - 1), y1 / (height - 1)],
            to: [x2 / (width - 1), y2 / (height - 1)],
          }));
          if (lineArtImg) {
            const stageA = filterWallCandidatesStageA(allLines, lineArtImg);
            const stageB = buildWallJunctionGraphStageB(stageA.retainedWalls, width, height);
            evidence.wallFilterMetrics = stageA.metrics;
            evidence.wallGraph = stageB;
            evidence.lines = (stageB.walls.length
              ? stageB.walls.map(({ from, to }): StructuralLine => ({ from, to }))
              : allLines).slice(0, 30);
          } else {
            evidence.lines = allLines.slice(0, 30);
          }
          const black = new cv.Scalar(0);
          const lines = track(new cv.Mat(height, width, cv.CV_8UC1, new cv.Scalar(255)));
          for (const { x1, y1, x2, y2 } of segments.slice(0, 300))
            cv.line(lines, new cv.Point(x1, y1), new cv.Point(x2, y2), black, Math.max(1, Math.round(side / 900)));
          save("straight_lines", lines);
        }
      }
    }
    return { outputs, evidence };
  } finally {
    for (const resource of resources.reverse()) resource.delete();
  }
}
