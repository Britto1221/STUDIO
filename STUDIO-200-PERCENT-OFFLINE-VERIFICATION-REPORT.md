# Studio — Offline Verification & Engine Integrity Audit Report

**Date:** 2026-12-24  
**Mode:** Strictly Offline (`$0.00` live AI spend; zero outbound network calls).

---

## A. Executive Summary
Studio's offline 3D generation, scene manifest, canonical geometry, software rendering, quality evaluation, and targeted refinement pipelines were independently audited and verified.

## B. Repository Audit & C. Capability Matrix

| Capability | Status | Evidence |
|---|---|---|
| `ScenePlan` Zod validation (10 categories + limits) | **VERIFIED** | Rejects empty, unknown-category, and `>100`-object plans (`offline-audit.test.ts`). |
| Canonical Geometry (`buildingFromSketch`, `validateGeometry`) | **VERIFIED** | Real `school-plan-a.trace.json` builds valid `Geometry` (`offline-audit.test.ts`). |
| `UnifiedSceneRuntime` + `CanonicalGeometryAdapter` | **VERIFIED** | Loads `SceneManifest`, builds real `THREE.Mesh`es, disposes cleanly. |
| Offline Software Rendering (`renderModelViews`) | **VERIFIED** | Produces valid PNG (`iVBORw0KGgo...`) with zero `fetch` calls. |
| `evaluateSceneQuality()` (10 weighted criteria) | **VERIFIED (Metadata/Bounds)** | Enforces `QUALITY_ACCEPTANCE_THRESHOLD = 0.75`, detects missing/invalid/floating objects. **Limitation:** Does not inspect rendered PNG pixels. |
| `refineManifestDefects()` | **VERIFIED** | Grounds floating objects to `y = 0` and is idempotent on re-run. |
| Live Claude API (`ANTHROPIC_API_KEY`) | **BLOCKED BY ENVIRONMENT** | `ANTHROPIC_API_KEY` not configured. |

## D–J. Evidence Summary
- **Geometry & Rendering:** Verified real `BufferGeometry` vertex counts `> 0` and real PNG output from `renderModelViews()` with `vi.spyOn(globalThis, "fetch")` confirming 0 outbound network requests.
- **Quality & Refinement:** Verified missing object (`completeness` error, `accepted: false`), invalid geometry (`geometry` error, `accepted: false`), floating object (`proportions` warning -> grounded to `min[1] = 0` -> idempotent).
- **Security & Limits:** `ScenePlan` enforces `min(1).max(100)` objects; `SceneManifest` enforces `max(500)` assets and `RUNTIME_SUPPORTED_REPRESENTATIONS = ["canonical-geometry"]`.

## K. Regression Results (Ran After Final Edit)
- `npx tsc --noEmit` → `EXIT_TSC=0`
- `npx eslint src/lib/3d-engine tests/unit/3d-engine/offline-audit.test.ts` → `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine tests/unit/claude tests/unit/scene tests/unit/pascal tests/unit/agent` → **22 files passed, 131 tests passed** (`EXIT_VITEST=0`)

## L. Remaining Limitations
1. `evaluateSceneQuality()` inspects `SceneManifest` metadata/bounds rather than rendered PNG pixels.
2. Live `ANTHROPIC_API_KEY` end-to-end generation is blocked by missing credentials.

## M. Final Verdict
**CONDITIONAL PASS — OFFLINE VERIFIED WITH LIMITATIONS**
