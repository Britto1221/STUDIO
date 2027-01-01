import type { ProjectContextInput, SceneContextInput } from "./types";

export function formatAuthoritativeProjectAndSceneBlock(params: {
  userId?: string;
  project?: ProjectContextInput;
  scene?: SceneContextInput;
}): {
  blockText: string | null;
  projectIncluded: boolean;
  sceneIncluded: boolean;
  warnings: string[];
} {
  const { userId, project, scene } = params;
  const warnings: string[] = [];
  const lines: string[] = [];
  let projectIncluded = false;
  let sceneIncluded = false;

  if (project) {
    if (
      project.ownerUserId &&
      userId &&
      project.ownerUserId !== userId
    ) {
      warnings.push("Rejected unauthorized project context access.");
      return { blockText: null, projectIncluded: false, sceneIncluded: false, warnings };
    }
    projectIncluded = true;
    lines.push(
      `[Authoritative Project Context: id=${project.projectId}${project.projectName ? `, name="${project.projectName}"` : ""}]`,
    );
    if (project.instructions) {
      lines.push(`Project Instructions: ${project.instructions.slice(0, 600)}`);
    }
    if (project.constraints && project.constraints.length > 0) {
      lines.push(`Project Constraints: ${project.constraints.slice(0, 8).join("; ")}`);
    }
  }

  if (scene) {
    sceneIncluded = true;
    const revPart =
      scene.activeArtifactId
        ? `activeArtifact=${scene.activeArtifactId}${scene.activeRevisionNumber ? ` (v${scene.activeRevisionNumber})` : ""}`
        : "no active artifact";
    const prevPart =
      scene.previousRevisionIds && scene.previousRevisionIds.length > 0
        ? `; previousRevisions=${scene.previousRevisionIds.join(",")}`
        : "";
    lines.push(`[Authoritative 3D Scene State (takes precedence over older chat): ${revPart}${prevPart}]`);

    if (scene.designRecordSummary) {
      const dr = scene.designRecordSummary;
      lines.push(
        `DesignRecord ${dr.recordId} (v${dr.version}): decisions=[${dr.decisions.slice(0, 6).join("; ")}]; constraints=[${dr.constraints.slice(0, 6).join("; ")}]${dr.openQuestions.length ? `; openQuestions=[${dr.openQuestions.slice(0, 4).join("; ")}]` : ""}`,
      );
    }

    if (scene.sceneManifestSummary) {
      const sm = scene.sceneManifestSummary;
      lines.push(
        `SceneManifest (${sm.category}): "${sm.title}"${sm.dimensionsLabel ? `, dimensions=${sm.dimensionsLabel}` : ""}${sm.elementCount ? `, elements=${sm.elementCount}` : ""}${sm.materials?.length ? `, materials=[${sm.materials.slice(0, 6).join(", ")}]` : ""}`,
      );
    }
  }

  return {
    blockText: lines.length > 0 ? lines.join("\n") : null,
    projectIncluded,
    sceneIncluded,
    warnings,
  };
}
