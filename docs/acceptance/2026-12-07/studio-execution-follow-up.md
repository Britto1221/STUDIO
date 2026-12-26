# Studio architectural execution follow-up

Both live Luna runs failed developed-architecture acceptance. The first found a viable concept at massing scale. The continuation developed portions of its envelope and site but left all 15 programmed spaces unresolved. The historical models and billing journals are preserved under `test-results/studio-luna-single` and `test-results/studio-luna-continuation`. Their reports, renders, and drawings are in the respective `evidence` directories.

## What the two runs establish

| Observation | First Chennai run | Continuation |
| --- | --- | --- |
| Paid generations | 24 | 32 |
| Tool outcomes | 19 accepted, five rejected, three recorded loop errors | 47 accepted, 27 rejected (27 ÷ 74 = 36.49%) |
| Visual feedback | No visual checkpoint in the saved transcript. The generation payloads were unavailable. | Zero `input_image` items across 32 recorded generation payloads. |
| Architecture | Two editable alternatives and the saved Monsoon Courtyard. The dominant gable and repeated narrow openings remained schematic. | Kept the footprint and court, flattened the native roof, deepened fins, and added a canopy, stair and two trees. The civic entrance, façade hierarchy and coordination remained underdeveloped. |
| Planning | Saved the 15-space programme without mapped rooms or vertical circulation. | Zero of 15 requirements fulfilled. The stair reached its nominated void, but an overlapping slab covered the upper arrival. One planting placement used an occupied plate. |
| Termination | The adapter reached its 24-generation limit. | The copied database started with 25 original Chat records and reached the 60-request product allowance. The evaluation journal still had capacity. |

The continuation tool rejections break down into 17 exact canonical operations, nine generic corrections and one component lookup. The exact operation failures included simultaneous discovery narrowing the exposed schema to the last requested edit, mismatched enum and numeric fields, missing nested shape parameters, infeasible roof inputs, and invalid stair or site relationships. Generic corrections reused the component-concept path for items outside that library and submitted rooms without usable boundaries or access. Two architectural correction prompts went to the calculator before tool dispatch. Luna chose several invalid arguments and repeated unsuccessful paths. Studio amplified those failures through schema routing, dispatch, missing transactional operations, and lack of images. The accepted stair identifies a geometry validation defect independent of either Luna's design judgment or its choice of tool.

## Local corrections and boundaries

- Normal Chat and Vision reserve requests against verified owned resources and retain deduplication, in-flight protection and accounting. The new migration removes daily and session quota arguments. Provider rate limits, per-turn/per-analysis work limits, retry limits and independent evaluation limits remain.
- Exact edits remain available across parallel discovery. Staged schema export preserves nested alternatives, literals and bounds. Planning and façade stages advertise targeted operations without sending the whole registry.
- Room composition builds missing boundaries, adds or reuses an entrance and records the programme link in one validated edit. The architect supplies the room outline and access intent. Stair construction can coordinate a nominated slab cut, clearance against overlapping slabs and solid upper landing support. Neither operation certifies accessibility or egress.
- Façade zones and repeated screens derive their geometry from existing wall and window positions. Roof finish and slope use canonical properties. Planting can distribute a bounded row within an approved site area and checks plan clearances against occupied slabs. Detailed support design, folded roofs, continuous double skins and diagrid assemblies still require existing compositional operations, components or a DSL recipe. Screen bays are editable geometry sized at placement, with no automatic refit when the original window changes.
- Architectural search now includes source-linked strategies for tectonics, stereotomic construction, critical regionalism, compression and release, and biomimicry. These complement the existing catalogue. Their retrieval is testable offline. The design decisions they elicit require independent model evaluation.
- The Chat route can add two canonical views per checkpoint, with up to two checkpoints per turn. An explicit exterior review starts with the saved model. Meaningful geometry changes can trigger a new view. Rendering failures leave the draft intact. The fixed preview cameras and software scene renderer serve critique at low resolution. This work does not establish higher-fidelity materials, global illumination, or final-render improvements.
- Vector perspectives reuse canonical geometry and avoid drawing already classified silhouettes again as detail strokes. A full revision of vegetation symbols, section hatching, annotations, and drawing composition falls outside the verified change.

