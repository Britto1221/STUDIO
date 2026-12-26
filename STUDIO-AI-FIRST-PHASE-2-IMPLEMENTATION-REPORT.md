# STUDIO — AI-First Architectural Understanding: Phase 2 Implementation Report

**Final Decision:** **`PHASE 2 IMPLEMENTED AND VALIDATED`**  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**AI API Spend:** `$0.00` (offline mocked Gemini tests only)

---

## 1. Previous Recognition Lifecycle vs Phase 2 Integration

- **Previous behavior:** `withRecognition()` ([vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts)) called `readLayout()` once per plan reference and ran `planLayout()`. If `layout.rooms.length === 0` (or had `open_end` / unenclosed spaces), it never invoked `reviewCall()` or `applyReview()` ([layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts)), immediately falling back to label-by-label `recogniseDrawing()`.
- **Phase 2 integration:** Wired `reviewCall()` + `applyReview()` directly inside `withRecognition()` immediately after initial `planLayout()` when review triggers are met.

---

## 2. Review Trigger Conditions & Bounded Policy

- **Exact Trigger Conditions (`needsLayoutReview`):**
  1. `initialLayout.rooms.length === 0` (or `no_rooms` issue)
  2. `open_end` (wall ends without meeting another wall)
  3. `several_names` (multiple room names in one enclosed space → missing partition)
  4. `label_outside` (label pointing outside enclosed spaces)
  - Complete layouts (`rooms.length > 0` and none of the above issues) trigger **0** reviews.
- **Bounded Review Budget & Timeouts:**
  - **Maximum 1 automatic review call** per plan reference (`remaining >= 1 && calls - 1 >= 1`).
  - Zero recursive review calls, zero retries on timeout/provider error/invalid schema.
  - Uses existing `passes.layout` (`passModelCall`) timeout, `AbortSignal`, reservation ledger, and HMAC response sealing.
- **Review Context Supplied (`ReviewContext`):**
  - Preserves original `initialLayout` (labels, walls overlayed in red with blue IDs), detected layout `issues`, `excludedZoneCount`, and `confirmedLabels` from `analysis.elements` (`provenance === "confirmed"`).

---

## 3. Safe Validation, Protected Geometry & Failure Handling

- **`applyReview()` hardening ([layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts)):**
  - Validates review output via `WireReview.parse()` (`.finite()` coordinates, rejects `"confirmed"` provenance).
  - Preserves Phase 1 metadata on kept walls, openings, stairs, `columns`, `excludedZones`, and `subPlans`.
  - Drops zero-length `missingWalls` (`< 1e-4`) and blocks `missingWalls` whose midpoint falls inside a high-confidence `excludedZones` region.
  - Normalizes new review wall provenance via `normalizeProvenance(m.provenance ?? "inferred", m.confidence) ?? "inferred"`.
- **Destructive / Failed Review Rejection:**
  - If `added === 0 && removed === 0`, keeps `initialLayout` and notes `"(reviewed: no wall changes applied)"`.
  - If `initialLayout.rooms.length > 0` and `revisedLayout.rooms.length === 0`, **rejects** the destructive review and retains `initialLayout` (`"(review rejected: revised walls enclosed no spaces; initial reading kept)"`).
  - On timeout, provider error, or invalid schema, catches safely, retains `initialLayout`, and records `"(review failed; initial reading kept)"`.
- **Protected Geometry (`mergeRecognised`):**
  - Elements in `analysis.elements` with `provenance === "confirmed"` are never overwritten or dropped by recognised elements.
- **Canonical Geometry Compatibility:**
  - When a reviewed layout resolves an `open_end` / missing partition and encloses valid rooms, `elementsFromLayout()` → `buildSketchModel()` → `buildingFromSketch()` → `validateGeometry()` succeeds with `0` errors (`ai-first-phase2.test.ts`).
  - Unresolved `no_rooms` layouts after 1 review remain unresolved (`buildSketchModel()` returns `null`) without fabricating polygons from bounding boxes.
