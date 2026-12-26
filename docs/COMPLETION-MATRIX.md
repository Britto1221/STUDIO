# Studio Authoritative Completion Matrix

Updated 2026-12-07 on `poc/architectural-engine`. The grouped matrix includes historical evidence. The single-building acceptance checkpoint below records the current directive's gate and unresolved requirements.

This matrix tracks grouped acceptance requirements. Historical test evidence is identified separately from runs on the current working tree. A grouped count does not establish acceptance for each individual capability in the directive.

## Classification Rules

- **Verified**: Implementation exists and has passed automated or end-to-end checks across its required acceptance scope.
- **Partially verified**: Implementation exists and passes unit/local/mocked/PGlite checks, while hosted infrastructure, live Gemini calls, real hardware devices, or full workflow breadth remain open.
- **Untested**: Applicable evidence has yet to be collected.
- **Blocked**: An external prerequisite prevents execution, such as paid Gemini authorization, hosted test access, or physical hardware.
- **Deferred**: A step awaits an external or workflow prerequisite. Local jury implementation is now authorized.

An area is never marked 100% until every applicable requirement in its acceptance scope passes verification.

## 15-Area Acceptance Matrix (Section 27)

| # | Core Area | Requirements | Verified | Partially Verified | Blocked | Untested | Failed | Key Source Files | Primary Evidence | Remaining Gaps & Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Engineering foundation | 12 | 11 | 0 | 1 (hosted DB/isolation) | 0 | 0 | `src/lib/gemini/chat-budget.ts`, `src/lib/gemini/pricing.ts`, `src/lib/gemini/provider.ts`, `src/lib/env.ts`, `src/app/api/account/export/route.ts`, `supabase/migrations/20261206000029_chat_dedup_cost_and_data_cleanup.sql` | PGlite RLS + FK + dedup + USD cost cap + full `delete_my_data()` suites (`tests/unit/db/*`), `provider.test.ts` (including 503 tool-turn retry), `budget.test.ts`, `account-export.test.ts` | Hosted Supabase migration deployment (`20261206000029`) and two-user hosted isolation (`E2E_LIVE_ISOLATION=1`) blocked until hosted env authorization. |
| 2 | General-purpose geometry engine | 10 | 8 | 2 | 0 | 0 | 0 | `src/lib/geometry/form-schema.ts`, `parametric-form.ts`, `ruled-surface.ts`, `loft-sections.ts`, `clip.ts`, `wall-path.ts`, `validate.ts`, `src/lib/vision/expr.ts`, `src/lib/vision/construction.ts` | Extrude, revolve, sweep, loft, spline/bezier/arc/ellipse curves, shell thickness, planar clipping, taper/twist, expr eval, GLB export (`tests/unit/geometry/*`, `tests/unit/vision/construction.test.ts`) | Bounded custom CSG/boolean cutaways outside host walls/openings & loft holes; organic freeform shell continuity across multi-bay roofs. |
| 3 | Monument integration | 8 | 6 | 2 | 0 | 0 | 0 | `src/lib/architecture/monuments.ts`, `monument-scene.ts`, `taj-dome*.ts`, `taj-minaret-canonical.ts`, `vendor/monuments/*`, `src/components/chat/monument-viewer.tsx` | 225-monument detail/budget audit tests, Taj dome/minaret source adaptation & GLB checks, 5 synthetic monument chat specs (`monument-chat.spec.ts`) | Source-shader web parity, direct part-parameter re-editing on source vendor builders beyond assembly scaling/placement, all-225 mobile WebGL check. |
| 4 | Architectural knowledge | 8 | 5 | 2 | 1 (live retrieval A/B) | 0 | 0 | `src/lib/architecture/knowledge.ts`, `reference-index.ts`, `precedents.ts`, `concepts/*.ts`, `docs/KNOWLEDGE-SOURCES.md`, `docs/KNOWLEDGE-COVERAGE.md` | 13-family retrieval, 26 direct-term geometry cases, one unseen composed-frame case and compact `typical:` defaults (`knowledge.test.ts`, `contextual-knowledge.test.ts`, `knowledge-eval.test.ts`, `vocabulary-execution.test.ts`); source-linked Japanese timber profile | Live Gemini retrieval-on vs retrieval-off quality comparison and independent text-to-plan generation (blocked on the local gate and explicit API authorization). |
| 5 | Universal reusable components | 10 | 8 | 2 | 0 | 0 | 0 | `src/lib/geometry/component-schema.ts`, `components.ts`, `facade.ts`, `form-stack.ts`, `rakuraku-*.ts`, `reference-scene.ts` | 23 parametric component families (`components.test.ts`: 86 tests) covering structure, envelopes, circulation, interiors, historical elements, and landscape | Dedicated functional fit-out coverage (auto-paired stair landings/handrails, specialist MEP clearances). |
| 6 | Missing-component generation | 7 | 5 | 1 | 1 (live reuse run) | 0 | 0 | `src/lib/vision/assembly-program.ts`, `construction-schema.ts`, `src/lib/vision/tools.ts`, `src/app/api/chat/route.ts` | Project-scoped `projectId` artifact filtering verified in `route-persistence.test.ts` + cross-session `inspect_reusable_assemblies(stage: true)`, `pipeline.test.ts` | Live Gemini multi-session generation & reuse across unseen briefs. |
| 7 | Architectural reasoning & orchestration | 8 | 4 | 2 | 2 (live synthesis A–J) | 0 | 0 | `src/lib/chat/orchestrator.ts`, `src/app/api/chat/route.ts`, `src/lib/vision/tools.ts`, `src/lib/vision/spatial-program.ts` | `orchestrator.test.ts` (21 tests including `AiError` recovery blocks), `route-persistence.test.ts` (17 tests), `spatial-fulfillment.test.ts` | Unseen complex multi-step reasoning depth; genuine multi-turn live AI evaluation. |
| 8 | Autonomous inspection & correction | 9 | 8 | 0 | 1 (live vision self-edit) | 0 | 0 | `src/lib/architecture/inspect.ts`, `assess.ts`, `src/lib/geometry/verify.ts`, `software-render.ts`, `src/lib/vision/tools.ts`, `src/lib/model/operations.ts` | 14 inspection categories in `inspectModel` including multi-storey vertical circulation, functional component/furniture clashes, and empty enclosed interiors (`inspect.test.ts`), multi-view PNG software capture (`software-render.test.ts`) | Live Gemini visual self-inspection & correction cycle. |
| 9 | Professional rendering | 9 | 6 | 3 | 0 | 0 | 0 | `src/lib/geometry/lighting.ts`, `pbr.ts`, `presentation.ts`, `hdr-environment.ts`, `stage-scene.ts`, `still-scene.ts`, `src/features/vision/geometry3d/still-renderer.ts` | Shared lighting presets, `configure_render_settings`, `lighting-stage.test.ts`, and the current hardware freeform still | A non-fallback WebGPU adapter rendered one authored fixture. Professional interior, exterior and detail quality across independent designs, and richer site context, remain open. |
| 10 | Rendering performance | 6 | 3 | 2 | 1 (physical phone HW) | 0 | 0 | `src/lib/geometry/stage-scene.ts`, `pbr.ts`, `src/components/chat/artifact-viewer.tsx`, `src/features/vision/geometry3d/geometry-studio.tsx` | Deferred post-paint PMREM/HDRI scheduling + module-level PBR `Uint8Array` cache; mobile Frame 1 `viewer.render` dropped to 333 ms (1,250 ms long task) vs 491–883 ms prior baseline | Deferred HDRI shader recompilation on CPU SwiftShader still hits 2,944–3,025 ms long task; real mobile hardware telemetry remains unmeasured. |
| 11 | Chat-first experience | 12 | 9 | 2 | 0 | 1 (live token streaming) | 0 | `src/components/chat/chat-workspace.tsx`, `composer.tsx`, `message-list.tsx`, `welcome-screen.tsx`, `src/components/shell/command-palette.tsx`, `src/app/app/page.tsx` | `chat-persistence.spec.ts`, `chat-mobile.spec.ts`, global `conversations` search in `CommandPalette`, inline user message editing + resend, draft recovery, retry & `error_recovery` cards | Live token streaming UI vs single JSON response; active project badge/selector in new-chat header. |
| 12 | Mobile architectural interaction | 7 | 5 | 1 | 1 (physical device) | 0 | 0 | `src/components/chat/artifact-viewer.tsx`, `monument-viewer.tsx`, `src/components/chat/gen-ui/cards.tsx` | Desktop/tablet/mobile `chat-mobile.spec.ts` passing in 1-worker Playwright, responsive full-screen 3D dialog, snapshot attach, GLB download, lighting preset buttons | Physical phone touch/memory testing (emulated Pixel 7 only). |
| 13 | Independent architectural quality | 10 | 0 | 0 | 10 (free-project association unverified) | 0 | 0 | `tests/eval/vision-benchmark.test.ts`, `src/app/api/chat/route.ts`, `src/lib/vision/tools.ts` | Pipeline/unit plumbing passes locally; synthetic E2E passes with fixture routes | **Blocked**: 0 live Gemini-generated buildings evaluated across Categories 1–15 or Combined Workflows A–J until the configured key is verified against a free project. |
| 14 | Automatic jury presentations | 8 | 3 | 2 | 0 | 3 (remaining jury workflows) | 0 | `src/features/vision/sheets/board.tsx`, `image-export.ts`, `pdf-export.ts`, `sheet-studio.tsx`, `drawing-set.ts` | Fixture PNG/PDF jury exports and model-derived vector architectural drawing sets. | Full jury template coverage, high-resolution tiling and live jury acceptance remain open. |
| 15 | Security & deployment readiness | 10 | 7 | 2 | 1 (hosted prod smoke) | 0 | 0 | `src/lib/security/`, `src/lib/supabase/`, `src/proxy.ts`, `supabase/migrations/*.sql`, `tests/unit/db/rls.test.ts` | PGlite RLS, composite FKs, no service-role key, file-signature checks, SSRF/redirect guards, `public.spec.ts` | Hosted Supabase + Vercel deployment smoke test (`E2E_LIVE=1`, `E2E_LIVE_ISOLATION=1`). |

