# STUDIO — Controlled Wall Extraction Defect Register

**Audit Date:** 2026-12-24  
**Scope:** Stage A filtering, Stage B wall-junction graph, `processOpenCV()` integration, and Stage C readiness across all 4 documented floor-plan fixtures.

---

## 1. Active Blockers Preventing Stage C Canonical Integration

| Defect ID | Severity | Affected Fixture(s) | Visual / Quantitative Evidence | Root Cause | Disposition |
|---|---|---|---|---|---|
| `WE-BLK-01` | **Blocker** | `complex-house.jpg` | ` Eat-in Kitchen` counters, `Family` armchairs, and vanity outlines appear as blue/amber segments in `complex-house-stage-a-b-overlay.png`; `66` dangling endpoints remain. | Built-in cabinetry and furniture lines touching walls merge into the main connected ink component, bypassing `filterWallConnectedComponents()` and pairing as parallel double-lines. | Open — blocks Stage C automatic 3D wall synthesis |
| `WE-BLK-02` | **Blocker** | `tower-house.jpg` | Dashed/thin ceiling coffer beams inside Living/Kitchen and diagonal spiral/angled stair edges remain blue (`121/124` high-conf) in `tower-house-stage-a-b-overlay.png`; `95` dangling ends, `14` ambiguous snaps. | Collinear dashed dashes and radial stair geometry exceed `inkSupport` thresholds or link to walls, causing coffer grids to mimic interior walls. | Open — blocks Stage C automatic 3D wall synthesis |
| `WE-BLK-03` | **Blocker** | `ramsey-house.png` | Inner sheet frame rectangle, title-block dividers, and dual-plan separation remain blue in `ramsey-house-stage-a-b-overlay.png`; `52` dangling ends, `15` ambiguous snaps. | Inset drawing frame margins lie inward from the raster image perimeter (> outer sheet-border margin threshold) and act as long continuous parallel/double lines. | Open — blocks Stage C automatic 3D wall synthesis |
| `WE-BLK-04` | **Structural Gap** | `complex-house.jpg`, `tower-house.jpg`, `ramsey-house.png` | Open door gaps / window breaks leave `66`, `95`, and `52` `endpoint` (`dangling`) terminations instead of closed wall loops with labeled openings. | Authorized scope explicitly prohibits door/window/stair reconstruction or gap bridging that invents opening semantics (`<= tolerancePx` snaps only). | Out of current scope (preserved as `dangling` endpoints rather than guessed) |

---

## 2. Resolved Defects Encountered During Implementation

| Defect ID | Severity | Location | Symptom & Root Cause | Fix & Verification |
|---|---|---|---|---|
| `WE-FIX-01` | High (Resolved) | `src/lib/image-processing/opencv-structural.ts` | Wiring Stage B merged edges originally sliced `evidence.lines` to `.slice(0, 120)`, returning `60` lines for `complex-house.jpg` and breaking `tests/unit/eval/wall-opening-stair-feasibility.test.ts:105` (`<= 30` contract). | Restored `.slice(0, 30)` on `evidence.lines` while exposing the complete Stage B graph via optional `evidence.wallGraph` and `evidence.wallFilterMetrics`. Verified via `wall-opening-stair-feasibility.test.ts` (`EXIT_VITEST=0`). |
| `WE-FIX-02` | Medium (Resolved) | `tests/unit/eval/wall-extraction.test.ts` | Initial Stage C validation helper omitted `ceiling`, `materials`, `roof.pitchDeg`, used string `basis`, and passed `"verified"` directly to `Geometry` wall `provenance` (`tsc` errors TS2322/TS2739/TS2741). | Aligned test fixture with `Geometry` schema (`basis: { kind: "proportional", note }`, `provenance: w.provenance === "verified" ? "observed" : "inferred"`, `ceiling: false`, `materials`, `roof: { kind: "none", pitchDeg: 0 }`). Verified via `npx tsc --noEmit` (`EXIT_TSC=0`). |

---

## 3. Non-Scope Capabilities Explicitly Left Unimplemented

Per project authorization constraints:
- No door, window, or opening detection/cutout generation.
- No staircase geometry synthesis.
- No multi-storey / upper-floor inference (even on multi-plan sheets like `ramsey-house.png`).
- No calibrated real-world scale fabrication.
- No live/paid AI calls (`$0.00` spent).
