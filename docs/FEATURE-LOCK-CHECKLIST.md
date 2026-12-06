# Studio feature-lock implementation checklist

Status at 2026-12-06. This is a working inventory, not an acceptance certificate. **Partial** means code exists but the complete requested workflow or evidence is missing. **Unverified** means an implementation or historical report exists but its current end-to-end behavior has not been established. **Blocked** identifies an external prerequisite, not a claim that other work is blocked. The detailed earlier 27-section audit remains in [STUDIO-MASTER-AUDIT.md](STUDIO-MASTER-AUDIT.md); [STUDIO-DIRECTIVE.md](STUDIO-DIRECTIVE.md) records the prior Vision directive. The current attachment adds the reference-intelligence, chat-first and professional-architecture directives. No entries below imply a live AI acceptance pass.

## Current state and provider reconciliation

- The chat route, user interface, migration and model persistence were checkpointed in `7b3bad8`; contextual knowledge and source assemblies followed in `4dc13a8`. The older progress note saying chat is disconnected describes an earlier revision.
- **Partial:** the current chat route invokes the Gemini tool loop when configured; every turn goes through `budgetChatCall`, whose RPC checks consent and an owned conversation against the shared daily ledger. PGlite and mocked-provider tests cover individual paths. The migration has not been applied to a hosted database; provider schema compatibility, actual quota behavior and live quality are **unverified**. Synthetic tests disable live AI. The established local gate remains closed; no live evaluation is authorized solely by this checklist.
- **Partial:** deterministic fixture model compilation, mock provider responses and independently generated live outputs are three distinct evidence levels. Existing fixtures and mock tests do not establish independent Gemini generalization.

## Prior Vision and master-engine directives

| Requirement | Status and next evidence |
| --- | --- |
| Source audits: Floorimate, BimDown, floorplay, Aedifex and licences | Partial — prior decisions in `PROGRESS.md` and `LICENSES.md`; verify any reused assets/code before further integration. |
| Intent, scope, clarification and contradiction detection in real Vision flow | Partial — `workflow.ts`, `clarify.ts`, Vision actions and prompts exist; complete end-to-end unfamiliar-reference tests. |
| Conversational reference upload, questions, supplements and previews | Partial — existing Vision flow and chat image path; multi-turn unified interaction and actual recognition remain unverified. |
| Joint/multipass recognition, inventory, tracing, localization, verification | Partial — code and fixture tests exist; complete independent image evaluation after gate. |
| Canonical geometry, stable IDs, provenance, uncertainty and revisions | Partial — canonical model and committed chat revision code exist; source assembly operation history does not reconstruct its material and assembly definitions. |
| Progressive cross-session modelling, undo/redo, protection | Partial — Vision revisions and guarded operations exist; chat-targeted selection and recovery remain incomplete. |
| Pascal/Three.js parity and WebGL fallback | Partial — shared canonical model and adapters exist; unsupported elements and device fallback require current end-to-end coverage. |
| Views, cameras, sections, lighting, materials and mobile performance | Partial — cameras and renderer exist; professional quality, roof isolation, physical phones and framing across all cases remain unverified. |
| Reference comparison, overlay and targeted correction | Partial — deterministic tools and mocked journeys exist; unfamiliar visual fidelity and corrections remain unverified. |
| Local validation order, full security/build/browser gate | Failed verification — the full one-worker unit suite passed 91 files/892 tests starting at `41ea3ae`, while later sheet edits were made during the run. The complete synthetic browser run at `93fb09a` passed 56, skipped 38 and failed two mobile UI timeouts. Lazy loading was added for the closed sheet panel; a subsequent focused run still failed three desktop/mobile UI timeouts, though mobile chat and desktop sheet checks passed. Root cause remains unverified. Live AI, hosted isolation and optional hardware rendering were excluded. |
| Real school-photo and unseen A–J acceptance | Blocked on local gate and separate live authorization; fixture tests are not real-world recognition evidence. |

