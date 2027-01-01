export interface SourceSection {
  startLine: number;
  endLine: number;
  content: string;
  totalLines: number;
}

export interface TargetedPatch {
  baseRevision: number;
  search: string;
  replace: string;
  expectedOccurrences?: number;
}

export type PatchResult =
  | {
      ok: true;
      content: string;
      nextRevision: number;
      changedChars: number;
      unchangedRatio: number;
      validationIssues: string[];
    }
  | {
      ok: false;
      code: "revision_mismatch" | "precondition_failed" | "ambiguous_target" | "validation_failed";
      error: string;
      rolledBackContent: string;
    };

/** Retrieves only the relevant line slice instead of resending an entire artifact source. */
export function retrieveSourceSection(source: string, startLine: number, endLine: number): SourceSection {
  const lines = source.split(/\r?\n/);
  const s = Math.max(1, Math.min(lines.length, Math.floor(startLine)));
  const e = Math.max(s, Math.min(lines.length, Math.floor(endLine)));
  return {
    startLine: s,
    endLine: e,
    content: lines.slice(s - 1, e).join("\n"),
    totalLines: lines.length,
  };
}

/** Lightweight deterministic validation for HTML/JS artifacts without invoking a model. */
export function validateHtmlArtifactStructure(source: string): string[] {
  const issues: string[] = [];
  const lower = source.toLowerCase();
  if (lower.includes("<html") && !lower.includes("</html>")) {
    issues.push("Unclosed <html> tag.");
  }
  const openScripts = (lower.match(/<script\b/g) ?? []).length;
  const closeScripts = (lower.match(/<\/script>/g) ?? []).length;
  if (openScripts !== closeScripts) {
    issues.push(`Mismatched <script> tags (${openScripts} open, ${closeScripts} close).`);
  }
  const openStyles = (lower.match(/<style\b/g) ?? []).length;
  const closeStyles = (lower.match(/<\/style>/g) ?? []).length;
  if (openStyles !== closeStyles) {
    issues.push(`Mismatched <style> tags (${openStyles} open, ${closeStyles} close).`);
  }
  return issues;
}

/**
 * Applies a targeted patch with base-revision preconditions, exact-occurrence checks,
 * rollback on validation failure, and preserved unchanged source accounting.
 */
export function applyTargetedPatch(input: {
  source: string;
  currentRevision: number;
  patch: TargetedPatch;
  validateHtml?: boolean;
}): PatchResult {
  const { source, currentRevision, patch } = input;
  if (patch.baseRevision !== currentRevision) {
    return {
      ok: false,
      code: "revision_mismatch",
      error: `Patch targets revision ${patch.baseRevision}, but current revision is ${currentRevision}.`,
      rolledBackContent: source,
    };
  }

  if (!patch.search) {
    return {
      ok: false,
      code: "precondition_failed",
      error: "Patch search target must not be empty.",
      rolledBackContent: source,
    };
  }

  const occurrences = source.split(patch.search).length - 1;
  const expected = patch.expectedOccurrences ?? 1;
  if (occurrences === 0) {
    return {
      ok: false,
      code: "precondition_failed",
      error: "Patch precondition failed: target snippet not found in artifact source.",
      rolledBackContent: source,
    };
  }
  if (occurrences !== expected) {
    return {
      ok: false,
      code: "ambiguous_target",
      error: `Expected ${expected} match(es) for patch target, found ${occurrences}.`,
      rolledBackContent: source,
    };
  }

  const updated =
    expected === 1
      ? source.replace(patch.search, () => patch.replace)
      : source.split(patch.search).join(patch.replace);

  const validationIssues = input.validateHtml ? validateHtmlArtifactStructure(updated) : [];
  if (validationIssues.length > 0) {
    return {
      ok: false,
      code: "validation_failed",
      error: `Patch rolled back due to validation issues: ${validationIssues.join(" ")}`,
      rolledBackContent: source,
    };
  }

  const changedChars = Math.abs(updated.length - source.length) + patch.search.length;
  const unchangedRatio = source.length > 0 ? Math.max(0, Math.min(1, 1 - patch.search.length / source.length)) : 0;

  return {
    ok: true,
    content: updated,
    nextRevision: currentRevision + 1,
    changedChars,
    unchangedRatio: Number(unchangedRatio.toFixed(4)),
    validationIssues,
  };
}
