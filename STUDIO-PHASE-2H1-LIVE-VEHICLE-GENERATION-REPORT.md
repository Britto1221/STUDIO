# STUDIO — PHASE 2H.1 LIVE VEHICLE GENERATION REPORT

## 1. Live Execution (`tests/unit/3d-engine/phase2h1-live-openrouter.test.ts` Test 3)
- **Model:** `nvidia/nemotron-3.5-super-vl:free` via `handleLibreChatCompletions()` (`HTTP 200`, `20,686 ms`).
- **Validation & Assembly:** Live response parsed cleanly against `ScenePlan` Zod schema (`category: "vehicle"`, `objects: 1`) and assembled into `SceneManifest` via `assembleManifestFromPlan()` (`assets: 1`).