## Architectural reference and professional design

| Requirement | Status and next evidence |
| --- | --- |
| Audit specified procedural, dataset, BIM and theory sources | Partial — `KNOWLEDGE-SOURCES.md` records prior research; verify availability, precise licence, AI-use and per-item rights for each incorporated item. |
| Source rights and AI-use audit | Partial — the required 18 sources have a linked audit matrix; several source-specific or third-party AI permissions remain unestablished, and no such material is ingested merely because a catalogue is accessible. |
| Curated building, geometry, relationships, materials and provenance index | Partial — local concepts, AAT, precedents and reference index exist; assess source provenance and functional coverage. |
| Contextual retrieval and operational knowledge | Partial — retrieval incorporates the request, selected forms, confirmed facts, typology, styles, missing items and review findings; component parameter schemas and measured payload bytes are returned. Deterministic brief recognition is not evidence that generated architecture improves. Coverage, per-record verification and independent evaluation remain open. |
| Permitted development-time 3D/BIM extraction and multiview references | Not started for a verified, reusable asset set; no bulk import or unlicensed assets. |
| Monuments of India catalogue and reusable component integration | Partial — pinned builders are lazy-loaded from an allowlist; all 225 passed low- and high-detail construction and budget audits with a stub canvas. Synthetic chat journeys for Red Fort, Taj Mahal, Charminar, Qutub Minar and Hawa Mahal saved and reopened the high-detail source artifact, captured a nonblank PNG and exported a structurally checked GLB. Qutub source-part selection and fit were also exercised in the browser. The scene index retains hierarchy, shared geometry, instances and source part markers. The Taj dome and upstream Taj minaret can enter canonical geometry; the minaret's transformed vertices, rotation, part selection, serialization and GLB structure pass deterministic tests. Their source shaders, full assembly editability, source-operation replay, per-monument visual and GLB acceptance and real-device performance remain incomplete. |
| Retrieval into Gemini construction, disabled/enabled held-out comparison | Partial — code is wired; actual quality comparison with held-out references is blocked by live gate. |
| General spatial program and hierarchical construction | Partial — schema, tools and compiler exist. Saved validated construction plans can be inspected by the active conversation's tools, and a deterministic test retrieves and adapts a custom assembly into another plan. Cross-project discovery, an actual end-to-end reuse workflow, dimensional/adjacency fulfillment and model-produced complex buildings remain unverified. |
| Functional critic, relationships and structural/geometry checks | Partial — deterministic findings exist; coverage is not certification and remains incomplete for circulation and spatial adjacency. |
| Professional materials, structure, façade, interior, context and render | Partial — renderer and forms exist; known schematic stadium/cinema/airport interiors and professional quality remain open. |
| Fourteen named stress families and unfamiliar combinations | Partial — hand-authored stress fixtures exist; complete evidence for every required view, detail, edit, performance and independent generation is missing. |
| Independent generated plans, visual evidence and retrieval comparison | Blocked until local gate and live authorization. No hand-authored fixture substitutes for it. |
| Held-out knowledge effectiveness across 13 brief families | Partial — deterministic recognition cases cover the requested families. Paired independently generated outputs, functional/spatial and visual assessments, actual provider tokens and retrieval-on/off comparisons remain blocked by the established live gate. |

## Chat-first directive by section

