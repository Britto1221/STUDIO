# Real-world acceptance and stabilisation (2026-12-05)

Branch `poc/architectural-engine`, after `92afba7`. Nothing pushed, merged or deployed. **Studio is not production-ready.**
The integrated workflow has not yet been shown end to end with real drawings. The conversational edits are not
live-verified (see B9), and no unseen drawings were evaluated (see section 5).

Screenshots are in `docs/acceptance/2026-12-05/`.

**Environment.**
- The local Supabase stand-in (`tests/mock-supabase/server.mjs`: real migrations on PGlite, with RLS).
- `next dev` on port 3200.
- Playwright 1.65 with local Chromium (SwiftShader WebGL).
- Test user `studio@example.test` from the stand-in's own seed. No production account was used.

## 1. Verification levels

| Level | Meaning |
|---|---|
| Implemented | The code exists. |
| Automated-test verified | Vitest or Playwright tests cover it, with mocked AI where needed. |
| Browser-verified | Seen working in Chromium against the stand-in in this pass. Screenshots or logs are kept. |
| Live-AI verified | Exercised with real `gemini-3.5-flash-lite` calls on the free tier. |
| Limitation | Known and not fixed in this pass. |

## 2. Gemini free-tier evaluation and configuration

**Account and quota.**
- Google AI Studio project "Default Gemini Project", on the free tier with no billing.
- The rate-limit page lists `gemini-3.5-flash-lite` at 15 RPM, 250K TPM and 500 RPD.
- No billing was enabled, no paid request was made, and no limit was raised.
- The key lives only in `.env.local` and was never printed.

**Pipeline settings.**
- `AI_RECOGNITION` now defaults to `multipass` (`src/lib/env.ts`).
- Multipass recognition, the joint reading and adaptive allocation are all on.
- The benchmark and the app use the same route.

**Fallback.** No alternate AI provider is configured. The optional paid fallback was removed to honor the Google free-tier-only constraint. After one bounded Gemini 503 retry, Studio reports the provider as unavailable and the user can continue manually.

**Four school photographs, together** (plan A, plan B, pergola plan, curved elevation). There were no traced fixtures. Every run was live:

| Run | Calls | Tokens in / out | Result |
|---|---|---|---|
| live3 | 12 | n/a | 6 calls failed with 503 "high demand"; incomplete. Led to B1. |
| live6 | 8 | 18.6K / 7.7K | 10 elements linked. Pergola plan read as a perspective (2 header elements). Elevation got nothing. |
| live11 | 7 | 18.4K / 6.7K | No errors. Pergola plan: notched block + pergola. Elevation: curved stairs. Header links plan A ↔ plan B as one drawing. |

**Ground truth.** One developer's reading of plan A:
- 2 L-shaped toilet blocks
- a round art room inside an oval circulation ring
- 6 classrooms
- 1 staff room
- 5 stairs, 1 of them curved

**Model built from live11, after B2 and B3** (`02-model-top.jpg`, `03-model-axonometric.jpg`):
- Rooms: 9 of 11 drawn and correctly placed. That is both toilet blocks, the art room, 5 classrooms and the staff room.
- Missed: 1 left classroom and the circulation ring.
- Stairs: partly duplicated or misplaced.
- No doors or windows were recognised, so the front elevation is a blank wall (`04-model-front-elevation.jpg`).
- The elevation's two floors are not used. The model has one storey.

**Comparison with PROGRESS.md (2026-12-04).**
- Plan A alone gave multipass recall 0.71 by element kind.
- With all four references, room placement is 9/11 (0.82).
- These figures come from one run and one evaluator, and run-to-run variance is large. Labels for the pergola plan's view also vary between runs.

**Token use.** About 25K tokens and 7–8 calls for each four-reference analysis. That is well inside the free tier. A repeat of the same request is served from the per-user cache with 0 calls.

## 3. Bug register

