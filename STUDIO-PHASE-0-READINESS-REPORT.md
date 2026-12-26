# STUDIO — Phase 0 Implementation-Readiness Report & Phase 1 Isolated Proposal

**Date:** 2026-12-24  
**Mode:** Strictly Read-Only Phase 0 Verification (`$0.00` live AI spend; zero `src/`, `tests/`, or DB edits; zero Git mutations).

---

## 1. Git & Working-Tree Baseline (Verified)

- **Branch:** `poc/architectural-engine`
- **HEAD:** `f52fd49ef1b58e444aec02ea23093456aa710461`
- **Staged files:** `0`
- **Modified tracked files (`15`):**
  - `docs/AI-CONTRACTS.md`, `docs/ARCHITECTURE.md`, `docs/COMPLETION-MATRIX.md`, `docs/DEPLOYMENT.md`, `docs/PROGRESS.md`, `docs/acceptance/2026-12-07/studio-execution-follow-up.md`
  - `src/lib/gemini/layout.ts`, `src/lib/gemini/prompts.ts`, `src/lib/gemini/vision.ts`
  - `src/lib/image-processing/opencv-structural.ts`, `src/lib/image-processing/structural-plan.ts`
  - `src/lib/vision/layout-schema.ts`, `src/lib/vision/layout.ts`, `src/lib/vision/requests.ts`
  - `tests/eval/studio-luna-single.test.ts`
- **Untracked entries:** `2,226` (all preserved untouched).

---

## 2. Verified Subsystem Map (Authoritative Codebase State)

