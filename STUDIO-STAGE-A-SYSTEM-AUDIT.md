# STUDIO — Stage A Full System Audit, Dependency Map & Defect Register

**Date:** 2026-12-24  
**Scope:** Strictly read-only Stage A baseline audit of Studio's Pascal integration, AI architectural understanding, coordinator, canonical geometry, rendering, Chat/Vision UI, and persistence.  
**Live AI Spend:** `$0.00` (offline inspection and offline verification only).

---

## 1. Git & Build Baseline

| Metric | Observed Value |
|---|---|
| Branch | `poc/architectural-engine` |
| HEAD | `f52fd49ef1b58e444aec02ea23093456aa710461` |
| Staged files | `0` |
| Unstaged modified files | `15` |
| Untracked entries | `2,226` |
| `npx tsc --noEmit` | Passed (`EXIT_TSC=0`) |
| Offline targeted Vitest (`15` files) | `15 passed (15)`, `84 passed (84)`, `EXIT_VITEST=0` |

### Test Suite Inventory (`tests/`)

| Directory | File Count |
|---|---|
| `tests/unit` | 135 |
| `tests/visual` | 3,718 |
| `tests/fixtures` | 30 |
| `tests/eval` | 25 |
| `tests/e2e` | 15 |
| `tests/mock-supabase` | 9 |
| `tests/phase4-1` | 4 |
| `tests/server-only-stub.ts` | 1 |

---

## 2. Architecture & Dependency Map

### 2.1 Pascal Editor & Scene Graph (`@pascal-app/*`)

- **Installed packages** (`package.json`):
  - `@pascal-app/core@1.1.6`
  - `@pascal-app/nodes@1.1.6`
  - `@pascal-app/viewer@1.1.6`
  - `@pascal-app/lingo@0.5.0`