| # | Severity | Area | Status |
|---|---|---|---|
| B1 | High | Gemini 503 ended analyses | Fixed, automated + live |
| B2 | High | Second photo of the same plan drew every room twice | Fixed, automated + browser |
| B3 | Medium | Wrong reference framed the plan | Fixed, automated + browser |
| B4 | Medium | Duplicate React keys in the scope list and editor | Fixed, browser |
| B5 | Medium | Section cut ignored by AO pass and shadows | Fixed, browser |
| B6 | Medium | Interior view stood outside the building | Fixed, automated + browser |
| B7 | Low | Pascal site boundary was a default 30 m square at the origin | Fixed, automated + browser |
| B8 | Medium | "Save to project" offered again after every reload | Fixed, automated + browser |
| B9 | — | Conversational edits blocked by the daily AI allowance | Not a defect; open |
| B10 | Low | OpenCV.js wasm fetch refused by CSP | Fixed, browser |
| B11 | Low | Pascal requests its default textures from editor.pascal.app; CSP blocks them | Limitation |
| B12 | Low | Perspective view frames the building small, mostly on mobile | Limitation |
| B13 | Medium | No openings recognised, so elevations are blank | Limitation |
| B14 | Medium | Elevation storeys are not carried into the model | Limitation |
| B15 | — | Stand-in started before the revisions migration | Test environment; open |

**B1. A Gemini 503 ended analyses.**
- Reproduce: analyse the four photos at a busy time. In live3, 6 of 12 calls failed with UNAVAILABLE.
- Cause: no retry on overload.
- Fix: one retry after 5 s on HTTP 503 (abortable). Failures are logged without the request or the key (`src/lib/gemini/provider.ts`).
- Retest: unit tests cover the retry, a double 503, and 429 stopping without a retry or alternate-provider request. live11 completed with 0 errors.

**B2. Two photographs of one plan drew every room twice.**
- Reproduce: plan A and plan B are photos of the same drawing. The model showed overlapping same-type slabs.
- Cause: rooms from a same-drawing reference were placed as new rooms.
- Fix: `buildingFromSketch` drops rooms from a same-drawing twin when they overlap a room of the framing reference by ≥ 20%, and also its other items when the frame already has that kind. Each drop is reported with its reason. The analysis treats two references as duplicates only when the fingerprint says "same", or says "similar" and the header agrees.
- Retest: `tests/unit/geometry/live-school.test.ts`, on the live6 output saved in `tests/fixtures/live/` (it fails without the fix). `multi-reference-route.test.ts`, and the browser top view.

**B3. The plan was framed on the wrong reference.**
- Cause: the base was the reference with the most elements, which could be the second photograph.
- Fix: the primary reference stays the base unless another holds more than a third more elements. Recognition order ranks the primary, then plans and outlined references, then the rest. Elevations and sections are excluded.
- Retest: `joint-allocation.test.ts`, `live-school.test.ts`.

**B4. Duplicate React keys.**
- Reproduce: a console warning when an analysis repeats an element id across references.
- Fix: elements in the scope list and suggested regions in the editor are de-duplicated by id.
- Retest: no warning in the browser runs.

**B5. The section cut did not apply everywhere.**
- Reproduce: section x. The AO pass and shadows still showed the removed half as a ghost.
- Fix: a renderer-level clipping plane for the main render and AO, plus material planes with `clipShadows`.
- Retest: `05-model-section-x.jpg`.

**B6. The interior view stood outside the building.**
- Fix: `interiorStation()` stands in the largest ground-floor room and looks along its long axis, with a near plane of 0.05.
- Retest: `scene-quality.test.ts` checks the station is inside and that the first metre ahead is clear. Screenshot `06-model-interior.jpg`.

**B7. Pascal's site boundary was a default 30 m square at the origin.**
- Fix: the site polygon is the building's bounds plus 3 m.
- Retest: `scene.test.ts`. Screenshot `07-pascal-preview.jpg`.

