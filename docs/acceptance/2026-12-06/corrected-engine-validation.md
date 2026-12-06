# Corrected Studio engine validation

Validation started from `7dac5e6`. The focused rerun and the integrated route check cover `2580000`. Tests use an isolated loopback database. The integrated provider transport is scripted, so it exercises the actual Studio application path without measuring a model’s architectural judgment.

## Focused regressions

The first run found two failures. The compiler published geometry in the shared tool context before inspection finished. An inspection exception could therefore leave a model visible to later tools. The fix publishes the canonical model only after inspection returns. One assembly-discovery test also supplied its fixture to the first artifact query regardless of type. The fixed test requires the scoped model query to return the fixture. The focused rerun passed 137 tests in 15 files.

The full unit, integration and local database suite at `2580000` passed **954 tests in 97 files**. Type checking passed. Repository lint reported zero errors and 105 warnings from vendored files. The synthetic production build completed with the existing Pascal import and webpack chunk warnings. Its consolidated browser run passed 65 cases and failed one. It skipped 33 fixture or viewport cases, three hosted isolation cases, three live Gemini cases, three opt-in WebGPU cases and three cases requiring a new live evaluation payload. [Offline reports](corrected-offline-results.json)

The browser failure reproduced a populated A3 competition sheet exceeding its single-page dimensions during export. The layout fix in `91fbe09` places the exterior and interior side by side, keeps the paired drawings together, and lets technical annotations span the page. The full application still exceeded one page on the first retest. The final compact layout at `8d8e779` passed all five offline desktop jury checks on a fresh production build. The sole skip requires a new live evaluation model. The full browser suite was run on the earlier `2580000` checkpoint. [Retest results](corrected-offline-results.json)

The named-plan fixture exported a 2,480 × 1,753 PNG and a one-page landscape A3 PDF. The inspected PDF contains the incomplete design label, named ground-floor plan and graphical metre scale, exterior, interior, elevation, section, axonometric and palette. Plan labels are small at sheet scale. This is an authored-model export check. [PNG](named-plan-draft.png) · [A3 PDF](named-plan-draft.pdf)

| Requirement | Local evidence |
| --- | --- |
| Stage-specific schemas and progressive storeys | The pipeline regression checks that concept preparation does not expose the full construction schema, rejects a skipped storey index, appends a storey while preserving the ground floor, and hides replacement construction tools after compilation. |
| Persistent requirements and interrupted drafts | The real route retained a standalone spatial draft and custom assembly during a scripted quota response. It reopened the draft and saved inspected canonical geometry through another scripted quota interruption. |
| Targeted edits and independent component placement | A follow-up added a bench using the canonical edit dispatcher. The saved revision references its parent, every previous wall record was identical and the observation hall’s reported furnishing requirement cleared. |
| Cross-conversation reuse | A separate conversation in the same isolated project discovered the saved definition and used it to create an editable instance at half scale. The existing model retained its original walls and components. |
| Negative geometry and security gates | Focused compiler, inspection, model-operation and database suites cover malformed plans, reference ancestry, protected edits, ownership, cross-project checks and rollback. Two-user hosted isolation remains untested. |

## Tool payload size

The full registry serializes to 58,848 UTF-8 bytes. The corrected text-only route sends 4,392 bytes for the opening brief, 9,814 to prepare primary structure, 13,153 with storey staging available, 17,532 when editing a saved model, and 23,257 when the custom assembly authoring tool is requested. The brief and structure stages use 92.5% and 83.3% fewer declaration bytes, respectively, than the full registry. These are measurements of local JSON serialization. No new provider token measurements or end-to-end quality comparison were collected. [Schema size measurements](corrected-schema-bytes.json)

## Mobile viewer profile

The mobile viewer passed on Chromium's Pixel 7 emulation at `8d8e779`, with the test exercising opening, camera controls, closing and reopening. The first render call took 342 ms and submitted 370 draw calls and 7,654 triangles. A camera-only frame took 7 ms with 250 draws and 5,164 triangles. The longest observed task was 1,381 ms, and the CPU trace sampled texture uploads. This is one instrumented software run. It cannot isolate shader compilation cost or establish physical-device performance, peak memory, or GPU resource reclamation. [Profile](corrected-mobile-profile.json)

## Independent generation

The configured **Studio** project now shows **Free tier unavailable** in Google AI Studio. Read-only model metadata returned HTTP 200 during setup, which establishes model availability to the key without establishing eligibility for free generation. The user chose offline continuation. No generation requests or paid API usage occurred in this validation pass.

The held-out runner contains the five priority briefs. Live cinema, school, mosque, missing-component reuse and organic cultural centre evaluations are **blocked**. There is no new saved-model or full-acceptance denominator. The prior Luna baseline remains three saved models across 15 attempted briefs and zero full architectural acceptances. Reconstruction, knowledge retrieval A/B, provider token savings, professional rendering and jury quality on new independent models remain unverified. [Prior baseline](luna-live-results.json) · [Original failure analysis](generation-failure-analysis.md)