## Single-building acceptance checkpoint

The offline gate is incomplete. The earlier $0.49 run does not authorize a new live test. The Chennai library and community centre still needs a single independent Luna workflow after the local gate passes and a new spending limit is approved.

The [three-brief exterior checkpoint](acceptance/exterior-final-gate/README.md) records the architectural and regression evidence. Controlled responses exercise the actual Chat route, named room programmes, model revisions, restoration, exterior captures and vector presentations. The latest models include essential fit-out, independent roof datums and a sheltered transfer court. Several exterior junctions remain schematic. The [single-run plan](acceptance/exterior-final-gate/luna-single-run-plan.md) records the offline-verified adapter, request limits and proposed spending cap for a later authorization.

| Workstream | Implemented in this checkpoint | Acceptance still outstanding |
| --- | --- | --- |
| Storey-by-storey generation | The staging tool can replace incoming stairs and outdoor spaces for one uncompiled storey while preserving the remainder of the plan. The compiler attaches terrace outlines to exposed slab area on the specified storey. | Functional and architectural quality on the full multi-storey library brief and the remaining requested building types. |
| Spatial verification | The checker traces mapped ground entry, room-to-room doors, a stair opening and landing connection, and adjacent outdoor areas. Named upper terraces are excluded from indoor floor area. | Unobstructed clearances, lifts, ramps, shared routes through unmapped spaces, accessible routes, egress and crowd movement. |
| Drawings and jury | The separate A0–A4 drawing set offers technical, coloured, furnished, conceptual and material-plan styles, plus sectional perspectives and an exploded storey view. It derives wall profiles, room dimensions, documented swings, windows, stairs and modelled landings. Hidden-line elevations, hatched cuts, roof drainage annotations and sourced site evidence use canonical geometry. The jury board retains high-resolution PNG, JPEG and PDF exports. | Richer construction-detail and dimension conventions, finer material distinctions and CAD editor round-trip testing. Tiled jury export and independent jury adjudication remain open. |
| Conversation and reuse | See the grouped coverage for bounded orchestration, scoped edits, model revisions, reusable assemblies and simulated persistence. | Streamed responses, the full chat-first workflow and one continuous independently generated project with a custom component reused across conversations. |
| Reconstruction and rendering | Authored scenes and synthetic inputs exercise the canonical model, material stages, reference annotations and exports. | Independently reconstructed photographs and drawings across the specified input types, consistent interior and exterior render quality and physical-device performance. |
| Production and provider checks | Prior local database, isolation, budget and recovery results are linked below. | Hosted isolation and deployment evidence remain external. New Luna pricing, availability and usage reconciliation are pending the offline gate. |

