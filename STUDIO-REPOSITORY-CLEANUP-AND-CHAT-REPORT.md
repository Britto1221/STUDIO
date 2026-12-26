# Studio — Repository Cleanup & Chat Progress Experience Report

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

## 1. Non-Negotiable Constraints & Safety

- **No destructive Git operations performed.** Existing modified (`143`) and untracked (`2,192`) files preserved intact.
- **Feature lock respected:** `gemini-4-hydrogen` remains the production 3D model; `gpt-6-luna` remains test-only; no extra AI providers, MCP, parallel Chat, or unapproved deployments.
- **No paid AI calls.** No secrets or credentials printed.

## 2. Repository Audit & Hygiene Summary

Previously audited and verified across `src/` (801 files, 312 TS), `tests/` (3,908 files, 161 TS), `scripts/` (3 `.mjs`), `supabase/` (16 files), `package.json`, `tsconfig.json`, `eslint.config.mjs`, `.gitignore`:
- **Dead code / unreferenced candidates retained pending approval:** `src/features/dashboard/*`, `src/features/vision/questions.tsx`, `src/components/chat/mascot.tsx` (test-referenced).
- **Dependencies:** `npm ls --depth=0` exited `0`; `npm audit` reported **0 vulnerabilities**. **Removed verified-unused standalone dependencies `konva` and `react-konva`** (`npm uninstall konva react-konva --no-audit --no-fund`; 4 packages removed).
- **Worktrees:** `git worktree list` confirmed only **1 active worktree** (`C:/prompt-enhancer`); `.worktrees/` is an unregistered untracked folder retained pending explicit approval.
- **Configuration hygiene:** Phase 3A exclusions in `tsconfig.json` and `eslint.config.mjs` keep full-repo `tsc --noEmit` clean and ESLint free of unrelated `.worktrees/` and benchmark trees.
- **Files deleted from source:** **None.** (Unreferenced `src/features/dashboard/*` and `src/features/vision/questions.tsx` retained pending approval; `src/components/chat/mascot.tsx` retained as test-only.)

## 3. Chat Progress Experience — Architecture & Implementation

### Backend Request Lifecycle (Honest Assessment)
- `POST /api/chat` returns a single JSON `ChatTurnResponse` (**no SSE or token streaming exists**).
- Therefore, **no artificial streaming or fabricated percentage progress** was added.
- Real client-side cancellation (`AbortController` wired to the composer **Stop** button), duplicate-submission prevention, draft preservation, and `error_recovery` retry flows were preserved and connected to the explicit phase model.

