# Progress checkpoints

## 2026-12-03
- [x] Wave 0: environment (Node 24, no Docker/Supabase CLI locally), skills cloned + installed (docs/SKILLS.md)
- [x] Next 16.5 scaffold, deps, tokens, shell, auth (invite-only), proxy, Supabase clients
- [x] Migration `20261203000001_init.sql`: all tables, composite-FK ownership, RLS, private bucket + policies
- [x] Shared contracts: `src/lib/vision/schemas.ts`, calculator registry, storage + file-signature helpers, docs
- [x] Measure: 20 calculator routes, deterministic formulas, history, favourites and project attachments. Led by the computation agent.
- [x] Workspace: project detail, tasks, milestones, deadline calendar, private files, confirmed design specifications, faculty corrections, and notes with revision history.
- [x] Vision: session UI, browser drafts, protected constraints, manual compilation, prepared assets, 3D reference, ZIP, and external render verification. The intelligence agent delivered the Gemini adapter and budget/cache migration. The visual agent delivered local structural and depth workers and a browser smoke test. The lead integrated these with the private workspace.
- [x] PostgreSQL verification asset ownership and transactional note revisions. PGlite tests exercise application migrations and private row and relationship policies.
- [x] Deployment guide, synthetic browser journeys, research revisions, and manual rendering comparison protocol.
- [x] Local verification. All 131 Vitest tests and 27 signed-out Playwright checks passed, along with TypeScript, ESLint, and the production build using the documented Windows sandbox settings. The production dependency audit returned zero advisories. Desktop and 375px dark-mode login screenshots were inspected. Login also passed keyboard focus and overflow checks in landscape and with reduced motion enabled.
- [ ] Live Supabase Auth/Storage/PostgREST and Gemini account verification. A disposable invited Supabase account, project credentials, and an eligible Gemini key are needed.
- [ ] Verify performance on physical mobile hardware and run the external-render A/B/C/D evaluation. Local worker timings and the comparison protocol are in [Vision evaluation](VISION-EVALUATION.md).

- [x] Hybrid rendering: per-request method routing (plan styling, 3D reference, sheet, prompt) and deterministic failure diagnosis with a method switch after repeated geometry failures. 182 unit tests, lint, typecheck and build pass. Signed-in UI not browser-checked here (no live Supabase).

## Production-readiness pass

- Vision keeps the original request through AI resolution and checks it during AI wording refinement. Confirmed project measurements take precedence over conflicting extracted dimensions. Hidden questions no longer spend the normal question allowance, and resolution ignores inapplicable saved answers.
- Multi-image analysis prepares each image in sequence. A failed Gemini correction no longer writes an image record or uses private storage. Account exports stream JSON, with a regression test above Vercel's fixed-response threshold.
- The deployment guide covers Free-plan email restrictions and administrator-provisioned accounts. Live browser checks include all three viewport journeys when Gemini is explicitly enabled and a two-account isolation check when both disposable accounts are configured.
- A single synthetic elevation comparison showed the same visible geometry outcomes for ordinary and manually compiled prompts. See [Vision evaluation](VISION-EVALUATION.md).

## Hand-drawn input (2026-12-03)

- [x] Local sketch preparation (surroundings, ruled lines, perspective page warp), duplicate fingerprints, up to four sources, sketch-aware analysis schema and prompts, a reviewable sketch model with curved outlines, and multi-reference verification.
- [x] The four supplied notebook photos (`tests/fixtures/sketches`, opt-in `VITEST_EVAL=1 npx vitest run`) gave these results:
  - Rules were detected in all four, at 38–45 px spacing, in about 1–2.5 s at 1200 px.
  - The plan-a/plan-b pair scored 16 ("same drawing"); other pairs scored 24–28.
  - Inspected outputs keep the art-room circle, toilet blocks, classrooms, curved stairs and labels.
  - Faint dashed rule residue remains in blank areas, and the vertical margin line is kept.
  - No page corners were found (the sheets run off the frame), so the surroundings are blanked rather than warped.
- [x] Signed-in browser check on the local Supabase stand-in at 390 px (`tests/mock-supabase/sketch-upload-check.mjs`): four uploads, the "Same drawing as 1" notice, the "Cleaned sketch" asset, and no overflow.
- [ ] **Not verified: live Gemini analysis of the sketches.** No API key was available. Label reading, room identification, curved-shape extraction, multi-view association, clarification efficiency and rendering fidelity are untested against the model. The sketch-model tests use a hand-written analysis fixture, not model output. The Sketch model panel appears only after an analysis, so it has not been seen in a browser.
- [ ] More diverse real sketches beyond these four (one school project, one hand) to check for overfitting.

## Drawing-to-model (2026-12-04)