The earlier live failures remain in the evidence. The controlled replay exercises the saved building and the actual local route, DB and wire conversion with a mock provider. It cannot establish that an independent model reads the images well, generates better architecture, or fulfills all 15 spaces.

## Proposed single comparison

Use two isolated copies of the **original selected Monsoon Courtyard** model and saved 15-space programme. Use the same short planning, envelope, site and review messages, knowledge and tool exposure, image limits, reasoning effort and evaluation rubric. Score anonymised outputs against the original exterior and plans. Evaluate architectural design and visual presentation independently of room fulfillment, circulation and geometry validity. Record knowledge application, accepted and rejected operations, discovery overhead, critique-to-correction outcomes, elapsed time, token categories and ledger spend. Retain both editable drafts and deterministic exterior views and vector packages, including when a run stops early.

1. “Inspect this saved two-storey Chennai library against its programme. Resolve essential planning and vertical circulation while developing its massing where needed.”
2. “Develop the civic entrance, façades, shade and roof as a coherent climate-responsive composition. Use precedents and reusable elements relevant to your design.”
3. “Develop the site approach and outdoor reading space. Keep the principal entrance clear and connect it to the building.”
4. “Inspect the exterior and circulation. Compare available views and apply the most important validated corrections you can make to the saved design.”

Propose GPT-6 Luna and GPT-6.2 Sol via OpenAI Responses. Their public model cards list image input and tools. Sol's listed Standard rate is $2 per million uncached input tokens and $10 per million output tokens, with up to $5 per million for 12-hour cache writes. Luna's listed Standard rate is $0.10 per million uncached input tokens and $0.50 per million output tokens. Availability for the specific API account is unverified. [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) · [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol)

| Limit | Luna | Sol |
| --- | ---: | ---: |
| Proposed hard cap | $0.04 | $1.08 |
| Maximum generation attempts and token preflights | 8 each | 8 each |
| Maximum input and output tokens per generation | 16,000 and 4,096 | 16,000 and 4,096 |
| Maximum generation reservation across all attempts | $0.0356864 | $1.064448 |

The combined approval request is **US$1.12**. The reservations use conservative input rates of $0.138 and $5.50 per million tokens, and output rates of $0.55 and $11 per million, including the regional premium. The comparison profiles reuse the bounded local adapter with separate journals, a 20-minute deadline per arm, three attempts per phase, and a three-consecutive-failure stop. Use a fixed prompt sequence and deterministic exports (`tests/eval/support/comparison-harness.ts` prints effective limits via `comparisonPreflightSummary` and enforces `STUDIO_COMPARISON_LIVE=1` before any paid transport is permitted). Confirm account model access, rates, token-count billing and the copied baseline before enabling any live transport. The comparison has no enabled live dispatch path.

## Architectural & Multimodal Remediation Ready Before Re-running

- **Daily usage cap removed (`AI_DAILY_REQUEST_LIMIT` & DB RPC daily caps)** while dedicated evaluation budgets remain explicitly bounded via `openLunaSingleAdapter` / `openStudioComparisonArm` and printed upfront by `effectiveEvaluationLimits`.
- **High-level architectural engine operations (`operations.ts` + `src/lib/architecture/assemblies.ts`)**: `develop_entrance`, `develop_facade_zone` (with `side`/`levelId` selection), `compose_architectural_assembly` (`continuous-jaali`, `double-skin-envelope`, `courtyard-arcade`, `diagrid-exoskeleton`, `folded-plate-roof`, `sculptural-canopy`, `recessed-colonnade`, `civic-forecourt`), `compose_double_height_space`, `add_connecting_bridge`, `add_mass` (`bounds` + `courtyardInset`), `compose_room` (`boundaryKind` + `accessKind`), and transactional multi-slab `add_stair` void cuts + headroom reporting.
- **Multimodal visual loop repaired (`provider.ts`, `chat/route.ts`, `luna-wire.ts`)**: `generateWithTools` retains visual checkpoint images across turns without duplication/drops, `chat/route.ts` verifies `supportsMultimodalInput` and captures `480x320` three-view checkpoints on initial critique/improvement and model changes, and `luna-wire.ts` pairs captions with `input_image` (`detail: "auto"`).
