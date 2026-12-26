# Studio architectural design agent

## Decision

Extend the existing architectural workflow in stages. Studio already has drawing analysis, a spatial program, a construction compiler, editable geometry, inspection and rendering. The principal gap is a single, durable design process that connects requirements, decisions, operations and evidence across turns. A model can propose a design today, but the current routes do not establish an end-to-end autonomous design partner for every input.

This is a proposal for review. No expanded agent functionality has been implemented or deployed for this proposal. No paid model calls were made. The requested cybersecurity assessment is outside this report's scope and was not performed. Architectural and execution reliability are covered below.

## Existing architecture

| Area | What exists | Boundary |
| --- | --- | --- |
| Drawing interpretation | [Vision provider selection](../src/lib/vision/analysis-provider.ts#L13), [OpenAI analysis](../src/lib/vision/openai-analysis.ts#L22), [Vision orchestration](../src/lib/gemini/vision.ts) | Drawing analysis defaults to OpenAI when configured. The adapter sends images and a JSON schema in the instructions, requests JSON and validates it with Zod. This is one analysis request, not a tool-using design session. Legacy provider paths remain in the application. |
| Drawing to sketch | [buildSketchModel](../src/lib/vision/sketch-model.ts#L36), [layout extraction](../src/lib/vision/layout.ts) | The sketch builder transforms interpreted drawing data. Layout extraction joins wall paths and uses Pascal room extraction, then associates labels with spatial evidence. Ambiguities can remain. |
| Sketch to geometry | [buildingFromSketch](../src/lib/geometry/building.ts#L164), [Vision studio](../src/features/vision/studio.tsx) | Converts calibrated sketch data into model elements. The UI supports review and edits. The conversion is deterministic and does not independently choose a new architectural concept. |
| Design planning | [Spatial program](../src/lib/vision/spatial-program.ts#L42), [construction schema](../src/lib/vision/construction-schema.ts#L176), [compiler](../src/lib/vision/construction.ts#L71) | Spaces carry area, level, zoning, daylight, acoustic and adjacency intent. Construction plans compile into geometry. Program checks and fulfillment checks exist. Daylight labels are design intent, not simulated performance. |
| Architectural tools | [Tool registry and dispatch](../src/lib/vision/tools.ts#L1377) | Stage-dependent declarations expose planning, inspection, construction and edit operations. Dispatch validates structured inputs. The available tools depend on the current context and edit state. |
| Editing and inspection | [Model operations](../src/lib/model/operations.ts#L2194), [inspection](../src/lib/architecture/inspect.ts#L187), [pipeline](../src/lib/vision/pipeline.ts#L34) | Canonical operations support targeted changes. Inspection reports geometric and architectural findings. The construction pipeline can also apply bounded deterministic fixes to inferred findings, so a successful result is not always solely an AI-authored correction. |
| Visual evidence | [Three.js scene](../src/lib/geometry/reference-scene.ts#L61), [interactive viewer](../src/features/vision/geometry3d/geometry-studio.tsx), [Pascal preview](../src/features/vision/pascal/pascal-preview.tsx), [software renderer](../src/lib/geometry/software-render.ts#L526) | Views derive from canonical geometry. The view capture tool can return rendered images. The preview is a view of the model, not an independent architectural designer. Render sampling can omit detail. |
| State and persistence | [Geometry and session schemas](../src/lib/vision/schemas.ts#L448), [Vision actions](../src/features/vision/actions.ts#L164) | The session contains structured analysis and geometry. Reviewed project models can be saved. The editor has operation and undo behavior. A durable, unified record linking each design decision to each model revision is not established by this audit. |
| Model routing | [Chat route](../src/app/api/chat/route.ts), [tool-loop provider](../src/lib/gemini/provider.ts#L139), [environment configuration](../src/lib/env.ts) | Chat's architectural tool loop uses the existing provider integration. OpenAI drawing interpretation does not establish that all chat, editing or verification routes use OpenAI. Exact deployed model and account availability were not checked. |
| Usage | [Vision orchestration](../src/lib/gemini/vision.ts), [OpenAI analysis](../src/lib/vision/openai-analysis.ts#L22), [chat budget](../src/lib/gemini/chat-budget.ts) | Vision tracks reservations and usage. The OpenAI adapter separates reasoning tokens from other output for cost estimation. Limits and pricing configuration vary by route. This audit did not execute paid requests or verify deployed configuration. |

### Capability gaps

| Capability | Current evidence | Work needed |
| --- | --- | --- |
| Interpret a drawing | Images and structured analysis, sketch calibration and review | Associate each interpreted fact with source view and confidence. Preserve competing readings and request clarification for consequential conflicts. |
| Design from language | Spatial program and construction plans exist | Connect brief, site constraints and design alternatives through a persistent decision record. Evaluate performance claims with appropriate evidence. |
| Coordinate multiple floors | Level-aware spatial program and geometry checks exist | Establish explicit stair, landing, opening and floor relationships with measured checks across revisions. |
| Edit an existing model | Canonical operations and scoped correction tools exist | Make inspection, proposed operations, review and revision verification a consistent workflow. Avoid recompiling unrelated geometry. |
| Critique visually | View capture and reference comparison exist | Connect views to source evidence and findings. Retain measured checks alongside subjective judgments. |
| Improve a design | Bounded tool loops and construction fixes exist | Separate AI proposals from deterministic calculations and automatic fixes. Record who or what made each change and why. |
| Physical performance | Daylight and acoustic needs can be recorded | Quantitative daylight, ventilation, energy and structural performance are not demonstrated. Treat predictions as unverified until appropriate analysis is available. |

## Proposed agent architecture

Reuse the current schemas, compiler, model operations, inspection and renderers. Add a coordinator around them with a versioned design record. The record contains the user brief, confirmed drawing facts, open questions, proposed decisions, spatial program, scene revision, operation history and evidence for each finding. A decision records its source, status and affected element IDs. Keep drawing observations separate from design choices.

The coordinator selects a bounded stage and the corresponding existing tools. Each tool result returns a status, affected IDs, measured findings and the resulting revision. A failed operation leaves the previous accepted revision available. Persist successful operations before requesting further interpretation. A malformed model response must not erase a successful edit.

The AI chooses architectural intent and proposes changes. Deterministic code performs coordinate conversion, dimensional calculations, geometry operations and validation. If existing automatic construction fixes are used, label them as deterministic changes in the record. In the proposed design, architectural choices arising from a finding return to the AI for a scoped proposal.

### Example brief

For a contemporary tropical residence on a 300 m² plot, three bedrooms, a courtyard, street privacy, natural ventilation and a rooftop garden, the agent first asks for site dimensions, north and street position, setbacks and relevant constraints if missing. It records the 300 m² plot area separately from the allowable building footprint. It can propose courtyard orientation and privacy strategies with stated assumptions. It cannot establish actual airflow, rooftop load capacity or code compliance from that brief alone.

## Tool registry design

Expose a small set of stage-specific tools using existing implementations. The names below describe proposed interfaces. They are not all existing functions.

| Proposed interface | Reuse | Result |
| --- | --- | --- |
| Read brief and evidence | Vision analysis, sketch and reference records | Facts, source references, assumptions and unresolved questions |
| Plan spaces | SpatialProgram and its validator | Named spaces, areas, levels, relationships and program findings |
| Propose construction | ConstructionPlan and compiler | Preview geometry, provenance and compilation findings |
| Inspect scene | Existing geometry, dimension and relationship inspection tools | Scoped findings with element IDs and measurements |
| Apply operations | Canonical ModelOperation and targeted correction dispatch | Accepted or rejected operations, affected IDs and revision |
| Capture views | capture_model_viewpoints and software renderer | Camera identity, image, sampling status and associated revision |
| Compare reference | Existing reference comparison | Evidence-backed differences and unresolved interpretations |
| Save or restore revision | Existing persistence and undo mechanisms | Durable revision and restoration result |

Each proposed tool contract carries a schema version, units, relevant IDs and scene revision. Edits include a short architectural rationale and expected outcome. Return structured failure details and retain the last accepted revision. Limit context to relevant elements and findings, with an explicit way to request more context. Route proposed operations through existing validation and application code.

The existing registry already includes create_spatial_program, create_architectural_program, execute_construction_program, inspect_geometry, inspect_spatial_relationships, inspect_model_dimensions, capture_model_viewpoints, validate_geometry and apply_targeted_correction. The proposed interfaces can compose these operations. A new create_wall-style wrapper is only warranted if the canonical operation schema cannot express the requested edit. Do not create a second geometry representation.

For example, a proposed inspection result would identify the scene revision, finding category, affected element IDs, measured values and source evidence. A repair proposal would identify the finding, operations and expected measurements. The execution result would identify accepted operations, the new revision and remaining findings. A rejected proposal would preserve the previous revision. These are proposed fields for review, not an existing API contract.

## Reasoning and execution workflow

1. **Understand.** Extract facts and constraints from the brief and drawings. Record uncertainty and ask questions that materially change the design.
2. **Concept.** Propose a massing and spatial program with circulation, privacy, orientation and material intent. Explain tradeoffs. Obtain user review for significant design decisions.
3. **Plan.** Translate intent into construction operations with explicit levels, relationships, units and expected results.
4. **Construct.** Compile or apply scoped operations. Save each accepted revision and record whether the operation came from the AI or deterministic code.
5. **Inspect.** Retrieve measured findings and requested views from the same revision. Compare against the brief and source evidence.
6. **Critique.** The AI identifies supported discrepancies, distinguishes design judgments from measured defects and proposes the smallest relevant change.
7. **Improve and reinspect.** Apply a validated proposal, compare affected and unaffected elements, then inspect again.
8. **Finish.** Stop when required checks pass and remaining uncertainties are disclosed, or when the iteration, time or spending limit is reached. Present the revision and unresolved findings for approval.

Proposed initial limit is two critique-and-repair cycles per design request. Stop earlier if the same finding persists without measurable improvement, a required fact is missing, an operation fails repeatedly, or the budget cannot cover the next call. A user can explicitly initiate another bounded cycle. This is a proposed operating policy for review.

## Visual inspection

Use the existing canonical geometry and camera views. For each review, capture the relevant exterior, plan, section or interior views along with the scene revision and camera settings. Compare source drawings with matching orientations where available. Request additional views when occlusion prevents assessment. Mark sampled renders and avoid drawing conclusions from missing detail.

Combine visual observations with measured dimensions, wall hosts, connectivity and reference findings. Visual critique can detect composition and legibility issues, but it cannot establish precise clearance, structural adequacy or actual ventilation. Preserve both the images and concise findings used for a proposed correction.

## Model and provider assessment

The current OpenAI drawing adapter can submit image and text input and validate returned JSON. The existing chat tool loop follows a different integration path. Unifying the workflow requires an adapter contract for tool results, images, stage state and usage. Preserve current provider and model decisions until explicitly approved.

| Approach | Benefit | Tradeoff |
| --- | --- | --- |
| Existing configured drawing model | Reuses the image interpretation path | Does not by itself provide a multi-turn design tool loop |
| Existing chat tool loop | Already dispatches architectural tools and returns view images | Uses the existing chat provider path and stage-specific declarations |
| One configured model across proposed stages | Fewer integration paths and consistent context handling | Quality and latency may vary by task and reasoning setting |
| Different models by stage | Could allow independent quality and cost tuning | Adds routing and evaluation work. Requires explicit approval before adoption |

No comparative latency or model-quality measurements were taken. Instrument stage duration, input and output usage, tool errors and accepted results before deciding whether a separate model is justified.

The [GPT-6.2 Sol model documentation](https://developers.openai.com/api/docs/models/gpt-6.2-sol) describes image input, function calling and structured outputs. It does not establish account access or performance on Studio's tasks. Measure interpretation, tool selection, correction success and latency on the same fixtures before selecting any different model. No additional provider is proposed for the first phase.

### Illustrative cost estimate

The [standard pricing page](https://developers.openai.com/api/docs/pricing?latest-pricing=standard&latest-pricing-expanded=true) and model page list $2 per million input tokens and $10 per million output tokens for the model's standard short-context tier. Reasoning tokens count as output according to the [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning). The following is a planning estimate, not measured usage or a quote. Input assumptions include images. Actual image tokens depend on size and detail, as described in the [image cost calculator](https://developers.openai.com/api/docs/guides/image-cost-calculator).

| Stage | Input tokens | Output tokens including reasoning | Estimated USD |
| --- | ---: | ---: | ---: |
| Interpretation | 12,000 | 2,000 | 0.044 |
| Planning | 8,000 | 2,000 | 0.036 |
| Construction | 12,000 | 4,000 | 0.064 |
| Inspection | 8,000 | 1,500 | 0.031 |
| Refinement | 8,000 | 2,000 | 0.036 |
| Final verification | 5,000 | 1,000 | 0.020 |
| Total | 53,000 | 12,500 | 0.231 |

The total is 53,000 × $2 / 1,000,000 + 12,500 × $10 / 1,000,000 = $0.231. One additional inspection and repair at 16,000 input and 3,500 output tokens adds $0.067, bringing the estimate to $0.298. No cache discounts or other pricing tiers are assumed. Check current pricing and actual configured rates before a live run. Reserve against the next request's maximum allowance, include prior usage and stop if the remaining budget cannot cover it. Live authorization is separate from this estimate.

## Architectural reliability

The current schema and inspection checks are useful evidence of geometry validity. They do not certify a building or replace professional engineering review. Maintain explicit provenance for confirmed facts, inferred geometry and proposed changes. Significant changes should be reviewed before acceptance. Retain undo and restoration to an accepted revision.

The main failure modes are ambiguous source drawings, inconsistent spatial and geometric plans, unsupported geometry, visually plausible but unmeasured claims, loss of context between stages and spending on repeated calls. Record each stage outcome separately. Fail closed on missing required dimensions or rejected geometry, preserve accepted work, and surface remaining findings. A failed final interpretation must not invalidate a saved geometry operation.

## Evaluation plan

Use separate fixtures and independent evaluators. Keep expected answers out of the agent's context. Record model version, input evidence, operations, scene revisions, findings, cost and elapsed time. Mocked tests establish contracts only. Live quality claims require authorized executions and independent review.

| Scenario | Evidence and measurement |
| --- | --- |
| Natural-language design | Requirement coverage, stated assumptions, usable spatial relationships and reviewed concept |
| Uploaded plans | Dimension error, source alignment, room identity evidence and unresolved conflicts |
| Complex layouts | Room separation, adjacency and access graph agreement |
| Multiple floors | Level alignment, stair connection, landing and opening checks |
| Design modification | Requested change achieved, unrelated element preservation and undo |
| Existing scene editing | Correct target IDs, scoped operations, persistence across reload |
| Geometry correction | Original finding resolved, new findings introduced and repair count |
| Visual refinement | View evidence, reviewer assessment of design quality and measured improvement |

Track tool acceptance rate, requirement adherence, geometry findings, cost per accepted result and wall-clock latency for every scenario. Record failures and abstentions. Establish numerical tolerances with the fixture authors before scoring. Compare the proposed workflow with the existing workflow on identical inputs, then review quality with an architectural reviewer.

## Phased roadmap

| Phase | Deliverable | Gate |
| --- | --- | --- |
| 1 | Design record and tool-result contracts, reusing current schemas | Offline tests show provenance, revision preservation and scoped operation results |
| 2 | Bounded coordinator for brief, program, construction and inspection | Fixture tests demonstrate stage transitions, stopping and recovery without paid calls |
| 3 | View-linked critique and scoped refinement | Findings reference the same revision; unchanged elements survive corrections |
| 4 | Authorized comparative evaluation | Report actual success rates, quality review, cost and latency against the existing workflow |
| 5 | Review findings and approve any wider rollout | User reviews evidence and scope before further implementation or deployment |

## Evidence limits

This is a source-based architecture assessment. It does not establish live model quality, deployed provider configuration, structural adequacy or code compliance. No new live generation or deployment was performed. The existing source tree contains substantial unrelated changes, which were left intact.
