# STUDIO — Phase 2 Final Corrective Audit Evidence

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## 1. File Hashes (SHA-256)

| File | Role | SHA-256 |
|---|---|---|
| [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts) | Operation-level `reviewBudgetRemaining = 1` in `withRecognition()` | `D6BC96D4AEBEFAE238E3493C2A3E242FB75FDF5301FBF7D430C9A7746C518C6B` |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) | Explicit opening/stair mapping (`0` ESLint warnings) | `2E1B26D8F1081A683096287EAA8B2BBDD509EE93A54D2ED0AFF330CE19AE07FC` |
| [ai-first-phase2.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase2.test.ts) | Multi-reference budget, trigger & safety tests (7/7 passing) | `BC6091B3085F510B77DCCD9769488A52C92F489C231C46104AEE5B550A6827B1` |

---

## 2. Verification Commands & Exact Results

1. **Vitest Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/vision/ai-first-phase2.test.ts tests/unit/vision/ai-first-phase1.test.ts tests/unit/vision/layout.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/building.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/analyze-route.test.ts tests/unit/vision/recognition.test.ts tests/unit/geometry/verify.test.ts tests/unit/geometry/components.test.ts --maxWorkers=1
   ```
   - Outcome: **10 test files passed, 172/172 tests passed** (`28.25s`), `EXIT_VITEST=0`.
   - Multi-reference budget verification (`ai-first-phase2.test.ts`, 7/7 passed):
     - Both references need review → `3` layout calls (`1` review total).
     - Ref 1 needs review, Ref 2 complete → `3` layout calls (`1` review total).
     - Ref 1 complete, Ref 2 needs review → `3` layout calls (`1` review total).
     - Ref 1 review fails, Ref 2 needs review → `3` layout calls (`1` review attempt; budget not reset).
     - `several_names` and `label_outside` triggers → `2` layout calls each (`1` review).
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint src/lib/gemini/vision.ts src/lib/gemini/layout.ts tests/unit/vision/ai-first-phase2.test.ts` → `EXIT_LINT=0` (**0 errors, 0 warnings**).