### Component coverage

Executable families come from `component-schema.ts`, `components.ts`, `construction-schema.ts` and the canonical model operations. Source adapters and their licence evidence are listed in the [source audit](KNOWLEDGE-SOURCES.md).

| Category | Available geometry | Outstanding coverage |
| --- | --- | --- |
| Structure | Columns, arcades, buttresses, trusses, load-bearing form abstractions and floor slabs. | Structural connectivity, foundation, beam and connection details, member sizing. |
| Enclosure and roof | Wall profiles, hosted façades, vaults, domes, canopies, skylights and bounded custom shells. | Buildable layer assemblies, complex junction details and complete roof drainage descriptions. |
| Openings | Hosted doors, windows and passages, louvres, screens, façade arches and rakuraku window meshes. | Explicit egress hardware, hardware-specific clearance and broad system variations. |
| Circulation | Stair paths, staircase and ramp components, seating, balconies and a source-derived handrail. | Linked lifts, accessible approaches, fully paired landings and handrails, circulation obstructions and capacity. |
| Interiors | Parametric shelving, desks, seating, reception counters, sanitary pods, acoustic baffles and other fixtures. | Additional equipment, services, object-level controls and functional clearances by room type. |
| Heritage and landscape | Reusable monument-derived elements, towers, mouldings, gateways, trees, planters, basins and plazas. | Editable source parameters for more assemblies, surveyed terrain, grading, planting and drainage. |

### Offline workflow evidence

| Gate items | Local evidence | Acceptance still outstanding |
| --- | --- | --- |
| 1, 16. Brainstorming to construction and conversational correction | The browser builds and exports a proposed model from a written idea and applies a selected façade edit. The staged route tests saved work after an interrupted provider turn. | The full process from an empty concept through multiple design alternatives, an agreed program, independent construction, inspection and correction. |
| 2–9. School, cinema, library, hospital, stadium, airport, residence and organic architecture | Authored construction fixtures cover all eight types. The cinema browser export, layout conversion and organic model export exercise the app. The spatial test checks a small two-storey reading model, stair, access door and terrace. | Functional program completion and visual review for each typology. The library fixture exercises specific geometry and circulation conditions. The Chennai project has a separate brief. |
| 10–13. Monuments, component reuse and missing components | The browser saves and reopens five source monuments. The canonical adapter suite covers reusable Taj parts and source-derived rakuraku geometry. `staged-route.test.ts` saves a custom assembly and reuses it in another chat on the same project. | More source parts editable as construction parameters and successful generation and reuse on unseen briefs. |
| 14–15. Photo and drawing reconstruction | The layout workflow turns traced lines and opening proposals into editable geometry and exports it. Reference fixtures exercise compiled geometry based on images and drawings. | Independent assessment with fresh photos, multiview references, elevations, sections and sketches, including evidence attribution and protection of measured geometry. |
| 17–18, 21, 23. Memory, mobile, calculators and persistence | Browser coverage includes project-linked conversations after reload, model revisions, a project calculation attachment, protected rendering-package export and responsive chat and viewer controls. | Physical-device performance and complete project-memory behaviour throughout the library workflow. |
| 19–20, 25. Drawings, jury boards and actual files | Browser assertions cover GLB downloads and model-linked jury exports. Plan and export files are inspected separately from the browser labels. | The remaining drawing types, template compositions, and a professional jury board generated from the independent project. |
| 22, 24. Recovery, security and isolation | Controlled quota and retry paths, persistence and rollback tests, browser route protections and PGlite policies exercise the local failure paths. | Hosted storage and row isolation, hosted production smoke, and provider accounting for the new approved run. |

## Local gate and skip classification

### Professional drawing-engine scope