**B8. "Save to project" was offered again after every reload.**
- Reproduce: save the model to the project, then reload. The toolbar offered "Save to project" again.
- Cause: the session model was compared with the project model by object identity. After a reload they are separate objects, jsonb reorders keys, and the saved copy has a new revision number.
- Fix: `sameModel()` in `src/lib/model/canonical.ts` compares by value, with keys sorted and the revision ignored.
- Retest: `tests/unit/model/canonical.test.ts` (2 new tests). In the browser on mobile, "Saved to the project" persists after a reload (`10-mobile-saved-to-project.jpg`). A material or geometry change still re-offers the save.

**B9. Conversational edits not exercised live.**
- Reproduce: `node tests/mock-supabase/vision-progressive.mjs <out>`. Every preview returns "You've used today's Studio AI allowance."
- Cause: the test user had used its 40 requests for the day (`AI_DAILY_REQUEST_LIMIT`) in this evaluation. This is the app's own spending guard working as designed. Google's quota was not exhausted.
- Not worked around. The limit was not raised and no other account was used to reset it.
- Open: adding a storey, changing a floor height, glazing, extending the pergola, an AI material change and a room edit. These are automated-test verified with mocked model answers, not live-AI or browser verified.

**B10. The OpenCV.js wasm fetch was refused by the CSP.**
- Reproduce: under the app CSP, `fetch("data:…")` in a worker fails with "violates … connect-src".
- Impact: OpenCV's loader catches the failure and decodes the embedded base64 itself, so structural processing still worked, but each worker start logged a CSP violation.
- Fix: `data:` added to `connect-src` (`next.config.ts`). A `data:` URL cannot send anything off-site.
- Retest: in the browser the fetch is allowed with 0 violations, and wasm compiles.

**B11. Pascal's default textures are blocked.**
- Pascal asks editor.pascal.app for its drywall and wood ktx2 textures, and the CSP refuses them.
- The preview is set to `textures: false`, so nothing visible is lost. Only a console error remains.

**B12. The perspective view frames the building small,** mostly on mobile. Low severity; not fixed in this pass.

**B13. No openings are recognised.** Recognition returned no doors or windows from these photographs, so the façades are blank walls. Openings can be added through the model's operations.

**B14. Elevation storeys are not carried into the model.** The curved elevation shows two floors; the model has one. A storey can be added with the storey operation (see B9).

**B15. The stand-in predates the revisions migration.**
- The running stand-in started before migration `20261204000025` was added, so `project_model_revisions` does not exist in it. "Earlier versions" stays empty.
- Restoring a revision is automated-test verified (`tests/unit/db/model-revisions.test.ts` runs the trigger on PGlite; `model-actions.test.ts` covers the action). It is **not browser-verified**.
- A restart fixes the stand-in, but it also clears the stand-in's AI usage log, which resets B9's allowance. That is the owner's call.

## 4. Browser verification (Chromium, desktop 1440×900 and iPhone 14 390×844)

| Stage | Result |
|---|---|
| Sign in, enable AI processing, new session, upload 4 photos | Browser-verified, desktop |
| Understand (live) | Live-AI and browser verified (`01-understand-four-references.jpg`) |
| Clarify | Questions shown; answering not exercised live after B9 |
| Reconstruct ("Build the model") | Browser-verified, desktop and mobile |
| Visualise: views | Browser-verified: top, bottom, perspective, orthographic, axonometric, isometric, aerial, human-eye, interior, all four elevations, section, sectional perspective |
| Visualise: other | Browser-verified: section z and x, quality low and high, Pascal preview. Mobile picks the medium tier, with no horizontal overflow |
| Save to project, reload, continue | Browser-verified (B8 fixed) |
| Material-only correction (wall colour) | Browser-verified. Walls and slabs unchanged byte for byte |
| Manual geometry edit (floor and walls +0.3 m), undo, redo, save, reload | Browser-verified, desktop and mobile (`09-mobile-manual-edit-raised.jpg`) |
| Restore an earlier revision | Not browser-verified (B15) |
| Conversational edits (storey, floor, room, pergola, glazing) | Not live-verified (B9) |
| Verify against references, export | Not exercised in this pass |
| WebGL fallback | Not exercised: SwiftShader always provides WebGL |

