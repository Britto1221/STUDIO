# Studio AI Architectural Coordinator & Tool Orchestration

Status: Implemented (Phase 1 & 2, offline/mocked verification)  
Sources:
- [coordinator.ts](file:///c:/prompt-enhancer/src/lib/agent/coordinator.ts)
- [tool-orchestrator.ts](file:///c:/prompt-enhancer/src/lib/agent/tool-orchestrator.ts)
- [budget.ts](file:///c:/prompt-enhancer/src/lib/agent/budget.ts)

## Architecture

```mermaid
flowchart TD
  U["Stage A: Understand"] -->|"Blocking missing info?"| P["Paused: ask user"]
  U --> D["Stage B: Design (SpatialProgram + ConstructionPlan)"]
  D --> C["Stage C: Construct (execute_construction_program)"]
  C -->|"Persist revision BEFORE next AI call"| I["Stage D: Inspect + capture_model_viewpoints"]
  I -->|"cycles >= maxCritiqueCycles (2)"| P2["Paused: review & approve"]
  I --> E["Stage E: Critique (Zod-validated findings)"]
  E -->|"No proposal"| DONE["Complete"]
  E --> F["Stage F: Improve (targeted correction + re-inspect)"]
  F -->|"Persist accepted revision"| I
  F -->|"Defect persisted / repeated failures / budget cap"| P2
```

## Stage-Dependent Tool Allow-List

Every tool call goes through `dispatchCoordinatorTool()`, which wraps Studio's existing `chatToolDeclarations()` and `executeArchitecturalToolAsync()` (`src/lib/vision/tools.ts`).

| Stage | Permitted Existing Studio Tools |
| --- | --- |
| `understand` | `inspect_reference`, `retrieve_architectural_knowledge`, `retrieve_reference_intelligence`, `retrieve_precedents`, `list_available_components`, `discover_architectural_capabilities` |
| `design` | Knowledge/precedent lookup tools + `create_spatial_program`, `inspect_spatial_program`, `create_architectural_program`, `stage_construction_storey`, `stage_construction_assemblies`, `stage_construction_envelope`, `inspect_reusable_assemblies`, `explore_architectural_concepts` |
| `construct` | `create_architectural_program`, `stage_construction_storey`, `execute_construction_program`, `validate_geometry`, `inspect_geometry`, `inspect_spatial_program` |
| `inspect` | `inspect_geometry`, `inspect_spatial_program`, `inspect_spatial_relationships`, `inspect_model_dimensions`, `inspect_component_relationships`, `inspect_selections`, `validate_geometry`, `capture_model_viewpoints`, `compare_model_against_reference` |
| `critique` | Same read-only inspection and view capture tools as `inspect` |
| `improve` | `apply_targeted_correction`, `apply_architectural_operation`, `configure_render_settings`, `validate_geometry`, `inspect_geometry`, `inspect_spatial_relationships`, `inspect_model_dimensions`, `capture_model_viewpoints` |
| `complete` | `inspect_geometry`, `inspect_model_dimensions`, `validate_geometry`, `capture_model_viewpoints` |
| `paused` | None |

## Orchestrator Return Envelope

Every dispatched call returns an `OrchestratedToolResult`:
- `ok`, `status` (`"accepted" | "rejected" | "failed" | "duplicate_ignored"`)
- `operationId` (replay/idempotency key)
- `toolName`, `stage`, `actor` (`"ai" | "deterministic" | "user"`)
- `previousRevision`, `sceneRevision`
- `affectedElementIds` (derived from `changedTargets(before, after)`)
- `measuredResults`, `validationFindings`
- `images` (when `capture_model_viewpoints` ran, linked to exact `sceneRevision` and `samplingNotice`)
- `error`, updated sealed `record`

## Hard Guardrails in `dispatchCoordinatorTool`

1. Server-side ownership check (`userId`, `projectId`, `conversationId` must match `DesignRecord`).
2. Strict allow-list per stage plus forbidden-name regex (`eval`, `exec`, `shell`, `code`, `script`, `sql`, `fetch`, `http`, `fs`, `delete_project`, `bypass`).
3. Recursive stripping of `acknowledge` (and prototype pollution keys `__proto__`, `constructor`, `prototype`) from all untrusted model arguments. Only `actor === "user"` with server-verified `userConfirmedOverride: true` may pass `acknowledge`.
4. Replay protection: duplicate `operationId` values already recorded as `accepted` return `duplicate_ignored`.
5. Read-only / pinned monument protection (`canEdit`, `isSourceMonument`).
6. Atomic rollback: `ctx.model` reverts to its cloned `previousModel` on any failure or rejection.
7. Auto-inspection after geometry mutations anchored to the resulting revision.
8. Failed-mutation counter in `coordinator.ts` is **not** reset by succeeding read-only `inspect` calls, ensuring repeated failing `improve` proposals reliably trigger `repeated_tool_failures`.

## Spending Controls (`src/lib/agent/budget.ts`)

- Hard per-session cap: `DEFAULT_SESSION_BUDGET_USD = 3.00` (3 sessions = `$9.00` inside `$11.00` allowance, leaving `$2.00` margin).
- Preserves existing production model/provider configuration:
  - Chat tool loop: `gemini-4-hydrogen` (`src/lib/gemini/pricing.ts`: `$1.50/1M` input, `$7.50/1M` output including thinking tokens).
  - Vision drawing analysis: OpenAI (`src/lib/vision/analysis-provider.ts`: env-configured `OPENAI_VISION_INPUT_USD_PER_MILLION` and `OPENAI_VISION_OUTPUT_USD_PER_MILLION`).
- Pre-flight reservation includes input tokens, estimated image tokens (`low: 258`, `high: 1290`), output tokens, reasoning tokens (output rate), and planned retries (`1 + maxRetries`).
- Settlement reconciles actual reported tokens without double-counting image tokens. Failed billable calls with missing usage retain the conservative reserved estimate.
- Fails closed on: `live_not_authorized`, `pricing_unknown`, `provider_mismatch`, `invalid_budget`, `budget_exhausted`.

## Visual Evidence & Performance Claim Guard

- `capture_model_viewpoints` captures are recorded in `record.visualEvidence` with exact `sceneRevision`, camera view name, dimensions, `imageSha256`, `focusElementIds`, and `samplingNotice` (60,000-triangle / 250-instance software renderer cap).
- Critique findings or `performanceClaims` mentioning unverified daylight metrics (`daylight factor/autonomy/lux`), airflow/CFD, structural load/capacity, energy kWh/EUI, or code compliance certification are automatically reclassified as `unverified_assumption`.
