# STUDIO — Phase 4A Evidence Manifest

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## 1. Modified & Created File Hashes (SHA-256)

| File | Change Type | SHA-256 |
|---|---|---|
| [layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts) | Modified (unstaged) | `458D8D9FA4320A97390A9685E47615BD0584C68DFD16CC024A6AEF9FBBFB88F3` |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) | Modified (unstaged) | `17A676BD06E4730F5DAA204444F690CD987936BE65D741418294934D34EBFD35` |
| [prompts.ts](file:///c:/prompt-enhancer/src/lib/gemini/prompts.ts) | Modified (unstaged) | `DF7F3DD7AB120F164213E15E4FA036E35F4F8D3C616DFB5AD70BA9FF5D025664` |
| [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts) | Modified (unstaged) | `CCC6CC7C0C4558C9AAB9702595E6133E49C73781F61E1E7BD5B3294FCE89D2EF` |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts) | Modified (unstaged) | `C2194EC78B14978F09FF6F3A107B56445190A1BA49709D76C8DF2E7FA8C6924D` |
| [ai-first-phase4a.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase4a.test.ts) | Created (untracked) | `9FBDAD89F56DB83981159002321F5AC15A3536E16D61FCD3D86FC0C8393CD741` |

---

## 2. Verification Commands & Exit Codes

1. **Vitest Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/vision/ai-first-phase4a.test.ts tests/unit/vision/ai-first-phase3.test.ts tests/unit/vision/ai-first-phase2.test.ts tests/unit/vision/ai-first-phase1.test.ts tests/unit/vision/layout.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/building.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/analyze-route.test.ts tests/unit/vision/recognition.test.ts tests/unit/geometry/verify.test.ts tests/unit/geometry/components.test.ts --maxWorkers=1
   ```
   - Outcome: **12 test files passed, 182/182 tests passed** (`39.27s`), `EXIT_VITEST=0`.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint src/lib/vision/layout-schema.ts src/lib/gemini/layout.ts src/lib/gemini/prompts.ts src/lib/gemini/vision.ts src/lib/vision/layout.ts tests/unit/vision/ai-first-phase4a.test.ts` → `EXIT_LINT=0` (`0` errors, `0` warnings).