- [x] `buildingFromSketch` turns the sketch model into a Three.js building model: curved and irregular rooms, shared walls, slabs, stairs on drawn paths, pergolas, columns, doors on walls, levels, multi-reference alignment, proportional or one-length calibration, and an assumptions/left-out report.
- [x] Two notebook drawings were hand-traced into fixtures (`tests/fixtures/sketches/*.trace.json`; traced by Claude, **not Gemini output**). The opt-in overlay (`VITEST_EVAL=1 SKETCH_OUT=… npx vitest run tests/eval/building-overlay.test.ts`) draws the model back over each photo.
  - School plan: 21 elements traced. The model's top view lines up with the drawing: both L-shaped toilet blocks, the circular art room inside the oval circulation, the classroom rows, four straight stairs, the curved stair and the staff room.
  - Known deviations in the school plan: the top of the circulation ring merges into the classroom wall it touches. The east stair block overlaps the end classroom because it is traced that way. There is no upper floor (none is drawn), so the stairs rise one assumed storey.
  - Pergola plan: the notched block keeps its curved edge (13 walls), and the curved stair and the pergola follow their drawn rails.
- [x] Browser check on the stand-in (desktop and 375 px). The traced school model was injected into a session in place of an analysis. Views checked: top, isometric and human-eye. Calibration (art room = 12 m) rescales the model. Capture → manual prompt carries the room shapes and positions. A mobile overflow from the canvas was found and fixed.
- [x] Vision first screen: references, instruction and Analyse. Review panels appear after analysis, or on "Continue without analysis". The rendering approach moved into Advanced settings. An explicit notice names why analysis is unavailable.
- [ ] **Not verified: Gemini producing these outlines from the photos.** The pipeline from outlines onwards is tested. Extraction quality is not, because no API key was available.
- [ ] Not done: deterministic reconstruction questions beyond "Known dimensions" (the questions shown are still Gemini's), multi-storey upper plans from real drawings, and a production run with the user's account.
- [ ] Found, not fixed: the CSP `connect-src` has no `data:`, so OpenCV.js cannot load its embedded WebAssembly and structural preparation always uses the plain-JS fallback.


## Recognition bottleneck (2026-12-04)

**Diagnosis.** The single analysis call returned complete JSON (finish reason STOP, about 2,000 to 3,000 output tokens) with only 2 to 9 elements. Three response-format faults were measured: placeholder regions (1, 1, 0, 0) when the region was requested in the same item list as the labels; pixel coordinates where normalised ones were asked for; and out-of-range values (`elements.0.region.y`) that failed validation. A lightweight inventory-only pass recovered 13 to 15 items on plan A. The fix is structural, not a model change: separate passes with small schemas, box answers on a 0 to 1000 grid, deterministic validation, and budgets.

**Measured results** (gemini-3.5-flash-lite, one run each for the table; scored by element kind against developer-reviewed expectations):

| Photo | Single call: recall / precision (found) | Multipass: recall / precision (calls, seconds) |
|---|---|---|
| school-plan-a | 0.41 / 1.00 (7) | 0.71 / 1.00 (4 calls, 15 s) |
| school-plan-b | 0.29 / 1.00 (5) | 0.82 / 0.88 (9 calls, 30 s) |
| school-pergola-plan | 1.00 / 1.00 (3) | 1.00 / 0.75 (9 calls, 38 s) |
| school-curved-elevation | 0.67 / 0.67 (3); one run failed schema validation | 1.00 / 1.00 (4 calls, 10 s) |

The single-call baseline ran through `tests/eval/experiments/baseline.ts`. Its elements were labelled by their text when scored, because the baseline gives every element the type `room`. An earlier multipass run gave plan A recall 0.94 and plan B 0.76, so **run-to-run variance is large**.

**Limits, stated plainly.**
- One run per photo in the table. Expectations come from one developer's visual review, not an independent annotator.
- Element counts vary between runs. Precision on the pergola plan is 0.75 (one extra element).
- The free-tier quota ("current request limit") interrupted repeated runs. A pass that hits it is retried.
- Outlines were attached to every element on three of four photos, and to three of four elements on the pergola plan.
- Not tested: unseen drawings, phone photographs with EXIF rotation, and the coverage pass (its self-report is weak; the deterministic labelled-count check carries it).
- Not done: model comparison (gemini-2.5-pro, gemini-3.5-flash, gemini-3.8-flash) on the same photos, and OpenCV boundary refinement.

**Built.** Recognition runs inside the analyze route behind `AI_RECOGNITION=multipass`. Each pass is reserved in the budget, and references to replaced elements are cleared. Verified by unit tests (`tests/unit/vision/recognition.test.ts`, `analyze-route.test.ts`, a fake model and database), and the full suite. The default stays `single` until the owner decides.

**Dependencies.** `zustand` removed from direct dependencies (the Pascal packages still install it). `sharp` 0.35.6 declared exactly. `tests/eval/replay-debug.test.ts` deleted.

## Intent-driven scope and clarification (2026-12-04)

- [x] `src/lib/vision/workflow.ts`: scope from the request and requested deliverables, not image count. Eight scopes: concept_text, base_model, plan_drawing, elevation, section, interior, complete_building, element_edit. Explicit "base model only" wording overrides complete deliverables.
- [x] Required architectural stages per scope; each stage established only from evidence (a plan, a side's elevation, a confirmed fact) and never assumed.
- [x] `src/lib/vision/clarify.ts`: at most three initial questions. Missing façades are grouped into one question, with per-side questions only after "no". Upload requests appear only for genuinely missing references. Balcony, stair, canopy, skylight, parapet and shading questions appear only when the evidence or request shows them.
- [x] Scenarios A, B, C, D, E, F, G, I and J are covered by planner tests (`tests/unit/vision/workflow.test.ts`, 23 tests). The grouping tests were checked by removing the grouping rule: they fail without it.
- [ ] **Scenario H (contradictory references) is not built.** No contradiction detection exists yet.
- [ ] **Scenario I is only a planner property.** Stages are not persisted between sessions. There is no canonical model store, revision history or undo/redo.
- [ ] **Intent is not read by Gemini.** Scope comes from deterministic wording and deliverable rules. Gemini does not yet identify the objective, so the planner misses intent it has no cue for.
- [ ] Not wired into the analyze route or the Vision UI. Chrome testing of these flows is not possible until they are.
- [ ] Not built: six consistent views from one model, Pascal and Three.js integration for complete buildings, conversational controls, supplementary uploads in the UI, text-only conceptual geometry, and live generalisation tests on unseen drawings.

## Continuation: planner UI, canonical model guards, checks (2026-12-04)

**Done and verified locally (commit `6a2de24`).**
- [x] Contradiction detection (`src/lib/vision/contradictions.ts`): duplicate side, view mismatch, same drawing at different levels, type conflict. It reads only Gemini's declared `sources` metadata. It does not compare drawing content.
- [x] Planner (`src/lib/vision/plan.ts`): precedence explicit wording > requested deliverables > Gemini intent > default. Pure, with 18 tests, and a mutation check on the precedence guard.
- [x] Analyze route returns `plan`. A `hasModel` flag is loaded from the project's saved model. Route test asserts the plan fields. The `hasModel: true` branch is not exercised at route level (the test fake returns one row for every table).
- [x] Plan panel in the Vision studio (`src/features/vision/plan-panel.tsx`): scope and its source, readiness, conflicts, up to three questions with number, measurement, yes/no, choice or text controls, and Skip / Suggest. Re-planned on the client, so answering makes no Gemini call. Answers are held in component state only: they are lost on reload and are not sent to the legacy resolve step.
- [x] Canonical model (`src/lib/model/canonical.ts`): five edit kinds, confirmed-element guards, undo/redo with 50-step history. 13 tests.
- [x] `project_model_revisions` migration with a trigger that records the previous reviewed model on change. 7 PGlite tests cover owner read, cross-user isolation, no client writes, and cascade on project delete.
- [x] `saveReviewedProjectModel` refuses to remove confirmed elements unless the user confirms. It sets `revision` on the server. The studio asks once and retries with the listed ids. The guard itself has no direct action test; only `preserveConfirmed` is unit tested.
- [x] Pascal scene and 3D studio name the canonical fields they do not draw (façades, element materials, medium/high uncertainty). Pascal has a test for this.
- [x] Full unit suite: 32 files, 296 tests passing. Typecheck clean. ESLint clean on changed directories. `npm run build` passes. `npm audit --omit=dev`: 0 vulnerabilities. No service-role key in source.

**Partial.**
- [ ] The legacy question pipeline (`selectQuestions`, `ClarificationQuestion`) still runs alongside the new plan panel. Two question sets are shown. Consolidating them is not done.
- [ ] The canonical model is saved as the project's reviewed geometry, but the 3D and Pascal previews still build from the sketch-derived geometry. They are not rendered from a canonical model store.
- [ ] Verification overlays and natural-language correction routing: the existing verification component is unchanged. No new overlays were built.

**Not done.**
- [ ] Live Gemini evaluation of the new header prompt (intent and side). Not run in this session, because no evaluation script exists and the calls would be paid.
- [ ] Chrome end-to-end testing. No Chrome browser is connected (`list_connected_browsers` returned none). Nothing was tested in a browser, and no browser result is claimed.
- [ ] Acceptance workflows A–J on the school photos as one building, and on unseen drawings. Unseen drawings have not been supplied.
- [ ] Six orthographic and perspective views, interior and section views generated from one canonical model.
- [ ] BimDown and aedifex: not read in depth. Only floorplay's trace prompt was reviewed.

**Limits.** Contradiction detection depends on Gemini's declared metadata. The planner's intent reading is unvalidated on live output. The answer-to-model path is client-side and not persisted.
