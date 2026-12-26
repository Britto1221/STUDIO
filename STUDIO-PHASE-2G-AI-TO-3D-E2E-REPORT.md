# STUDIO — PHASE 2G AI-TO-3D E2E REPORT

## 1. Scenarios Verified (`tests/e2e/phase2g-ai-to-3d.spec.ts`, `EXIT_PW=0`)
- **Scenario 1 (Architectural Villa):** Submitted villa prompt in `/c/new`, persisted real `3d_model` artifact `<uuid>`, verified reload & reopening in `/app/artifacts/<uuid>`.
- **Scenario 2 (Sports Car):** Submitted sports car prompt in `/c/new`, verified `Prepared vehicle artifact`, verified logical artifact card in `/app/artifacts` (`artifacts-library-populated.png`).
- **Scenario 3 (Refinement & Revisions):** Submitted follow-up refinement in villa conversation, verified `v2 (Current)` and `v1` revision buttons rendered in `/app/artifacts/<uuid>` (`villa-artifact-reopened.png`).
- **Legacy E2E Migration:** Updated `tests/e2e/phase43-workspace-3d.spec.ts` and `tests/e2e/phase44-ai-to-3d.spec.ts` to current `LibreChatStudioShell` + `/c/new` + `/app/artifacts/<uuid>` flow; both passed (`EXIT_PW=0`).
- **Boundary:** Deterministic local coordinator (`OPENROUTER_API_KEY=False`).
