# Studio AI Architectural Coordinator — Design Record Schema

Status: Implemented (Phase 1)  
Source: [design-record.ts](file:///c:/prompt-enhancer/src/lib/agent/design-record.ts)

## Purpose

The persistent `DesignRecord` (schema version `1`) connects user architectural intent, source drawing observations, design decisions, spatial programs, construction plans, executed tool operations, scene revisions, inspection findings, visual evidence, proposed corrections, and API usage/cost accounting into a single tamper-evident record **without introducing a second geometry representation**.

Canonical 3D geometry remains Studio's existing `Geometry` schema (`src/lib/vision/schemas.ts`).

## Key Separation Principles

1. **Observations vs. Decisions:** `observations` record what was read from uploaded drawings (with `sourceRefId`, `view`, `confidence`, and `competingReadings`). `decisions` record architectural choices with `actor` (`"ai" | "deterministic" | "user"`), `explanation`, `source`, `status`, `affectedElementIds`, `sceneRevision`, and structured `evidence`.
2. **Reused Existing Schemas:**
   - `confirmedFacts` reuses `SpecFact` (`src/lib/vision/schemas.ts`)
   - `spatialProgram` reuses `SpatialProgram` (`src/lib/vision/spatial-program.ts`)
   - `constructionPlan` reuses `ConstructionPlan` (`src/lib/vision/construction-schema.ts`)
   - `revisions[].snapshot` reuses `Geometry` (`src/lib/vision/schemas.ts`)
   - `designRecordToDraftPatch()` bridges into `ArchitecturalDraft` (`src/lib/vision/tools.ts`) for compatibility with existing Studio session persistence.
3. **Integrity & Isolation:** Every mutation helper re-seals the record via `sealDesignRecord()`, computing a SHA-256 `integrityDigest` over `canonicalJson(body)`. `parseDesignRecord()` validates schema, integrity digest, and optionally verifies `userId`, `projectId`, and `conversationId` ownership.

## Schema Overview

| Section | Fields | Purpose |
| --- | --- | --- |
| Identity & Scope | `schemaVersion`, `recordId`, `userId`, `projectId`, `conversationId`, `createdAt`, `updatedAt` | Owner-scoped persistence key |
| Workflow State | `stage`, `status`, `stopReason`, `critiqueCyclesUsed`, `maxCritiqueCycles` | Bounded stage machine state (`maxCritiqueCycles` defaults to `2`) |
| Intent & Inputs | `brief`, `requirements[]`, `drawingReferences[]`, `confirmedFacts[]` | Original brief, structured requirements, source drawing digests, confirmed specs |
| Knowledge Separation | `observations[]`, `unresolvedQuestions[]`, `assumptions[]`, `decisions[]` | Drawing facts kept strictly separate from AI design decisions |
| Planning | `spatialProgram?`, `constructionPlan?` | Reuses existing Studio program & compiler inputs |
| Execution & Revisions | `operations[]`, `sceneRevision`, `revisions[]` | Idempotency-keyed operation log (`operationId`) and restorable `Geometry` checkpoints |
| Evidence | `findings[]`, `visualEvidence[]` | Categorized findings (`measured_defect`, `violated_requirement`, `design_weakness`, `visual_preference`, `unverified_assumption`) deduplicated by `(sceneRevision, signature)` and view captures tied to `sceneRevision` + image SHA-256 |
| Modifications | `proposals[]`, `modifications[]` | Pending/accepted/rejected/applied/failed proposals and modification audit trail |
| Usage & Cost | `usage` | Hard capped `maxBudgetUsd` (<= `$3.00`), `spentUsd`, `reservedUsd`, per-stage token/reasoning/image/retry/latency entries, `liveExecutionAuthorized` |
| Integrity | `integrityDigest` | SHA-256 digest verified on parse and before serialization |

## Revision Restoration & Undo

`restoreDesignRevision(record, currentGeometry, targetRevision, options)` enforces:
1. Target revision has a saved snapshot.
2. Snapshot passes `validateGeometry()`.
3. `preserveConfirmed(currentGeometry, snapshot, removals)` passes — confirmed/observed elements cannot be silently removed.
4. Restored model is written as a new monotonically increasing `revision` (`current + 1`), preserving full history.
5. An accepted decision entry records the restoration provenance.
