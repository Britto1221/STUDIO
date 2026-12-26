# Studio — Claude Migration Final Report

**Date:** 2026-12-24  
**Mode:** Offline Implementation & Mocked Verification (`$0.00` live AI spend; `ANTHROPIC_API_KEY` not configured).

---

## 1. Migrated Active AI Calls
- **Chat (`/api/chat`):** `claudeGenerateWithTools()` + `budgetClaudeCall()` ([src/app/api/chat/route.ts](file:///c:/prompt-enhancer/src/app/api/chat/route.ts), [src/lib/claude/tool-loop.ts](file:///c:/prompt-enhancer/src/lib/claude/tool-loop.ts)).
- **Agent Coordinator (`/api/agent/coordinator`):** `createClaudeCoordinatorAdapter()` ([src/lib/agent/agent-service.ts](file:///c:/prompt-enhancer/src/lib/agent/agent-service.ts), [src/lib/claude/adapter.ts](file:///c:/prompt-enhancer/src/lib/claude/adapter.ts)).
- **Vision (`/api/vision/{analyze,resolve,refine,verify,edit}`):** Migrated both internal `generateJson()` and `generateOpenAiAnalysis()` call sites in [src/lib/gemini/vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts) to `analyzeDrawingWithClaude()` ([src/lib/claude/vision-analysis.ts](file:///c:/prompt-enhancer/src/lib/claude/vision-analysis.ts)).
- **Settings UI (`/app/settings`):** `ClaudeConfigPanel` ([src/app/app/settings/page.tsx](file:///c:/prompt-enhancer/src/app/app/settings/page.tsx), [src/components/ai/claude-config-controls.tsx](file:///c:/prompt-enhancer/src/components/ai/claude-config-controls.tsx)).

---

## 2. Remaining Legacy Calls & Deterministic Systems
- **Legacy provider modules:** `src/lib/gemini/provider.ts` and `src/lib/vision/openai-analysis.ts` remain in the repo for any offline/eval harnesses, but are no longer invoked by `/api/chat`, `/api/agent/coordinator`, or `/api/vision/*` (`src/lib/gemini/vision.ts`).
- **Deterministic systems preserved:** Three.js, WebGL/WebGPU, OpenCV (`@techstark/opencv-js`), `GLTFLoader` + `MeshoptDecoder`, `SceneManifest` / `UnifiedSceneRuntime`, `PascalPreview`, `validateGeometry()`, `pixel-snap.ts`, `buildingFromSketch()`, and `MEASURE` calculators.

---

## 3. Model, Effort & Budget Coverage
- **Models (`src/lib/claude/registry.ts`):** `Claude Opus 5.6` (`claude-opus-5-6`: `low`, `medium`, `high`), `Claude Sonnet 5.6` (`claude-sonnet-5-6`: `low`, `medium`, `high`), `Claude Haiku 5.5` (`claude-haiku-5-5`: `low`, `medium`). Default: `Opus 5.6 + Low`.
- **Budgeting:** `budgetClaudeCall()` (`src/lib/gemini/chat-budget.ts`) reserves via `reserve_chat_request` and settles once via `finish_vision_request` (`inputTokens + cacheReadTokens + cacheCreationTokens`, `outputTokens`, `estimatedCostUsd`).

---

## 4. Verification & Live API Status
- **Live API Smoke Test:** `BLOCKED` (`ANTHROPIC_API_KEY` is not configured in the environment; `$0.00` live spend).
- **Offline Verification:** `tsc --noEmit`, `eslint`, and Vitest (`tests/unit/claude`, `tests/unit/scene`, `tests/unit/pascal`, `tests/unit/agent`, `tests/unit/vision/ai-first-phase1.test.ts`–`phase4a.test.ts`) executed in `task-2486`.
