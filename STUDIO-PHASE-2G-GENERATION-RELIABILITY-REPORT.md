# STUDIO — PHASE 2G GENERATION RELIABILITY REPORT

## 1. Failure & Recovery Verification
- **Unit & Integration Tested (`tests/unit/3d-engine/`):**
  - Unsupported model rejection (`400`, `phase2d1-hardening.test.ts`).
  - Generation-scoped cancellation (`active-generations.ts`, `phase2d-upstream-lifecycle.test.ts`) prevents false assistant completion persistence.
  - Sequential & concurrent 3D workflow failure recovery (`multi-workflow.test.ts`, `offline-audit.test.ts`).
- **Browser Verified:** Reload during conversation/artifact viewing preserves persisted state; invalid artifact ID renders Not Found cleanly (`phase2g-ai-to-3d.spec.ts`).
