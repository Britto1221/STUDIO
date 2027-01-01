import { z } from "zod";

export const ArtifactPathwaySchema = z.enum(["visual_3d", "architectural_3d", "code_html", "document", "image", "other"]);
export type ArtifactPathway = z.infer<typeof ArtifactPathwaySchema>;

export const ArtifactPresentationStateSchema = z.enum(["created_unopened", "updated_unopened", "opened", "stale"]);
export type ArtifactPresentationState = z.infer<typeof ArtifactPresentationStateSchema>;

export const ArtifactValidationStatusSchema = z.enum(["unvalidated", "valid", "failed", "needs_revalidation"]);
export type ArtifactValidationStatus = z.infer<typeof ArtifactValidationStatusSchema>;

export interface ArtifactRevisionPointers {
  latestWorkingRevision: number;
  lastValidatedRevision: number | null;
  lastPersistedRevision: number | null;
  validationStatus: ArtifactValidationStatus;
  dirty: boolean;
}

export interface ArtifactLifecycleRecord {
  artifactId: string;
  conversationId: string | null;
  title: string;
  pathway: ArtifactPathway;
  presentationState: ArtifactPresentationState;
  cardId: string | null;
  openedAtRevision: number | null;
  revisions: ArtifactRevisionPointers;
  updatedAt: string;
  lastValidationSummary?: string;
}

export function createArtifactRecord(input: {
  artifactId: string;
  conversationId: string | null | undefined;
  title: string;
  pathway: ArtifactPathway;
  now?: string;
}): ArtifactLifecycleRecord {
  const normalizedConvId =
    typeof input.conversationId === "string" && input.conversationId.trim().length > 0
      ? input.conversationId.trim()
      : null;
  return {
    artifactId: input.artifactId,
    conversationId: normalizedConvId,
    title: input.title,
    pathway: input.pathway,
    presentationState: "created_unopened",
    cardId: null,
    openedAtRevision: null,
    revisions: {
      latestWorkingRevision: 1,
      lastValidatedRevision: null,
      lastPersistedRevision: null,
      validationStatus: "unvalidated",
      dirty: true,
    },
    updatedAt: input.now ?? new Date().toISOString(),
  };
}

/**
 * Records a content modification. Any modification after a successful validation
 * MUST mark the artifact as requiring revalidation so older test results are never
 * misrepresented as validating the newer revision.
 */
export function recordArtifactModification(
  record: ArtifactLifecycleRecord,
  options: { persist?: boolean; now?: string } = {},
): ArtifactLifecycleRecord {
  const nextRevision = record.revisions.latestWorkingRevision + 1;
  const previouslyValidated = record.revisions.lastValidatedRevision !== null;
  return {
    ...record,
    presentationState:
      record.presentationState === "opened" || record.presentationState === "stale"
        ? "stale"
        : "updated_unopened",
    revisions: {
      latestWorkingRevision: nextRevision,
      lastValidatedRevision: record.revisions.lastValidatedRevision,
      lastPersistedRevision: options.persist ? nextRevision : record.revisions.lastPersistedRevision,
      validationStatus: previouslyValidated ? "needs_revalidation" : "unvalidated",
      dirty: !options.persist,
    },
    updatedAt: options.now ?? new Date().toISOString(),
  };
}

export function recordArtifactPersisted(
  record: ArtifactLifecycleRecord,
  revision: number,
  now = new Date().toISOString(),
): ArtifactLifecycleRecord {
  if (revision > record.revisions.latestWorkingRevision) {
    throw new Error(`Cannot persist revision ${revision} ahead of latest working revision ${record.revisions.latestWorkingRevision}.`);
  }
  return {
    ...record,
    revisions: {
      ...record.revisions,
      lastPersistedRevision: revision,
      dirty: revision < record.revisions.latestWorkingRevision,
    },
    updatedAt: now,
  };
}

export function recordArtifactValidation(
  record: ArtifactLifecycleRecord,
  input: { revision: number; passed: boolean; summary?: string; now?: string },
): ArtifactLifecycleRecord {
  const isLatest = input.revision === record.revisions.latestWorkingRevision;
  return {
    ...record,
    revisions: {
      ...record.revisions,
      lastValidatedRevision: input.passed ? input.revision : record.revisions.lastValidatedRevision,
      validationStatus: isLatest
        ? input.passed
          ? "valid"
          : "failed"
        : record.revisions.lastValidatedRevision === record.revisions.latestWorkingRevision
          ? "valid"
          : "needs_revalidation",
    },
    lastValidationSummary: input.summary,
    updatedAt: input.now ?? new Date().toISOString(),
  };
}

/**
 * Explicit open/present lifecycle step, kept strictly separate from create/update.
 * A conversation card should only be rendered from an opened record.
 */
export function openArtifactInConversation(
  record: ArtifactLifecycleRecord,
  input: { cardId: string; now?: string },
): ArtifactLifecycleRecord {
  return {
    ...record,
    presentationState: "opened",
    cardId: input.cardId,
    openedAtRevision: record.revisions.latestWorkingRevision,
    updatedAt: input.now ?? new Date().toISOString(),
  };
}

export function canRenderArtifactCard(record: ArtifactLifecycleRecord): boolean {
  return (record.presentationState === "opened" || record.presentationState === "stale") && Boolean(record.cardId);
}
