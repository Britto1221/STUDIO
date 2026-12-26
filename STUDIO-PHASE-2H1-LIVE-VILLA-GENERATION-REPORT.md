# STUDIO — PHASE 2H.1 LIVE VILLA GENERATION REPORT

## 1. Live Execution (`tests/unit/3d-engine/phase2h1-live-openrouter.test.ts` Test 2)
- **Model:** `nvidia/nemotron-3.5-super-vl:free` via `handleLibreChatCompletions()` (`HTTP 200`, `74,841 ms`).
- **Usage:** `prompt_tokens: 1923`, `completion_tokens: 2536` (`reasoning_tokens: 1809`), `total_tokens: 4459`, `cost: 0`.
- **Validation & Assembly:** Live response parsed cleanly against `ScenePlan` Zod schema (`category: "residential-architecture"`, `objects: 3`) and assembled into `SceneManifest` via `assembleManifestFromPlan()` (`assets: 3`).
- **Note:** Initial run surfaced a `>60` char `material` string from the LLM; resolved by specifying max 40 chars in the schema prompt guide.