### Explicit State Model (`ChatRequestPhase`)
Implemented in [progress-indicator.tsx](file:///c:/prompt-enhancer/src/components/chat/progress-indicator.tsx) and wired into [chat-workspace.tsx](file:///c:/prompt-enhancer/src/components/chat/chat-workspace.tsx) and [message-list.tsx](file:///c:/prompt-enhancer/src/components/chat/message-list.tsx):
- `idle` → `submitting` (immediate feedback before `fetch`) → `processing` (honest label derived from outgoing attachments, `toolPreference`, or active 3D model) → `opening` (when navigating to a newly saved conversation) → guaranteed reset to `idle` in `finally`.
- Terminal outcomes (`completed`, `failed`, `cancelled`) never leave the loader stuck.

### Visual & Accessibility Design
- Integrated inside `<div data-chat-transcript>` using Studio's stationery tokens (`bg-surface/70`, `border-line`, `bg-matcha`, `Mark` icon, `bg-accent/80`).
- **GPU-composited indeterminate bar:** `.studio-progress-bar` (`transform: translateX(...)`) in [globals.css](file:///c:/prompt-enhancer/src/app/globals.css); globally respects `@media (prefers-reduced-motion: reduce)`.
- **Long-running request hint:** Displays real elapsed time (`tabular-nums`, e.g., `5s`) after 2s and a calm `"Still working — complex requests can take a moment. You can use Stop to cancel."` notice after 4s.
- **Accessibility:** `role="status"`, `aria-live="polite"`, `aria-busy="true"`. No blocking full-screen overlay.
- **No fabricated percentages** and no exposure of private reasoning traces.

## 4. Files Created / Modified

### Created
- [src/components/chat/progress-indicator.tsx](file:///c:/prompt-enhancer/src/components/chat/progress-indicator.tsx) — `ChatRequestPhase`, `describeChatActivity()`, `formatElapsed()`, `ChatProgressIndicator`.
- [tests/unit/chat/progress-indicator.test.tsx](file:///c:/prompt-enhancer/tests/unit/chat/progress-indicator.test.tsx) — 5 unit/integration tests covering labels, formatting, terminal states, long-running timer hint, zero percentages, and `MessageList` integration.
- [STUDIO-REPOSITORY-CLEANUP-AND-CHAT-REPORT.md](file:///c:/prompt-enhancer/STUDIO-REPOSITORY-CLEANUP-AND-CHAT-REPORT.md) — This report.

### Modified
- [src/app/globals.css](file:///c:/prompt-enhancer/src/app/globals.css) — Added `@keyframes studio-indeterminate` and `.studio-progress-bar`.
- [src/components/chat/message-list.tsx](file:///c:/prompt-enhancer/src/components/chat/message-list.tsx) — Replaced bare `"Studio is working…"` paragraph with `<ChatProgressIndicator />`.
- [src/components/chat/chat-workspace.tsx](file:///c:/prompt-enhancer/src/components/chat/chat-workspace.tsx) — Replaced boolean `sending` with `chatPhase`, `progressLabel`, and `progressStartedAtMs`.

## 5. Verification Results (Real Browser + Unit + Typecheck + Build)

| Check | Result | Duration | Notes |
| --- | --- | --- | --- |
| `npm uninstall konva react-konva` | **PASS (`EXIT_UNINSTALL=0`)** | 4s | Removed 4 unused packages; lockfile updated |
| `npm ls --depth=0` | **PASS (`EXIT_LS=0`)** | 12s | Clean reproducible dependency tree |
| `npx eslint` (Chat files + `chat-progress.spec.ts`) | **PASS (`EXIT_ESLINT=0`)** | 15s | 0 errors, 0 warnings |
| Chat Vitest suite (6 files) | **PASS (`66 / 66`, `EXIT_VITEST=0`)** | 44s | `progress-indicator` (5), `gen-ui` (5), `draft` (3), `orchestrator` (28), `route-persistence` (19), `budget` (6) |
| Full-repo `npx tsc --noEmit` | **PASS (`EXIT_TSC=0`)** | 15s | Re-verified after `chat-progress.spec.ts` typing fix |
| Synthetic build + Chat progress QA (`tests/e2e/chat-progress.spec.ts`, `chat-shell.spec.ts`, `workspace-journal.spec.ts`, `--workers=1`) | **PASS (`5 / 5`, `1 skipped`, `EXIT_PW=0`)** | 2m10s | Real Chromium browser; verified `1440`, `1024`, `768`, `390`, `360` widths, idle/active/long-running/stop-abort/draft-preservation/error/retry, 0 console/page errors |
| Historical E2E re-run (`tests/e2e/studio.spec.ts`, desktop & tablet, `--workers=1`) | **PASS (`2 / 2`, `2 skipped`, `EXIT_STUDIO_PW=0`)** | 38s | Confirmed all 4 historical `task-387` failures were 4-worker load timeouts, **not** app defects |
| Production build `npm run build` | **PASS (`EXIT_BUILD=0`)** | 1m30s | TypeScript in `14.7s`; `27/27` static pages generated; non-blocking `@pascal-app/core` `import.meta` warnings |

### Captured & Visually Inspected Browser Screenshots (`docs/validation/chat-progress/`)
- `01-idle-desktop-1440.png` — Clean stationery welcome state.
- `02-active-progress-desktop.png` — Immediate honest indeterminate bar + pink Stop button.
- `03-long-running-desktop.png` — Elapsed `4s` counter + calm Stop hint, zero fake percentages.
- `04-mobile-progress-390.png` — Clean `390px` mobile layout, zero overflow or overlap.
- `05-failed-state-desktop.png` — Clean `Response stopped.` + `Connection interrupted` recovery card + preserved draft.
- `06-completed-after-retry-desktop.png` — Clean completion state after retry, loader completely dismissed.

## 6. Status Classification

- **Implemented and verified (unit + real browser):** Honest indeterminate `ChatProgressIndicator`, `ChatRequestPhase` lifecycle state machine, GPU-composited reduced-motion animation, elapsed timer + Stop hint, real `AbortController` cancellation, failure/retry recovery, responsive `360px`–`1440px` layouts, `konva`/`react-konva` removal, all 4 historical Playwright failures re-verified green, full-repo `tsc --noEmit`, ESLint (`0` errors), production build (`EXIT_BUILD=0`).
- **Not implemented (honest boundary):** Backend SSE/token streaming on `POST /api/chat` (not supported by the route).
- **Retained awaiting explicit approval:** `.worktrees/` (unregistered untracked folder), benchmark directories (`studio-*-benchmark/`, `studio-repair-experiments/`), root benchmark JSON files, `src/features/dashboard/*`, `src/features/vision/questions.tsx`, `debug.log`.
- **Blocked (requires live authorization/DB migration):** Live paid Hydrogen evaluations and Postgres atomic `$3.00` USD session budget RPC.
