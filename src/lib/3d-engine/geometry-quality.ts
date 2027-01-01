import * as THREE from "three";

export type GeometryQualityCategory = "architecture" | "vehicle" | "furniture";

export interface GeometryQualityAxes {
  semanticCorrectness: number; // 0..100
  geometricQuality: number;    // 0..100
  materialQuality: number;     // 0..100
  visualQuality: number;       // 0..100
  promptAdherence: number;     // 0..100
}

export interface GeometryQualityReport {
  category: GeometryQualityCategory;
  passed: boolean;
  score: number; // 0..100 weighted across all 5 axes
  meshCount: number;
  semanticComponentCount: number;
  axes: GeometryQualityAxes;
  checks: {
    hasRequiredComponents: boolean;
    grounded: boolean;
    nonDegenerate: boolean;
    validNormals: boolean;
    symmetric: boolean;
    reasonableProportions: boolean;
  };
  missingComponents: string[];
  penalties: string[];
  issues: string[];
}

const REQUIRED_SEMANTIC_TOKENS: Record<GeometryQualityCategory, string[]> = {
  architecture: ["wall", "roof", "window", "door"],
  vehicle: ["body", "wheel", "windshield", "headlight", "taillight", "bumper", "grille"],
  furniture: ["seat", "backrest", "cushion", "leg", "armrest", "frame", "ferrule"],
};

const SEMANTIC_ALIASES: Record<string, string[]> = {
  window: ["window", "win-", "glazing"],
};

const EXPECTED_MATERIAL_DIVERSITY: Record<GeometryQualityCategory, number> = {
  architecture: 4,
  vehicle: 4,
  furniture: 3,
};

const EXPECTED_MIN_MESHES: Record<GeometryQualityCategory, number> = {
  architecture: 30,
  vehicle: 24,
  furniture: 16,
};

