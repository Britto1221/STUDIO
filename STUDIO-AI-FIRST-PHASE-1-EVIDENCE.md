# STUDIO — AI-First Phase 1 Evidence Manifest

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## 1. Modified & Created File Hashes (SHA-256)

| File | Change Type | SHA-256 |
|---|---|---|
| [layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts) | Modified (unstaged) | `4A44770E519FA4E5F55C2731E2AAD21DF5964F4312DA901A275D96C0D31CB9A1` |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) | Modified (unstaged) | `C90E99D8E8266FB8D763ECFD86C618277CCCF40003C1ED8C754A46DE5E92C3DF` |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts) | Modified (unstaged) | `384280D1403B3B479F127494336E626DEF20764E2D767555C5DF15DF98804260` |
| [prompts.ts](file:///c:/prompt-enhancer/src/lib/gemini/prompts.ts) | Modified (unstaged) | `CFBD5541A3F58A9552FF86A09B338AD854CE4C7399F140375B5133CDC18C29D8` |
| [ai-first-phase1.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase1.test.ts) | Created (untracked) | `B57C05A2D214B06B22DDEBE23DF646759AFC315ECC0481E789AB0B5879BCB7D7` |

---

## 2. Verification Commands & Exact Results

1. **Vitest Offline Vision & Geometry Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/vision/ai-first-phase1.test.ts tests/unit/vision/layout.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/building.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/reconcile.test.ts tests/unit/geometry/verify.test.ts tests/unit/geometry/components.test.ts --maxWorkers=1
   ```
   - Outcome: **8 test files passed, 155/155 tests passed** (`22.44s`), `EXIT_VITEST=0`.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint src/lib/vision/layout-schema.ts src/lib/gemini/layout.ts src/lib/vision/layout.ts src/lib/gemini/prompts.ts tests/unit/vision/ai-first-phase1.test.ts` → `EXIT_LINT=0`.