| Sections | Status and remaining work |
| --- | --- |
| 1–3 Mission, audit, capabilities | Partial — chat shell and some calculators/model tools exist; Vision, Workspace, Create and Library are not all callable from conversation. |
| 4–6 Shell, welcome, visual identity | Partial — local shell and welcome exist; complete interaction and visual acceptance. |
| 7–8 Themes and typography | Partial — tokens/theme code exists; verify contrast, system setting, mobile readability and font fallback. |
| 9 Personality and factual honesty | Unverified — prompts exist; test formal, casual, short and failure cases with a live model after gate. |
| 10 Conversation infrastructure | Partial — persistence/reload/drafts tested locally; streaming, Markdown/math/tables, editing, regeneration and branching need completion or verification. |
| 11–12 Composer, attachments and tools | Partial — small images supported; PDF, larger uploads, progress, mobile keyboard and complete tool dispatch remain open. |
| 13 Navigation | Partial — sidebar/recent chats exist; search and accessible mobile behavior need end-to-end acceptance. |
| 14 Orchestration | Partial — budgeted tool loop and deterministic calculations exist; model schema/provider compatibility, cancellation and all capabilities need end-to-end tests. |
| 15–17 Generative UI, calculators, palettes | Partial — registry and interactive cards exist; coverage, correct outputs and persisted interaction need acceptance. |
| 18–20 Artifacts, 3D cards and mobile viewer | Partial — fixture viewer exercised on desktop/mobile; actual generated artifacts, selection, touch and persistence need integrated validation. |
| 21–23 Model integrity, multiview, geometry protection | Partial — canonical geometry and protection exist; cross-view consistency and live edit verification remain open. |
| 24 Presentation artifacts | Partial — sheet recipes and 150 ppi PNG/direct PDF downloads exist. A synthetic Vision journey generated exterior, front-elevation and roof-hidden overhead views from one model and exported both PNG and PDF; the overhead is not a measured floor plan. Display-colour swatches come from the model. Sheet text, format and uploaded image survive local session reload. Automated jury content, complete chat workflow, a separately versioned model-linked sheet artifact, visual quality and mobile/large-sheet limits remain unverified or incomplete. |
| 25 Context and project memory | Partial — projects and facts exist; chat integration and cross-session memory need completion. |
| 26–27 Mascot and operation states | Partial — UI exists; accessible loading, failure, cancellation and motion behavior need full verification. |
| 28–31 Mobile performance, accessibility, security and settings | Partial — selected tests exist; full mobile/GPU, contrast, keyboard, privacy and security checks remain. |
| 32–35 Phases, acceptance A–L, definition of done and final report | Partial — checklist and tests exist; acceptance cannot be declared until actual end-to-end workflows and evidence pass. |

## Consolidated master directive (sections 1–57)

The final master directive supersedes earlier progress descriptions. The classifications below are conservative and refer to the evidence in this document, not product acceptance.