export function evaluateGeometryQuality(
  root: THREE.Object3D,
  category: GeometryQualityCategory,
  options: { prompt?: string } = {},
): GeometryQualityReport {
  root.updateMatrixWorld(true);

  let meshCount = 0;
  let degenerateMeshes = 0;
  let missingNormals = 0;
  let totalVertices = 0;
  const semanticHits = new Set<string>();
  const materialKeys = new Set<string>();
  const issues: string[] = [];
  const penalties: string[] = [];

  const requiredTokens = REQUIRED_SEMANTIC_TOKENS[category];
  const fullBox = new THREE.Box3();
  const meshBoxes: Array<{ name: string; box: THREE.Box3 }> = [];

  root.traverse((obj) => {
    const nameLower = (obj.name || "").toLowerCase();
    const archRole =
      typeof obj.userData?.archRole === "string" ? obj.userData.archRole.toLowerCase() : "";
    const tokenSource = `${nameLower} ${archRole}`;
    for (const token of requiredTokens) {
      const aliases = SEMANTIC_ALIASES[token] ?? [token];
      if (aliases.some((alias) => tokenSource.includes(alias))) {
        semanticHits.add(token);
      }
    }

    if (obj instanceof THREE.Mesh) {
      meshCount++;
      const geom = obj.geometry as THREE.BufferGeometry;
      const pos = geom.getAttribute("position");
      const norm = geom.getAttribute("normal");
      if (!pos || pos.count < 3) {
        degenerateMeshes++;
        issues.push(`Degenerate geometry on mesh '${obj.name}'`);
      } else {
        totalVertices += pos.count;
      }
      if (!norm || norm.count === 0) {
        missingNormals++;
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const col = "color" in m && m.color instanceof THREE.Color ? m.color.getHexString() : "none";
        const rough = "roughness" in m && typeof m.roughness === "number" ? m.roughness.toFixed(2) : "x";
        const metal = "metalness" in m && typeof m.metalness === "number" ? m.metalness.toFixed(2) : "x";
        const transp = "transparent" in m && m.transparent ? "t" : "o";
        materialKeys.add(`${col}:${rough}:${metal}:${transp}`);
      }

      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        fullBox.union(box);
        meshBoxes.push({ name: obj.name || "unnamed", box });
      }
    }
  });

  const size = new THREE.Vector3();
  fullBox.getSize(size);

  const missingComponents = requiredTokens.filter((t) => !semanticHits.has(t));
  const hasRequiredComponents = missingComponents.length === 0;
  if (!hasRequiredComponents) {
    issues.push(`Missing semantic components for ${category}: ${missingComponents.join(", ")}`);
    penalties.push(`Semantic penalty: missing ${missingComponents.length} required component(s)`);
  }

  const grounded = fullBox.min.y >= -0.06 && fullBox.min.y <= 0.12;
  if (!grounded) {
    issues.push(`Object not grounded cleanly (min.y=${fullBox.min.y.toFixed(3)})`);
    penalties.push(`Grounding penalty: min.y=${fullBox.min.y.toFixed(3)}`);
  }

  const nonDegenerate = meshCount > 0 && degenerateMeshes === 0;
  const validNormals = meshCount > 0 && missingNormals === 0;

  let symmetric = true;
  if (category === "vehicle" || category === "furniture") {
    const centerBias = Math.abs((fullBox.min.x + fullBox.max.x) / 2);
    symmetric = centerBias <= 0.15;
    if (!symmetric) {
      issues.push(`Bilateral symmetry drift on X-axis (center=${centerBias.toFixed(3)})`);
      penalties.push("Symmetry penalty: lateral center drift > 0.15m");
    }
  }

  let reasonableProportions = size.x > 0.2 && size.y > 0.2 && size.z > 0.2;
  if (category === "vehicle") {
    reasonableProportions = size.z > size.x * 1.6 && size.y < size.z * 0.65;
  } else if (category === "furniture") {
    reasonableProportions = size.x >= 0.45 && size.x <= 1.6 && size.y >= 0.55 && size.y <= 1.4;
  } else if (category === "architecture") {
    reasonableProportions = size.x >= 4 && size.z >= 4 && size.y >= 2.5;
  }
  if (!reasonableProportions) {
    issues.push(
      `Unreasonable proportions for ${category}: [${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)}]`,
    );
    penalties.push("Proportion penalty: bounding dimensions outside category envelope");
  }

  // Detect disconnected floating sub-components (parts well above ground with no nearby neighbor below)
  let disconnectedCount = 0;
  for (let i = 0; i < meshBoxes.length; i++) {
    const a = meshBoxes[i];
    if (a.box.min.y <= 0.18) continue;
    let supported = false;
    for (let j = 0; j < meshBoxes.length; j++) {
      if (i === j) continue;
      const b = meshBoxes[j];
      const expanded = b.box.clone().expandByScalar(0.12);
      if (expanded.intersectsBox(a.box)) {
        supported = true;
        break;
      }
    }
    if (!supported) disconnectedCount++;
  }
  if (disconnectedCount > 0) {
    penalties.push(`Connectivity penalty: ${disconnectedCount} disconnected floating mesh(es)`);
  }

  // 1. Semantic correctness
  const semanticCorrectness = Math.round((semanticHits.size / requiredTokens.length) * 100);

  // 2. Geometric quality
  let geometricQuality = 100;
  if (!grounded) geometricQuality -= 25;
  if (!nonDegenerate) geometricQuality -= 25;
  if (!validNormals) geometricQuality -= 15;
  if (!symmetric) geometricQuality -= 15;
  if (!reasonableProportions) geometricQuality -= 20;
  geometricQuality -= Math.min(25, disconnectedCount * 8);
  geometricQuality = Math.max(0, geometricQuality);

  // 3. Material quality
  const targetMats = EXPECTED_MATERIAL_DIVERSITY[category];
  const materialQuality = Math.min(100, Math.round((materialKeys.size / targetMats) * 100));
  if (materialKeys.size < targetMats) {
    penalties.push(`Material diversity penalty: ${materialKeys.size}/${targetMats} distinct PBR materials`);
  }

  // 4. Visual quality (mesh richness + curved tessellation density)
  const targetMeshes = EXPECTED_MIN_MESHES[category];
  const meshDensityScore = Math.min(1, meshCount / targetMeshes);
  const avgVertsPerMesh = meshCount > 0 ? totalVertices / meshCount : 0;
  const tessellationFactor =
    category === "architecture" ? Math.min(1, avgVertsPerMesh / 24) : Math.min(1, avgVertsPerMesh / 48);
  const visualQuality = Math.min(100, Math.round((meshDensityScore * 0.6 + tessellationFactor * 0.4) * 100));
  if (meshCount < targetMeshes) {
    penalties.push(`Visual detail penalty: ${meshCount}/${targetMeshes} meshes`);
  }

  // 5. Prompt adherence
  let promptAdherence = semanticCorrectness;
  if (options.prompt) {
    const tokens = options.prompt
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !["with", "from", "that", "this", "modern", "detailed"].includes(t));
    if (tokens.length > 0) {
      let allNames = "";
      root.traverse((o) => {
        allNames += ` ${(o.name || "").toLowerCase()}`;
      });
      const hits = tokens.filter((t) => allNames.includes(t)).length;
      promptAdherence = Math.round(semanticCorrectness * 0.7 + (hits / tokens.length) * 30);
    }
  }

  const score = Math.round(
    semanticCorrectness * 0.25 +
      geometricQuality * 0.25 +
      materialQuality * 0.15 +
      visualQuality * 0.2 +
      promptAdherence * 0.15,
  );

  const passed =
    hasRequiredComponents &&
    grounded &&
    nonDegenerate &&
    validNormals &&
    reasonableProportions &&
    score >= 80;

  return {
    category,
    passed,
    score,
    meshCount,
    semanticComponentCount: semanticHits.size,
    axes: {
      semanticCorrectness,
      geometricQuality,
      materialQuality,
      visualQuality,
      promptAdherence,
    },
    checks: {
      hasRequiredComponents,
      grounded,
      nonDegenerate,
      validNormals,
      symmetric,
      reasonableProportions,
    },
    missingComponents,
    penalties,
    issues,
  };
}
