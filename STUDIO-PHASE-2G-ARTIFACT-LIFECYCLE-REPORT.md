# STUDIO — PHASE 2G ARTIFACT LIFECYCLE REPORT

## 1. Verified Lifecycle (`tests/e2e/phase2g-ai-to-3d.spec.ts` + Vitest)
- **Creation & Persistence:** Real UUID rows written to `public.artifacts` via `saveArtifact()` (`src/app/api/ask/[endpoint]/route.ts`).
- **Revision Lineage:** Refinement creates `v2` with `parent_id` and `revisionMeta.logicalArtifactId`, grouped cleanly in `/app/artifacts` (`artifacts-library-populated.png`) and selectable in `/app/artifacts/[id]` (`villa-artifact-reopened.png`).
- **Error Handling:** Invalid artifact ID (`/app/artifacts/not-a-uuid`) cleanly renders Not Found.
- **Unit Verified:** `phase23-revision-integrity.test.ts`, `phase26-consecutive-revisions.test.ts`, `phase28-revision-intent.test.ts`.
