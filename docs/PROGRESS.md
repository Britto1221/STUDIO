# Progress checkpoints

## 2026-12-16 Courtyard school rendering and recovery

Studio now supports scoped repairs for rejected reference stairs, bounded alignment corrections, more detailed frames and planting, revised glass and daylight, projected camera fitting and a two-entry still cache. Typecheck, lint, all 1,126 tests and production build passed with the existing warning classes. Local Chrome completed the nine-view export, offline GLB viewer, 32-sample daylight still and compact 64-sample still. The full-size 64-sample attempt timed out. The archived proposal still needs a design decision at the stair. No paid generation or deployment took place in this pass. See the [verification notes](ARCHITECTURAL-MODELLING.md#courtyard-school-publication-study-16-december-2026).

## 2026-12-16 Local circulation and multi-view verification

- Extended native construction with circular galleries, guarded stair opening inference, full-width deck checks, side-specific observation coverage and vertical extrusion intersection.
- Verified saved-model camera changes and cancellation in Chrome. Corrected a reversed CPU section plane discovered through inspection. The school still uses the earlier manual correction. No new paid generation or deployment.
- [Implementation, evidence and remaining limits](ARCHITECTURAL-MODELLING.md#reusable-circulation-solid-edits-and-camera-consistency)

## 2026-12-15 Luna reconstruction rerun

- Explicit reconstruction starts with one editable construction tool and a bounded visual-analysis deadline. The compiler expands repeated windows, supports open slab edges and flat-roof voids, and validates stair approaches to named gallery landings. The brief's 10 ft datum controls every floor.
- The real Luna rerun reached construction on its first response and completed four provider calls without a timeout. The returned plans failed construction checks. The last proposal was corrected locally and compiled into a model with both storeys at exactly 3.048 m. The local ledger recorded USD 0.013366101 within the USD 0.05 cap.
- The corrected model passed geometric validation and a scoped window edit. Chrome verified the editable download, textured GLB, WebGL preview and 32-sample compact still. [Run record](../test-results/studio-school-fidelity/luna-native-rerun.json) · [Editable model](../test-results/studio-school-fidelity/luna-native-editable.json) · [Textured GLB](../test-results/studio-school-fidelity/luna-native.glb) · [Preview](../test-results/studio-school-fidelity/luna-native-editable.png)

## 2026-12-15 reference reconstruction and rendering

- The archived Luna school call supplied a small geometric recipe. The subsequent conversion used repeated boxed wings and did not record the reference's recessed walkways, roof junctions or per-window pane rhythms. Its geometry passed validity checks while those visual differences remained.
- Native reconstruction plans now retain a visible-feature inventory and check it against the compiled and edited model. Optional pane divisions survive the construction, edit, preview and export paths. Explicit floor-to-floor constraints in the request are checked across all storeys.
- Exterior camera and directional shadow framing use projected bounds. High-detail landscape components use deterministic leaf clusters, and the Compact WebGPU output size allows higher sample counts at a smaller image size.
- The school comparisons use the existing local artifacts. The rendering-only comparison uses the archived geometry, and the editable study includes manual detailing. No live provider call was made for this update. See the [modelling notes](ARCHITECTURAL-MODELLING.md).
- Local checks verified the study's two 3.048 m storeys, unchanged stair paths, filled pane divisions, landscape instances and textured GLB export. Chrome rendered the school preview and the conventional, curved, organic, freeform and multistorey fixtures. The reusable construction edit passed on a separate retry. [Original preview](../test-results/studio-luna-school-atrium/school-atrium-vision.png) · [Rendering comparison](../test-results/studio-school-fidelity/school-rendering-only.png) · [Manual study](../test-results/studio-school-fidelity/school-atrium-editable.png)
- All 1,114 tests passed before the grain-filter update. A later two-worker run that overlapped the production and browser builds finished with 1,111 passes and four timeouts. Lint reported zero errors and 105 vendor warnings. Typecheck, production build and focused lint passed.
- The 32-sample Compact still finished in Chrome at 1,280 × 718. The grain filter now suppresses isolated hot samples before smoothing. A flat background patch in the browser PNG had about 56 percent lower channel standard deviation after offline reprocessing. The focused tests retained a one-pixel mullion. The still retains visible noise in the shadows and glazing.
- All four timed-out cases passed on a serial rerun with the original assertions and time limits. The three controlled Chat route workflows and the isolated mock school request passed separately. Chrome verified the updated filter through its worker and the PNG download. [Updated still](../test-results/studio-school-fidelity/school-atrium-path-traced.png)
- One authorised real Luna turn saved a 12-space draft. Two attempts at staging were rejected for an overlong intent summary, and the turn timed out before editable geometry was compiled. The local spending ledger included the final attempt's reservation and remained below the approved USD 0.05 cap. [Run record](../test-results/studio-school-fidelity/luna-native-run.json) · [Saved spatial draft](../test-results/studio-school-fidelity/luna-native-spatial-draft.json)

## 2026-12-12 first-turn architectural construction

- Construction plans now distinguish reference intent and carry named finishes, lighting and camera composition into the first editable model. Chat refuses to compile before the spatial program's required storeys are staged. Sketch-comparison removals stay subject to user review.
- Automatic visual review checks deterministic inspection before capturing, uses views relevant to the brief, and reports the model revision and any sampling limit. Identical captures are reused within a turn. Exact saved-model capture commands render locally, and repeated identical presentation settings avoid a new revision.
- Six isolated Playwright cases passed across desktop and mobile. The browser verified the authored first view, targeted edit, save and reopen, editable JSON, GLB, mobile preview and touch orbit, and cancellation and restart on Intel WebGPU. The first-view capture has generous framing margins and dark shade. The 16-sample still retains visible grain. [First view](../test-results/studio-first-turn/architectural-construction-5f38b-program-in-the-model-viewer-desktop/first-turn-golden-hour.png) · [Hardware still](../test-results/studio-first-turn/architectural-construction-88c22-th-traced-freeform-building-desktop/freeform-path-traced.png)
- Typecheck and the standard production build passed. The build reported existing Pascal and webpack warnings. Lint reported 105 existing vendor warnings and zero errors, and the changed files passed lint cleanly. The two-worker full suite passed 1,102 tests and timed out in a calculator test. All 58 tests in the follow-up calculator, orchestration and architectural pipeline run passed, as did all three controlled chat route tests. Live first-turn quality, inference cost and durable replay across server instances remain unverified or open. See the [modelling notes](ARCHITECTURAL-MODELLING.md).

## 2026-12-12 frosted glass and water

- Added an editable frosted-glass finish and a separate refractive basin-water material. Both use lightweight alpha in the draft viewport and CPU preview. The local browser construction fixture confirmed that both finishes survive GLB export with their own transmission values.
- Chrome on an Intel Gen12LP WebGPU adapter rendered the frosted canopy and reflecting basin at 1280 × 718 and 16 samples. The test cancelled and restarted the render, downloaded the PNG and saved it to the isolated session. Grain remains visible at this sample count. [Path-traced PNG](../test-results/studio-transmissive-materials/architectural-construction-88c22-th-traced-freeform-building-desktop/freeform-path-traced.png)
- Both browser tests passed against the isolated production build. Typecheck and lint for the changed files passed. The full Vitest run passed 1,099 tests across 105 files with three workers, including the courtyard drawing test that timed out on the initial run.

## 2026-12-12 editable forms and presentation rendering

- Added compact loft input to construction, reusable assemblies and targeted edits. Each stage deterministically scales, rotates and offsets the same outline into a canonical section. Fixed indexed-mesh face ingestion. Planar Booleans now refuse disconnected results and check the cutter's vertical extent when it is a separate form.
- Added saved perspective composition across interactive viewing, inspection and sheet captures. Surface edits retain their named PBR finish, and the WebGPU still defaults to the model's lighting. Draft and raster preview are labelled separately from path-traced presentation output.
- Local Chromium verified the loft through editable JSON, a separate scoped edit and GLB export. Chrome on a non-fallback Intel Gen12LP WebGPU adapter cancelled and restarted the still, saved a 1280 × 718 PNG at 16 samples and confirmed grain reduction. Grain remains visible in the still. [Preview PNG](../test-results/studio-advanced-3d/architectural-construction-5f38b-program-in-the-model-viewer-desktop/construction-program.png) · [Path-traced PNG](../test-results/studio-advanced-3d/architectural-construction-88c22-th-traced-freeform-building-desktop/freeform-path-traced.png)
- Scoped façade edits and the chat viewer passed on tablet and emulated mobile. A narrow-screen check caught overflow from the quality selector. Shortened options and constrained its width, then verified preview export, layout at 320, 360, 390 and 430 CSS pixels, and touch orbit at the final width. [320 px capture](../test-results/studio-advanced-3d-mobile/architectural-construction-02708--freeform-reference-fixture-mobile/320px.png)
- The final full Vitest run passed 1,095 tests in 105 files without concurrent builds. Typecheck, lint and both standard and isolated production builds passed. Lint reported 105 existing vendor warnings. The final mobile build included the viewport control adjustment.
- See the [geometry and rendering audit](ARCHITECTURAL-MODELLING.md) for operational limits and the Manifold proposal. Live Hydrogen generation, unrestricted solid CSG and continuous survey terrain were outside this local run.

## 2026-12-12 chat-first refresh

- Home opens into a conversation or an empty canvas with three architectural starters. Removing the overview from Home also eliminates its projects, deadlines, and favourites queries from the chat entry path. Project work and calculator favourites remain available in Workspace and Measure.
- The collapsible sidebar and mobile drawer share destinations and recent history. The sidebar highlights the active conversation and exposes the existing rename endpoint. The composer keeps its own row below the scrollable transcript, supports multiline input on touch keyboards, shows image previews without cropping, and lets users dismiss its tool picker with Escape. Text drafts use the existing per-user, per-conversation storage keys.
- Measure uses compact, grouped rows. Workspace foregrounds project names and covers. Vision retains session creation and existing deliverables. Creations preserves drawing proportions and References uses ruled entries. The design keeps Fraunces, DM Sans, Caveat, the door-swing mark, and the specified warm stationery colours. For representative secondary surfaces, muted text measures 5.27:1 in light mode and 4.77:1 in dark mode.
- The registered scope remains 21 calculators and 23 Vision deliverable types. The chat viewer uses a native modal around the existing rendering engine. Architectural generation, geometry, private storage, account permissions, request accounting, and database migrations follow their existing paths.
- Both effective local model settings resolve to Gemini 4 Hydrogen. Google's read-only model metadata endpoint returned HTTP 200 for `models/gemini-4-hydrogen` using the configured credential and listed `generateContent`, `countTokens`, and `batchGenerateContent`. Live inference, Luna, hosted authentication and storage isolation, and production deployment were outside this local run. [Google AI model reference](https://aistudio.google.com/docs/models/gemini-4-hydrogen)
- The Chat API returns one completed JSON response per turn. Development work in this checkpoint preserves that contract and cancellation. Incremental token streaming and whole-turn deduplication after a lost reply remain open. The existing provider reservation and atomic artifact-reply tests cover distinct boundaries.
- Browser inspection found that the first saved turn changed the displayed URL without replacing the empty-chat route state. The next New chat action could retain the former transcript and draft. Studio now navigates to the saved conversation through Next.js. Long replies now align to the start of the turn when automatic scrolling is active.
- The first broad isolated Chromium run returned 67 passes, 45 skips, and 8 failures. It reproduced the chat reset problem on each viewport. Three journal checks also attempted to assert a controlled checkbox before its server update completed. Two Vision checks reached the pending session-create state and exceeded the original URL assertion's wait. The journal check now waits for the persisted checkbox result, and the local Storage fixture supplies the attachment disposition for signed downloads. [Supabase signed URL reference](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl)
- Software verification passed with `npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2` (105 files and 1,091 tests), and `npm run build`. The standard lint run reported 105 warnings in vendored geometry source and zero errors. Webpack reported existing Pascal dependency and circular chunk warnings. This checkpoint uses fresh build results because the interrupted build's terminal output was unavailable.
- A separate Chromium pass on the refreshed isolated build opened all 21 calculator forms, toggled a favourite and reopened it after reload, and counted 23 distinct selectable Vision outputs. The browser also confirmed that the first saved conversation displays the start of the reply and that New chat returns to the empty canvas.
- Across the broad Chromium run and targeted retests, all 75 applicable cases passed at least once. The broad run enumerated 120 cases, including 45 configured skips for live access, hardware stills, or single-viewport fixtures. The refreshed chat and Vision pass recovered all five of their original failures. Its journal checks exposed a second defect where feedback dates with a timestamp crashed the list after save. The follow-up fixed date rendering and editing, then passed the journal tests on desktop, tablet, and emulated phone. Those tests exercised tasks and subtasks, milestones, note save and history, feedback save and resolution, and private upload, rename, and byte-checked download.
- Reviewed browser captures covered empty and active chat, the mobile drawer, light and dark appearance, inline architectural artifacts, the 3D viewer, Measure, Workspace, and Vision. The browser evidence uses an isolated database, deterministic geometry, and authored or stubbed architectural inputs. Physical-device keyboard behavior, fresh hardware path tracing, hosted isolation, and live provider output quality remain unverified.

## 2026-12-07 follow-up

The product daily and session AI request ceilings documented in the historical checkpoints below were removed in local commit `b0c8677`. Request totals remain informational, and normal reservations preserve ownership, consent, deduplication and in-flight protection. The replacement SQL migration has not been applied to hosted infrastructure. Independent evaluation limits remain separately enforced.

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
- [x] The CSP `connect-src` includes `data:` for OpenCV.js's embedded WebAssembly. Acceptance check B10 records a browser retest with no CSP violations and successful WASM compilation; focused structural tests pass (3/3), and the current production build passes.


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

## Architectural integration: answers, model, views, corrections (2026-12-04)

Commits on `poc/architectural-engine`: `c316a7c` (answers shape the reconstruction; canonical model in 3D and Pascal), `4487aa0` (targeted corrections; bottom, axonometric and interior views). Nothing is pushed or merged. This section replaces the "Partial" items above on the two question pipelines and on the preview source.

**Done and verified locally.**
- [x] One clarification system. The legacy selector is removed from `questions.ts` (only alias helpers remain). The planner's `askedQuestions` is the only source. Unresolved questions take the three slots first, dependent questions activate from answers, and vertical questions are gated on their own fact. `tests/unit/vision/answers.test.ts` (10 tests).
- [x] Answers persist with the session (`state.answers`) and to the project (`project_specs`, upsert with `ignoreDuplicates`, so an existing value is not overwritten). A second session does not ask a question that is already answered.
- [x] Storey height from answers reaches the reconstruction (`sketchWithAnswers`, metres and imperial, accepted range 1.8–8 m). `tests/unit/vision/answer-geometry.test.ts` (6 tests).
- [x] The canonical model drives the 3D studio and the Pascal preview. Element materials are drawn in 3D. Fields a viewer does not draw are named ("Saved but not drawn in 3D yet"). The Pascal preview falls back to 3D on error.
- [x] Undo and redo in the studio (50 steps). The revision number is set on the server at save.
- [x] Views: bottom, axonometric and interior (eye-level perspective) added. `tests/unit/visual/camera-views.test.ts` (10 tests) covers finite cameras, one shared centre, top and bottom, distinct axonometric and isometric angles, and the interior camera inside the bounds at 1.6 m looking horizontally.
- [x] Targeted corrections. `applyCorrection` (`src/lib/model/correction.ts`) handles height up, down and absolute, a material from a fixed table, one end moved, remove and confirm. The studio lists walls by number and applies corrections through `changeModel`, so undo covers them. A confirmed wall changes only with "anyway". `tests/unit/model/correction.test.ts` (10 tests) checks that only the named wall changes.
- [x] Full unit suite: 37 files, 333 tests, passing on the second run. The first run had one 5 s timeout in `tests/unit/vision/analyze-route.test.ts` (multipass test). That test passes alone in about 1.2 s. The timeout appears under parallel load and has not been fixed.
- [x] `npx tsc --noEmit -p .` clean. ESLint clean on the changed files. This also fixed a pre-existing lint error in `studio.tsx`.

**Partial.**
- [ ] Interior and section views are checked for camera placement only. Nothing has been rendered in a browser.
- [ ] A floor-count answer does not create that many levels. Only the storey height is applied.
- [ ] The undo and redo stack lives in component memory and clears on reload. Revisions are stored only for project saves.
- [ ] The correction grammar covers a fixed set of sentences. Anything else is refused with a message. It is not connected to Gemini.
- [ ] `src/features/architecture-lab/pascal-lab.tsx` still has its own viewer copy. It has not been switched to `PascalPreview`.
- [ ] Gemini's `analysis.questions` is still in the schema and the prompt, but the UI ignores it.

**Not done.**
- [ ] Revision restoration (a server action and a UI entry).
- [ ] A progressive-development test across sessions and corrections.
- [ ] Direct tests: the server save guard at action level, the analyze route with `hasModel: true`, cross-account isolation for saved models and revisions, multi-reference association (`sameDrawingAs`, `sameBuildingAs`), and contradictory references at route level.
- [ ] Verification overlays and a deterministic discrepancy check against the sketch model and the reference.
- [ ] Recognition: joint multi-image understanding, exhaustive inventory, localisation, duplicate detection, geometry verification, and adaptive regional analysis.
- [ ] Open-source investigation of BimDown, aedifex and floorplay, with reuse decisions and licences in `docs/LICENSES.md`. That file does not exist yet.
- [ ] Opt-in benchmark script. Pricing and free-tier eligibility are not verified. No paid call has been made or approved.
- [ ] Chrome end-to-end testing. No browser is connected, so nothing has been tested in a browser.
- [ ] Live Gemini evaluation. Not run, and no spending limit has been approved.
- [ ] Acceptance workflows A–J on the school photos as one building.
- [ ] `npm run build` and `npm audit --omit=dev` were not run for this section.

## Final architectural intelligence and validation phase (2026-12-04)

Continues `4487aa0` and `fa48b09` on `poc/architectural-engine`. Nothing is pushed, merged or deployed. No paid Gemini call has been made.

**Done and verified locally.**
- [x] Structured operation layer (`src/lib/model/operations.ts`). Nine kinds: add, move and remove walls; set wall height; add and remove openings; set roof; set element and surface material. The wire schema is flat because Gemini's response schema cannot express the discriminated union. Plans are atomic: one refused operation refuses the whole plan. Confirmed elements need `acknowledge`, checked against the model as it was before the plan. A guard refuses any change outside an operation's targets. The result is checked by `validateGeometry`. 17 tests (`tests/unit/model/operations.test.ts`).
- [x] Model interpretation (`interpretRequest`) is pure and tested with a fake call. It is **not** wired to a server action or a UI.
- [x] Geometry verification against the reference trace (`src/lib/geometry/verify.ts`): footprint overlap, proportion, wall coverage, unsupported walls, stairs and openings matched, and curve preservation (vertex count only). Findings carry a basis (confirmed, observed or inferred). `proposeCorrections` returns remove-wall plans only. 10 tests (`tests/unit/geometry/verify.test.ts`). **Validated only by self-consistency on the school-plan-a reference and synthetic mutations.** Not validated on real photographs or on live model output.
- [x] Revisions: `listProjectModelRevisions` and `restoreProjectModelRevision` in `src/features/vision/actions.ts`. Restore keeps the replaced model as a revision, and needs confirmation for confirmed elements it would drop. Cross-account isolation and progressive modelling (session two extends session one, keeps confirmed walls) are tested at action level with an in-memory query builder that mirrors RLS filtering and the revision trigger. 7 tests (`tests/unit/vision/model-actions.test.ts`). The trigger itself is still tested separately on PGlite.
- [x] Shared material names and colours (`src/lib/model/materials.ts`).
- [x] Opt-in benchmark. Accounting and spend guard in `src/lib/bench/vision-benchmark.ts`, 16 tests. Runner in `tests/eval/vision-benchmark.test.ts`, skipped unless `VISION_BENCH` is set. Dry mode writes worst-case plans with no network call (verified). Live mode needs `VISION_BENCH_APPROVED=yes` and a positive `VISION_BENCH_LIMIT_USD`. Multipass refuses multi-image cases rather than dropping images. Results go to `tests/eval/results/`, now git-ignored.
- [x] Model configuration. `GEMINI_MODEL` has no default. `.env.example` records the verification date, the pricing source, and what is not verified.
- [x] Licences. `docs/LICENSES.md` now covers BimDown (`4f4a644`), floorplay (`aff3959`) and aedifex (`198dfe5`). All three are MIT. No code has been copied. The reuse decisions are recorded there.
- [x] Multipass test timeout. Root cause: the vision module graph (about 1 s to load) was imported inside the test body, which exceeded the 5 s test timeout under parallel workers. Fixed by loading it once in `beforeAll` with a 60 s hook timeout. The test timeout was not raised.
- [x] Lint fixes outside this phase: an unescaped apostrophe in `pascal-preview.tsx`, and an unused import in `tests/unit/vision/answers.test.ts`.
- [x] Full checks: `npx vitest run` 41 files, 383 tests, all passing. `npx tsc --noEmit -p .` clean. `npx eslint .` clean. `npm run build` passes. `npm audit --omit=dev` reports 0 vulnerabilities.

**Partial.**
- [ ] Recognition (section 1). Multi-image joint analysis, duplicate detection across references, exhaustive element inventory, spatial localisation and adaptive regional analysis are **not built**. The existing multipass path is unchanged.
- [ ] Operation layer (section 4). Rooms and floors are not in the canonical model, so the operations cover walls, openings, roof and materials only. Interpretation is not connected to a route, a budget, logging or a confirmation UI.
- [ ] Verification UI (section 5). Overlays and discrepancy display are not built. Proposals are not shown to the user. The curve check is vertex-count only.
- [ ] Revision UI (section 6). There is no list or restore control in the studio. Undo and redo still reset on reload.
- [ ] Visualisation (section 7). Material, lighting, shadow, glazing and framing quality is unchanged. Pascal and Three.js do not have independent tests. `src/features/architecture-lab/pascal-lab.tsx` still has its own viewer copy.
- [ ] Direct tests from the earlier list: analyze route with `hasModel: true`, multi-reference association (`sameDrawingAs`, `sameBuildingAs`), contradictory references at route level, and progressive development across corrections. Only the cross-session case is covered, at action level.

**Not done.**
- [ ] Live Gemini evaluation of any model, including the operation interpreter. No spending limit has been approved, so no call was made.
- [ ] Benchmark alternatives. No alternative model has been benchmarked. Only `gemini-3.5-flash-lite` has a verified price card.
- [ ] Chrome testing of the Vision workflow. No Chrome browser is connected (`list_connected_browsers` returned none). Nothing was tested in a browser, and no browser result is claimed.
- [ ] Acceptance workflow Upload → Export on the school photographs as one building.

**Unverified.**
- Free-tier RPM and RPD quotas for `gemini-3.5-flash-lite`. The pricing page did not show them.
- Image input and structured-output support for that model, not confirmed from a source.
- Whether live model output for the operation plans and verification inputs is valid. Only fake calls have been exercised.
- Geometry verification on real drawings. It has been checked only on the reference trace and synthetic changes.

**Limits.** Gemini's `analysis.questions` is still ignored by the UI. The operation layer and verifier are not called from any route. The benchmark runner has not been executed live.

## Integration: conversational edits, model check, revisions in the studio (2026-12-04, continued)

Continues `598b17d`. Commits: `57127f9` (edits, check, overlay, revisions in the studio) and the Pascal consistency test. Nothing pushed, merged or deployed. No paid Gemini call has been made.

**Done and verified locally.**
- [x] Conversational edits (Priority 6, supported operations only). `POST /api/vision/edit` is a budgeted, cached and logged request of kind `edit` (migration `20261204000026`). The model returns a plan against the ids it is shown. The server drops any operation that does not validate, names it in `unsupported`, and strips any acknowledgement the model wrote. The studio previews the plan with `applyOperations`, applies it as one atomic change, and needs an explicit tick for confirmed architecture. Tests: `tests/unit/model/edit-plan.test.ts` (sanitising, a described change end to end, a refused confirmed change, the roof-only change), `tests/unit/vision/edit-route.test.ts` (auth, budget, validation, invalid output). The model call itself is mocked, so the real model's plans are not verified.
- [x] Model check (Priority 3). `checkReviewedModel` is an owner-only, deterministic action. It is not an AI request, so it uses no budget. It runs `verifyAgainstReference` against the session's reference sketch. The studio shows metrics, the findings with their basis, and the proposed wall removals. Apply is explicit, and confirmed walls need their own tick. Tests: `tests/unit/vision/model-actions.test.ts` (check, isolation, stale-free result) and `tests/unit/geometry/overlay.test.ts`.
- [x] Reference overlay and discrepancy highlighting. `overlayFor` draws the reference outlines and model walls in one image frame, fitted to the same bounds the verifier compares. Flagged walls and rooms are drawn in red. Visual placement is not checked in a browser.
- [x] Revision history and restore (Priority 3). Restore is a guarded save on the server. Its result now returns the restored geometry, so the studio shows it. Tests: restore returns the geometry stored, and cross-account isolation is covered.
- [x] Migration tests. The new `edit` request kind is accepted, and an unknown kind is refused (`tests/unit/db/rls.test.ts`, PGlite).
- [x] Renderer consistency (Priority 7, partial). `tests/unit/pascal/consistency.test.ts` checks that every canonical wall is a Pascal wall with the same ends and height. After a change through the operation layer, only the changed wall differs in Pascal. The 3D studio receives the same geometry object as a prop. Rendering itself is not checked.
- [x] Full checks: `npx vitest run` 45 files, 408 tests, all passing. `npx tsc --noEmit -p .` clean. `npx eslint .` clean. `npm run build` passes. `npm audit --omit=dev`: 0 vulnerabilities.

**Partial.**
- [ ] Priority 1, recognition. No new recognition stage was built in this phase. The existing deterministic pieces remain: fingerprint duplicates, contradiction metadata, the verifier, and provenance per element. `Geometry.uncertainty` exists in the schema but the reconstruction does not populate it. Populating it would mark every inferred element as "not drawn" in both viewers, so it is left for a design decision.
- [ ] Priority 4, canonical model. Rooms are represented by slabs labelled by space, and levels exist, but no level is attached to walls, slabs or openings. Operations on floors or levels, such as "increase the first-floor height", are therefore reported as unsupported.
- [ ] Priority 6, conversational scope. Supported: wall height, wall ends, openings, roof, element and surface materials, with the room or space named in the model. Not supported: adding a floor, curved glazing, extending a pergola, and selected-element requests (the `selection` field exists but the studio does not yet send it).
- [ ] Priority 7, direct tests. Not added: the analyze route with an existing project model (`hasModel: true`), joint multi-reference recognition, contradictory references at route level, and progressive modelling across corrections (the cross-session case is covered at action level).

**Not done.**
- [ ] Priority 2, unified model and benchmark. A Gemini pricing and capabilities read was done (2026-12-04, partly truncated). Results: gemini-3.5-flash-lite is priced at $0.30 input and $2.50 output per 1M, with its free tier listed as free of charge. No page printed structured-output support for any model, so no candidate is verified for the full workflow. The Gemini 4 model names read from the pages were not added: prices are printed for them, but capabilities and free-tier quotas are not. The benchmark runner is unchanged. No live run and no paid request have been made.
- [ ] Priority 5, visualisation. Materials, glazing, lighting, shadows, ambient occlusion, section clipping and adaptive mobile quality are not changed in this phase.
- [ ] Chrome testing. `list_connected_browsers` returned no browser. Nothing has been tested in a browser, and no browser result is claimed.
- [ ] Live Gemini calls. The edit route, the recognition passes and the benchmark have not been run against the real model.

**Unverified.**
- Whether the real model returns valid operation plans for the edit route.
- Free-tier RPM and RPD for gemini-3.5-flash-lite (the rate-limits page did not print them for that model).
- Image input and structured-output support for gemini-3.5-flash-lite.
- Overlay and restore behaviour in the browser.

## Phase 1: recognition and uncertainty (2026-12-04)

**Done and connected to the analyze route.**
- [x] Each plan reference is recognised, not only the primary. `recognitionSources` takes the primary and every reference the header call reads as a plan; the plan references share the recognition allowance (`src/lib/gemini/vision.ts`). Elevations, sections and photographs keep the single call's elements. Ids from a non-primary reference are prefixed `r{n}-`, so they cannot collide.
- [x] Cross-reference reconciliation (`src/lib/vision/reconcile.ts`, pure). It makes same-drawing links symmetric, adds fingerprint duplicates, records conflicts (one id naming two kinds or two labels), reports labelled kinds that the elements of a reference do not account for, and reports kinds shown only in a non-plan reference. It never merges elements that the references do not link. Runs in the analyze route after recognition.
- [x] Uncertainty is stored per element (`Element.uncertainty`, separate from `provenance`) and per geometry element (`Geometry.uncertainty`, built from slab, stair, pergola and column provenance in `buildingFromSketch`). Confirmed elements carry no entry. Observed outlines are medium; inferred ones are high, with the reason "inferred from the references, not shown directly".
- [x] Renderer support is separate from uncertainty. The Pascal preview and the 3D viewer no longer list uncertainty as "unsupported" or "not drawn". Tests: `tests/unit/pascal/scene.test.ts`, `tests/unit/geometry/uncertainty.test.ts`.
- [x] The studio's Uncertainties list shows conflicts, missing information, limitations, high-uncertainty elements and a count of medium ones.

**Tests:** `tests/unit/vision/reconcile.test.ts` (14), `tests/unit/vision/multi-reference-route.test.ts` (6, with mocked header and pass answers), `tests/unit/geometry/uncertainty.test.ts` (4). Full run: 48 files, 432 tests passing. `npx tsc --noEmit -p .` clean. `npx eslint src tests` no output.

**Partial or not done.**
- [ ] Joint multi-image understanding pass. Not built. The header call is the only pass that sees all references together.
- [ ] Adaptive regional analysis beyond the primary tiles. Not built.
- [ ] Walls and openings carry provenance but get no separate uncertainty entry; uncertainty is listed for slabs, stairs, pergolas and columns only.
- [x] Product daily and session usage ceilings removed in the 2026-12-07 follow-up above. Per-analysis processing and retry bounds remain.
- [ ] Live model behaviour of the new recognition passes is unverified. No paid or live call has been made.

**Phase 2 and Phase 3 are not started in this change.** Floor and level operations, curved glazing, pergola extension and room geometry edits are still unsupported. Visualisation changes (materials, glazing, lighting, shadows, section clipping) are not made, and no browser test has been run.

## Phases 1–3 completed and integration checks (2026-12-05)

Commits on `poc/architectural-engine`: `dbe37b8` (joint reading, call allocation, wall and opening evidence), `75a1d23` (storey, room, glazing, opening, pergola and stair operations, selection scope), `3e9ad76` (visualisation and native Pascal openings). Nothing pushed, merged or deployed.

**Phase 1, done.**
- [x] Joint reading across references (`src/lib/vision/joint.ts`, `src/lib/gemini/joint.ts`). One call sees every reference together, downscaled to 1024 px. It returns each reference's view, level and side, plus correspondences between elements. A same-element link is accepted only when it is one-to-one, between different references, of the same kind and on compatible floors. Accepted links give both elements one id. Refused links are recorded as low conflicts, never merged.
- [x] Call allocation (`src/lib/vision/allocation.ts`). Bounded per-analysis work reserves capacity for corrections. Duplicate references reuse their twin's recognition. Recognition stops early when only that reserve remains, and the joint pass is skipped when it cannot be afforded.
- [x] Walls and openings carry uncertainty and source links. Each wall and opening also has a level.

**Phase 2, done.** Canonical operations, validated and atomic, for storeys (add, rename, height), room vertices, glazing (wall or curve), openings, pergola extension and stair connection. A selection in the change assistant limits an edit to the chosen storeys, rooms, curves, stairs or pergolas. Confirmed elements, openings included, are refused. The geometry has explicit `rooms`, plus level ids on walls, slabs, openings, stairs, pergolas and columns.

**Phase 3, done.**
- [x] PBR surfaces with world-scale textures and transparent physical glass (`src/lib/geometry/pbr.ts`).
- [x] Lighting (`src/lib/geometry/lighting.ts`): environment light, a sun with soft shadows fitted to the building, and interior lights placed inside the largest rooms.
- [x] GTAO ambient occlusion on the high tier, slab cuts in section, and adaptive quality (auto, low, medium, high).
- [x] Pascal draws doors and windows as nodes, glazed walls as curtain walls, columns, and wall materials. No new rendering engine was added.

**Checks (2026-12-05):**
- `npx vitest run`: 51 files, 487 tests passing.
- `npx tsc --noEmit -p .` clean, `npx eslint .` clean, `npm run build` passes.
- `npm audit --omit=dev`: 0 vulnerabilities. No service-role key in the code.
- Playwright on the production build, local Chromium: `public.spec.ts` 18/18 (desktop and mobile) and `presentation-sheets.spec.ts` 1/1 passed.

**Not verified, and why.**
- [ ] The signed-in journey Upload → Understand → Clarify → Reconstruct → Visualise → Verify → Correct → Save → Export, in a browser. `tests/e2e/studio.spec.ts` skips without `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD`. No disposable test account is configured. This is an external blocker.
- [ ] Rendering itself. Materials, shadows, AO and Pascal's new nodes have not been seen in a browser. The tests check scene content (meshes, materials, light positions, view frustums), not pixels.
- [ ] Live model behaviour of the joint and recognition passes, and the four school photographs. No live or paid call was made: free-tier structured-output support and quotas are still unverified (see above).
- Scene and reconstruction tests use hand-traced fixtures (`tests/fixtures/sketches/*.trace.json`). They show that the pipeline handles a traced model. They are not evidence of automatic architectural reconstruction from photographs.

## Walls-first reconstruction and model review (2026-12-05)

- Traced the pipeline from image preparation and Gemini plan reading through reconciliation, reconstruction, rendering, checking, and project saves. The layout reading already extracted topology with Pascal. The building step discarded it and made new walls from the outlines of named spaces. That lost openings, shared wall identities and slab voids. The new building step uses the extracted wall graph for each registered floor plan. Projects saved with the earlier schema still load.
- For supplementary floor plans, the joint reading can return corresponding landmarks. The builder fits rotation, scale, and translation and rejects a registration when the points disagree. Elevations and perspectives provide separate evidence and do not generate unseen floor plates. Door and window jambs set the opening width when available, and the model records assumptions for missing dimensions. Suspect stair traces inside rooms such as classrooms are flagged in the plan review.
- The model step shows the drawing beside its redrawn floor plan. Users can remove traced walls, add partitions, and rebuild. The model check identifies its input as the extracted trace. Accuracy against the drawing still requires visual review. The 3D viewer adds clay, technical and miniature presentations without changing the saved geometry. Studio can export the rendered geometry as GLB or download the editable model as JSON.
- Review of upstream source confirmed that Pascal's room-graph implementation supplies wall spans, junctions and enclosed faces, and the native slab system supports holes. Studio uses those features in addition to native wall, level, slab, door, window and column nodes. The Pascal stair system handles parametric flights. Studio keeps arbitrary stair paths in Three.js to preserve the traced walking line. Aedifex validates grouped changes and previews them before applying. Studio uses its existing validated and previewed operation flow. BimDown separates component validation from authoring. Floorplay's trace normalizer snaps T-junctions and uses wall direction to place openings. No third-party source or new libraries were copied into Studio. [Pascal room graph](https://github.com/pascalorg/editor/blob/HEAD/packages/core/src/lib/room-graph.ts) [Pascal slab system](https://github.com/pascalorg/editor/blob/HEAD/packages/viewer/src/systems/slab/slab-system.tsx) [Aedifex agent loop](https://github.com/TangSY/aedifex/blob/HEAD/packages/editor/src/components/ai/ai-agent-loop.ts) [BimDown furniture validation](https://github.com/NovaShang/BimDown/blob/HEAD/cli/src/furniture/validate.ts) [Floorplay trace normalizer](https://github.com/junglebabydev/floorplay/blob/HEAD/src/core/trace.ts)

### Approved Gemini benchmark

One live recognition request per model used the repository's `school-plan-a.jpg` fixture and the same layout prompt. The saved responses were replayed offline through the geometry processor. This fixture and the presentation sheet attached to the request are different inputs. The sketch names an art room at the centre, while the presentation sheet shows planted courtyard massing. The latter gives visual intent and does not establish an upper-floor plan.

| Model | Annotated outlines found | Mean outline IoU | Observation |
| --- | ---: | ---: | --- |
| Gemini 3.5 Flash-Lite | 3 of 11 | 0.46 | Missed the front classroom partitions and read many repeated marks as stairs. |
| Gemini 3.8 Flash | n/a | n/a | The request timed out before returning an answer. |
| Gemini 4 Hydrogen | 11 of 11 | 0.77 | Recovered both L-shaped toilet blocks and the front classroom partitions, with three false-positive outlines flagged by the scorer. The central enclosure and circulation still need review. |

The scorer finds the best overlap for each annotated outline independently. A score at its threshold is a partial match and does not establish a one-to-one room count or construction accuracy. Hydrogen is the leading candidate for `GEMINI_LAYOUT_MODEL` on this fixture. The active model remains operator-configured. One school case does not establish performance on unseen residential, commercial, institutional or irregular drawings. Detailed façades, native parity for every component, fitted interiors and landscaping, and photorealistic delivery remain open.

### Checks

- After removing the optional paid-provider fallback and fixing the section-cap dispatch, the full Vitest suite passed 518 tests across 54 files, including geometry, route integration, and the real SQL migrations on PGlite. TypeScript, ESLint, and the local production build passed.
- After the Pascal viewer readiness adjustment, TypeScript, ESLint, and `STUDIO_K_LOCAL_BUILD=1 npm run build` passed again. The focused synthetic Playwright flow passed on desktop, tablet, and mobile: it edited the plan, built the model, checked the JSON and GLB exports, saved and reloaded, and rendered the Pascal scene.
- The E2E analysis response was stubbed; no live Gemini request was made in this verification. The broader conversational AI journey remains unverified in the browser.
- `npm audit --omit=dev` was not run: automatic approval review rejected the network request because it would transmit the dependency tree, including scoped `@pascal-app/*` package names, to an external service without user authorization.
- The supplied presentation sheet's left-hand ground-floor plan was manually traced into a separate editable GLB and offline 3D viewer. The model uses the sheet's scale bar and assumed vertical dimensions. No school-specific tracing data was added to Studio.

## On-device still rendering (2026-12-05)

- Added an optional progressive WebGPU path-traced still action in the 3D viewer. It clones the visible model into disposable buffers, builds BVHs in cancellable workers, offers 16/32/64 sample settings and daylight/overcast/interior lighting, shows progress, and supports PNG download and saving to the session.
- Pinned `three-gpu-pathtracer@0.0.28` and `three-mesh-bvh@0.9.18` to match Three.js r187 and Pascal's BVH range. The package's WebGPU API is marked unstable upstream; the adapter requires WebGPU and supports standard/physical materials. A narrow shim avoids the 0.9.18 barrel's ambiguous duplicate WGSL export. [Path tracer v0.0.28](https://raw.githubusercontent.com/gkjohnson/three-gpu-pathtracer/v0.0.28/README.md)
- Production builds now use Next's supported webpack mode because the local Turbopack build remained in compilation without progress after the path tracer was added. The webpack config applies the repository's OpenCV browser patch and BVH shim. The production build passed; it reports Pascal `import.meta` critical-dependency warnings and one circular-chunk warning.
- The tracer now uses its documented 250,000-path default on unconstrained devices and 65,536 active paths on touch or low-memory devices. GPU timestamp queries enable adaptive frame pacing when available; without them, the device-tier budget is used as a fixed value.
- Checks: full Vitest suite 55 files / 525 tests passed; ESLint and TypeScript passed; production build passed. Still-render tests passed 7/7 and structural preparation tests passed 3/3. The synthetic Playwright workflow passed on desktop, tablet and mobile (3/3) against the local PGlite stand-in; it checked that the new render action is visible, while the analysis response remained stubbed.
- **Not verified:** a still image has not been rendered on a WebGPU adapter. The in-app browser blocked the capability probe's `data:` URL, and its policy forbids repeating the same probe through another browser path. Lighting uses a generated gradient environment, not a licensed HDRI; denoising and measured image-quality evaluation are not implemented. This is a render-path implementation, not evidence of photorealistic output.

## Parametric form integration (2026-12-05)

- The expanded browser journey is environmentally blocked on Windows. See [synthetic browser validation](SYNTHETIC-BROWSER-VALIDATION.md) for the observed failures, bounded diagnostics and isolated runner.

- Connected bounded sweep, loft and revolve forms to the canonical geometry model, unit conversion, structural validation, scoped conversational edits, material overrides and the shared Three.js scene used for preview and GLB preparation. Form parameters and points are described to the edit planner; creation, parameter edits, point moves and removal pass through the existing atomic confirmation flow. Storey copies create assumed form instances with new ids.
- Pascal preview lists these forms as unsupported because it has no matching native form node. Closed sweep and loft meshes now receive generated section caps; partial revolutions remain open and uncapped. Visual appearance and the resulting GLB containing forms have not been browser-verified.
- Checks: full Vitest suite passed 56 files / 531 tests; TypeScript and ESLint passed; the local production build passed. Build warnings remain for Pascal `import.meta` usage and one circular chunk.

## Reference construction and rendering follow-up (2026-12-05)

- The existing analysis response can carry one bounded construction plan for photos, perspectives and elevations that lack a usable plan. Vision compiles it into the same metre-based model used for editing, save, Three.js rendering, Pascal conversion and export. Reviewed plan topology retains priority. The construction compiler builds closed perimeters, curved and glazed walls, hosted openings, floor plates, partitions, stairs, columns and sweep, loft and revolve forms. A standard roof uses the upper footprint. The compiler refuses an invalid transaction, a contradictory confirmed storey count or ground-floor height, and a stair arrival without a slab opening.
- Source links distinguish visible features from inferred geometry. Appearance-only references cannot establish geometry. The comparison control shows the original reference beside the model and chooses a known orthographic view where available. Mixed references can add parametric forms to a reviewed plan when at least three non-collinear landmarks align. The same fit preserves the plan's native elements. Camera calibration, quantitative façade verification and augmentation of native elements from supplementary views remain open.
- Touch and mouse taps can select a visible parametric form for conversational editing or direct dimension edits. Conversational edits can add native curved and glazed walls. Wall openings use distance along the arc. The roof and storey visibility controls include parametric roofs.
- Still rendering accepts a local Radiance HDR environment and caps decoded texture size by device tier. Optional edge preserving grain reduction runs in an OffscreenCanvas worker and keeps the original render if the capability is unavailable. Preview PNG export uses the interactive renderer and is available independently of WebGPU. GPU lighting, still capture, worker behaviour in-browser and image quality require a successful hardware run. Guided OIDN denoising, a curated licensed lighting library and wider mobile verification remain open.
- Offline gallery fixtures cover single and multiple sources, stepped massing, wall geometry, an upper stair opening, source provenance and the shared model's Pascal and Three.js representation. An offline run of the actual GLB exporter found the curved native wall, swept canopy and lofted roof in the binary model. A small RGBE fixture checks preservation of linear brightness above 1 and malformed input handling. No live Gemini requests were made in this pass.
- Local checks passed: 539 tests across 58 Vitest files, TypeScript and ESLint. The final focused export and still suites passed after the last test changes. A concurrent run had stalled on calculator and database fixtures, both of which passed in the lower-concurrency rerun.
- The isolated production-mode build passed with the known Pascal and circular-chunk warnings. The generated route manifest held the expected instance marker and loopback Supabase origin. The normal output directory build failed twice with Windows `EPERM` when creating generated directories under `.next`, so this does not clear the normal build or browser acceptance gates.
- Playwright discovered the preserved tests. The browser connectivity blocker and the isolated runner are documented in [synthetic browser validation](SYNTHETIC-BROWSER-VALIDATION.md). Discovery does not verify runtime behaviour, canvas selection, HDR output or browser export.

## Architectural quality and acceptance follow-up

- [Master brief audit](STUDIO-MASTER-AUDIT.md) maps all 27 sections to implemented, partial, missing and unverified work. The original isolation failure is resolved: a single authorized runner built and served the real application and local Supabase stand-in, and Chromium authenticated. Webpack now compiles the Tailwind stylesheet, and readiness checks the served CSS as well as the synthetic marker and loopback origin.
- The initial visual pass inspected all four roof-visible concept previews. The freeform capture exposed folded panels that showed their opposite sides. Sweep and loft triangles now have outward winding, separately shaded profile creases and surface-distance UVs. Twisted panel subdivision keeps the authored corner positions and section boundaries. Revolve sampling uses the radius and angle. Regression checks cover front-facing intersections, texture coordinates and preserved profile vertices.
- Construction can specify actual leaf assemblies, recessed glazing, individually finished walls and forms, material references, pergolas, and exterior steps attached to a ground-floor door. The civic centre fixture combines connected wings, an upper stair void and curved façade, native columns, a lofted upper roof, a separate low wing roof, a swept balcony and its guard. The prompt asks for details based on evidence and intended use. Pascal names any assembly details it represents with standard native geometry.
- The still preview had a reproducible scene traversal crash when it removed a hemisphere light inside Three.js traversal. Pruning now runs before traversal. Canvas rendering has bounded shader preparation, stalled-progress recovery, device-loss handling and cancellable PNG encoding and grain reduction. Render glass requests dielectric transmission without changing the fast viewport material. Chromium software WebGPU reached shader preparation but produced no PNG in the observed run. The installed Chrome opened a non-fallback Intel WebGPU device on loopback. That probe proves access to an adapter; rendered image quality still requires an actual Studio output.
- The full offline run passed 550 tests across 59 files after adding the fifth construction fixture. The remaining browser and hardware evaluation stays separate. There were no live Gemini requests during this follow-up.
- The isolated production build passed after excluding generated output from lint. Desktop completed direct canopy edits and restored a previous saved revision. Mobile completed the model journey and the four touch widths. A separate run in installed Chrome passed the Intel HDR still and PNG export. Visual inspection showed corrected loft shading and residual low-sample noise, particularly in the glazing. This confirms a working physical WebGPU render and does not establish professional acceptance.

## Monumental components, construction planning and benchmarks A–H (2026-12-05)

- **Component system.** `src/lib/geometry/component-schema.ts` and `components.ts` add eleven parametric architectural components to the canonical `Form` union: dome (hemispherical, pointed, onion, elliptical; ribs), drum (faceted, arched openings), tower/minaret (bands, balconies, cap), arcade, gateway/pishtaq, vault (barrel, pointed, groin), stepped plinth, colonnade (line or ring; plain, tuscan, doric, ionic, corinthian, lotus), spire, moulding along an outline (fillet, torus, cornice, cyma, chhajja, crenellation) and jaali screen. Arch shapes are semicircular, pointed (equilateral), horseshoe, segmental, multifoil, ogee and flat. All geometry is deterministic. Repeated parts are merged into static meshes, not `InstancedMesh`, so GLB export, the path tracer's BVH and section caps see real triangles. Dimensional checks refuse arches that do not fit, openings wider than a drum facet and oversized screens.
- **Construction planning.** Construction plans carry a `strategy` (typology, composition, primary assembly and an assembly hierarchy with construction methods) and `components`. Elements are placed in support order: `on` seats an element on its support's top. Loops and missing or duplicate supports are refused. `mirror` and `radial` make copies marked `derived` from the drawn element. The model stores `design`, `assemblies`, `assemblyId` and `restsOn`. Changing a support re-seats its dependents (`form-stack.ts`); a confirmed dependent refuses that knock-on change unless acknowledged. Conversational edits gained `set_component` with per-type field checks, and selection scope includes assembly subtrees and dependents. The Gemini prompt describes strategy, components, `on`, mirror and radial; the response schema stays flat and Gemini-expressible (checked in `sketch-model.test.ts`).
- **Materials.** Added marble, sandstone, terracotta and metal surfaces with coursed-ashlar, vein and band patterns and derived normal maps.
- **Pascal.** Studio forms, stairs and pergolas are drawn inside the Pascal view as an extension layer, replacing the list of unsupported forms.
- **Storeys over a larger storey.** An upper storey standing within the one below now extends its floor plate as a roof terrace. Before this, the exposed part rendered as an open-topped room (seen on benchmark H). The main roof still follows the top storey's own outline.
- **Adaptive refinement (benchmark H).** `carryConfirmed` in `src/lib/model/canonical.ts` merges a model rebuilt from more references with the current one. Every confirmed element keeps its id, values and finish. Confirmed elements the refinement no longer contains are reported, never dropped. Vision offers "Refine from references" when a new construction would change the built model. Saving still refuses to lose confirmed elements without an explicit removal.
- **Benchmarks.** `tests/fixtures/architecture/benchmarks.ts` holds eight hand-authored construction plans. They test the deterministic system and are not recognition results:
  - A: house
  - B: four-storey L-block
  - C: curvilinear school
  - D: organic pavilion
  - E: domed mausoleum
  - F: courtyard mosque
  - G: twisting tower
  - H: two-stage villa

  Each one parses, compiles without issues, validates, round-trips and builds within its truth ranges.
- **Visual acceptance.** `tests/visual/render-benchmarks.mjs` renders six views per benchmark offline (Chromium/SwiftShader, every network request blocked) into [docs/acceptance/benchmarks](acceptance/benchmarks/). Every sheet was inspected. Defects found and fixed:
  - H's roofless lower storey.
  - E's side portals were encoded as `radial: 3` (120° apart, skewed into the walls). They are now one portal with `radial: 4`, and a regression test checks that each copy faces outward.
- **Visual limits that remain:**
  - Under the harness's single sun, shaded faces (E's front portal) show little recess contrast because the harness has no ambient occlusion.
  - Open barrel vaults read end-on as thin arcs, with no end walls.
  - E's hall walls carry no openings.
  - These are harness renders, not path-traced stills.
- **Normal-map regression found by the isolated browser run.** The synthetic Playwright layout journey failed on desktop. Applying a conversational canopy edit blocked the page for more than 15 s. Turning off the new surface normal maps made it pass, which proved they were the cause: under SwiftShader every normal-mapped material variant is costly to compile and shade. The fix has three parts:
  - Relief is now a high-tier feature (`RenderQuality.relief`).
  - A WebGL renderer reported as SwiftShader, llvmpipe, softpipe or Basic Render Driver caps the device at medium, so real software-GPU users also get the lighter path.
  - The Pascal extension layer uses plain colours like Pascal's own nodes.
- **Checks:**
  - **Vitest:** 61 files / 596 tests passed. The component tests had asserted once per float, so ribbed domes timed out under suite concurrency; they now assert once per mesh.
  - **Static checks and build:** TypeScript, ESLint (0 problems) and the production build passed.
  - **Synthetic Playwright layout journey:** this is the isolated build with the mock Supabase, external origins blocked and live AI disabled.
    - Tablet and mobile passed in a parallel run.
    - Desktop passed when run alone on the same build.
    - In the three-way parallel run, desktop's Pascal chunk did not load within 35 s, which points to contention.
  - **Gemini:** no live requests were made.

## Architectural knowledge and design completion (2026-12-05)

- **Knowledge engine.** `src/lib/architecture/` is a local, structured library: no separate model, vector database or service. It holds 39 styles with profiles (period, forms, plan, proportions, roofs, openings, façade, ornament, structure, symmetry, typical elements, elements foreign to the style, materials, modelling strategy); massing, historical, arch, dome, vault, order and contemporary elements; 26 design principles; 18 form strategies; and 12 typologies. Every concept has synonyms in professional and ordinary language and a geometry mapping:
  - `component`: a parametric component preset.
  - `recipe`: several components seated on one another (a chhatri is a base, a ring of columns and a dome).
  - `form`, `native` or `composition`: how Studio builds it.
  - `approximate`: built only approximately (muqarnas, fan vault), with the limitation stated.

  Search normalises accents and plurals and prefers the longest phrase. `retrieveKnowledge` returns only the named concepts, capped at 10 entries and 3,600 characters, so the whole library never goes into a request. The wording is original (see `LICENSES.md`).
- **Geometry added for the vocabulary:**
  - Lancet, tudor, elliptical, parabolic and trefoil arches.
  - Ribbed and cloister vaults, and faceted domes.
  - The composite order.
  - Baluster and tracery screens.
  - Buttresses, including flying buttresses.
- **Design brief and completion.** Construction plans gain:
  - `design`: intent; what the drawings settle and what is missing; library style and principle ids; roof and material strategy; and a treatment for each undrawn side (`continue`, `mirror`, `secondary`, `plain`).
  - `concepts`: library elements placed by name and expanded into seated components.
  - `alternatives`: up to three named variations compiled from the same plan, with no further request.

  `src/lib/vision/develop.ts` develops undrawn sides deterministically:
  - It classifies each wall by its outward side and reads the front's bay module and typical window.
  - A side as long as the front keeps the front's exact bays, so it lines up with repeated portals. A longer or shorter side continues the module, centred.
  - Doors become windows. A secondary side is quieter. A mirrored rear reflects the front only when it is the same length.
  - An upper storey that no reference shows stacks the front below it, with a guarding sill.

  Drawn sides and walls that already have openings are never changed. Developed openings are `proposed` and carry the note "Developed from the front elevation's bay rhythm; a design proposal, not drawn or measured".
- **Design checks.** `assessDesign` reports, without any score:
  - A blank side behind a front with a rhythm (unless the brief declares it plain).
  - Components that float above every support.
  - Elements foreign to the chosen style's profile.
  - Windows far from their storey's proportion.
  - A missing roof.
  - Counts of drawn, confirmed, inferred and proposed elements.

  Vision shows these as a Design check panel. "Select" limits the next described change to the finding's elements.
- **Conversation.**
  - Analysis and edit requests carry the retrieved knowledge digest. Edits add the selected elements' concepts and the model's styles.
  - The interpreter knows `set_component` choices (for example "change this arch to ogee").
  - A new `add_concept` operation places a library element by name, its parts seated on one another in one assembly.
  - Selecting an element shows what it is called and its definition from the library, with no request.
  - "Let Studio complete the rest" delegates every open question in one step.
  - The build card shows the completion plan and its options.
- **Mirror rotation fix.** A component mirrored across x took `180 − r` and across y `−r`, the wrong way round, so a front-facing element mirrored across x faced the rear. Symmetric shapes hid it until the Gothic benchmark's flying buttresses needed copies facing the other side. It is now `−r` across x and `180 − r` across y, with a regression test.
- **Completion benchmarks I–Q.** `tests/fixtures/architecture/completion.ts` holds nine hand-authored plans in which only the front, or a plan and the front, is drawn:
  - I: Mughal tomb from its front alone
  - J: Ottoman domed mosque
  - K: neoclassical hall with a portico
  - L: Gothic church with flying buttresses
  - M: Art Deco setback tower
  - N: Brutalist institute with a cantilevered block
  - O: tropical school with eaves and louvres
  - P: library from a plan and one elevation
  - Q: five storeys from one drawn storey

  The courtyard mosque (F), freeform cultural building (D), curved contemporary school (C) and twisting tower (G) are reused. Each completion plan compiles within its intended size, develops its undrawn sides as marked proposals and passes the design checks with no issue. Each benchmark request is recognised in professional and in ordinary words. Those tests found missing everyday phrases ("triangular roof end", "arched supports on the outside", "overhanging"), which were added. No plan is a template in the engine.
- **Visual acceptance.** All 17 sheets (A–Q) were re-rendered and inspected in [docs/acceptance/benchmarks](acceptance/benchmarks/). Fixes made after inspection:
  - Side windows half hidden behind portal piers, fixed by keeping the front's exact bays.
  - Upper-storey stacked windows taller than their storey, now fitted to it.
  - Windows behind portico columns in the K plan.
  - A single 12 m Brutalist storey, now three storeys.
  - The tropical roof's missing eaves.
  - Chrome-looking metal: roughness raised from 0.32 to 0.5.
- **Limits that remain:**
  - No half-dome, hip roof or separate pediment component. The Ottoman semi-domes are read as corner domes, and the classical pediment is the gable end.
  - Muqarnas and fan vaults are approximations.
  - Openings are rectangular cuts; the arch shape lives in components.
  - Lighting in front views remains flat in the harness.
- **Checks.** Typecheck, lint (0 problems), the full Vitest suite and the production build pass. Synthetic e2e: 37 passed, 20 skipped, 3 failed. The three failures are one journey (`studio.spec.ts` "creates a project, attaches a calculation and exports a protected rendering package") on each project; it also fails, at the same upload step, on the baseline commit 8a67f3e, so it predates this work and is not a regression. All architecture, construction and Vision journeys pass. No live Gemini request was made.

## Real architectural knowledge and precedent reasoning (2026-12-05)

- **Sources investigated.** 14 resources, with versions, licences and classes, are recorded in [KNOWLEDGE-SOURCES.md](KNOWLEDGE-SOURCES.md). GPL code (ArchLogicRAG, ShapeML, arch_generator) and unlicensed code (ArchiTech) are not used. Archnet, The Grammar of Ornament and HABS were not investigated in this phase.
- **Getty AAT.** `scripts/curate-aat.mjs` (dev-only) made a curated subset of 87 concepts (ODC-By 1.0) in `src/lib/architecture/data/aat.json`, matching only exact labels. The AAT's alternate labels widen recognition: "meshrebeeyeh", "honeycomb work", "cradle vaults", "semidome" and "arch buttresses" now resolve. Selecting an element shows its AAT term and id with the attribution.
- **Precedent library.** `src/lib/architecture/precedents.ts` holds 58 buildings, each with its Wikidata id. They span Mughal, Indo-Saracenic, Persian, Ottoman, Byzantine, Moorish, classical, Gothic, Art Deco, Brutalist, modern and organic work.
  - Each building carries typology, styles, climate, organisation, elements, materials and design-logic strategies (strategy → goal, optionally side treatments and suggested elements).
  - Retrieval is weighted attribute matching with stated reasons and no vector database. Nothing is retrieved when nothing is shared.
- **Precedents change decisions.** In `developElevations`:
  - A side the brief leaves open takes the best-ranked precedent's treatment. A front-only Mughal tomb gets a mirrored rear with its portal, as at the Taj Mahal, instead of a continued window row.
  - The student's explicit side treatments always win.
  - Proposed openings name the precedent, and `design.precedents` records what was consulted.
  - The design brief shows the precedents with their match reasons and offers, but never adds, elements they suggest.
  - A test compiles the same plan with retrieval on and off and shows the difference.
- **Gemini.** Analysis carries at most a 1,200-character precedent digest when the request matches precedents; edits carry at most one precedent. The library is never sent whole.
- **Detailing:**
  - semidomes (`dome.half`);
  - receding portal rings with a blind back wall, door and window (`gateway.layers`), and the pishtaq's alfiz frame with parapet and finials (`framed`);
  - fluted shafts, Corinthian leaf tiers, profiled entablatures (fasciae, frieze, triglyphs, cornice, dentils) and pediments carried over a portico's depth;
  - crocketed pinnacles;
  - dentil mouldings;
  - star-and-cross jaali.
- **Materials.** Limestone, granite, copper, bronze and lead now have their own PBR responses; marble's albedo was lowered. Domes in lead are matte (roughness 0.8, metalness 0.08), not chrome.
- **Light.** The default sun moved to azimuth 315°, front-left, so front elevations read with modelled shadow. The benchmark harness now uses the product's own exposure.
- **Benchmarks:**
  - I: framed, layered pishtaq and upper alcoves.
  - J: lead domes and semidomes.
  - K: fluted portico with pediment and a dentil cornice in limestone.
  - L: layered west portal and crocketed buttress pinnacles.
- **Gate.**
  - Typecheck and lint pass.
  - Vitest: 725 of 726 pass under the full run. The failure was `note-revisions.test.ts` timing out at 21 s under load; it passes alone in 3 s and is unrelated to this work.
- **Still open:**
  - Openings are rectangular cuts; arched heads are not cut into walls.
  - Muqarnas is approximate.
  - M–Q detailing is not upgraded: Art Deco ribs and crown, Brutalist board-marked depth, tropical screens, organic and multistorey bays.
  - There is no hierarchical ornament grammar yet.
  - No live Gemini evaluation of precedent use has been run.
- **Visual inspection** (all 17 sheets re-rendered in [docs/acceptance/benchmarks](acceptance/benchmarks/)):
  - I's rear now carries the mirrored portal and door.
  - J's domes read as matte lead, with the semidome visible.
  - K's portico shows fluting and a pediment.
  - L's buttresses carry pinnacles.
  - Known weaknesses: I's white-marble front is still pale in the front elevation, and K's rear is a near-blank secondary façade.

## Professional modelling quality: façade grammar, critic, detail levels (2026-12-05)

The aim was visibly better architecture in clay renders, not more styles or tests. Every claim below can be checked against images in [docs/acceptance/benchmarks](acceptance/benchmarks/), rendered by the product's own scene code.

- **Façade grammar** (`src/lib/geometry/facade-schema.ts`, `facade.ts`).
  - Exterior straight walls are built as articulated assemblies, not boxes with rectangular holes:
    - arched heads cut into the wall (pointed, lancet, horseshoe, multifoil, segmental, semicircular);
    - glass and frames set back at a reveal;
    - surrounds: band, architrave, alfiz with recessed spandrels, hood with label stops, aedicule with alternating pediments, deep frame, three-ring archivolt with nook shafts;
    - voussoirs and keystones, slab or bracketed sills;
    - glazing: cross, grid, two-light tracery with an oculus, louvres, and star-cross lattice cut as real holes with no glass;
    - plinth courses, string courses;
    - cornices: band, corbelled, classical with dentils, chhajja with brackets, parapet, crenellated;
    - pilasters with base and capital, blind arched niches in two tiers, rustication and panel joints that avoid the openings;
    - fins of varying depth;
    - curtain walls with per-floor spandrels, slab edges, mullions and caps.
  - Defaults come from the first style; a planner's or student's choice overrides them.
  - Pieces are merged per material and element and keep their element id, so openings stay selectable.
  - Curved walls keep the earlier builder.
- **Monument components.** Domes have a base collar and a lotus crest. Drums have blind arches and engaged colonnettes. Minarets have stepped corbelled balconies with open railings and a columned lantern within the same height. Lathe-turned chhajja eaves sit on lotus colonnades.
- **Organic and contemporary forms.** At detail 3 and above:
  - revolves carry meridian ribs and rings;
  - lofts carry floor rings and mullions that follow a twist;
  - sweeps carry portal frames.

  They are kept inside the form's extent.
- **Detail levels.** `buildReferenceScene({ detail })` supports four levels:
  - 1: massing.
  - 2: frames and glass.
  - 3: façade grammar and articulation.
  - 4: voussoirs, keystones, dentils, brackets, merlons, label stops, nook shafts, joints.

  Tests check that triangle counts rise level by level. The 3D studio builds detail 3 on low-tier devices and 4 elsewhere. While the camera moves it hides detail-4 meshes and skips ambient occlusion, then restores both when the camera stops.
- **Critic and refinement** (`critiqueFacade` in `src/lib/architecture/assess.ts`).
  - Deterministic checks:
    - depth layers;
    - a base course;
    - a defined top;
    - entrance emphasis;
    - long walls of identical windows without bays;
    - a head shape foreign to the style (a note only);
    - flat unarticulated walls.
  - Each finding carries at most three validated `set_facade` operations.
  - Compilation applies them once to fields the plan did not state; it never touches walls, openings, forms or a confirmed façade.
  - The design check shows the remaining findings with an Apply button that uses the same operations.
  - The completion tests require every benchmark to pass the checks after this single pass.
- **Point and edit.** `set_facade` is a new model operation. The interpreter knows it, and a student's change confirms the façade. Edit sheets (`*.edit.jpg`) show a selected element changed under an enforced selection (I: a minaret shaft; R: the crown storey; D: the flowing roof) and a façade change. The operations' reported targets are printed on the sheet: for I, `component-12`, then `facade`.
- **Materials and rendering.**
  - Marble is honed (roughness 0.5) with slab joints and faint varied veins.
  - Surface textures use anisotropic filtering.
  - The sheets use three.js's GTAO pass and close cameras on the front wall.
  - Lead domes stay matte.
- **New target R.** A contemporary tower turning 6° per floor on a limestone podium, with a curtain-wall lobby, a setback and a metal crown.
- **Acceptance evidence:**
  - every benchmark's main sheet and a clay detail sheet (`*.detail.jpg`);
  - for the three targets, elevations (front, rear, left, right, aerial, material perspective) and edit sheets;
  - before/after comparisons with commit a120207 in `compare/`;
  - GLB exports from the product's exporter (`D-organic.glb` 0.6 MB, `R-contemporary-tower.glb` 2.7 MB). I's GLB is 27 MB (163 meshes, 279,688 triangles) and was not committed.
- **Seen in the renders:**
  - I: rectangular glazed cuts became pointed lattice windows in alfiz frames, with an upper tier of arched niches; minarets have balconies, railings and lanterns.
  - K: gridded windows in architraves with sills, rusticated base, pilaster bays on the side.
  - L: lancet windows under hoods; the west portal's layered rings.
  - R: slab edges, spandrels, fins and the twist read in clay.
  - D: ribbed shell and gridshell.
- **Remaining deficiencies:**
  - Large white-marble façades still read pale and low in contrast in the front elevation.
  - Curved façades are not articulated by the grammar.
  - Multifoil heads leave small notches at the tops of the upper niches.
  - L's rear (apse) and K's rear are near-blank.
  - The eye-level framing is wide on low buildings.
  - The faint dark arcs in I's material corner view are probably shadows of the minaret balconies. This is not confirmed.
  - No licensed HDRI or photographic PBR sets were added; materials are still procedural.
  - Muqarnas remains a stepped approximation.
  - No live Gemini visual evaluation was run; the no-live-Gemini restriction stands.

## Courtyard institute handover

- The hand-written institute plan now parses against `ConstructionPlan`. The terrace inset stays within its footprint and the terraces remain attached to the front block at each storey. Doors link the main entrance axis to the courtyard and the rear range. The rear range and hall have a shared opening along their join.
- The compiler takes the union of occupied footprints and subtracts voids on the shared storey grid. Inferred perimeter edges receive a single owner, referenced walls keep their geometry, and partitions are kept. Floor and roof plates claim their actual plan area at each datum. Their intersections are cut in the model before rendering or GLB export.
- Regression tests cover a detached ground pavilion, disconnected wings, a shared-wall seam, referenced plate protection, floor-plate intersection area and mesh overlap. Horizontal wall caps still coincide with slab tops where the plates bear on walls. Other detected intersections include façade pieces at wall corners and around openings.
- The [institute evidence](acceptance/composed-institute/) contains full-size raster renders, four elevations, an edit sheet and a GLB. The [construction plan](../tests/fixtures/architecture/composition.ts) is the benchmark input. The roof edit raises its crown while leaving the springing in place.
- The same viewport can attach selected architectural elements to the change assistant. Desktop Shift-click toggles membership in the selection. The assistant retains its existing preview, discard, apply and model history. A browser test drives a wall selection, a material edit, undo, redo and JSON export.
- The browser render harness verifies GLB contents against the canonical slabs and forms by decoding the exported binary. The saved report includes the mesh and triangle counts read from the file.
- No live Gemini requests were made. Browser and device-level acceptance remains separate from deterministic plan compilation and the raster benchmark images.

## Scoped editing and browser follow-up

- The viewport attaches model-space coordinates in addition to the stable element ID. A wall-specific façade operation applies on a straight exterior wall without changing the building defaults or other walls. The wall's confirmed treatment persists with the canonical model. Pascal shows the same customised wall through Studio's extension layer.
- The institute plan now has two stair paths and openings in their arrival slabs. Pascal levels use offsets from its stacked storey planes. Pascal slab elevations use offsets from their parent level. A regression test checks the final heights against the canonical slab datums, including upper roofs.
- The protected rendering package journey exposed that the manual region editor and brief were unreachable without AI analysis. A loaded reference now exposes the editor. A written request exposes the manual brief. The regression follows the current controls and still checks the package contents and session restoration.
- Written design ideas can enter the standard modelling workflow with zero uploaded images. The analysis request still requires the student's brief and existing AI consent. Image recognition passes are skipped. The construction compiler marks text-only building geometry as proposed.
- The first complete isolated browser run recorded 39 passes, 20 skips and 4 failures. The point-and-chat journey passed on desktop, tablet and mobile. The tablet and mobile layout journeys passed. The desktop layout journey reached Pascal and timed out waiting for scene readiness. All three protected package journeys stopped at a stale instruction-field label. The follow-up run checks the revised manual path and brings the Pascal viewport into view before testing readiness.

## Priority renders and remaining acceptance

- The follow-up browser run passed all 10 applicable journeys. The local WebGPU test passed cancellation, restart, denoising, download and save at 32 samples. A second run recorded Intel Gen12LP, 16 samples, 1280 × 718 output and 54.669 seconds for the copper-roof fixture. See [synthetic browser validation](SYNTHETIC-BROWSER-VALIDATION.md).
- The [four priority benchmarks](acceptance/priority-benchmarks/README.md) have full-size raster perspectives, elevations, aerial and detail images, local-edit sheets and verified GLBs. The Mughal gate width was corrected from the front-window positions. The critic now reports projected gateway pier and window overlap for straight exterior walls. An upper volume cannot use a subtracted court as its support.
- The full final unit gate passed 753 tests across 70 files. TypeScript, ESLint and the production build passed. The build retained the existing Pascal `import.meta` and circular-chunk warnings. The earlier sandboxed run could neither reach the loopback mock for sign-in nor create a generated directory under `.next`. The authorized local rerun cleared both failures.
- The remaining architectural acceptance work includes general composition over an existing traced plan, continuous smooth lofted shells with intentional creases, local façade treatment on curved walls, more complete mass editing from chat, component junction cleanup, and the remaining presentation environments. Hard intersections remain at some façade corners and at wall caps adjoining slabs. The organic annex interior is schematic. GLB uses the model's base finishes and has no photographic material maps.
- Resume with registration of proposed masses against reviewed floor plans, followed by extended form and detail quality and the unseen-input evaluation. The full local engineering gate must cover those changes before live Gemini use. Zero live requests were made in this handover continuation.

## Registered composition over reviewed plans

- The plan landmark transform now places wings, glazed bridges, voids and roofs directly into the reviewed floor plan's metre frame. Massing derives occupied footprints from the union of reviewed room plates, including holes and disconnected parts. Reviewed walls, openings and plates retain their IDs and geometry. The proposed floor plates are trimmed around those originals, and a void that cuts a reviewed plate is refused.
- The registered additions appear in the existing build-from-drawings path. Tests cover translated landmarks, a joined wing, a court cut through the new wing, an upper bridge, no duplicate wall along the join, and protection of a confirmed wall, opening and plate. The initial focused test run and TypeScript passed. No live provider requests were made.
- The reviewed storeys remain the datum for this pass. A retained wall at a join relies on an existing passage for circulation. Cutting a new passage into reviewed geometry needs a separate explicit edit.

### Continuous architectural forms

Lofts can follow a bounded cubic between authored sections. Deliberate folds retain separate normals and the authored profile remains editable. Sweeps allocate more samples where the path curves, smooth the seam on closed curves, and keep polyline corners sharp. The organic pavilion and twisting tower fixtures use continuous lofts. TypeScript and 22 focused tests passed. Full-resolution render review is pending.

## Composable architectural programs

- The existing construction plan now accepts named geometry definitions and places them as nested assemblies. Program entries use ordinary sweeps, lofts and revolutions. Each placement has a local transform, optional bounded numeric bindings and optional linear or radial repetition. The compiler resolves dependencies, validates the expanded forms, and preserves independent IDs for copies. It refuses cycles, missing parameters, invalid dimensions and excessive expansion before producing a canonical model. The analysis stored with the session retains the source instructions.
- The repeatable seating component builds a continuous stepped support and instanced chairs in straight or radial blocks. A deterministic two-tier stress fixture produced 39,648 seats across 32 independently editable blocks on one shared chair geometry. The GLB translation accessors independently contain the same number of instances. This fixture measures seating expansion and export. It has no concourses, spectator routes, large-span roof or independent architectural input.
- Original venue concepts now link vocabulary, placement rules and specific geometry. Their source and reuse audit is in [Knowledge sources](KNOWLEDGE-SOURCES.md). The construction tests cover local bindings, nested transforms, hosted support, stable identifiers and atomic refusal. The unit suite passed 760 tests on the first integrated run.
- Program output uses existing form edits and selection protection. A chat edit changes that canonical instance and does not update its saved definition. New program definitions currently combine sweeps, lofts and revolutions. Path or surface arrays, custom indexed meshes, arbitrary surface Boolean operations, and editing a definition’s variable through chat remain open. No live Gemini request has been made.
- The local Chromium run generated full-resolution clay views, four elevations per model, material perspectives, eye-level views and detail crops for the monument, tower, pavilion and courtyard institute. The renders were rasterized. The pavilion review found an angular mismatch between the annex shell and ribs. The correction uses the shell’s angular frame, and the follow-up material perspective shows ribs following the shell sector. The organic roof still shows facets at polygonal plan corners, and the institute court and pavilion interiors remain schematic. The tower's glass exposes large, mostly empty rooms. The detailed composite-sheet pass stopped when Chromium closed during rendering.
- The four revised GLBs were exported and read back in isolated Chromium. Each contained embedded color and normal maps, a texture-scale extension, UV coordinates on textured primitives, and the expected slabs and architectural forms. Browser export omits procedural normal textures when the glTF writer cannot resample them. Photographic maps come from the existing licensed library.
- The first current browser pass succeeded on the new reusable-assembly edit, written brief, multistorey fixture and desktop point-and-edit journey. Ten other checks timed out during sign-in, session setup or upload. The rerun uses one worker and the revised GLB exporter. This work does not lift the live Gemini gate.

## General-purpose architectural AI & geometry engine

- **General-purpose architectural DSL:** Extended `ConstructionPlan`, `programs`, and `Form` without introducing a competing modeling engine:
  - Safe bounded math parser (`src/lib/vision/expr.ts`) supporting mathematical expressions on `programs` bindings and instance arguments without `eval`.
  - Controlled half-space triangle clipping (`src/lib/geometry/clip.ts`) attached to forms (`clip`).
  - Parameterized `extrude` (holes, taper, twist, shell thickness, bevel, steps), 3D/custom-section/twisted `sweep`, shelled/open-ended `loft`, partial-angle/shelled `revolve` (`startAngle`), and explicitly non-semantic custom indexed `mesh` geometry (`sourceProgram`).
  - Procedural `pathArray`, `surfaceArray`, and compact `InstancedMesh` GPU instancing (`EXT_mesh_gpu_instancing` in binary GLB). Fixed a visual inspection finding in `flushInstances()` where `form.base` was applied both in prototype geometry and instance translation matrices.
- **Architectural intelligence & unified self-inspection:** Added 23 composable system/spatial/environmental concepts (`src/lib/architecture/concepts/systems.ts`), expanded modern precedents (`src/lib/architecture/precedents.ts` including Stansted, Liège-Guillemins, Munich Olympic Stadium, Barcelona Pavilion, Centre Pompidou, Paimio Sanatorium), and added unified deterministic model inspection (`src/lib/architecture/inspect.ts`) across all 13 geometry, junction, intersection, level, circulation, proportion, and detail categories.
- **Tool registry, bounded reasoning loop & conversational programming:** Added 15 schema-backed architectural tools (`src/lib/vision/tools.ts`), bounded `compileAndInspectConstruction` + multi-turn `runArchitecturalPipeline` (`src/lib/vision/pipeline.ts`), `generateWithTools` (`src/lib/gemini/provider.ts`), post-recognition context enrichment (`src/lib/gemini/vision.ts`), and atomic conversational `add_mass`, `add_program`, and `set_program_variable` (`src/lib/model/operations.ts`).
- **Verification & visual acceptance (`docs/acceptance/engine-benchmarks/`):**
  - Open-ended stress fixtures (`tests/fixtures/architecture/stress.ts`) and held-out compositional generalisation fixtures (`tests/fixtures/architecture/generalisation.ts`) compile cleanly without typology-specific code through `compileAndInspectConstruction` (`football-stadium`, `multiplex-cinema`, `airport-terminal`, `multistorey-hospital`, `shopping-mall-atrium`, `railway-station`, `twisting-skyscraper`, `organic-cultural-centre`, plus asymmetric suspended canopy, interlocking clipped shell museum, terraced courtyard palace, and spiral ramp rotunda).
  - Offline Chromium WebGL renders and binary GLB checks inspected in `docs/acceptance/engine-benchmarks/` (including clay/realistic hero perspectives and stadium section cutaway).
  - Remaining gaps: live Gemini multi-turn unfamiliar-image tests remain behind the active live-API gate (`0` live requests executed); arbitrary `mesh` forms explicitly disallow semantic wall/opening edits outside base/program regeneration.

## Inspector correction (2026-12-06)

- Corrected the duplicate-component rotation comparison: coincident components with matching rotations, including equivalent wrapped angles, are now reported. Oppositely oriented components are no longer classified as duplicates solely on that basis; other intersection checks still apply.
- The focused architectural inspector tests pass. This correction does not establish architectural design quality, independent Gemini generalisation, or completion of the chat-first product directive. The live evaluation gate remains in place.

## Chat reliability audit (2026-12-06)

- The in-progress chat route called Gemini directly without Vision's per-call reservation and accounting. That integration is unavailable until each provider turn is budgeted; Vision's existing route is unchanged. No live provider call was made in this audit.
- Removed the fixed example-building fallback and unrelated hardcoded comparison, sheet, material-board and checklist responses. Unsupported requests now report that the requested output was not produced. The model compilation and editing paths remain covered by a mocked tool-loop fixture, not a live model.
- Chat calculators now request essential inputs and disclose defaulted inputs instead of silently presenting sample-project values as the user's result. Natural-language parsing and the remaining defaults need further evaluation, especially units and jurisdiction-specific constraints.
- The chat-first transformation, comprehensive source/licence audit, independent visual benchmarks and gated live acceptance are still incomplete. Existing uncommitted chat changes predate this audit and remain in the working tree.

## Chat quota preparation (2026-12-06)

- The multi-turn Gemini tool adapter now requires a caller-supplied per-turn provider-call wrapper, and preserves quota errors. A stubbed HTTP test verifies that denying the second turn stops the second provider request. This is a prerequisite, not a database-backed reservation or an enabled chat integration: the existing quota RPC requires an owned Vision session and chat needs its own owner-scoped accounting. The live chat route remains disconnected pending that work.
- Chat scale conversion recognises explicitly stated millimetres, centimetres and metres, including an unlabelled quantity such as 18.35 m at 1:150; the deterministic calculation produces 122.33 mm. More general natural-language measurement parsing remains open.
- Chat now reports conversation and message persistence failures instead of returning an unsaved reply as a successful saved conversation. Focused mocked-route tests exercise failure before generation and during assistant-message saving; full reload and retry behavior still needs browser verification.

## Budgeted chat wiring (2026-12-06)

- The uncommitted chat migration now reserves each model turn against an owned conversation, using the same user lock and daily ledger as Vision. A PGlite test covers consent, owner isolation, conversation and daily limits, Vision's shared daily limit, completion ownership and ledger retention after conversation deletion. This is a local schema change; it has not been applied to a hosted database.
- The chat route now connects text requests to the architectural tool loop through those per-turn reservations, and refuses model replacement or unconfirmed AI tool edits when an existing model is active. Unsupported attachments are explicitly reported as unanalysed. Tests use mocked provider calls; no live Gemini call, model-quality assessment, browser acceptance or production deployment was performed.
- Earlier notes that chat had no reservation described the state before this change. The full local gate, live evaluation authorization, persistent artifact validation and the broader product acceptance remain open.

## Chat persistence and spatial area (2026-12-06)

- Newly created conversations now update the URL, so a reload can restore them. Deletion asks for confirmation, waits for the server, and reports failures. A fresh isolated production build and desktop/mobile Playwright tests passed for calculator chat reload, cancellation and confirmed deletion; the later desktop keyboard-focus visibility change has not been separately browser-tested. The build emitted existing Pascal/webpack dependency warnings. Two sandboxed builds failed with `EPERM` in generated directories; the isolated elevated run succeeded.
- Spatial fulfilment converts geometry to metres, subtracts slab holes, avoids reporting success when it finds issues, and compares the unrounded coverage value. A courtyard fixture checks the result in metres and millimetres. This remains a coarse check: overlapping floor plates are summed rather than unioned, and spatial arrangement and circulation are not certified.

## Studio chat images and drafts (2026-12-06)

- Unsent text is stored per user and conversation on the browser and restored after reload; a failed request restores the submitted text when the composer is otherwise empty. File attachments are not stored as drafts.
- Chat can send up to four validated PNG, JPEG or WebP images of at most 250,000 bytes each to the configured, consent- and quota-gated Gemini tool loop. The server checks base64 and file signatures before forwarding; the composer displays a preview and rejects unsupported or oversized files instead of silently dropping their contents. PDFs, larger images and other files still require Vision. This forwards actual images but does not establish visual understanding or architectural accuracy; all model-path tests used mocks.
- A full local unit run on the preceding revision reported 829 passing tests and one failed mock-Supabase suite due to a loopback fetch error. The same three mock-Supabase tests passed when rerun with local loopback access outside the sandbox. This is not an all-green single run of the latest revision.
- Fresh isolated desktop and mobile browser runs passed draft restoration, image preview and reload, clear AI-unavailable handling, conversation reload, and cancelled/confirmed deletion. A first run exposed a same-origin check incompatible with the synthetic server's internal hostname; it was corrected and the full browser flow rerun. These tests disable live AI and do not establish image-understanding quality.

## Studio model provenance and tool contracts (2026-12-06)

- Tool declarations now expose the existing construction-plan and spatial-program fields instead of opaque objects, with the same server-side validation. The bounded tool loop refuses more than 16 tool calls, and chat permits a larger construction response within the existing request budget. Schema compatibility and output quality with the configured live Gemini model remain unverified behind the live gate.
- A compiled model records the exact plan and spatial program used at compilation, subsequent tool edits, the reference digest and image identifiers, and its automated inspection. Later chat edits load the owned saved artifact as the source of truth, retain the source record and create a parent-linked version with a refreshed inspection. Failure to save a creation is reported. Chat model-area estimates now exclude roof slabs and courtyard voids and convert units; overlapping slabs can still be counted twice.
- Tests use deterministic programs and mocked provider responses. They do not establish that Gemini independently produces a functional building or that the architecture meets professional standards.
- Isolated browser checks passed on desktop and mobile for the calculator, a hand-authored model card and full-screen viewer, and conversation persistence. The first combined run had two mobile selector failures caused by hidden or duplicate sidebar entries; the corrected mobile run passed. Follow-up unit checks also verify that omitted artifact IDs do not let a stale client model replace the latest saved model. No live AI call was made.

## Feature-lock continuation (2026-12-06)

- [Feature-lock checklist](FEATURE-LOCK-CHECKLIST.md) reconciles the current provider wiring with earlier chronological notes and maps the approved directives to evidence and remaining work.
- Floor-plate area now unions overlapping plates at each elevation, subtracts uncovered holes, excludes roofs and converts units. Both spatial fulfilment and chat model statistics use the shared calculation. The focused 22-test run, type check and focused lint passed. The area remains an estimate and is not evidence of functional layout or certification.
- The full unit suite completed with one worker and local loopback access: 85 files and 851 tests passed in 211.25 seconds. The lack of intermediate output was investigated by checking the live worker processes, which continued to change as suites advanced. This is not a substitute for the remaining integration, security, production-build and browser gates. The Monuments of India catalogue remains incomplete; upstream code and asset licences have been rechecked in [Knowledge sources](KNOWLEDGE-SOURCES.md).

## Presentation export continuation (2026-12-06)

- The existing sheet editor now offers a 150 ppi PNG download. A Chromium test generated an A4 landscape PNG and checked its dimensions and embedded image pixels. The existing isolated PDF test confirmed one page and correct page dimensions for A0–A4 in both orientations. PDF output still uses the browser print dialog; an automatic PDF download and the complete in-app jury workflow remain outstanding. CSS rendering parity, large-sheet/mobile memory usage and other browsers are not yet verified.
- The first SVG-to-canvas approach failed in Chromium because the canvas was tainted. It was replaced with html2canvas, whose installed documentation notes that its DOM rendering can differ from the browser and has incomplete CSS support. The sandboxed browser run could not find Playwright's installed browser; the isolated checks passed with local browser access outside the sandbox. No live provider call or deployment was made.

## Pinned monument catalogue (2026-12-06)

- Imported 225 metadata records from the pinned, MIT-licensed Monuments of India source using a static parser that does not execute its builders. The source licence is included; source metadata is not independently verified. Fifty-four records have literal named-part lists recognized by the importer. Matching named landmarks now supplies attributed catalogue metadata and matching existing geometry concepts to Vision's knowledge pipeline, tool calls and chat's provider context. This is not an import of complete 3D models, and it does not establish reconstruction fidelity or a live AI result.
- After the presentation changes, the full local unit suite passed again: 85 files and 851 tests with one worker. The production build completed with existing Pascal/webpack warnings. These checks predate the monument integration; its own focused checks and the subsequent full gate are separate.

## Upstream builder integration (2026-12-06)

- Vendored the pinned MIT source needed to execute the actual Taj Mahal dome-shell builder. A guarded construction tool places the scaled shell into a newly compiled metre-based model; a test checks every vertex and index and canonical JSON round-trip. It does not yet include the separately modelled Taj crown, drum or finial, and no end-to-end independent AI or full mosque output has been verified. Existing-model chat edits remain guarded.
- Executed the upstream Red Fort builder in low-detail mode for a local complexity audit, using a stand-in canvas for its generated sign textures. It produced 934 mesh objects, 529 instances and 293,874 triangles. This is a geometry-count audit, not a fidelity or rendering test. Studio's existing 160-form limit and per-mesh limits, plus materials, textures, instance and edit semantics, require an adapter before the actual model can be faithfully persisted and edited; no substitute Red Fort model has been claimed.
- A synthetic end-to-end Vision export test found that the app's CSP disallows `fetch` of local blob URLs. Local image conversion was changed to avoid changing the CSP; the full browser flow must be rerun before PNG or automatic PDF export can be considered verified.
- The synthetic Vision browser flow was rerun with one build worker and passed: it created a competition sheet, uploaded an image and downloaded a 150 ppi PNG and a PDF containing the image at the selected paper dimensions. This does not verify automatic model-derived imagery, chat integration, mobile memory use, or visual parity.
- Added a lazy allowlisted loader for all 225 pinned upstream builders and a shared scene index with explicit mesh, expanded-triangle and estimated-buffer/texture budgets. The [audit results](monument-low-detail-audit.json) cover each builder in low-detail mode with a stubbed canvas, not real rendering. The index preserves shared geometry and part markers; canonical assembly persistence, integrated interaction, real-device limits and per-monument exports remain unverified. Its memory estimate is not total browser memory, and the budget is checked after source construction.
- A parameterised Taj dome assembly uses the original source drum, shell, lotus and finial functions. A local test compares their part bounds against the upstream Taj builder and exports the assembly to a binary glTF scene. This is not an end-to-end chat, persisted artifact, render fidelity or full-monument GLB test.
- Direct named-monument requests now save a source-builder descriptor without a Gemini call, with a lazy viewer for the pinned source scene, tagged-part lookup, PNG capture and GLB download. A synthetic desktop Red Fort test passed through chat, reload, opening the scene and downloading PNG and GLB. The test checks file signatures; it does not establish full visual or GLB fidelity, mobile performance, editable canonical assemblies or per-monument export quality. Source-model edits remain blocked in the provider tool loop until a protected editor exists. The migration still has not been applied to a hosted database.

## Architectural knowledge continuation (2026-12-06)

- [Knowledge sources](KNOWLEDGE-SOURCES.md) now contains the requested source-by-source rights and integration audit. It corrects the earlier blanket statements about bSDD and IFC-Bench: dictionary and underlying model licences must be checked separately. Several sources do not establish separate AI-use permission; no permission is inferred from access alone.
- The existing retrieval tool and Vision/chat context now use applicable selected forms, confirmed project requirements, typology, style, missing concepts and inspection findings. Builder identifiers precede narrative guidance; the tool returns compact component parameter schemas and reports measured UTF-8 payload size. These are local measurements, not provider token counts. Studio-authored records are identified as conceptual guidance rather than certified or independently verified rules.
- Added Studio-authored, operational guidance for library planning, human clearance, acoustic separation, equipment access, circulation continuity and drawing annotations. Removed three unsourced numeric design heuristics from the daylight, ventilation and truss descriptions. The 13 brief-family checks are deterministic retrieval tests only, not evidence that live AI output quality improved.
- The complete source-derived Taj drum, dome, lotus and finial can be converted to grouped canonical mesh elements for a newly compiled model. Source vertex normals and UVs are retained when present. This is not yet a verified end-to-end independently generated mosque, and source materials/shaders and interactive parameter editing remain incomplete.
- The catalogue resource audit also completed all 225 builders at the source's high-detail setting; the per-builder output is in [monument-high-detail-audit.json](monument-high-detail-audit.json). The audit stubs canvas drawing and measures source construction and estimated resources only. The earlier Red Fort browser journey used low detail; high-detail viewing, capture and export have not yet been verified end to end.
- A subsequent one-worker local regression run passed 90 files and 882 tests. A conceptual proportion description was edited during that run, and further retrieval and mesh-attribute changes followed it; this pass therefore does not validate the final working tree. Focused checks and a fresh final gate remain necessary.

## Studio Architectural Intelligence & High-Level Operations (2026-12-07)

- Audited both prior Luna evaluations (`test-results/studio-luna-single` and `test-results/studio-luna-continuation`, 32 paid dispatches, 74 tool calls, 27 errors, 0 `input_image`s, terminated at the 60-record daily quota) and verified that product-level daily/session request limits (`AI_DAILY_REQUEST_LIMIT` and SQL RPC daily ceilings) are removed while dedicated testing/evaluation limits remain bounded and printed via `effectiveEvaluationLimits()` and `tests/eval/support/comparison-harness.ts` (`comparisonPreflightSummary()` and `STUDIO_COMPARISON_LIVE=1` guard).
- Built `src/lib/architecture/assemblies.ts` and wired high-level composable operations into `src/lib/model/operations.ts`, `src/lib/vision/tools.ts`, `src/lib/chat/orchestrator.ts`, and `src/app/api/chat/route.ts`: `develop_entrance`, `develop_facade_zone` (accepting `side` and `levelId`), `compose_architectural_assembly` (`continuous-jaali`, `double-skin-envelope`, `courtyard-arcade`, `diagrid-exoskeleton`, `folded-plate-roof`, `sculptural-canopy`, `recessed-colonnade`, `civic-forecourt`), `compose_double_height_space`, `add_connecting_bridge`, `add_mass` (`bounds` + `courtyardInset`), and `normaliseWireInput()` coercion + repeated-rejection short-circuiting.
- Expanded source-linked architectural concepts (`procession`, `facade-permeability`, `structural-expression`, `monumentality`, `climate-responsive-design`, `hybrid-programme`, `civic-forecourt`, `double-height-atrium`, `hyperbolic-paraboloid`, and enriched `folded-surface`), keeping `AnalysisProviderSchema` under the 45,000-byte Gemini limit.
- Enhanced `compose_room` (`solid`/`glazed`/`open` boundaries and `door`/`passage` access), updated `add_stair` to cut voids transactionally across overlapping upper slabs at `to.base` with tread/riser/headroom reporting, and extended `evaluateSpatialFulfillment` for accessible ramp/lift routes.
- Fixed `src/lib/gemini/provider.ts` visual review checkpoint history so `reviewParts` and `initialReviewParts` persist once per checkpoint without duplicating or dropping turns, updated `src/app/api/chat/route.ts` to capture `480x320` 3-view previews (`supportsMultimodalInput`), updated `tests/eval/support/luna-wire.ts` (`detail: "auto"` paired text+image blocks), separated `designQuality` from `technicalDefectCount` in `src/lib/architecture/inspect.ts` / `tools.ts`, and refined line weights & PBR/software lighting (`vector-sketch.ts`, `pbr.ts`, `lighting.ts`, `software-render.ts`).
- Offline verification (no live paid API calls executed, no hosted DB changes): `npm run lint` (0 errors, 107 existing vendor warnings), `npm run typecheck` (passed), `npm run build` (passed, 23 static routes + API routes), `npm test -- --maxWorkers=2` (103/104 files, 1077/1078 tests passed, followed immediately by an isolated run of `tests/unit/chat/exterior-acceptance-route.test.ts` passing all 3/3 tests).

## Autonomous 3D Execution, Concurrency Hardening & Composable Geometry (2026-12-08)

- **Root-cause resolution of `exterior-acceptance-route.test.ts` failure (`"The AI request could not be recorded."`)**: Synchronous `renderModelViews` software rasterization under 2-worker CPU load kept the event loop busy past Node's default 5s HTTP `keepAliveTimeout` in `tests/mock-supabase/server.mjs`, causing `undici` connection reuse on subsequent `reserve_chat_request` RPC calls to fail with `TypeError: fetch failed` before hitting the mock Postgres handler. Hardened `tests/mock-supabase/server.mjs` (`keepAliveTimeout = 60_000`, `headersTimeout = 65_000`, `requestTimeout = 120_000`, `asUser` rollback `try/catch`), added idempotent single transient-socket retry in `src/lib/gemini/chat-budget.ts` (`isTransientRpcFailure()` for `reserve_chat_request` and `finish_vision_request` + server diagnostics without credential leakage), and added `FETCH_ERROR` diagnostics in `tests/unit/chat/exterior-acceptance-route.test.ts`.
- **Rasterizer speed & Turn-0 render trimming**: Added linear incremental edge stepping (`invArea`) and adaptive detail scaling in `src/lib/geometry/software-render.ts` (`width > 480 ? 3 : 2`, plus `focusElementIds` camera framing and world-space `section` plane clipping via `createSectionPlane`), and narrowed Turn-0 `initialReviewParts` in `src/app/api/chat/route.ts` to critique/inspection prompts so scripted multi-step edits avoid redundant pre-edit CPU rasterization while preserving post-edit visual review checkpoints.
- **Tool parity & general-purpose composable geometry**: Synchronized `WireOperation` and `normaliseOperation()` in `src/lib/model/operations.ts` across high-level operations (`develop_entrance`, `compose_double_height_space`, `add_connecting_bridge`, `compose_architectural_assembly`, `develop_facade_zone` with `side`/`wallIds`/`treatment`, `add_mass` with `bounds`/`courtyardInset`, `compose_room` with `boundaryKind`/`accessKind`/`partitionThickness`) and full `FormSchema` fields on `add_form` (`taper`, `twist`, `thickness`, `bevel`, `steps`, `section`, `elevations`, `startAngle`, `openEnds`, `clip`, `instances`, `assemblyId`). Added composable geometry operations `transform_form` (including `restack` via `replaceForm`), `array_form` (linear/radial `instances` or standalone semantic copies), and `boolean_form` (`polygon-clipping` `union`/`difference`/`intersection` with `openRing`) across `operations.ts`, `src/lib/vision/tools.ts`, and `src/lib/chat/orchestrator.ts`, and extended `capture_model_viewpoints` with `focusElementIds`, `detailLevel`, `section`, `"section"`, and `"orthographic"` options.
- **Prompt & error-recovery alignment**: Updated `CHAT_AGENT_SYSTEM` in `src/app/api/chat/route.ts` to guide general-purpose geometric decomposition, explicit error inspection/recovery, focused section/detail viewpoint checks, and minimalist restraint preservation.
- **Verification & offline safety checks (no live paid API calls, no hosted DB edits)**:
  - `npm run lint`: exited `0` (0 errors; pre-existing vendor/eval warnings only).
  - `npm run typecheck`: exited `0` (0 errors).
  - `npm test -- --maxWorkers=2`: exited `0` — `104 passed (104)` files, `1081 passed (1081)` tests (including `exterior-acceptance-route.test.ts`, `tests/unit/chat/budget.test.ts` 4/4, `tests/unit/geometry/software-render.test.ts` 3/3, `tests/unit/model/operations.test.ts` 31/31).
  - `npm run build`: exited `0` (`next build --webpack`, 23 static routes + dynamic API/app routes).
  - Repeated concurrent runs (2 consecutive runs of `exterior-acceptance-route.test.ts`, `drawing-set.test.ts`, and `monument-scene.test.ts` with `--maxWorkers=2`): both passed (`3 passed (3)` files, `28 passed (28)` tests each; `60.90s` and `57.65s`).
  - Offline safety & evaluation guard checks: `tests/unit/chat/luna-single-adapter.test.ts` passed (`8 passed (8)` tests), confirming cost reservation, limit enforcement, DB restart recovery, and `STUDIO_COMPARISON_LIVE=1` guard; `VITEST_EVAL=1` `npx vitest run tests/eval/studio-luna-single.test.ts --reporter=verbose` safely skipped all 3 live/replay tests without network dispatch (`vitest.config.mts` uses `VITEST_EVAL` rather than `--include`). Live provider model behavior (`gpt-6-luna` / `gpt-6.2-sol`) remains pending explicit approval.

## Final Product Completion, Stabilisation & Release Readiness (2026-12-08)

- **Phase 1 — Engine Stabilisation & Request Idempotency**:
  - Added `supabase/migrations/20261208000031_rpc_idempotency.sql` (`attempt_id`, `completed_token_hash`, `guard_ai_request` protection on `attempt_id`, idempotent `reserve_chat_request` & `reserve_vision_request` recovery via matching `p_attempt_id`, opt-in `p_idempotent` replay recovery on `finish_vision_request` so normal duplicate calls remain rejected while transient HTTP retries succeed cleanly, and idempotent `save_chat_artifact_reply` recovery allowing `sheet` artifacts to link to parent `3d_model` rows).
  - Extracted shared `src/lib/supabase/rpc.ts` (`isTransientRpcFailure`, `rpcWithTransientRetry`) and wired it across `src/lib/gemini/chat-budget.ts`, `src/lib/gemini/vision.ts` (also matching `analyzeVision` `p_pending_seconds` to `layoutTimeoutMs`), and `src/features/chat/store.ts`.
  - Added cooperative async rendering `renderModelViewsAsync` & async PNG compression (`encodeRgbaPngAsync`) + back-to-front `glassTris` depth sorting + `AbortSignal` checks in `src/lib/geometry/software-render.ts`; wired `executeArchitecturalToolAsync`, per-turn `renderCache`, and `Promise<Part[]>` `reviewParts` across `src/lib/vision/tools.ts`, `src/lib/gemini/provider.ts`, `src/lib/chat/orchestrator.ts`, and `src/app/api/chat/route.ts` (preserving sync `executeArchitecturalTool` and sync `onToolCall` returns for existing non-render calls).
  - Fixed `WireOperation` / `normaliseWireInput` (`NON_NUMERIC_STRING_KEYS`) / `normaliseOperation` parity in `src/lib/model/operations.ts`, enforced early break on refusal + non-mutating `Geometry.safeParse` schema gate in `applyOperations`, fixed `add_level` form limit (`160`), wall openings/materials cloning, `set_program_variable` provenance, `boolean_form` material/restsOn cleanup, and `folded-plate-roof` (`assemblies.ts`) stale `elementMaterials` cleanup. Fixed `"unintended-intersection"` / `"unintended-repetition"` typo and full stair/column/slab/pergola extents in `src/lib/architecture/inspect.ts`. Corrected `lookups` cache exclusion for `list_available_components` and `canonicalJson` visual dirty check in `chat/route.ts`.
- **Phase 2 — Home, Measure, Workspace & Vision Modules**:
  - Wired real `getDashboard()` active projects, deadlines, and favourite calculators into `/app` initial empty state (`src/app/app/page.tsx`, `WelcomeScreen`, `ChatWorkspace`) and unified `/app` navigation label `"Home"` across `app-shell.tsx` and `command-palette.tsx`.
  - Fixed broken chat calculator runners in `src/lib/chat/calc-runner.ts` (`cad-units`, `built-up-area`, `scale-change`), `parseFeetInches("5' 7")` without trailing quote (`src/lib/calc/units.ts`), nominal defaults on `masonry` & `concrete-mix` (`src/features/calculators/forms.ts`), duplicate history prevention when reassigning attached projects (`workbench.tsx`), laptop history grid (`xl:` in `measure/page.tsx`), and archived project filtering in `measure/[calculator]/page.tsx` and `vision/[sessionId]/page.tsx`.
  - Workspace hardening: added `.md` empty-MIME fallback (`file-signature.ts`), `safeFileName` enforcement + DB-before-storage delete order (`projects/actions.ts`), orphaned upload cleanup on double RPC failure, fresh signed URL opening, and `ConfirmButton` (`files.tsx`, `specifications.tsx`), reopened calculation links on `ProjectOverview`, `submission_date >= start_date` schema validation (`projects/schemas.ts`), `NoteEditor` empty-title discard unlock (`notes.tsx`), `TasksSection` Board subtask controls & hydration-safe `Due` (`tasks.tsx`), unified cover upload warning (`project-form.tsx`), and `UUID_RE` validation on project `files`/`notes`/`feedback`/`specifications` subpages.
  - Vision & Creations: refreshed expired signed URLs in `sheetImage` (`image-export.ts`), linked chat-saved `sheet` artifacts to parent `3d_model` (`chat/route.ts`), and added direct PDF download links in `/app/creations`.
- **Phase 3 — UI/UX, Accessibility & Responsive Polish**:
  - Updated `src/app/globals.css` colour contrast tokens (`--ink-muted: #625C55` in light mode; `--butter: #66542B`, `--warn: #E2C67E` in `.dark`), strengthened `:focus-visible` outlines (`field.tsx`, `ModelArtifactCard` in `cards.tsx`), added modal `Escape`/Tab focus-trap/focus-restoration to the mobile drawer (`app-shell.tsx`), added loading/error indicators to `CommandPalette`, guarded `scrollIntoView` against `prefers-reduced-motion` + `matchMedia` support (`chat-workspace.tsx`), and standardized padding/headers on `/app/creations`, `/app/creations/[id]/sheet`, and `/app/references`.
- **Phase 4 & 6 — Infrastructure, Licensing & Legal Transparency**:
  - Shared `isAllowedSameOrigin` (`src/lib/security/origin.ts`) across `/api/chat`, `/api/vision/*`, and `/api/conversations`; added Zod validation on `/api/conversations` `PATCH`/`DELETE`, added `/api/health`, included `project_model_revisions` in `/api/account/export`, declared `maxDuration = 60` on single-call Vision routes (`edit`/`refine`/`resolve`/`verify`), guarded production console logging in `src/app/app/error.tsx`, and updated `.env.example` & `docs/DEPLOYMENT.md` with `AI_LAYOUT_TIMEOUT_MS` and exact duration notes.
  - Added `/about`, `/privacy` (draft pending owner review), and `/terms` (draft pending owner review) routes linked from `AuthFrame` and `/app/settings`, repeating all third-party notices required by `docs/LICENSES.md` (`@pascal-app/*` MIT, `sharp`/`libvips` LGPL-3.0, `Three.js`, `OpenCV.js`, `onnxruntime-web`, `polygon-clipping`, Getty AAT ODC-By 1.0) and Studio's design-assistance limitations.
- **Phase 5 & 6 Final Offline Verification (Zero Paid Calls, Zero Hosted DB Edits)**:
  - `npm run typecheck`: exited `0` (0 errors).
  - `npm run lint`: exited `0` (0 errors; pre-existing vendor JS warnings only).
  - `npm test -- --maxWorkers=2`: exited `0` — `105 passed (105)` test files, `1088 passed (1088)` tests (0 failed, 0 skipped), verified after final display/legal/render-cap edits (`units.ts`, `workbench.tsx`, `software-render.ts`, `tools.ts`, `/about`, `/privacy`, `/terms`).
  - `npm run build`: exited `0` (`next build --webpack`, `26` static routes including `/about`, `/privacy`, `/terms` + dynamic API/app routes).
  - `npx playwright test --workers=1` (isolated `.next-synthetic` build + local PGlite across `desktop`, `tablet`, and `mobile`, run prior to the final display/legal/render-cap polish): exited `0` — `66 passed`, `45 skipped` (`3` live isolation, `3` live Gemini, `3` optional hardware WebGPU `E2E_RENDER_STILL`, `3` missing live evaluation model fixture, `33` desktop-only viewport skips).
  - Repeated concurrent regression (`exterior-acceptance-route.test.ts` + `drawing-set.test.ts` + `monument-scene.test.ts`, `--maxWorkers=2`, x2): both passed `3 passed (3)` files, `28 passed (28)` tests (`42.51s` and `41.17s`).
  - Offline safety guard checks: `luna-single-adapter.test.ts` passed (`8 passed (8)` in `11.49s`); `VITEST_EVAL=1` `studio-luna-single.test.ts` skipped all 3 live/replay tests without external requests (`2.35s`).
- **Release Closure Documentation & Approval Gate**:
  - Updated `docs/DEPLOYMENT.md` (Section 7 Smoke Test + Section 8 Migration/Backup/Rollback Procedure) and `docs/COMPLETION-MATRIX.md` (Playwright skip taxonomy + Consolidated Release Blocker Register).
  - **Remaining Owner-Approval Release Blockers**: hosted Supabase migrations (`20261205000027` through `20261208000031`), hosted two-user RLS/storage isolation (`E2E_LIVE=1 E2E_LIVE_ISOLATION=1`), owner-authorised live Gemini/Vision/Chat quality verification (`E2E_GEMINI=1` / API billing/free-tier confirmation), legal review/publication sign-off on `/privacy`, `/terms`, `/about`, and Vercel production deployment (`maxDuration = 300` on `/api/vision/analyze` vs Vercel plan/Fluid Compute).
- **Release Candidate Freeze & AI Model Finalisation (2026-12-08)**:
  - Finalised AI model configuration (`src/lib/env.ts`, `src/lib/gemini/pricing.ts`, `src/app/api/chat/route.ts`, `.env.example`, `.env.local`, `docs/DEPLOYMENT.md`, `tests/unit/chat/budget.test.ts`): **Gemini 4 Hydrogen (`gemini-4-hydrogen`)** is set as the primary production model (`PRIMARY_GEMINI_MODEL`, verified via read-only `models.get` metadata `2026-12-08`: `models/gemini-4-hydrogen`, `1,048,576` input / `65,536` output limit, `thinking: true`, `generateContent,countTokens,batchGenerateContent`; `$1.50/$7.50` per 1M rates added to `pricing.ts`). `aiConfig()` and `supportsMultimodalInput` enforce strict separation so Luna (`gpt-6-luna`) and non-Gemini models are rejected outside the isolated local Vitest eval adapter (`NODE_ENV === "test"`, `VITEST`, local eval adapter keys), preserving independent evaluation safeguards without product-level daily/session ceilings.
  - Targeted post-edit Playwright regression checks across `desktop`, `tablet`, and `mobile` (`--workers=1`): `tests/e2e/architectural-construction.spec.ts` passed (`12` passed, `18` skipped for desktop-only/WebGPU `E2E_RENDER_STILL`), and `tests/e2e/public.spec.ts` + `tests/e2e/studio.spec.ts` passed (`33` passed, `3` skipped for live `E2E_GEMINI=1`), verifying `/api/health`, `/about`, `/privacy`, `/terms`, and Imperial Measure formatting (`formatImperialOutput` + SI diagram captions).
  - Resolved migration-count discrepancy (`20261205000027`–`20261208000031` is **6** SQL files because `20261206000030_atomic_chat_artifact_reply.sql` and `20261207000030_ai_usage_metering.sql` both use sequence `000030`), confirmed `/privacy` accurately reflects production AI providers (`Google Gemini API` only in `src/`; removed unused `OPENAI_FALLBACK_MODEL` from `.env.local`), confirmed zero secrets in tracked files, and prepared the local RC commit/deployment procedure in `docs/DEPLOYMENT.md`. Release candidate is frozen pending owner approvals; general development is ended.
