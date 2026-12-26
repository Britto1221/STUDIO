# STUDIO — AI-First Phase 2 Evidence Manifest

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## 1. Modified & Created File Hashes (SHA-256)

| File | Change Type | SHA-256 |
|---|---|---|
| [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts) | Modified (unstaged) | `B09A98FA3904A5BFBB922F840E457D9D42D4C4BC7A4FF9094895E8DD73CB16E3` |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) | Modified (unstaged) | `093E5010FF5F513BB400F346AACD9A48D33D558D72005CD5A0894497FC17217E` |
| [ai-first-phase2.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase2.test.ts) | Created (untracked) | `DE477DA14D021D1A93A8C2ABB897C5481C6FA8380E3ACD26AF42D1A190BA17D7` |

---

## 2. Verification Commands & Exact Results

1. **Vitest Regression & Phase 2 Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/vision/ai-first-phase2.test.ts tests/unit/vision/ai-first-phase1.test.ts tests/unit/vision/layout.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/building.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/analyze-route.test.ts tests/unit/vision/recognition.test.ts tests/unit/geometry/verify.test.ts tests/unit/geometry/components.test.ts --maxWorkers=1
   ```
   - Outcome: **10 test files passed, 170/170 tests passed** (`29.99s`), `EXIT_VITEST=0`.
   - `ai-first-phase2.test.ts` (5/5 passed):
     - Complete layout: `1` layout call, `0` reviews.
     - `open_end` layout: `2` layout calls (`1` read + `1` review), closes partition into `2` rooms, `validateGeometry().errors === []`.
     - `no_rooms` layout: `2` layout calls (bounded, non-recursive), remains unresolved (`buildSketchModel === null`).
     - Timeout / destructive review: preserves initial `1`-room layout intact with truthful `limitations` messages.
     - Geometry protection: `confirmed` elements preserved, `excludedZones` wall additions blocked, invalid `"confirmed"` / `NaN` review outputs rejected.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint src/lib/gemini/vision.ts src/lib/gemini/layout.ts tests/unit/vision/ai-first-phase2.test.ts` → `EXIT_LINT=0` (`0` errors, `3` unused-var warnings on `_wallId`/`_roomId`/`_needsReview` in `src/lib/gemini/layout.ts`).
