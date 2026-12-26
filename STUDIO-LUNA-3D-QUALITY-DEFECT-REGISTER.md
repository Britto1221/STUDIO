# Studio — Luna 3D Quality Defect Register

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

All defects below were directly observed from existing offline renders (`docs/validation/floor-plans/contact-sheet.png` and `docs/validation/quality-engineering/a-residence-*.png`) and deterministic geometry checks.

| ID | Severity | Source / Fixture | Observed Defect | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| L-01 | **High** | `tower-house.jpg` (Case C) | Staircase is positioned outside the traced floor slabs in an unenclosed notch (disconnected circulation). | Visually observed in `docs/validation/floor-plans/contact-sheet.png` (Row C, axonometric & top); flagged by `validateGeometry` (`stairs[0].path`). | **Open** (partial source trace lacks surrounding slab) |
| L-02 | **High** | `ramsey-house.png` (Case D) | First-floor staircase rises above wall height with no upper-level destination slab; kitchen wing meets living/dining only at a corner. | Visually observed in `docs/validation/floor-plans/contact-sheet.png` (Row D). | **Open** (single-level partial trace) |
| L-03 | **Medium** | `A-residence` (`benchmarks.ts`) | Porch columns peek a few pixels above the timber canopy top in exterior perspectives. | Visually observed in `docs/validation/quality-engineering/a-residence-perspective.png` and `a-residence-golden-hour.png`. | **Open** (low-impact fixture geometry detail) |
| L-04 | **Medium** | Single-plan builder (`real-floor-plans.test.ts` Cases A–D) | Single-plan reconstructions emit `roof.kind = "none"` and omit door swings because 2D plans alone lack roof pitch/ridge and swing evidence. | `docs/validation/floor-plans/contact-sheet.png` & `FLOOR-PLAN-VALIDATION-REPORT.md`. | **Intentional / Preserved** (avoids inventing unverified geometry) |
| L-05 | **Low** | `tests/unit/geometry/capture-evidence.test.ts` | Default `5000ms` Vitest timeout can flake under 18-worker parallel load (passes in `1.2s` standalone). | Earlier parallel Vitest run. | **Documented** |
