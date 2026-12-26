# Studio — End-to-End Workflow Report

## Playwright Workflows Verified (`tests/e2e/studio-complete-workflows.spec.ts`)
- Command: `npx playwright test tests/e2e/studio-complete-workflows.spec.ts --project=desktop`
- Exit Code: `EXIT_PW=0` (`1 passed (2.4m)`)

### Workflow Results
- **Workflow A — Chat:** Logged in -> `/c/new` -> selected `Opus 5.6` -> sent prompt -> received streamed response -> reloaded -> restored conversation. **PASS (Synthetic)**
- **Workflow B — Project:** `/c/projects` -> created `"Initial Villa Project"` -> opened detail -> renamed to `"Renamed Villa Study"` & edited description -> reloaded -> verified persistence -> deleted with confirmation. **PASS**
- **Workflow C — AI-to-3D:** Submitted villa prompt -> clicked artifact preview card -> embedded `/embed/artifacts/:id` -> verified `UnifiedWebGLRenderer` `data-status="ready"`. **PASS (Synthetic)**
- **Workflow D — Refinement:** Requested dark-roof modification -> verified `v2` (`#1c2228`) -> clicked `v1` (`#4a5568`) -> verified parent/revision lineage. **PASS**
- **Workflow E — Navigation & Reliability:** Visited `Creations` (filtered `3d model`), `References`, `Settings` (saved `Dark Theme`), tested Browser Back/Forward, verified `401` on unauthenticated `/api/librechat-fe/projects`, and verified `Artifact not found` on invalid artifact UUID. **PASS**
- **Workflow F — Vision (Live Provider):** Not executed against live external API in offline synthetic run. **EXTERNALLY BLOCKED / SKIPPED OFFLINE**
- **Workflow G — Mobile (`390×844`):** Opened drawer, navigated to `Projects`, verified zero overlap. **PASS**
