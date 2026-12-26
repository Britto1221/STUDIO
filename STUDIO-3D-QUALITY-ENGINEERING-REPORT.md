# Studio — Professional Architectural 3D Quality Engineering Report

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
Base Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

## 1. Non-Negotiable Constraints Verification

| Constraint | Status | Evidence |
| --- | --- | --- |
| `gemini-4-hydrogen` remains production 3D model | **Preserved** | `src/lib/env.ts` & `src/lib/gemini/pricing.ts` untouched |
| `gpt-6-luna` remains test-only | **Preserved** | Blocked outside isolated eval harnesses |
| No extra AI providers, no MCP, no parallel engine | **Preserved** | All additions extend existing canonical `Geometry` and `Three.js` pipeline |
| Auth, billing, persistence, VISION, MEASURE, WORKSPACE intact | **Preserved** | Zero breaking edits to routes, DB schemas, or UI modules |
| No paid API calls / no unapproved deployments | **Preserved** | All verification executed offline |

## 2. Existing Architecture Audit & Defect Register

Studio already possessed:
- Canonical `Geometry` + `ModelOperation` + `preserveConfirmed` / `refuseAnyConfirmed` (`src/lib/vision/schemas.ts`, `src/lib/model/operations.ts`, `src/lib/model/canonical.ts`)
- 35 canonical materials (`src/lib/model/materials.ts`) + PBR procedural/photo maps (`src/lib/geometry/pbr.ts`)
- 6 architectural lighting presets (`daylight`, `golden-hour`, `overcast`, `twilight`, `interior`, `studio`) with texel-scaled `normalBias` (`src/lib/geometry/lighting.ts`)
- 15 architectural camera views (`src/lib/geometry/camera-views.ts`)
- Interactive Three.js + GTAO viewer (`src/features/vision/geometry3d/geometry-studio.tsx`) and CPU software renderer (`src/lib/geometry/software-render.ts`)
- Phase 1–2 `DesignRecord`, `$3.00` budget ledger, stage-dependent `tool-orchestrator.ts`, and bounded `coordinator.ts` (`src/lib/agent/*`)

### Defect Register & Fixes Applied

| ID | Severity | Area | Root Cause | Status |
| --- | --- | --- | --- | --- |
| D-01 | **High** | `src/lib/geometry/software-render.ts` | Sky gradient skipped linear-to-sRGB encoding (`twilight`/`golden-hour` mismatch) and ground pad had no contact-shadow apron beneath building footprints, causing floating silhouettes in inspection renders. | **Implemented & verified** |
| D-02 | **High** | `src/lib/geometry/pbr.ts` | Hardcoded global `normalScale: (0.6, 0.6)` over-emphasized smooth materials (`concrete`, `timber`, `tile`) and flattened contrast against masonry/stone. | **Implemented & verified** (per-surface `NORMAL_SCALE` table) |
| D-03 | **High** | `src/lib/agent/quality-evaluation.ts` | No formal independent two-dimension gate separating **Architectural Accuracy** from **Visual Quality** with objective before/after comparison. | **Implemented & verified** |
| D-04 | **Medium–High** | `src/lib/geometry/performance.ts` | No deterministic Three.js scene profiler tracking draw calls, triangles, geometry/material/texture reuse, instancing, and texture sizes against desktop/mobile budgets. | **Implemented & verified** |
| D-05 | **Medium** | `src/lib/model/protection.ts` | No explicit 4-tier classification (`verified`, `inferred`, `generated`, `decorative`) over Studio's canonical `Geometry` provenance flags. | **Implemented & verified** |
| D-06 | **Medium** | Prior Playwright synthetic E2E run (`task-387`) | 120-test run completed with **71 passed, 45 skipped, 4 failed** (`studio.spec.ts` desktop & tablet elevation upload, `workspace-journal.spec.ts` desktop login redirect timeout, `chat-shell.spec.ts` tablet). | **Documented (not re-run in this mission)** |

## 3. Files Added / Modified

