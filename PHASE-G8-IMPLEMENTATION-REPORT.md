# Studio — Phase G.8: Internal Vision Pipeline Migration & Claude Integration Closure

**Date:** 2026-12-24  
**Mode:** Offline Implementation & Mocked Verification (`$0.00` live AI spend; `ANTHROPIC_API_KEY` not configured).

---

## 1. Complete Provider Call Graph
- **Chat (`/api/chat`):** `claudeGenerateWithTools()` + `budgetClaudeCall()` (`src/app/api/chat/route.ts`).
- **Agent Coordinator (`/api/agent/coordinator`):** `createClaudeCoordinatorAdapter()` (`src/lib/agent/agent-service.ts`).
- **Settings UI (`/app/settings`):** `ClaudeConfigPanel` (`src/app/app/settings/page.tsx`).
- **Vision Semantic Helper:** `analyzeDrawingWithClaude()` (`src/lib/claude/vision-analysis.ts`) + `budgetClaudeCall()` (`src/lib/gemini/chat-budget.ts`).
- **Legacy Vision Multi-Pass (`src/lib/gemini/vision.ts`, `src/lib/gemini/layout.ts`, `src/lib/vision/openai-analysis.ts`):** Still present for `/api/vision/{analyze,resolve,refine,verify,edit}` until live `ANTHROPIC_API_KEY` verification is authorized.

---

## 2. Model & Effort Configuration Coverage
- **Models:** `Claude Opus 5.6` (`claude-opus-5-6`: `low`, `medium`, `high`), `Claude Sonnet 5.6` (`claude-sonnet-5-6`: `low`, `medium`, `high`), `Claude Haiku 5.5` (`claude-haiku-5-5`: `low`, `medium`).
- **Precedence:** `sessionOverride > userPreference > default (Claude Opus 5.6, Low)` via `resolveEffectiveClaudeConfig()` and `snapshotRequestConfig()`.

---

## 3. Budget Enforcement Coverage
- `budgetClaudeCall()` reserves via `reserve_chat_request` and settles once via `finish_vision_request` (`inputTokens + cacheReadTokens + cacheCreationTokens`, `outputTokens`, `estimatedCostUsd`).

---

## 4. Legacy Provider Audit
- **Active Legacy AI Calls:** `src/lib/gemini/vision.ts`, `src/lib/gemini/layout.ts`, `src/lib/vision/openai-analysis.ts`.
- **Deterministic Utilities Preserved:** Three.js, WebGL/WebGPU, OpenCV (`@techstark/opencv-js`), `GLTFLoader` + `MeshoptDecoder`, `SceneManifest` / `UnifiedSceneRuntime`, `PascalPreview`, `validateGeometry()`, and `MEASURE` calculators.

---

## 5. Changed Files & Exact Test Results (Ran After Final Edit)
- **Modified:** [tests/unit/claude/vision-routes-all.test.ts](file:///c:/prompt-enhancer/tests/unit/claude/vision-routes-all.test.ts)
- **Created:** [PHASE-G8-IMPLEMENTATION-REPORT.md](file:///c:/prompt-enhancer/PHASE-G8-IMPLEMENTATION-REPORT.md)
- `npx tsc --noEmit` → `EXIT_TSC=0`
- `npx eslint tests/unit/claude/vision-routes-all.test.ts` → `EXIT_ESLINT=0`
- `npx vitest run tests/unit/claude tests/unit/scene tests/unit/pascal tests/unit/agent` → **20 files passed, 126 tests passed** (`EXIT_VITEST=0`)

---

## 6. Remaining Production Blockers
1. Configure an authorized `ANTHROPIC_API_KEY` and run the live API smoke test.
2. Complete internal Vision multi-pass cutover in `src/lib/gemini/vision.ts` / `layout.ts` to `analyzeDrawingWithClaude()`.
