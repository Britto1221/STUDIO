# Studio — Luna JSON Request Format Fix Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Status: **`JSON FORMAT FIXED — OFFLINE VERIFICATION PASSED`**

*(Offline fix and verification only; **0 live API requests made**.)*

---

## 1. Root Cause
In [luna-single-request.ts](file:///c:/prompt-enhancer/tests/eval/support/luna-single-request.ts), `buildSingleRequestPayload()` sent `text: { format: { type: "json_object" } }` and placed the word `"JSON"` only inside top-level `instructions`, not inside `input[0].content[0].text`. OpenAI Responses API enforces that `input` messages themselves contain `"json"` when `text.format.type === "json_object"`, causing the prior live request to fail with HTTP `400`:
> `"Response input messages must contain the word 'json' in some form to use 'text.format' of type 'json_object'."`

## 2. Exact Correction
- Updated [luna-single-request.ts:185-188](file:///c:/prompt-enhancer/tests/eval/support/luna-single-request.ts#L185-L188) (`input[0].content[0].text`) to read:
  > ``Analyze the supplied architectural floor plan fixture "${fixtureName}" and return the results as valid JSON conforming to the requested schema. Identify spaces, walls, openings, circulation, ambiguities, missing information, and confidence without fabricating dimensions.``
- Preserved `model: "gpt-6-luna"`, `text.format: { type: "json_object" }`, full `Analysis` schema instructions, `input_image` payload (`detail: "high"`), zero tools, zero retries, zero continuations, and zero production `src/` modifications.

## 3. Regression Tests & Verification (`tests/unit/eval/luna-single-request.test.ts`)
Added assertions checking `body.text?.format?.type === "json_object"` and `/\bjson\b/i` inside the serialized user input message text, alongside all existing one-request, function-call rejection, incomplete-response stop, zero-retry timeout/network failure, credential, and `run.lock` / `budget.json` tests (mocked HTTP transport only):
- `npx vitest run tests/unit/eval/luna-single-request.test.ts`: **PASS (`6 / 6`, `4.30s`, `EXIT_VITEST=0`)**
- `npx tsc --noEmit`: **PASS (`EXIT_TSC=0`)**
- `npx eslint tests/eval/support/luna-single-request.ts tests/unit/eval/luna-single-request.test.ts`: **PASS (`EXIT_LINT=0`, `0` errors, `0` warnings)**

## 4. Budget Ledger & Git State Preservation
- `test-results/luna-single-request-live/budget.json` preserved intact (`consumedExecutions: 1`, `halted: true`, `reservedNanodollars: 12653446`): SHA-256 `85469F94A2784BB33CDF2CB81C6E229164F2D7BC93B9EF918C3E5873995E532A` (unchanged).
- `test-results/luna-single-request-live/raw-response.json` preserved intact: SHA-256 `24863EA355A49F87A34F62D6DA9F28C8D1B013B89203259F1EB9147CCB9F4E65` (unchanged).
- Git state: `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`, `0` staged · `7` unstaged modified preserved; no commit, push, migration, or deploy occurred.
- **Remaining limitation:** Await explicit owner authorization (and a fresh authorized directory/ledger) before executing any live `gpt-6-luna` request with this fixed payload.