- Technical projections calculate edge visibility against projected canonical mesh faces, then draw vector segments. Section fill and hatching follow intersections with the model's cuttable solids. Curved surfaces use the model tessellation. The range of construction annotations depends on the model's authored data.
- Floor plans use a 1.2 m cut to show hosted openings. A door leaf is drawn closed when its hinge and opening side are unspecified. Centreline room area comes from the validated outline. Clear room area intersects the outlined room with its slab and subtracts wall footprints and voids. Gross model floor plate includes walls and deducts modelled terraces. Print the fixed-scale set at actual size. Export rejects a fixed scale when the selected paper cannot contain a view at that scale.
- Brief-selected deliverables supply initial presentation choices through the existing design specification. Explicit drawing options are editable and saved with the sheet draft. Rendering, areas, dimensions and PDF generation require no provider call.
- Site sheets include modelled outdoor areas, access steps and landscape forms. Confirmed source geometry can supply parcel limits, paths and bearing. A manually entered known north angle is optional. Roof plans use modelled geometry and annotate explicit drainage paths when available.
- Tested the 11-page technical and coloured exports and a 16-page presentation export. PDF inspection verified zero image draws on the 11-page technical set, vector section hatch, a door swing curve, and the saved model revision. A represented 12.30 m dimension measures 123.000 mm in the 1:100 PDF. Rendered visual checks covered the exploded storeys, material plan and sectional perspective. Provider spend was $0.
- The focused architecture and presentation suites passed 62 checks. The targeted gable projection regression then passed after merging coplanar roof patches for edge detection. The saved vector fixture sets cover a multistorey residence, a curvilinear school, and a courtyard with a dome, arcades, and vaults. The site and outlet annotations were inspected in the residence export after converting from millimetres.
- For an editable SVG export, the browser can serialize vector paths, text and clipping without a new runtime dependency. Use a physical view box and verify import, fonts and hatch patterns in the target editor. [W3C SVG specification](https://www.w3.org/TR/SVG2/)
- For CAD interchange, the MIT-licensed JavaScript DXF writer supports browser-oriented line, polyline, arc and text exports. The MIT-licensed ezdxf offers a Python round-trip validator and richer DXF handling. An importer compatibility test should verify model-space units, layer names, closed paths, dimension entities and hatches. SVG and DXF interoperability remain research outcomes for this checkpoint. [JavaScript DXF writer](https://github.com/tarikjabiri/js-dxf), [ezdxf documentation](https://ezdxf.readthedocs.io/en/stable/introduction.html)

### Earlier model drawing-set checkpoint

- The local browser downloaded an 11-page A3 landscape drawing set from a saved two-storey fixture. PDF inspection verified every sheet title, the 12 × 9 m wall centreline extents, the modelled garden and upper reading room labels, and vector paths with no raster draws on the first three pages. Roof, elevation, section and axonometric views embed orthographic model renders. Visual inspection found a ground-floor label collision. The regenerated export moved the label away from the wall and section markers.
- The desktop construction and presentation run passed 14 applicable checks with two skips for the live model and hardware path tracing. The final drawing and jury export test passed again after a fresh build. The focused camera, scene, spatial and presentation suite passed 48 checks, and changed-file lint passed. Reports and the final exported PDF are under `test-results/studio-drawing-set` and `test-results/studio-drawing-set-final`.
- The drawing set remains a concept deliverable. Survey and north data, detailed dimension strings, construction details and vector elevations and sections remain open. Provider spend for this checkpoint was $0.

### Storey circulation and jury exports at `e832926`

- The full unit, integration and local database run completed 948 passing tests in 96 files and reported a Vitest fork startup timeout for `model-revisions.test.ts`. The focused rerun passed all 7 revision checks and all 13 spatial and staged-construction checks. Together the runs cover the 955 expected tests. The full run and the recovery run are separate executions.
- The cross-device browser run reported 65 passes, 45 skips and a 15-second Vision download timeout. The fresh desktop rerun on the final implementation passed all 14 applicable construction and presentation checks. Its two skips require a saved live evaluation model and hardware path tracing. The Vision download passed on the rerun. The report names are `test-results/studio-offline-current.json` and `test-results/studio-storeys-final.json`.
- The final synthetic and standard webpack builds, TypeScript check and changed-file lint passed. The first standard build attempt failed with a Windows `EPERM` error creating a prerender directory. The retry used local fixture environment variables and normal file access. Both builds retained the Pascal package and webpack chunk warnings. The full lint run reported 105 existing vendor warnings and zero errors.
- The two-storey authored drawing fixture exported A3 PNG, JPEG and PDF and A1 PNG and PDF. The A1 image is 4,966 × 3,507 pixels at the requested 150 DPI raster dimensions. Poppler reported a single A1 landscape page and rendered the PDF for visual inspection. The render preserves the plan proportions, both floor labels and the roof-off view. The exterior panel has substantial white space, and the labels need more room for a professional board. The actual files are retained under `test-results/studio-storeys-final/`.
- Provider spend for this checkpoint was $0. The synthetic runs used controlled responses, authored models and local stand-ins. The independent Chennai project, live accounting and production acceptance are pending.

The corrected-engine checkpoint `2580000` passed 954 unit, integration and local database checks. The full browser run surfaced a one-page export regression in the newly populated drawing sheet. The final layout at `8d8e779` passed five desktop presentation checks from a fresh build. [Corrected-engine validation](acceptance/2026-12-06/corrected-engine-validation.md)

- **Baseline unit and database suite**. The sandboxed one-worker run started from `3e51d2d`. 95 files and 942 tests passed. The mock-Supabase suite failed in its authenticated loopback setup with `AuthRetryableFetchError: fetch failed`, leaving all three tests in that file unexecuted. These were setup failures, separate from deliberate skips.
- **E2E (`tests/e2e/`)**: Existing skips in Playwright are solely environment/viewport scope filters:
  - `architectural-construction.spec.ts`: desktop-only heavy fixture runs or `freeform`-only mobile filter; line 275 WebGPU still-render test gated on `E2E_RENDER_STILL=1` because headless Chromium uses SwiftShader software WebGL/WebGPU emulation.
  - `presentation-sheets.spec.ts` & `monument-chat.spec.ts`: desktop-only checks where file exports/print stylesheets do not vary by viewport, and synthetic account fixtures (`E2E_LIVE !== "1"`).
  - `architecture-layout.spec.ts`, `chat-mobile.spec.ts`, `chat-persistence.spec.ts` and the synthetic provider construction cases require the loopback stand-in. The local account is supplied by Playwright configuration.
  - `live-isolation.spec.ts` requires two disposable hosted accounts and runs on desktop. The paid/live Gemini journey in `studio.spec.ts` requires `E2E_GEMINI=1`. Other journeys in that file can use the synthetic account.
- **Eval (`tests/eval/vision-benchmark.test.ts`)**: gated on explicit `GEMINI_EVAL` mode.

The first consolidated browser run used a verified synthetic production build before atomic reply persistence. It passed 60, failed 2 and skipped 40 out of 102 tests with retries disabled. Both failures were on tablet. Project-chat setup exceeded its 30-second test timeout while opening Projects. The protected rendering package was exported, then the Vision session deletion step failed to reach the expected redirect in its five-second assertion. The run overlapped local build and unit work, so the failures require comparison with an isolated run. [Browser artifacts](../test-results/studio-completion)

The normal production build for the atomic-persistence revision passed with a local test configuration and one build worker. It emitted the existing Pascal `import.meta` and webpack circular runtime-chunk warnings. The initial sandboxed attempt failed with `EPERM` while creating `.next/server/app/api`; the loopback-only browser build used a separate directory.

The final one-worker unit and integration run with loopback access passed all 948 tests in 96 files, with zero skips. This includes the local mock-Supabase sign-in and storage checks, two-user RLS tests, atomic reply persistence and rollback, and mocked Gemini quota and retry tests.

The atomic-persistence synthetic browser build passed 62 tests with 40 skips, zero failures and zero retries. Both earlier tablet failures passed in this run. The later jury-sheet and software-rendering checkpoint passed **65 tests with 40 skips, zero failures and zero retries** in a fresh production build with one worker. Both runs classify their 40 skips as 31 fixture or viewport applicability skips, three hosted isolation skips, three live Gemini skips and three opt-in WebGPU still entries. The subsequent chat, Vision and local database regression suite passed 402 tests in 39 files. [Prior per-case results](acceptance/2026-12-06/current-browser-results.json) · [Jury checkpoint summary](acceptance/2026-12-06/jury-browser-summary.json)

The current raster fixture previews were visually reviewed. The organic roof shows conspicuous surface artifacts, and the freeform building remains a schematic mass with minimal surroundings. The browser assertions establish model construction and preview/export capability. Professional visual acceptance remains open. [Organic fixture](../test-results/studio-final/architectural-construction-eeaf5-e-organic-reference-fixture-desktop/organic-preview.png) · [Freeform fixture](../test-results/studio-final/architectural-construction-02708--freeform-reference-fixture-desktop/freeform-preview.png)

### Hardware rendering and performance

The follow-up reused the verified synthetic build and passed four checks, with the desktop-only still check skipped on tablet and mobile. Chrome reported a non-fallback Intel Gen12LP WebGPU adapter. Studio cancelled an initial render, restarted, denoised, downloaded and saved a 1280 × 718 PNG at 16 samples. The restarted render took 43.186 seconds, including denoising. The authored fixture still shows prominent grain in openings and little environmental context. One run does not measure comparative performance across scenes or sampling budgets. [PNG](acceptance/2026-12-06/current-freeform-hardware.png) · [Adapter](acceptance/2026-12-06/current-freeform-adapter.json) · [Render settings](acceptance/2026-12-06/current-freeform-render.json)

| Browser profile | First viewer render call | Long task containing first frame | Longest observed task |
| --- | ---: | ---: | ---: |
| Desktop | 396 ms | 1,392 ms | 2,836 ms |
| Tablet emulation | 393 ms | 1,405 ms | 3,032 ms |
| Mobile emulation | 341 ms | 1,271 ms | 3,074 ms |

In each profile the first frame submitted 370 draw calls and 7,654 triangles. A measured camera-only frame submitted 250 calls and 5,164 triangles with the shadow map reused. The instrumented test also closed and reopened the viewer. This is a one-fixture measurement, with multi-second long tasks still present. Physical phones, peak memory, individual shader and texture-upload costs and performance at larger geometry sizes remain open. [Metrics](acceptance/2026-12-06/current-viewer-metrics.json) · [Probe log](../test-results/studio-final-render.log)

### Current implementation evidence

| Requirement | Current implementation and check | Remaining acceptance |
| --- | --- | --- |
| Record chat attempts and bound retries | `provider.ts` now invokes the existing reservation and finish path separately for the initial request and its single 503 retry. SDK transport mocks verify a fresh reservation and verify that a quota refusal stops the retry before fetch. | Vision's structured-response retry still sits inside one reservation. Hosted ledger behavior, missing-usage recovery and hard USD caps remain open. |
| Commit a reply and its artifact | Migration `20261206000030` uses a security-invoker transaction to save the chat card, linked artifact, project and current-model pointer together. Local database tests verify a saved revision, foreign-owner refusal and rollback when an artifact insert fails. | The migration and its behavior still require verification on an authorized hosted test project. A response lost after a successful commit still needs end-to-end client retry verification. |
| Project-linked conversation and project memory | The project overview links to scoped chat. On reopen the server uses the saved conversation's project. Route tests verify that the provider prompt and construction tool receive confirmed facts, that reusable assembly discovery uses that same scope, and that an explicit project mismatch is refused before any chat write. | An independently generated modification must still demonstrate that project facts persist across chats. The compiler guards supported constraints such as storey count and height. General constraints still need deterministic validation on the relevant edit paths. |
| Prior test assertion changes | Reviewed `0c5e961` against the articulated seating introduced by `b394fa9`. Updated checks count the new seat frames, verify shared geometry and instance counts, and preserve GLB instancing checks. The Taj change raises a time limit without changing assertions, so it supplies no performance acceptance evidence. | The audit covers these specific changes. Full historical assertion review remains open. |

The assertion audit also found a relaxed schema-length limit in `1e1abb8`: 40,000 to 45,000 serialized characters, a 12.5% increase. The change accompanied expanded component enumeration, but the check establishes local size and shape only. Live schema compatibility and actual token impact remain open. The same commit updates the truss assertion from a form to a registered component. The edit-route assertion changed from rejecting all model edits to allowing targeted tools while stripping provider-supplied acknowledgement. That route test uses a mocked tool executor. Protection of individual elements relies on the operation tests and still needs integrated independent acceptance.

### Combined workflow evidence

| Workflow | Status | Evidence and missing acceptance |
| --- | --- | --- |
| A. Start from nothing | Partial | Authored text-to-model and sheet fixtures exercise parts of the flow. Independent brainstorming, concept selection, construction, refinement and professional renders are open. |
| B. Reconstruction | Partial | Synthetic reference fixtures and the December 5 live recognition run cover parts of reconstruction. The documented live school run missed rooms, openings and storeys. Complete independent reconstruction remains open. |
| C. Existing monument | Partial | Five synthetic chat journeys cover pinned source execution, interactive artifacts, reload and export. Full supported edits, mobile coverage and per-builder visual fidelity remain open. |
| D. Component reuse | Partial | Authored construction tests exercise source component adaptation and selection. The AI must independently discover, adapt and inspect those assemblies. |
| E. Missing component | Partial | DSL and scoped reuse tests cover validation, compilation and definition discovery. The same independently generated assembly must be shown in a subsequent authorized model. |
| F. Conversational editing | Partial | Mocked tool and route tests cover targeted operations and revision lineage. Independent model inspection and the post-reload correction journey remain open. |
| G. Autonomous correction | Partial | Provider fixture tests confirm that the next turn receives model-derived capture and correction evidence. Improvement on an independently generated model remains open. |
| H. Mobile architecture | Partial | Browser emulation covers existing model viewer journeys. Independent mobile generation and physical touch, GPU and memory evaluation remain open. |
| I. Project memory | Partial | Project-scoped route tests exercise fact retrieval on reopen, with project memory shared by chat and Vision. Live multi-conversation preservation remains open. |
| J. Failure recovery | Partial | Local tests cover quota refusal, overload, invalid geometry and rollback of an assistant reply when its artifact insert fails. Recovery after network loss and the other failure modes remains open. |

All fifteen live categories remain open pending verification of the configured key's billing tier. No new independent source programs, model-derived renders or rubric scores were produced for the primary school, residential building, hospital, stadium, cinema, airport terminal, museum, library, skyscraper, historical architecture, original mosque, organic cultural centre, mixed-use development, hybrid typology or unusual custom-component form.

### Jury sheet follow-up

The Creations library and saved chat model cards open the same model-linked jury editor. It selects a competition template for a canonical model, reads confirmed specifications from the owning project, and renders six applicable views from the source revision. The current editor saves editable text and format choices to a private sheet artifact. A child model revision can inherit its parent's draft and generate its own views. Browser tests exercised saving both revisions, reopening the draft, and actual PNG and PDF exports from an authored cinema model.

The initial six-view export exposed a single-page overflow. Bounding the paired image rows and adjusting the competition layout made the desktop export suite pass. The reviewed output includes a 2,480 × 1,753 PNG, a one-page A3 landscape raster PDF and an A4 landscape raster PDF. Captions, the material and colour palettes, the front elevation and the section are visible. The overhead is a roof-hidden view, the cinema interior is poorly framed and some small captions are clipped. Full plan notation, richer interiors, additional diagram automation, high-density export acceptance, and the integrated live jury journey remain open. [A3 PNG](acceptance/2026-12-06/model-linked-jury-fixture.png) · [A3 PDF](acceptance/2026-12-06/model-linked-jury-fixture.pdf) · [A4 PDF](acceptance/2026-12-06/model-linked-jury-a4-fixture.pdf)

### Software viewport follow-up

The interactive viewport now avoids PMREM environment generation on detected software WebGL and uses its existing direct lighting and contact shadows. Hardware viewports prepare at most one environment after the first frame. On the same authored chat fixture, the longest measured main-thread task went from 2,836 to 1,482 ms on desktop, 3,032 to 1,730 ms on an emulated tablet, and 3,074 to 1,207 ms on an emulated phone. First-frame submissions remained at 370 draw calls and 7,654 triangles. The mobile first render call measured 341 to 323 ms. These are individual before-and-after runs, and the result leaves startup tasks and physical-device performance open. [After metrics](acceptance/2026-12-06/software-lighting-viewer-metrics.json)

## Free-tier live evaluation

The engine correction pass matched the configured key to the **Studio** project and received HTTP 200 from read-only Hydrogen and Flash-Lite model metadata. During corrected-engine validation, that same project showed **Free tier unavailable** and instructed the owner to set up paid billing. The current project is blocked for free generation even though it can access model metadata. No live generation was sent. [Per-brief failure analysis and engine changes](acceptance/2026-12-06/generation-failure-analysis.md)

The follow-up directive authorizes Gemini's free tier with a paid ceiling of $0 and allows local jury implementation before independent acceptance. Google AI Studio showed **Default Gemini Project** on the free tier with `gemini-4-hydrogen` at **5 RPM, 250,000 input TPM and 20 RPD**. It also showed `gemini-3.5-flash-lite` at **15 RPM, 250,000 input TPM and 500 RPD**. The prior rate-limit notice on the dashboard describes observed usage, separate from the displayed quota.

The runtime key loaded by Next.js does not match the masked key for the free project on that dashboard. Both model metadata calls returned HTTP 200 with the configured key. Each advertised `generateContent`, a 1,048,576-token input limit and a 65,536-token output limit. Google documents image input, thinking and function calling for Hydrogen. Model metadata establishes availability to the key but supplies no project billing tier. Associating this key with a free project remains the blocker before sending a generation request with the configured key. No generation was sent in this pass. [Google billing](https://aistudio.google.com/docs/billing) · [Hydrogen capabilities](https://aistudio.google.com/docs/models/gemini-4-hydrogen) · [Key lookup requirements](https://docs.cloud.google.com/api-keys/docs/reference/rest/v2/keys/lookupKey)

Use the existing 15-category register and score each against the rubric below. Apply brainstorming and concept development as stages of the initial school or residential brief; drawing and photograph reconstruction as input variants; and unfamiliar component reuse as a follow-up in the original mosque or organic-form case. Keep the paired knowledge-on/off comparison within the same brief, model and capture settings. The Hydrogen project quota permits 20 requests per day across briefs and tool turns, so the multi-turn runs may need more than one quota window.

### Live OpenAI fallback

The additional authorization allowed `gpt-6-luna` under $0.50. The isolated evaluator ran the real Studio chat route, tools and database policies, with a provider adapter limited to the OpenAI Responses API and an authenticated local test database. The adapter uses full construction, spatial and assembly tool schemas for Luna. Short-context costs include a cache-write allowance and regional premium. Unmeasured generation attempts keep their reservations. This run supplied no live Gemini generation evidence. [Model pricing](https://developers.openai.com/api/docs/models/gpt-6-luna)

All 15 briefs received live Luna responses. Three produced saved editable models. The cinema was a four-wall shell without its requested auditoriums, lobby, fixtures and service route. The library lacked verified named rooms and furniture. The historical pavilion produced a dome and columns, with inspection finding unsupported upper elements and missing vertical circulation. The other 12 briefs yielded no saved model. Responses included two school concepts and successfully staged custom-assembly definitions, but the school did not compile and cross-chat reuse did not succeed. The recorded results leave full functional and professional acceptance open. [Per-brief results](acceptance/2026-12-06/luna-live-results.json) · [Library render](acceptance/2026-12-06/luna-library-perspective.png) · [Pavilion render](acceptance/2026-12-06/luna-historical-perspective.png)

The targeted cinema follow-up reopened the original payload in a new isolated local test conversation. Live Luna inspected it, added one glazed entrance to the existing front wall, captured exterior and interior views, and saved the edited artifact. All four original wall records were identical after the edit. Browser checks exported a PNG and one-page A3 raster PDF from both versions, and the corrected PDF visibly shows the new entrance. The missing interior still prevents functional and jury quality acceptance. [Corrected model](acceptance/2026-12-06/luna-cinema-corrected-model.json) · [Corrected jury PDF](acceptance/2026-12-06/luna-cinema-corrected-jury.pdf)

The cumulative register recorded 157 generation attempts and 154 responses with usage. The metered responses used 2,870,688 input tokens and 102,764 output tokens. At standard uncached prices that is `(2,870,688 × $0.10 + 102,764 × $0.50) ÷ 1,000,000 = $0.3384508` before cache adjustments. The conservative usage-and-reservation total was $0.484214144 against the $0.49 ceiling. The next residential request could not reserve its full allowance, so the evaluator stopped. Drawing and photograph reconstruction and the paired retrieval comparison remain open. [Usage and case evidence](acceptance/2026-12-06/luna-live-results.json)

### Historical paid evaluation proposal

The following earlier proposal remains for reference. The current authorization covers free use only.

The previous Gemini 2.5 Pro and 2.5 Flash proposal used model IDs that Google retired on December 1, 2026. Google now routes those IDs to Gemini 3.8 Flash and Gemini 3.5 Flash-Lite respectively. [Google deprecations](https://aistudio.google.com/docs/deprecations#gemini-2-5-pro-models)

- Proposed primary model is `gemini-4-neon` for image input, tool calls and reasoning, with `gemini-3.5-flash-lite` as an economical baseline. The standard rates per million input and output tokens are $3/$15 and $0.30/$2.50 respectively. Output pricing includes thinking tokens. Availability for Studio's actual API project and compatibility with its full function schema remain untested. [Neon capabilities](https://aistudio.google.com/docs/models/gemini-4-neon) · [Google standard pricing](https://aistudio.google.com/docs/pricing)
- Planning estimate for one six-response cycle is 25,000–45,000 input, 4,000–8,000 output and 6,000–12,000 thinking tokens. Neon estimates are `(25,000 × 3 + 10,000 × 15) ÷ 1,000,000 = $0.225` and `(45,000 × 3 + 20,000 × 15) ÷ 1,000,000 = $0.435`. The same assumptions yield $0.0325–$0.0635 for Flash-Lite. Multi-message workflows can require more than one cycle.
- This historical pilot proposal used `AI_SESSION_REQUEST_LIMIT=12`, which was a product-level session allowance. The 2026-12-07 follow-up removes that allowance. The separate Luna/Sol comparison proposal and reservations are documented in `docs/acceptance/2026-12-07/studio-execution-follow-up.md`.
- Proposed initial ceilings are $0.60 per workflow and $4.20 across seven runs (five pilot workflows plus one retrieval-on/off pair). These are planning amounts awaiting authorization. Today's post-response ledger can exceed the remaining USD allowance on an admitted response, and failures can have unavailable usage. A reliable pre-dispatch spending bound and account-specific authorization are prerequisites to using this paid profile.

### Independent quality scoring

Freeze each brief's essential spaces, constraints and reference requirements before submitting it in Studio chat. Keep evaluation briefs and expected results out of retrieval data. Save the actual conversation, source programs, artifact IDs and revisions, tool findings, before-and-after captures, and provider ledger. Score the model and its actual views without editing the generated building. For retrieval and reuse comparisons, hold the brief, model, references, renderer and limits fixed and change only the measured condition.

Use this scale for each criterion. **0** means absent or unusable. **1** means major defects prevent intended use. **2** means partial delivery with several material deficiencies. **3** means usable with a material gap or multiple visible defects. **4** means all essential checks pass with only minor defects. **5** means all checks pass and the result is convincing at the requested viewing and editing scales. Mark missing evidence **untested**. Mark criteria irrelevant to the brief **not applicable** before seeing any result.

| Criterion | Evidence needed for at least 4 |
| --- | --- |
| Originality and creativity | An independently generated, coherent response to the specific brief, supported by the model and visible design choices. |
| Design intent | Concept, plan, model and user-facing explanation agree on the priorities. |
| Functional completeness | All essential spaces and capacities are present and usable in the model. |
| Spatial coherence | Plans and sections show the required adjacencies, hierarchy and levels. |
| Circulation | Walkthrough and connectivity evidence show continuous horizontal and vertical routes serving essential spaces. |
| Architectural composition | Exterior and aerial views show intentional massing, envelope and site relationships. |
| Proportions | Key model dimensions and eye-level views support the intended human and building scale. |
| Structural expression | Conceptual load-bearing elements are coherent and align with the geometry they support. |
| Component suitability | Selected or generated components fit the spatial purpose, placement and dimensions. |
| Interior completeness | Essential interiors show appropriate furniture, equipment and usable clearance. |
| Fine detailing | Detail views show coherent edges, joins, openings and interfaces. |
| Material realism | Actual renders show appropriate surface response, scale and assignment for major finishes. |
| Lighting quality | Actual renders show credible illumination, readable interiors and controlled exposure. |
| Camera composition | Exterior, interior, elevation and cutaway framing communicate the required design features. |
| Geometry integrity | Deterministic checks and visual views show no critical defects. |
| Editability | Required changes work after reopening the artifact and preserve identity and source lineage. |
| Reference preservation | Checked and protected reference facts survive comparison and revision. |
| Correction effectiveness | Before-and-after views and findings verify the stated improvement without a protected-geometry violation. |

Acceptance requires every applicable essential criterion to reach 4, with zero critical functional or geometry failures and zero protected-geometry violations. The evaluator records evidence independently of Gemini's own summary. Record independent human review where available. These evaluations cover conceptual design quality.

## Exterior-first offline architecture checkpoint

The [twelve-scene evidence set](acceptance/exterior-first/README.md) now contains 48 exterior software-rendered views, 48 developed views, twelve editable canonical models, twelve SVG perspectives, and twelve model-derived furnished drawing PDFs. The drawings include storey plans, elevations, sections and other sheets. The drawing projector was corrected to show floor-level fixture extrusions whose base is slightly above the storey datum; the mosque's eight prayer-carpet rows now appear on its furnished plan.

The exterior geometry inspector reported zero error-severity and zero issue-severity findings, with three notes. That automated result did not pass visual acceptance: several scene interiors remain sparse or lack named room boundaries, the stadium exterior hides its bowl, tower bracing remains irregular, and the museum fins dominate its massing. A separate [library entry refinement](acceptance/exterior-studio/README.md#library-entrance-refinement) adds a dimensioned canopy to the canonical benchmark plan and retains before/after renders; its long brick bays remain repetitive. The new interior camera reaches the pitch through the stadium's modeled slab opening and shows both seating tiers. The fixture models are authored variants of stored benchmarks, not independent generation results. The renderer uses software SwiftShader, and physical mobile performance remains unverified. Only one licensed GLB chair is bundled; DXF round-trip, broader detailed asset coverage, fully validated four-level detail editing, and an unfamiliar end-to-end offline generation run remain open.

**Decision:** the offline gate is still incomplete. The deferred live Luna library evaluation remains unstarted. This checkpoint made no API calls, enabled no paid infrastructure, and did not deploy anything.

## Final Production Integration & Release Closure Status (2026-12-08)

### Playwright Synthetic E2E Classification (`66 passed`, `45 skipped`, `0 failed`)
Run against `.next-synthetic` + local PGlite (`npx playwright test --workers=1`, `E2E_GEMINI=0`, `E2E_LIVE=0`, `E2E_LIVE_ISOLATION=0`) prior to the final display/legal/render-cap polish:

| Skip Category | Count | Trigger / Condition |
| --- | --- | --- |
| Hosted RLS/Storage two-user isolation | `3` | `tests/e2e/live-isolation.spec.ts:14` across 3 viewports (`E2E_LIVE !== "1"`) |
| Live Gemini AI generation journey | `3` | `tests/e2e/studio.spec.ts:211` across 3 viewports (`E2E_GEMINI !== "1"`) |
| Optional hardware WebGPU path-tracer still | `3` | `tests/e2e/architectural-construction.spec.ts:277` across 3 viewports (`E2E_RENDER_STILL !== "1"`) |
| Missing live evaluation model fixture | `3` | `tests/e2e/presentation-sheets.spec.ts:19` across 3 viewports |
| Desktop-only heavy geometry/export tests | `33` | `17` tablet + `16` mobile viewport skips across construction, monument, and sheet export specs |

### Resolved & Documented Non-Blocking Limitations
- **Imperial Measurement Outputs**: `Measure` now converts numeric SI calculator outputs (`mm`, `cm`, `m`, `mm²`, `m²`, `m³`, `L`, `kg`) to formatted Imperial values via `formatImperialOutput()` alongside Metric SI in parentheses; SI base SVG diagrams display explicit metric captions (`"Diagram dimensions shown in Metric SI base units; converted imperial outputs appear above."`).
- **Software Render Bounds**: `software-render.ts` reserves the 2-triangle `groundMesh` before enforcing `maxTris = 60_000`, skips/bounds `InstancedMesh` instances over `250`, and propagates `sampled` / `samplingNotice` into `capture_model_viewpoints`.
- **Legal & AI Model Separation**: `/about`, `/privacy`, and `/terms` disclose `three-mesh-bvh (0.9.18)`, `three-gpu-pathtracer (0.0.28)` (MIT), `Poly Haven HDRI Environments` (CC0), Vercel, Supabase, Google Gemini API, and retention/IP terms. Production runtime (`src/`) configures **Gemini 4 Hydrogen (`gemini-4-hydrogen`)** exclusively (`PRIMARY_GEMINI_MODEL` in `src/lib/env.ts`, explicit `$1.50/$7.50` per 1M rates in `src/lib/gemini/pricing.ts`), and `aiConfig()` blocks `gpt-6-luna` / non-Gemini models outside the isolated local Vitest evaluation adapter (`local-adapter-only` / `local-evaluation-route-adapter`). `OPENAI_API_KEY` is excluded from production deployment and `OPENAI_FALLBACK_MODEL` was removed from `.env.local`.
- **Migration Count Resolution**: The pending hosted migration set `20261205000027` through `20261208000031` contains **6** SQL files (not 5) because both `20261206000030_atomic_chat_artifact_reply.sql` and `20261207000030_ai_usage_metering.sql` share sequence `000030` across consecutive dates.
- **Physical Device & Build Warnings**: Responsive mobile tests ran under Playwright Pixel 7 emulation (physical device testing remains open); `npm run build` retains pre-existing `@pascal-app/core` `import.meta`/circular chunk warnings and `eslint` retains pre-existing vendor JS warnings.

### Consolidated Release Blocker Register

| Item | Status | Owner Action / Notes |
| --- | --- | --- |
| Software verification (`typecheck`, `lint`, `105` test files / `1,088` tests, `next build` `26/26` static routes) | **Resolved & Verified** | Re-ran cleanly after all source/test edits (`exited 0`) |
| Secret & lockfile hygiene | **Verified** | Only `.env.example` tracked; `.env.local` untracked; migrations ordered `20261203000001`–`20261208000031` |
| Hosted Supabase migrations (`20261205000027`–`20261208000031`) | **Blocked — Owner Approval** | Apply only after Supabase backup |
| Hosted two-user RLS/Storage check (`E2E_LIVE=1 E2E_LIVE_ISOLATION=1`) | **Blocked — Hosted Infra** | Requires dedicated/hosted project + 2 test accounts |
| Live Gemini Vision & Chat acceptance (`E2E_GEMINI=1` / API key setup) | **Blocked — Owner Approval & Credentials** | Paid API requests forbidden without explicit authorisation |
| Legal publication sign-off (`/privacy`, `/terms`, `/about`) | **Blocked — Owner Review** | Draft copy implemented locally; awaiting owner/counsel sign-off |
| Vercel Production deployment & Fluid Compute `maxDuration = 300` | **Blocked — Owner Approval** | Verify Vercel plan/Fluid Compute for `/api/vision/analyze` |