- **Scene adapter** ([src/lib/pascal/scene.ts](file:///c:/prompt-enhancer/src/lib/pascal/scene.ts)):
  - `pascalSceneFromGeometry(input: Geometry)` converts Studio's canonical `Geometry` (metres via `convertGeometry(input, "m")`) into validated Pascal nodes (`SiteNode`, `BuildingNode`, `LevelNode`, `WallNode`, `DoorNode`, `WindowNode`, `SlabNode`, `ColumnNode`).
  - Unsupported canonical constructs (`wall.facade`, `stairs`, `pergolas`, `forms`, custom `opening_finish`, `facades`) are explicitly collected in `PascalScene.unsupported` rather than silently dropped.
- **UI integration**:
  - [src/features/vision/pascal/pascal-preview.tsx](file:///c:/prompt-enhancer/src/features/vision/pascal/pascal-preview.tsx): Mounts `@pascal-app/viewer` (`Viewer`, `SceneEnvironment`) with `acquireSceneReadOnlyLease()` and `useScene.getState().setScene(...)`. Renders `ExtensionLayer` (from `buildReferenceScene(geometry, { textures: false })`) for unsupported kinds (`form`, `stair`, `pergola`, `wall.facade`).
  - [src/features/architecture-lab/pascal-lab.tsx](file:///c:/prompt-enhancer/src/features/architecture-lab/pascal-lab.tsx): Dev-only lab mounting `Viewer` on `school-plan-a.trace.json` via `buildingFromSketch` -> `pascalSceneFromGeometry` with `acquireSceneReadOnlyLease()`.
  - [src/features/vision/studio.tsx](file:///c:/prompt-enhancer/src/features/vision/studio.tsx#L641-L671): Provides a tab switch between `"3D studio"` (`GeometryStudio`) and `"Pascal preview"` (`PascalPreview`).
  - [src/components/chat/chat-workspace.tsx](file:///c:/prompt-enhancer/src/components/chat/chat-workspace.tsx) & [src/components/chat/artifact-viewer.tsx](file:///c:/prompt-enhancer/src/components/chat/artifact-viewer.tsx): Chat's `FullScreenArtifactViewer` uses Three.js (`buildReferenceScene`) directly and does **not** currently expose `PascalPreview` or interactive Pascal editing.

### 2.2 AI Architectural Understanding & Coordinator

- **Model routing & feature lock** ([src/lib/env.ts](file:///c:/prompt-enhancer/src/lib/env.ts), [src/lib/agent/provider-plan.ts](file:///c:/prompt-enhancer/src/lib/agent/provider-plan.ts), [src/lib/vision/analysis-provider.ts](file:///c:/prompt-enhancer/src/lib/vision/analysis-provider.ts)):
  - `PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen"` (production 3D / design / critique).
  - `isGeminiModelId` explicitly blocks `/luna/i`; `resolveCoordinatorStageTarget` blocks Luna unless `testHarness === true`.
  - Drawing analysis (`visionAnalysisConfig`) defaults to OpenAI (`STUDIO_VISION_PROVIDER || "openai"`) unless `gemini` is explicitly selected, and requires `OPENAI_API_KEY`, `OPENAI_VISION_MODEL`, and explicit token pricing.
- **AI-First Drawing Pipeline (Phases 1–4A implemented & verified offline)**:
  - Phase 1: Extended `LayoutSubPlan`, `LayoutWall`, `LayoutOpening`, `LayoutStair`, `LayoutColumn`, `LayoutExcludedZone` ([src/lib/vision/layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts), [src/lib/gemini/layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts), [src/lib/gemini/prompts.ts](file:///c:/prompt-enhancer/src/lib/gemini/prompts.ts)).
  - Phase 2: Operation-level 1-review budget (`reviewBudgetRemaining = 1`) in `withRecognition()` ([src/lib/gemini/vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts)).
  - Phase 3: Conservative pixel-snap evidence layer ([src/lib/vision/pixel-snap.ts](file:///c:/prompt-enhancer/src/lib/vision/pixel-snap.ts), `LocalEvidence.wallGraphSummary` in [src/lib/vision/requests.ts](file:///c:/prompt-enhancer/src/lib/vision/requests.ts)), gated to `index === 0 && floorSubPlans.length <= 1`.
  - Phase 4A: Sheet-level multi-plan recognition (`LayoutSubPlan.drawingKind`, `floorRank`, `buildingId`, `readingOf()` metadata fix in [src/lib/vision/layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts)).
- **Coordinator & DesignRecord**:
  - [src/lib/agent/coordinator.ts](file:///c:/prompt-enhancer/src/lib/agent/coordinator.ts), [src/lib/agent/design-record.ts](file:///c:/prompt-enhancer/src/lib/agent/design-record.ts), [src/lib/agent/agent-service.ts](file:///c:/prompt-enhancer/src/lib/agent/agent-service.ts), [src/lib/agent/tool-orchestrator.ts](file:///c:/prompt-enhancer/src/lib/agent/tool-orchestrator.ts), [src/app/api/agent/coordinator/route.ts](file:///c:/prompt-enhancer/src/app/api/agent/coordinator/route.ts).
  - Enforces stage allow-lists (`STAGE_ALLOWED_TOOLS`), strips `acknowledge` via `sanitiseToolArgs` unless server-verified `allowConfirmedOverride`, and persists `DesignRecord` + budget ledger.

### 2.3 Canonical Geometry, Operations & Rendering

- **Canonical contract & protection**:
  - [src/lib/model/canonical.ts](file:///c:/prompt-enhancer/src/lib/model/canonical.ts): `isConfirmed`, `confirmedIds`, `preserveConfirmed`, `carryConfirmed`, `applyEdit`.
  - [src/lib/model/operations.ts](file:///c:/prompt-enhancer/src/lib/model/operations.ts): Closed discriminated union `ModelOperation` (`add_room`, `compose_room`, `develop_facade_zone`, `develop_entrance`, `compose_double_height_space`, `add_connecting_bridge`, `compose_architectural_assembly`, `add_wall`, `move_wall_end`, `add_opening`, `set_roof`, `add_stair`, `add_form`, etc.) validated atomically against `validateGeometry()`.
- **3D Rendering**:
  - Interactive Three.js studio: [src/features/vision/geometry3d/geometry-studio.tsx](file:///c:/prompt-enhancer/src/features/vision/geometry3d/geometry-studio.tsx) + [src/lib/geometry/reference-scene.ts](file:///c:/prompt-enhancer/src/lib/geometry/reference-scene.ts) (`buildReferenceScene` with 4 detail levels, PBR materials, `GTAOPass`, `EffectComposer`).
  - Server/agent headless viewpoints: [src/lib/geometry/software-render.ts](file:///c:/prompt-enhancer/src/lib/geometry/software-render.ts) (`renderModelViews`, `renderModelViewsAsync`).

### 2.4 Chat, Vision & Persistence

- **Chat**: [src/app/api/chat/route.ts](file:///c:/prompt-enhancer/src/app/api/chat/route.ts) -> `runChatOrchestrator` ([src/lib/chat/orchestrator.ts](file:///c:/prompt-enhancer/src/lib/chat/orchestrator.ts)) -> [src/lib/vision/tools.ts](file:///c:/prompt-enhancer/src/lib/vision/tools.ts). Uses `generateWithTools` (Gemini) and persists conversation artifacts via `src/features/chat/store.ts`.
- **Projects & Auth**: [src/features/projects/actions.ts](file:///c:/prompt-enhancer/src/features/projects/actions.ts) uses `requireUser()` + Supabase RLS + storage path scoping (`${user.id}/projects/${projectId}/`).

---

## 3. Verification Classification

| Subsystem / Capability | Status | Evidence |
|---|---|---|
| TypeScript compilation (`tsc --noEmit`) | **Verified Offline** | `EXIT_TSC=0` |
| Pascal scene adapter & consistency (`tests/unit/pascal/*`) | **Verified Offline** | 12 tests passed (`scene.test.ts`, `consistency.test.ts`) |
| Agent coordinator, budget, tool orchestrator (`tests/unit/agent/*`) | **Verified Offline** | 49 tests passed across 7 files |
| AI-First Phases 1–4A (`tests/unit/vision/ai-first-phase*.test.ts`) | **Verified Offline** | 23 tests passed across 4 files |
| Interactive Pascal editing (2D/3D edits synced to `Geometry`) | **Not Implemented** | `PascalPreview` & `PascalLab` acquire `acquireSceneReadOnlyLease()` |
| Multi-plan cropping, per-plan geometry & multi-floor assembly (Phase 4B/4C) | **Not Implemented** | Only Phase 4A sheet-level recognition exists |
| Live Hydrogen / Gemini / OpenAI generation & Critique | **Not Verified Here** | `$0.00` live AI budget in Stage A |
| Full Playwright E2E & Deployed Vercel production | **Not Verified Here** | Not executed in Stage A |

---

## 4. Prioritised Defect & Gap Register

| Priority | ID | Area | Finding | Impact |
|---|---|---|---|---|
| **P0** | `GAP-01` | Pascal Editor | `PascalPreview` (`src/features/vision/pascal/pascal-preview.tsx`) and `PascalLab` use `acquireSceneReadOnlyLease()` and `selectionManager="custom"`. There is no interactive Pascal editing mode or reverse sync (`PascalScene` -> canonical `Geometry` / `ModelOperation`). | Users cannot interactively edit walls/openings/slabs/levels inside Pascal and preserve those edits in Studio's canonical model & undo stack. |
| **P0** | `GAP-02` | Multi-Plan (Phase 4B/4C) | Phase 4A classifies `subPlans` on a sheet, but `withRecognition()` still gates `snapLayoutToEvidence()` to `floorSubPlans.length <= 1` and does not crop/separate individual floor plans or assemble multi-storey `Geometry` from multiple sub-plans. | Multi-floor architectural sheets cannot yet be reconstructed into stacked, aligned multi-storey 3D models. |
| **P1** | `GAP-03` | Unified Viewer / Chat Handoff | Chat's `FullScreenArtifactViewer` (`src/components/chat/artifact-viewer.tsx`) only renders Three.js (`buildReferenceScene`) and has no switch to `PascalPreview` or "Open in Studio / Pascal Editor" flow preserving conversation artifact state. | Chat-generated 3D models and Vision's Pascal preview are siloed. |
| **P1** | `GAP-04` | Pascal Extension Sync | `ExtensionLayer` renders `form`, `stair`, `pergola`, and `wall.facade` as read-only Three.js meshes inside Pascal's `Viewer`, with no selection/transform bridge to `onSelectElement` or `ModelOperation`. | Custom architectural forms and stairs cannot be selected or adjusted in the Pascal view. |
| **P2** | `GAP-05` | Repository Hygiene | Working tree has `15` unstaged modified files and `2,226` untracked entries (prior reports, artifacts, test outputs). | Needs careful selective scoping during implementation stages so unrelated user files remain untouched. |
