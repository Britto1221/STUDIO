import sharp from "sharp";

export type VisualFinding = {
  id: string;
  criterion:
    | "object-visibility"
    | "lighting-and-shadows"
    | "composition-and-framing"
    | "material-consistency"
    | "visual-artifacts";
  severity: "error" | "warning" | "note";
  description: string;
  evidence: string;
  affectedRegion: "full-frame" | "center" | "border";
  recommendedCorrection: string;
  confidence: number;
  correctableWithExistingTools: boolean;
};

export type PixelMetrics = {
  width: number;
  height: number;
  nonBackgroundRatio: number;
  meanLuminance: number;
  luminanceStdDev: number;
  colorDiversity: number;
};

export type VisualEvaluationReport = {
  inspectedPixels: true;
  metrics: PixelMetrics;
  findings: VisualFinding[];
  visualScore: number;
  accepted: boolean;
};

/**
 * Evaluates actual rendered PNG bytes using `sharp` raw pixel decoding.
 * Completely separate from metadata-based `evaluateSceneQuality()`.
 */
export async function evaluateRenderedPng(pngBuffer: Buffer): Promise<VisualEvaluationReport> {
  const { data, info } = await sharp(pngBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const totalPixels = Math.max(1, width * height);

  // Sample top-left corner as background reference
  const bgR = data[0];
  const bgG = data[1];
  const bgB = data[2];

  let nonBg = 0;
  let lumSum = 0;
  const luminances = new Float32Array(totalPixels);
  const quantizedColors = new Set<number>();

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    if (Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB) > 12) {
      nonBg += 1;
    }
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    luminances[i] = lum;
    lumSum += lum;
    quantizedColors.add(((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5));
  }

  const meanLuminance = lumSum / totalPixels;
  let varSum = 0;
  for (let i = 0; i < totalPixels; i++) {
    const d = luminances[i] - meanLuminance;
    varSum += d * d;
  }
  const luminanceStdDev = Math.sqrt(varSum / totalPixels);
  const nonBackgroundRatio = nonBg / totalPixels;
  const colorDiversity = Math.min(1, quantizedColors.size / 64);

  const findings: VisualFinding[] = [];
  if (nonBackgroundRatio < 0.02) {
    findings.push({
      id: "vis-empty-render",
      criterion: "object-visibility",
      severity: "error",
      description: "Rendered image appears nearly blank or missing visible geometry.",
      evidence: `nonBackgroundRatio=${nonBackgroundRatio.toFixed(4)} (< 0.02)`,
      affectedRegion: "full-frame",
      recommendedCorrection: "Reframe camera or verify scene geometry visibility.",
      confidence: 0.95,
      correctableWithExistingTools: true,
    });
  }
  if (meanLuminance < 0.08 || meanLuminance > 0.96) {
    findings.push({
      id: "vis-lighting-extreme",
      criterion: "lighting-and-shadows",
      severity: "warning",
      description: "Rendered image lighting is either too dark or overexposed.",
      evidence: `meanLuminance=${meanLuminance.toFixed(3)}`,
      affectedRegion: "full-frame",
      recommendedCorrection: "Adjust lightingPreset or exposure in sceneSettings.",
      confidence: 0.85,
      correctableWithExistingTools: true,
    });
  }
  if (luminanceStdDev < 0.03) {
    findings.push({
      id: "vis-low-contrast",
      criterion: "material-consistency",
      severity: "warning",
      description: "Rendered image has very low tonal contrast.",
      evidence: `luminanceStdDev=${luminanceStdDev.toFixed(4)}`,
      affectedRegion: "center",
      recommendedCorrection: "Increase directional lighting contrast or material variation.",
      confidence: 0.8,
      correctableWithExistingTools: true,
    });
  }

  const visualScore = Number(
    Math.max(
      0,
      Math.min(
        1,
        0.4 * Math.min(1, nonBackgroundRatio * 5) + 0.3 * Math.min(1, luminanceStdDev * 5) + 0.3 * colorDiversity,
      ),
    ).toFixed(4),
  );

  return {
    inspectedPixels: true,
    metrics: {
      width,
      height,
      nonBackgroundRatio: Number(nonBackgroundRatio.toFixed(4)),
      meanLuminance: Number(meanLuminance.toFixed(4)),
      luminanceStdDev: Number(luminanceStdDev.toFixed(4)),
      colorDiversity: Number(colorDiversity.toFixed(4)),
    },
    findings,
    visualScore,
    accepted: findings.every((f) => f.severity !== "error") && visualScore >= 0.4,
  };
}
