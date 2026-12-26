# STUDIO — Controlled Wall Extraction Evidence Manifest

**Generated:** 2026-12-24  
**Git Branch:** `poc/architectural-engine`  
**HEAD Commit:** `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Working Tree Counts (`git status --porcelain=v1 -uall` before creating the 3 final report markdown files):** `STAGED=0`, `UNSTAGED=9`, `UNTRACKED=2176` (all implementation changes left unstaged/uncommitted per instructions).

---

## 1. Authoritative Source & Test Files (SHA-256)

| File Path | Change Type | SHA-256 |
|---|---|---|
| `src/lib/image-processing/wall-extraction.ts` | Created (untracked) | `2DA574741280F62FC52D363C89B734B7D05E0E21F696E9F4B7232B5B4BF5ABCD` |
| `src/lib/image-processing/opencv-structural.ts` | Modified (unstaged) | `BE2F0297BE6B12B1E99084009ED03ABE09D6DFBF54A1B482E75BF7B90AF6B962` |
| `src/lib/image-processing/structural-plan.ts` | Modified (unstaged) | `27C2A9726190D711D28158178B6594E6818746931AE9AA773678D24A27A88896` |
| `tests/unit/eval/wall-extraction.test.ts` | Created (untracked) | `E3652715BBF2B0ED53FAF01B778E67493068E58193BBACE37BB259D7CCE0DDD2` |

---

## 2. Documented Input Fixtures (Unmodified, SHA-256)

| Fixture Path | Dimensions | SHA-256 |
|---|---|---|
| `tests/fixtures/real-floor-plans/complex-house.jpg` | `842x569` | `917A5753FECEB65F8401381894BFB0809BD43194879002D2AA2ACB74EE80DF08` |
| `tests/fixtures/real-floor-plans/tower-house.jpg` | `1415x1493` | `C00BC9288F4BD510A81ADF831F6B0AD7D5527D66CDCF1D54209F7C1AFDBEAE4E` |
| `tests/fixtures/real-floor-plans/ramsey-house.png` | `640x522` | `88A37F9E325EDD5E7AB18F3674106D241CE34F2EF70BF07EBA3FEBD7B361E7C9` |
| `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png` | `1536x1024` | `1FBF792B93353DCA414BC35F8908980A752801CCDC6DFD4031CE9420D5AE8803` |

---

## 3. Generated Overlay & Metric Artifacts (SHA-256)

| Artifact Path | Description | SHA-256 |
|---|---|---|
| `test-results/wall-extraction-implementation/metrics.json` | Machine-readable Stage A & B metrics across all 4 fixtures | `598BB07570374F857E31E679A92FF25178D4E580CE18312B5AB870CCFD32DA33` |
| `test-results/wall-extraction-implementation/complex-house-stage-a-b-overlay.png` | Stage A rejected + Stage B edges/junctions overlay (`complex-house.jpg`) | `26E1B454489C3CE00BC24A1D54ED6EBF32E27AF69ED6695E2E3B444B3D956D68` |
| `test-results/wall-extraction-implementation/tower-house-stage-a-b-overlay.png` | Stage A rejected + Stage B edges/junctions overlay (`tower-house.jpg`) | `51B39292DC0785F0DF9BBC66DF151185D48CEA93E69C46E074717A3D3E563105` |
| `test-results/wall-extraction-implementation/ramsey-house-stage-a-b-overlay.png` | Stage A rejected + Stage B edges/junctions overlay (`ramsey-house.png`) | `ABA55842DFA913B47379BEDA792EE2391F1D04D9F7BFF381AB58C037DF747F9F` |
| `test-results/wall-extraction-implementation/synthetic-12x8-stage-a-b-overlay.png` | Stage A rejected + Stage B edges/junctions overlay (`synthetic-residential-12x8.png`) | `3C00838C90C57AA7E5C744C2FA29A6BB5F87D2A38D32392A960178E7B7008B9B` |

---

## 4. Exact Verification Commands & Outcomes

1. **Targeted Vitest Suite (`--maxWorkers=1`):**
   - Command: `npx vitest run tests/unit/eval/wall-extraction.test.ts tests/unit/visual/structural.test.ts tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/vision/real-floor-plans.test.ts --maxWorkers=1`
   - Outcome: **5 passed (5 files), 14 passed (14 tests)**, duration `18.96s`, `EXIT_VITEST=0`.
2. **TypeScript Compiler Check:**
   - Command: `npx tsc --noEmit`
   - Outcome: **0 errors**, `EXIT_TSC=0`.
3. **ESLint Verification:**
   - Command: `npx eslint src/lib/image-processing/wall-extraction.ts src/lib/image-processing/opencv-structural.ts src/lib/image-processing/structural-plan.ts tests/unit/eval/wall-extraction.test.ts`
   - Outcome: **0 errors / 0 warnings**, `EXIT_LINT=0`.
