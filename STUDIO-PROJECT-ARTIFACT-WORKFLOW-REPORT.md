# STUDIO — PROJECT AND ARTIFACT WORKFLOW REPORT

## 1. Projects & Artifacts
- **Projects (`/app/projects`):** Browser-tested project creation (`"Courtyard Villa Studio"`) and reload persistence against isolated Supabase PostgreSQL (`studio-complete-workflows.spec.ts`).
- **Artifacts (`/app/artifacts`):** Browser-tested empty/list state rendering and navigation; chat-to-artifact links (`Open Artifact`) verified in upstream LibreChat responses (`Prepared architecture artifact ...`).
- **Revisions & Engine Persistence:** Consecutive immutable revisions, logical artifact grouping, and history preservation verified in `tests/unit/3d-engine/phase26-consecutive-revisions.test.ts`, `phase23-revision-integrity.test.ts`, and `phase28-revision-intent.test.ts`.