**Confirmed geometry stays protected.** This is enforced by `preserveConfirmed` and the database trigger, and is automated-test verified. In the browser runs no element was confirmed (0 of 50 walls), so the protection path was never exercised there.

## 5. Not done

- **Unseen drawings:** irregular, multistorey, curved, residential and incomplete. None were supplied and none were evaluated. The pipeline has only been measured on the four school photographs.
- **Adaptive regional recognition beyond the primary.** Recognition now covers every plan reference, but the adaptive tiling is still for the primary only.
- **The full journey on mobile with live AI.**

## 6. Scripts (manual, against the stand-in)

- `tests/mock-supabase/vision-journey.mjs`: upload and understand.
- `vision-model.mjs`: views, sections, quality and Pascal.
- `vision-manual-edits.mjs`: save, reload, material change, geometry edit, undo, revisions.
- `vision-progressive.mjs`: the conversational edits. Needs AI allowance.
- `inspect-session.mjs`: session state and request log.

## Follow-up verification (2026-12-05)

- The focused authenticated Chromium flow passed on desktop, tablet, and mobile using the local Supabase stand-in. It used a synthetic `/api/vision/analyze` fixture, edited the 2D wall graph, built the model, checked the editable JSON and GLB exports, saved and reloaded the project, and rendered the Pascal preview. No live Gemini request was made.
- Pascal's viewer readiness now has a 15-second wall-clock cap for scenes whose pending-build flag does not settle, and renderer errors flow to Studio's existing fallback notice. The desktop capture showed the model after readiness.
- The full offline Vitest suite passed 518 tests across 54 files. TypeScript, ESLint, the local production build, and whitespace checks passed.
- The broader conversational AI journey remains unverified in the browser because this flow stubs the analysis response. `npm audit --omit=dev` was blocked by automatic approval review because it would transmit the dependency tree, including scoped `@pascal-app/*` package names, to an external service without user authorization.

## Follow-up: still-render integration (2026-12-05)

- **Implemented:** optional on-device WebGPU still rendering with path tracing, progress/cancel, three lighting presets, three sample counts, PNG download, and session storage. It uses the pinned tracer's documented path-step budget, reduces active paths on touch or low-memory devices, and enables adaptive pacing when timestamp queries are supported. Package versions are pinned to the installed Three.js/Pascal dependency set. The production build uses webpack with local BVH and OpenCV compatibility handling because the local Turbopack compile stopped progressing after the path-tracer import.
- **Automated-test verified:** 55 Vitest files / 525 tests, ESLint, TypeScript, and the production build. Still-render tests pass 7/7 and structural preparation tests pass 3/3. The synthetic authenticated Chromium journey passed desktop, tablet and mobile against the local PGlite Supabase stand-in; it stubs `/api/vision/analyze`, checks the render button is present, edits the layout, exports JSON/GLB, saves/reloads, and renders the Pascal scene.
- **Not verified:** the still-render button was not activated in a WebGPU-capable browser, so WebGPU device initialization, shader compilation, image export, and visual fidelity remain unverified. The in-app browser blocked the capability probe's `data:` URL, and policy disallows repeating the same probe through another browser path. The current environment gradient is procedural rather than HDRI, and denoising is not wired. Do not count this as photorealistic acceptance.
- **Build limitation:** webpack compilation emits `@pascal-app/core` `import.meta` critical-dependency warnings and a circular-chunk warning. The synthetic production browser flow passed despite these warnings; broader production browser behavior remains unverified.

## Parametric forms (2026-12-05)

- Sweep, loft and revolve geometry is automated-test verified through validation, unit conversion, scene construction, model edits and storey copying. Browser appearance and a GLB export containing forms were not checked.
- The Three.js preview draws these forms and fills cuts through closed sweeps and lofts. Pascal reports them as unsupported; partial revolve cuts remain open.
- The full offline Vitest suite passed 56 files / 531 tests; TypeScript, ESLint and the local production build passed. The build still reports Pascal `import.meta` critical-dependency warnings and a circular-chunk warning.