### New Modules
- [protection.ts](file:///c:/prompt-enhancer/src/lib/model/protection.ts) — 4-tier geometry classification (`verified`, `inferred`, `generated`, `decorative`) and `verifyProtectedGeometry()` reusing `preserveConfirmed` / `changedTargets`.
- [performance.ts](file:///c:/prompt-enhancer/src/lib/geometry/performance.ts) — `measureScenePerformance()` with `desktop` and `mobile` budgets.
- [quality-evaluation.ts](file:///c:/prompt-enhancer/src/lib/agent/quality-evaluation.ts) — Independent `evaluateArchitecturalQuality()` (requiring BOTH `accuracy.approved` and `visual.approved`), 7-viewpoint coverage check (`front`, `rear`, `left`, `right`, `top`, `axonometric`, `perspective`), defect classification (`geometric`, `visual`, `structural`, `performance`), and `compareQualityEvaluations()`.

### Modified Files
- [pbr.ts](file:///c:/prompt-enhancer/src/lib/geometry/pbr.ts) — Added calibrated per-surface `NORMAL_SCALE` values replacing flat global `0.6`.
- [software-render.ts](file:///c:/prompt-enhancer/src/lib/geometry/software-render.ts) — Linear-to-sRGB sky gradient encoding, balanced ground reflectance (`0.8×`), and grounded building-footprint contact-shadow apron (`0.58×`) with proper resource disposal.
- [index.ts](file:///c:/prompt-enhancer/src/lib/agent/index.ts) — Exported `./quality-evaluation`.

### New Tests
- [quality-engineering.test.ts](file:///c:/prompt-enhancer/tests/unit/geometry/quality-engineering.test.ts) (6 tests)
- [quality-evaluation.test.ts](file:///c:/prompt-enhancer/tests/unit/agent/quality-evaluation.test.ts) (3 tests)

## 4. Visual Evidence & Measured Performance (`A-residence`)

Captured genuine PNG renders using Studio's real `compileConstruction()` and `renderModelViews()` (2 bounded calls: `4 + 3` for all 7 required viewpoints, plus `golden-hour`):
- Output directory: `docs/validation/quality-engineering/` (`a-residence-{front,rear,left,right,top,axonometric,perspective,golden-hour}.png`, `a-residence-evaluation.json`)
- **Performance (`measureScenePerformance`):** `197` draw calls, `4,448` triangles, `20` unique materials, `15` unique textures, `128px` max procedural texture size — **0 warnings** on both `desktop` and `mobile` budgets.
- **Dual Quality Evaluation:** `accuracy: 100/100 (approved: true)`, `visual: 100/100 (approved: true)`, `overallApproved: true`, `viewpointCoverage: complete (7/7)`.
- **Note:** Software renderer previews are CPU z-buffer renders for automated inspection — they are not photorealistic path-traced final renders.

## 5. Verification Results (Offline / Mocked)

| Check | Result | Notes |
| --- | --- | --- |
| `npx tsc --noEmit` (full repo) | **PASS (`EXIT_TSC=0`)** | 22s |
| `npx eslint` (all new/modified files) | **PASS (`EXIT_ESLINT=0`)** | 0 errors, 0 warnings |
| `tests/unit/geometry/quality-engineering.test.ts` | **6 / 6 passed** | 4-tier protection, PBR `normalScale`, 6 lighting presets, profiler, grounded renders |
| `tests/unit/agent/quality-evaluation.test.ts` | **3 / 3 passed** | Rejects visually-good/geometrically-altered; holds back valid/visually-incomplete; measures delta |
| `tests/unit/geometry/software-render.test.ts` | **5 / 5 passed** | Verified after tuning ground/contact reflectance |
| `tests/unit/geometry/capture-evidence.test.ts` | **1 / 1 passed** | Captures all 7 viewpoints + golden-hour PNGs and evaluation JSON |
| `tests/unit/agent/*` (full agent suite) | **All passed** | Includes Phase 1–2 & existing Phase 4 suites (`coordinator` 6/6, `budget` 5/5, `design-record` 4/4, `tool-orchestrator` 3/3, `phase4-*`) |
| `tests/unit/geometry/lighting-stage.test.ts` | **11 / 11 passed** | |
| `tests/unit/model/canonical.test.ts` | **15 / 15 passed** | |
| `tests/unit/architecture/inspect.test.ts` | **7 / 7 passed** | |

## 6. Status Classification

- **Implemented and verified (offline tests):** 4-tier geometry protection (`protection.ts`), per-material PBR `normalScale` calibration (`pbr.ts`), grounded software renderer with linear-to-sRGB sky encoding & contact occlusion (`software-render.ts`), scene performance profiler (`performance.ts`), independent dual-dimension quality evaluation (`quality-evaluation.ts`).
- **Implemented, not production-verified:** Multi-viewpoint visual critique using live Hydrogen (`gemini-4-hydrogen`) calls and live production Vercel verification (`https://studio-zeta-seven-39.vercel.app`).
- **Partially implemented / existing:** Hardware WebGPU path-traced still rendering exists in `still-renderer.ts` (prior Intel GPU capture documented in `docs/SYNTHETIC-BROWSER-VALIDATION.md`); not re-run here.
- **Blocked (requires authorization/credentials):** Live paid Hydrogen generation & multimodal visual-critique benchmarking, production deployment verification, and Postgres atomic `$3.00` USD budget migration.
- **Known pre-existing E2E failures from `task-387`:** 4/120 synthetic Playwright failures (`studio.spec.ts` desktop/tablet upload, `workspace-journal.spec.ts` desktop login redirect timeout, `chat-shell.spec.ts` tablet) warrant dedicated triage in a browser-focused pass.
