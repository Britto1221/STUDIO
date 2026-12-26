# Studio — Phase G.6: Complete Claude Provider Migration & Production Verification Report

**Date:** 2026-12-24  
**Mode:** Offline Verification (`$0.00` live AI spend; no live `ANTHROPIC_API_KEY` smoke test executed).

---

## 1. Updated Provider Call Graph

| Workflow / Route | Current Provider | Status |
|---|---|---|
| Chat (`/api/chat`, `src/app/api/chat/route.ts`) | **Claude** (`claudeGenerateWithTools` + `budgetClaudeCall`) | **Migrated & Verified Offline** |
| Agent Coordinator (`/api/agent/coordinator`, `src/lib/agent/agent-service.ts`) | **Claude** (`createClaudeCoordinatorAdapter`) | **Migrated & Verified Offline** |
| Settings UI (`/app/settings`, `src/app/app/settings/page.tsx`) | **Claude** (`ClaudeConfigPanel`) | **Migrated & Verified Offline** |
| Vision Semantic Helper (`src/lib/claude/vision-analysis.ts`) | **Claude** (`analyzeDrawingWithClaude`) | **Implemented & Verified Offline** |
| Vision Routes (`/api/vision/{analyze,resolve,refine,verify,edit}`) | **Gemini / OpenAI** (`src/lib/gemini/vision.ts`, `layout.ts`, `openai-analysis.ts`) | **Pending Route Cutover** |
| Non-LLM Systems (Three.js, OpenCV, Pascal, `SceneManifest`, `UnifiedSceneRuntime`, `validateGeometry`) | **Deterministic** | **Preserved** |

---

## 2. Model Capability Matrix (`src/lib/claude/registry.ts`)

| Display Name | API Model ID | Supported Efforts | Default Effort | Context Window | Max Output |
|---|---|---|---|---|---|
| **Claude Opus 5.6** | `claude-opus-5-6` | `low`, `medium`, `high` | `low` | 200,000 | 16,384 |
| **Claude Sonnet 5.6** | `claude-sonnet-5-6` | `low`, `medium`, `high` | `medium` | 200,000 | 16,384 |
| **Claude Haiku 5.5** | `claude-haiku-5-5` | `low`, `medium` | `low` | 200,000 | 8,192 |

---

## 3. Migration Coverage Matrix

- **Global & Session Config:** `resolveEffectiveClaudeConfig()` (`sessionOverride > userPreference > default`), `snapshotRequestConfig()`, and `ClaudeConfigPanel` / `ClaudeWorkspaceToolbar` (`src/lib/claude/config.ts`, `src/components/ai/claude-config-controls.tsx`).
- **Budget & Usage:** `budgetClaudeCall()` (`src/lib/gemini/chat-budget.ts`) reserves via `reserve_chat_request` and settles via `finish_vision_request` (`inputTokens + cacheReadTokens + cacheCreationTokens`, `outputTokens`, `estimatedCostUsd`).
- **Security:** `ANTHROPIC_API_KEY` is strictly server-side (`import "server-only"`); zero silent fallback to Gemini, OpenAI, or Luna.

---

## 4. Exact Test Outputs and Exit Codes

- `npx tsc --noEmit` → `EXIT_TSC=0`
- `npx eslint` on all changed TypeScript files → `EXIT_ESLINT=0`
- `npx vitest run tests/unit/claude tests/unit/scene tests/unit/pascal tests/unit/agent` → **19 files passed, 123 tests passed** (`EXIT_VITEST=0`):
  - `tests/unit/claude/claude-migration.test.ts`: 9 passed
  - `tests/unit/claude/chat-route.test.ts`: 2 passed
  - `tests/unit/claude/vision-route.test.ts`: 2 passed
  - `tests/unit/scene/*`: 49 passed
  - `tests/unit/pascal/*`: 12 passed
  - `tests/unit/agent/*`: 49 passed

---

## 5. Remaining Production Blockers
1. **Live `ANTHROPIC_API_KEY` Smoke Test:** Not executed (no live paid API calls authorized/configured in this session).
2. **Vision Route Cutover:** `/api/vision/{analyze,resolve,refine,verify,edit}` (`src/lib/gemini/vision.ts` and `src/lib/gemini/layout.ts`) still invoke legacy Gemini/OpenAI callers and must be switched to `analyzeDrawingWithClaude()` before claiming full application-wide LLM migration.
3. **Database Ledger Attribution:** `reserve_agent_budget` / `finish_vision_request` Postgres RPCs were not modified (no DB migrations executed).