| Master sections | Classification | Implementation and verification evidence / remaining work |
| --- | --- | --- |
| 1–4 Mission, lock, inventory, architecture | Partially implemented | This checklist and `STUDIO-MASTER-AUDIT.md`; preserve the existing stack and user data. A complete end-to-end product audit remains open. |
| 5 Gemini routing and accounting | Partially implemented | `src/lib/chat/orchestrator.ts`, `src/lib/gemini`, provider budget tests and migrations record reported thinking tokens separately, including malformed structured responses. The migration is local and has not been applied to hosted infrastructure. Account-specific model availability, configurable price and spending limits, unknown usage on failed requests, per-turn failure accounting and hosted verification remain open. Google documents that output pricing includes thinking tokens on its [Gemini API pricing page](https://ai.google.dev/gemini-api/docs/pricing). No paid use is authorized without an explicit limit. |
| 6–8 Knowledge and retrieval | Partially implemented | `KNOWLEDGE-SOURCES.md`, `KNOWLEDGE-COVERAGE.md`, `src/lib/architecture/knowledge.ts`, `src/lib/vision/tools.ts` and architecture tests. Source-specific permissions, record verification and controlled live comparisons remain open. |
| 9–13 Monument builders and component reuse | Partially implemented | `monument-scene.ts`, pinned vendor builders, source audits and `tests/e2e/monument-chat.spec.ts`; full canonical editability, source component breadth, fidelity and all-monument browser exports remain open. |
| 14–18 DSL, spatial programming, inspection and editing | Partially implemented | `src/lib/vision/construction.ts`, `spatial-program.ts`, `src/lib/model/operations.ts` and architecture tests. Connected circulation, complete source-program replay and independent complex-generation evidence remain open. |
| 19–21 Rendering and model-derived drawings | Partially implemented | `src/features/vision/geometry3d`, `src/lib/geometry` and browser construction fixtures. Professional visual acceptance, consistent model-derived drawing sets and real-device checks remain open. |
| 22–28 Chat, identity, tools, artifacts, mobile and memory | Partially implemented | `src/components/chat`, `src/lib/chat`, chat routes and browser tests. Streaming, complete tool integration, full project memory and hosted isolation are not established. |
| 29–32 Jury templates, art direction and exports | Partially implemented | `src/features/vision/sheets` and `tests/e2e/presentation-sheets.spec.ts`; the layout fixture also exercises a model-derived exterior view and PNG/PDF export. Five sheet recipes are present; automatic complete presentations, the approximately 38-template target, saved editable model-linked sheets and full resolution options remain open. |
| 33–49 Workflows A–O and combined workflows | Partially implemented | The complete synthetic browser run against the `5870e2a` app build passed 58 and skipped 38, including the previously failing layout and viewer cases. Earlier intermittent UI timeouts and long-task causes remain unresolved. The run included five source-monument journeys and a fixture layout-to-sheet workflow; the required combined and independently generated journeys remain incomplete. |
| 50–51 Independent AI and visual acceptance | Blocked | Requires a passing local gate, separate live evaluation authorization and an explicitly authorized spending limit; authored fixtures are not independent AI evidence. |
| 52–57 Final regression, reporting and definition of done | Partially implemented | Production build and focused tests have run; rerun full checks at the final implementation commit, preserve failures and skips, and prepare the readiness report only after remaining work is assessed. |

## Responsiveness investigation, 2026-12-06

The saved `3818c89` build was profiled using the original authored chat fixture, Playwright desktop and emulated mobile projects, one worker, and both CPU and phase probes. First realistic-frame submissions were 368 calls on both profiles, down from 540 (172 fewer, 31.9%), with 7,650 triangles in both builds. Compared with the previously recorded run, synchronous render calls were 883 → 497 ms desktop and 806 → 491 ms mobile. Their enclosing long tasks were 5,095 → 3,226 ms and 5,281 → 3,215 ms. The workload counts are directly comparable. The timeline values come from separate single runs and do not establish a stable latency gain. CPU profiles still sample texture uploads. Per-pass draw counts, GPU timings, hardware comparison and complex or monument scene coverage remain open.

The folded-roof tool executes the pinned rakuraku generator using the shared source solid adapter. Focused tests place a cladding panel and a two-middle-rail mezzanine guard in the authored multiplex cinema alongside its seating, stairs and openings, then verify canonical round trip and independent selection. Source-parameter edits in the product editor and wider component coverage remain open.

The authored multiplex cinema also passed the written-brief fixture journey through canonical model construction and automatic competition-sheet PNG/PDF downloads. The four-column landscape grid fits the hero and supporting views on one page without reducing their configured heights. Visual inspection showed identifiable auditorium seating, a façade elevation and façade materials, but a schematic exterior and no interior or circulation diagram. The downloaded PDF measured one A3 landscape page. This fixture does not establish jury readiness or independent AI quality. Dense A0 raster memory and vector-preserving direct PDF export remain open; resolution settings from `3818c89` are preserved.

Straight-wall frame and infill meshes are now batched within each wall by material and shadow behaviour. Structural wall panels and canonical model identities remain separate. A detailed façade fixture has 28 shadow-eligible meshes after excluding fine trim, compared with 39 when it casts shadows. The original 540-call fixture has no such trim. Browser timings across identical small, medium and monument scenes remain open.

The pinned rakuraku window generator now shares the handrail's bounded solid adapter. Focused tests cover architectural tool placement, parameter changes, canonical JSON round trips and GLB glazing nodes. Window placement assumes a prepared opening. Competition sheets now include the spatial intent section for room captions.

The next integration checkpoint adds a pinned rakuraku-IFC handrail source adapter, pre-plan staging for unfamiliar DSL assemblies, model-derived sheet captions and selective façade trim shadow suppression. The handrail's source parts can be placed and selected in canonical geometry; its dimensions currently change by regenerating the assembly, and the complete building and jury journeys remain open. Shadow suppression has focused geometry tests but no same-scene browser before/after measurement, so the responsiveness blocker remains open.

The opt-in `E2E_PERFORMANCE_PROBE=1` synthetic browser probe records browser long-task durations, animation-frame callbacks and WebGL `getContext` requests on the final page of each journey. It does not measure live GPU contexts, triangles, memory, render duration, phase attribution or cleanup. With one Playwright worker and a single-CPU synthetic production build, the desktop and mobile layout and chat-viewer journeys all passed. The layout journeys recorded maximum long tasks of 4,854 ms desktop and 4,806 ms mobile; their final pages recorded 7 and 5 WebGL context requests and 108 and 121 animation-frame callbacks respectively. The chat journeys recorded maximum long tasks of 2,901 ms desktop and 3,228 ms mobile, with 2 context requests and 4 callbacks each. These are synthetic fixture results on this host, not device benchmarks. Earlier intermittent timeout failures remain unresolved; a passing rerun does not explain or clear them. Instrument scene creation, actual draw workload and disposal by phase before attributing a cause or claiming a fix.

Two sandboxed synthetic builds failed with `EPERM` creating directories under `.next-synthetic/server/app`; the same isolated build completed outside the filesystem sandbox. No live provider was used.

The chat viewer now disposes scene geometries and its WebGL context on close. A separate synthetic open–close–reopen journey passed on desktop and mobile after that change; its probe still recorded maximum long tasks of 2,991 ms and 3,370 ms respectively. The change addresses a concrete cleanup omission, not a demonstrated cause of the earlier timeouts. The full 58-pass/38-skip run predates this viewer change.

The subsequent opt-in Chromium CPU profile and phase instrumentation identify drawing as a major contributor, rather than identifying cleanup as the main cause. In one measured run the first desktop realistic frame submitted 540 calls and 7,650 triangles; the synchronous `renderer.render` call took 883 ms, while the enclosing long task lasted 5,095 ms. On emulated mobile the corresponding values were 540 calls, 7,650 triangles, 806 ms and 5,281 ms. Other rendering frames also coincided with multi-second long tasks. CPU profiles sampled WebGL texture uploads, but much time was attributed to browser/native work. These are instrumented Chromium fixture runs, not measurements on actual mobile hardware. The chat viewer now applies the existing device quality settings to pixel ratio, shadows, textures, relief and detail; desktop and mobile open–close–reopen tests passed, but these measurements do not establish that the stalls were fixed. CPU profiles are written to the Playwright output directory only when `E2E_CPU_PROFILE=1`.

## Immediate ordered work

1. **Implemented and tested:** floor-plate union for overlapping plates, holes, levels and units in inspection and chat. Area is a gross floor-plate estimate, not proof of functional space.
2. Complete budgeted chat persistence, provider integration and model revision/edit flow with local end-to-end tests.
3. Complete approved reference/catalogue, spatial and construction workflows and validate provenance and permissions.
4. Complete jury templates and genuine export artifacts; improve rendering based on inspected output.
5. Run resource-limited full unit/integration, lint, type, security and production-build checks; investigate stalled or failed suites, then perform comprehensive local browser acceptance.
6. Only after the local gate passes and live testing is authorized, evaluate held-out inputs with retrieval enabled and disabled, documenting failures and complete evidence. No push, merge or deployment without approval.
