export interface ArtifactRevisionMeta {
  logicalArtifactId: string;
  revisionNumber: number;
  parentRevisionId: string | null;
}

export interface ArtifactRevisionRecord {
  id: string;
  title: string;
  createdAt: string;
  payload: unknown;
}

export function extractLogicalArtifactId(artifactId: string, payload: unknown): string {
  if (payload && typeof payload === "object" && "revisionMeta" in payload) {
    const meta = (payload as { revisionMeta?: unknown }).revisionMeta;
    if (meta && typeof meta === "object" && "logicalArtifactId" in meta) {
      const id = (meta as { logicalArtifactId?: unknown }).logicalArtifactId;
      if (typeof id === "string" && id.length > 0) return id;
    }
  }
  return artifactId;
}

export function filterRevisionsForArtifact(
  targetId: string,
  targetPayload: unknown,
  candidates: ArtifactRevisionRecord[],
): Array<{ id: string; label: string; createdAt: string; isCurrent: boolean }> {
  const targetLogicalId = extractLogicalArtifactId(targetId, targetPayload);
  const matching = candidates.filter(
    (c) => extractLogicalArtifactId(c.id, c.payload) === targetLogicalId,
  );
  const list = matching.length > 0 ? matching : candidates.filter((c) => c.id === targetId);
  const revisionNumber = (rev: ArtifactRevisionRecord): number | null => {
    const meta = (rev.payload as { revisionMeta?: { revisionNumber?: unknown } } | null)?.revisionMeta;
    return typeof meta?.revisionNumber === "number" ? meta.revisionNumber : null;
  };
  const numbers = list.map(revisionNumber).filter((n): n is number => n !== null);
  const highest = numbers.length > 0 ? Math.max(...numbers) : null;
  return list.map((rev, idx, arr) => {
    const n = revisionNumber(rev);
    return {
      id: rev.id,
      label: n !== null ? `v${n}` : `v${arr.length - idx}`,
      createdAt: rev.createdAt,
      isCurrent: n !== null ? n === highest : idx === 0,
    };
  });
}

export function groupLatestLogicalArtifacts<
  T extends { id: string; payload?: unknown },
>(rows: T[]): Array<T & { revisionCount: number }> {
  const byLogical = new Map<string, T & { revisionCount: number }>();
  for (const row of rows) {
    const logicalId = extractLogicalArtifactId(row.id, row.payload);
    const existing = byLogical.get(logicalId);
    if (!existing) {
      byLogical.set(logicalId, { ...row, revisionCount: 1 });
    } else {
      existing.revisionCount += 1;
    }
  }
  return Array.from(byLogical.values());
}