| Subsystem | Verified Implementation | Status |
|---|---|---|
| **Pascal Editor** | `@pascal-app/core@1.1.6`, `@pascal-app/nodes@1.1.6`, `@pascal-app/viewer@1.1.6`, `@pascal-app/lingo@0.5.0`. [src/lib/pascal/scene.ts](file:///c:/prompt-enhancer/src/lib/pascal/scene.ts) (`pascalSceneFromGeometry`), [pascal-preview.tsx](file:///c:/prompt-enhancer/src/features/vision/pascal/pascal-preview.tsx), [pascal-lab.tsx](file:///c:/prompt-enhancer/src/features/architecture-lab/pascal-lab.tsx) (`acquireSceneReadOnlyLease()`). | Implemented (Read-Only Preview) |
| **Gemini & Vision** | `PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen"` ([src/lib/env.ts](file:///c:/prompt-enhancer/src/lib/env.ts)), `/luna/i` blocked in prod; [gemini/vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts), [analysis-provider.ts](file:///c:/prompt-enhancer/src/lib/vision/analysis-provider.ts) (`openai` default for drawing analysis or `gemini`). Phases 1–4A implemented. | Implemented & Tested Offline |
| **Geometry & Rendering** | Canonical `Geometry` ([src/lib/vision/schemas.ts](file:///c:/prompt-enhancer/src/lib/vision/schemas.ts)), [building.ts](file:///c:/prompt-enhancer/src/lib/geometry/building.ts), [validate.ts](file:///c:/prompt-enhancer/src/lib/geometry/validate.ts), [reference-scene.ts](file:///c:/prompt-enhancer/src/lib/geometry/reference-scene.ts), [stage-scene.ts](file:///c:/prompt-enhancer/src/lib/geometry/stage-scene.ts), [still-render.ts](file:///c:/prompt-enhancer/src/lib/geometry/still-render.ts), [three-mesh-bvh-webgpu-shim.js](file:///c:/prompt-enhancer/src/lib/geometry/three-mesh-bvh-webgpu-shim.js), [software-render.ts](file:///c:/prompt-enhancer/src/lib/geometry/software-render.ts). | Implemented |
| **BudgetLedger** | [src/lib/agent/budget.ts](file:///c:/prompt-enhancer/src/lib/agent/budget.ts) (`DEFAULT_SESSION_BUDGET_USD = 3.0`, `OVERALL_ALLOWANCE_USD = 11.0`, `AgentProvider = "gemini" | "openai" | "mock"`), [budget-ledger.ts](file:///c:/prompt-enhancer/src/lib/agent/budget-ledger.ts) (`authorizeAgentBudgetSession`, `reserveDatabaseBudget`, `settleDatabaseBudget`), [chat-budget.ts](file:///c:/prompt-enhancer/src/lib/gemini/chat-budget.ts). | Implemented & Tested Offline |
| **Database & Storage** | 17 migrations in `supabase/migrations/` (`20261203000001_init.sql` → `20261209000034_agent_budget_authorize_lock.sql`). Private storage bucket `"studio"` ([src/lib/storage.ts](file:///c:/prompt-enhancer/src/lib/storage.ts)) with owner-scoped `storagePaths` (`${userId}/projects/...`, `${userId}/vision/...`). | Implemented (No new migrations executed) |
| **Chat, MEASURE, WORKSPACE** | `/api/chat` + [orchestrator.ts](file:///c:/prompt-enhancer/src/lib/chat/orchestrator.ts), [chat-workspace.tsx](file:///c:/prompt-enhancer/src/components/chat/chat-workspace.tsx), [artifact-viewer.tsx](file:///c:/prompt-enhancer/src/components/chat/artifact-viewer.tsx); 21 calculators in [registry.ts](file:///c:/prompt-enhancer/src/features/calculators/registry.ts); [projects/actions.ts](file:///c:/prompt-enhancer/src/features/projects/actions.ts). | Implemented |
| **Offline Checks** | `npx tsc --noEmit` (`EXIT_TSC=0`); targeted Vitest (`15` files, `84` tests passed, `EXIT_VITEST=0`). | Verified Offline |

### Notable Codebase Observations / Discrepancies Checked
- `src/lib/scene/` does **not** exist yet — Phase 1 (`src/lib/scene/manifest.ts`) will be a clean, isolated new module with zero risk to existing `Geometry` or `ModelOperation`.
- `src/lib/3d-providers/` does **not** exist yet — Phase 3 (`src/lib/3d-providers/adapter.ts` + offline mock) will likewise be cleanly isolated.
- `BudgetLedger` (`reserveDatabaseBudget` / `settleDatabaseBudget`) currently types `provider` as `"gemini" | "openai" | "mock"`, which already accommodates `"mock"` for offline Phase 3/4 testing without DB schema changes.

---

## 3. Isolated Phase 1 Implementation Proposal (Awaiting Approval)

**Scope:** Create `src/lib/scene/manifest.ts` and `tests/unit/scene/manifest.test.ts` ONLY. Zero edits to `Geometry` (`src/lib/vision/schemas.ts`), Pascal, Gemini, Hydrogen, billing, or DB migrations.

1. **`RepresentationKind` Zod Enum:**
   - Runtime-supported in Phase 1/2: `"canonical-geometry"`, `"glb-mesh"`
   - Declared planned extension points (explicitly marked unsupported at runtime via helper `isSupportedRepresentation(kind)`): `"procedural-terrain"`, `"gaussian-splat"`, `"point-cloud"`
2. **`SceneAssetNode` Zod Schema:**
   - `id`, `category`, `representation` (`RepresentationKind`)
   - `transform`: `{ position: [x,y,z], rotationEulerDeg: [rx,ry,rz], scale: [sx,sy,sz] }` (explicit right-handed Y-up metres convention documented)
   - `bounds`: `{ normalized: { min, max, size }, world?: { min, max, size } }`
   - `provenance` (`"user" | "canonical" | "ai-generated" | "procedural" | "mock"`), `exportable` (`boolean`), `assetMetadata`, `validationStatus` (`"valid" | "warning" | "invalid" | "unverified"`), and optional `canonicalGeometry` (reusing existing `Geometry` schema) or `assetUri` (`string`)
3. **`SceneManifest` Zod Schema & Helpers:**
   - `id`, `version` (`1`), `coordinateSystem` (`"right-handed-y-up"`), `units` (`"m" | "cm" | "mm" | "ft" | "in"`), `assets: SceneAssetNode[]`, `relationships`, `environment`, `dependencies`, `validation`
   - `sceneManifestFromGeometry(geometry: Geometry, options?)` — pure backward-compatible adapter wrapping any existing `Geometry` as a `canonical-geometry` asset node without mutating `Geometry`
   - `validateSceneManifest(input)` — safe Zod parse returning structured errors on unknown representations or invalid transforms/bounds
4. **Offline Verification:**
   - `npx tsc --noEmit`
   - `npx vitest run tests/unit/scene/manifest.test.ts` (valid manifests, invalid/unknown representations, `sceneManifestFromGeometry` backward compatibility)
   - Re-run existing `tests/unit/pascal` to confirm zero regressions.
