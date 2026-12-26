# Studio — Phase G.7: Complete Claude Migration & Production Readiness Report

**Date:** 2026-12-24  
**Mode:** Offline Implementation & Mocked Verification (`$0.00` live AI spend; `ANTHROPIC_API_KEY` not configured).

---

## 1. Executive Summary
- **Chat (`/api/chat`)**, **Agent Coordinator (`/api/agent/coordinator`)**, **Settings UI (`/app/settings`)**, and **Provider-Neutral Budgeting (`budgetClaudeCall`)** are wired to the centralized Claude provider (`src/lib/claude/`) and verified offline (`tsc --noEmit` = `0`, `eslint` = `0`, Vitest = `20` files / `125` tests passed).
- **Live API Smoke Test:** `BLOCKED` (`ANTHROPIC_API_KEY` is not set in the environment).
- **Vision Routes (`/api/vision/{analyze,resolve,refine,verify,edit}`):** Handler exports and `analyzeDrawingWithClaude()` are verified, while `src/lib/gemini/vision.ts` and `src/lib/gemini/layout.ts` still retain their multi-pass Gemini/OpenAI internal calls until live `ANTHROPIC_API_KEY` verification is authorized.

---

## 2. Files Created, Modified, and Removed (Phase G.7)
- **Created:** [tests/unit/claude/vision-routes-all.test.ts](file:///c:/prompt-enhancer/tests/unit/claude/vision-routes-all.test.ts)
- **Created:** [PHASE-G7-IMPLEMENTATION-REPORT.md](file:///c:/prompt-enhancer/PHASE-G7-IMPLEMENTATION-REPORT.md)
- **Removed:** None.

---

## 3. Complete Vision Migration Matrix

| Route | Handler | Current Status |
|---|---|---|
| `/api/vision/analyze` | `analyzeVision` (`src/lib/gemini/vision.ts`) | Exported & tested; internal multi-pass Gemini/OpenAI calls pending live Claude cutover |
| `/api/vision/resolve` | `resolveVision` (`src/lib/gemini/vision.ts`) | Exported & tested; internal Gemini calls pending live Claude cutover |
| `/api/vision/refine` | `refineVision` (`src/lib/gemini/vision.ts`) | Exported & tested; internal Gemini calls pending live Claude cutover |
| `/api/vision/verify` | `verifyVision` (`src/lib/gemini/vision.ts`) | Exported & tested; internal Gemini calls pending live Claude cutover |
| `/api/vision/edit` | `editVision` (`src/lib/gemini/vision.ts`) | Exported & tested; internal Gemini calls pending live Claude cutover |

---

## 4. Gemini / OpenAI Dependency Audit
1. **Active Production AI Dependencies (Pending Final Vision Cutover):** `src/lib/gemini/vision.ts`, `src/lib/gemini/layout.ts`, `src/lib/vision/openai-analysis.ts`.
2. **Migrated to Claude:** `src/app/api/chat/route.ts` (`claudeGenerateWithTools` + `budgetClaudeCall`), `src/lib/agent/agent-service.ts` (`createClaudeCoordinatorAdapter`), `src/app/app/settings/page.tsx` (`ClaudeConfigPanel`).
3. **Deterministic Utilities Preserved:** Three.js, WebGL/WebGPU, OpenCV (`@techstark/opencv-js`), `GLTFLoader` + `MeshoptDecoder`, `SceneManifest` / `UnifiedSceneRuntime`, `PascalPreview`, `validateGeometry()`, and `MEASURE` calculators.

---

## 5. Claude Model Capability Matrix (`src/lib/claude/registry.ts`)
- **Claude Opus 5.6** (`claude-opus-5-6`): `low`, `medium`, `high` (default: `low`)
- **Claude Sonnet 5.6** (`claude-sonnet-5-6`): `low`, `medium`, `high` (default: `medium`)
- **Claude Haiku 5.5** (`claude-haiku-5-5`): `low`, `medium` (default: `low`)

---

## 6. Model & Effort Selection, Budget & Security Verification
- `resolveEffectiveClaudeConfig()` enforces `sessionOverride > userPreference > default`.
- `snapshotRequestConfig()` freezes `{ modelId, effort }` per request.
- `budgetClaudeCall()` reserves via `reserve_chat_request` and settles once via `finish_vision_request`.
- `ANTHROPIC_API_KEY` is strictly server-side (`import "server-only"`); zero silent fallback to Gemini, OpenAI, or Luna.

---

## 7. Exact Test Results (Ran After Final Edit)
- `npx tsc --noEmit` → `EXIT_TSC=0`
- `npx eslint tests/unit/claude/vision-routes-all.test.ts` → `EXIT_ESLINT=0`
- `npx vitest run tests/unit/claude tests/unit/scene tests/unit/pascal tests/unit/agent` → **20 files passed, 125 tests passed** (`EXIT_VITEST=0`)

---

## 8. Live API Smoke-Test Results
- **Status:** `BLOCKED` (`ANTHROPIC_API_KEY` is not configured in the environment; `$0.00` live spend).

---

## 9. Remaining Blockers & Production-Readiness Verdict
1. Configure an authorized `ANTHROPIC_API_KEY` and run the live API smoke test.
2. Complete internal Vision multi-pass cutover in `src/lib/gemini/vision.ts` / `layout.ts` to `analyzeDrawingWithClaude()`.
3. **Verdict:** **NOT YET PRODUCTION-READY** for full-app Claude cutover until the two blockers above are resolved.
