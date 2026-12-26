# STUDIO — Wall Extraction Stage A/B Ablation Evidence Manifest

**Audit Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Git State (before creating the 3 ablation report files):** `STAGED=0`, `UNSTAGED=9` (zero `src/` files modified), `UNTRACKED=2183`.

---

## 1. Baseline Implementation, Reference & Fixture Hashes (SHA-256)

| File | Role | SHA-256 |
|---|---|---|
| `src/lib/image-processing/wall-extraction.ts` | Audited Stage A/B implementation (unmodified) | `2DA574741280F62FC52D363C89B734B7D05E0E21F696E9F4B7232B5B4BF5ABCD` |
| `src/lib/image-processing/structural-plan.ts` | `StructuralEvidence` contract (unmodified) | `27C2A9726190D711D28158178B6594E6818746931AE9AA773678D24A27A88896` |
| `src/lib/image-processing/opencv-structural.ts` | `processOpenCV()` Stage A/B wiring (unmodified) | `BE2F0297BE6B12B1E99084009ED03ABE09D6DFBF54A1B482E75BF7B90AF6B962` |
| `tests/unit/eval/wall-geometry-accuracy-audit.test.ts` | Independent reference annotations source (unmodified) | `205A0045AD31D19F33FEC7CDABECF6C89EA2EAFB8C6E88C67551A85CC47D0405` |
| `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png` | Fixture 1 (`1536x1024`) | `1FBF792B93353DCA414BC35F8908980A752801CCDC6DFD4031CE9420D5AE8803` |
| `tests/fixtures/real-floor-plans/complex-house.jpg` | Fixture 2 (`842x569`) | `917A5753FECEB65F8401381894BFB0809BD43194879002D2AA2ACB74EE80DF08` |
| `tests/fixtures/real-floor-plans/tower-house.jpg` | Fixture 3 (`1415x1493`) | `C00BC9288F4BD510A81ADF831F6B0AD7D5527D66CDCF1D54209F7C1AFDBEAE4E` |
| `tests/fixtures/real-floor-plans/ramsey-house.png` | Fixture 4 (`640x522`) | `88A37F9E325EDD5E7AB18F3674106D241CE34F2EF70BF07EBA3FEBD7B361E7C9` |

---

## 2. Ablation Test & Machine-Readable Artifacts

| Artifact | Purpose | SHA-256 |
|---|---|---|
| [wall-ablation-audit.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-ablation-audit.test.ts) | 15-experiment controlled ablation harness (`EXP-01`–`EXP-14`) + `EXP-12` parity check | `0B9B41FFB12E41371B2DFAE953EC24D1266DE31534814A9F0F21B0C4DB4527B0` |
| [ablation-results.json](file:///c:/prompt-enhancer/test-results/wall-ablation-audit/ablation-results.json) | All 60 experiment × fixture metric records | `18B2B7AF507D4814C5D76A04E3AD343B0C56F4D730345AF37CCAB98B3BB0673E` |
| [fn-root-cause-traces.json](file:///c:/prompt-enhancer/test-results/wall-ablation-audit/fn-root-cause-traces.json) | Candidate-level FN traces for every missed reference wall in `EXP-12` | `9B12E258390B38FED58F8A768D796535D0A2D6D668A6332AC912B31B0EA4ADA0` |
| [overlay-hashes.json](file:///c:/prompt-enhancer/test-results/wall-ablation-audit/overlay-hashes.json) | SHA-256 index for all 16 visual overlays (`EXP-01`, `EXP-06`, `EXP-12`, `EXP-14` × 4 fixtures) | `BD43AD10E6BCDEBCCEF23E8F4196138A789444776B9AC1D2F183DB54EA27AE2D` |
| `test-results/wall-ablation-audit/experiments/<EXP>-<FIXTURE>.json` | 60 individual per-experiment JSON outputs | — |

### Overlay Visual Legend (`test-results/wall-ablation-audit/overlays/`)
- **Translucent green:** Manual reference walls
- **Blue:** True Positive detected walls
- **Red:** False Positive detected walls
- **Purple dashed:** False Negative reference walls (`< 45%` coverage)
- **Dark green dots:** `L`/`T`/`cross` junctions
- **Cyan lines:** Endpoint snap vectors (`fromPx -> toPx`)

---

## 3. Commands Executed & Reproducibility

1. **Vitest Regression & Ablation Suite:**
   ```powershell
   npx vitest run tests/unit/eval/wall-ablation-audit.test.ts tests/unit/eval/wall-geometry-accuracy-audit.test.ts tests/unit/eval/wall-extraction.test.ts tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/visual/structural.test.ts --maxWorkers=1
   ```
   - Result: **5 test files passed, 10/10 tests passed** (`22.93s`), `EXIT_VITEST=0`.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint tests/unit/eval/wall-ablation-audit.test.ts` → `EXIT_LINT=0`.
