# STUDIO — CONTINUOUS END-TO-END IMPLEMENTATION DIRECTIVE

Proceed with the remaining implementation without requesting approval after every individual development milestone.

Continue on "poc/architectural-engine" from commit "a626309".

All previously approved architectural reconstruction, intent-driven orchestration, conversational interface and development-order requirements remain applicable.

## 1. Additional open-source investigation

Before unnecessarily implementing complex architectural intelligence components from scratch, inspect:

- https://github.com/NovaShang/BimDown
- https://github.com/junglebabydev/floorplay
- https://github.com/TangSY/aedifex

Investigate:

- Floorimate's image-to-geometry extraction pipeline, recognition prompts and model benchmarks.
- BimDown's architectural modelling contracts, agent skills, geometry validation and architectural reconstruction capabilities.
- Aedifex's Pascal-based AI modelling tools, contextual clarification, iterative corrections and scene management.

Inspect actual source code rather than relying on README descriptions.

Reuse compatible, appropriately licensed implementations wherever they demonstrably improve Studio.

Do not replace the entire application or integrate redundant geometry engines.

Do not spend the entire development cycle researching repositories. Make practical integration decisions and proceed with implementation.

## 2. Connect the existing planning layer

Integrate "workflow.ts" and "clarify.ts" into the actual Gemini analysis route and Vision application.

Combine deterministic intent rules with Gemini's understanding of the user's instruction and uploaded references.

Ensure explicit user instructions take precedence over generic deliverable classifications.

Implement contradiction detection for incompatible architectural references.

The planner must determine:

- Requested deliverable.
- Reconstruction scope.
- Available evidence.
- Missing architectural information.
- Required clarification questions.
- Suitable modelling and rendering method.

Do not leave these capabilities as disconnected pure functions.

## 3. Complete the conversational Vision interface

Implement a simple conversational workflow containing:

- Reference image attachments.
- Natural-language instructions.
- AI analysis.
- Dynamic clarification questions.
- Supplementary reference uploads.
- Inline measurement inputs.
- Interactive choices.
- Geometry previews.
- Interactive 3D visualisations.

Hide advanced technical controls by default.

Questions must be specific to the user's building and requested output.

When the user requests only base geometry, produce it without requesting unnecessary elevations.

When the user requests complete reconstruction, request missing architectural references or ask questions about the missing sides.

If the user has no additional drawings, allow explicitly approved architectural design proposals.

## 4. Resolve architectural recognition limitations

Continue implementing and benchmarking:

- Joint multi-reference analysis.
- Specialised multipass recognition.
- Architectural element inventory.
- Spatial localisation.
- Local outline tracing.
- Adaptive regional analysis.
- Missing-element detection.
- Geometry verification.

Investigate whether Floorimate's implementation improves recognition compared with the existing Gemini pipeline.

Do not rely on one overloaded Gemini request to produce exhaustive architectural understanding and precise geometry.

Do not hardcode the primary school design.

Support diverse architectural forms, building types and drawing qualities.

## 5. Implement canonical architectural model persistence

Establish one authoritative architectural model containing:

- Stable element identifiers.
- Building footprints.
- Rooms.
- Straight and curved walls.
- Openings.
- Floors and levels.
- Slabs.
- Roofs.
- Staircases.
- Façades.
- Architectural details.
- Materials.
- Source-reference associations.
- Confirmed and proposed specifications.
- Geometry uncertainty.

Persist the model securely through the existing Supabase architecture.

Implement:

- Model revisions.
- Progressive modelling across sessions.
- Targeted geometry updates.
- Undo and redo.
- Recovery after refreshing.
- Preservation of confirmed architectural information.

Users must be able to create a base model today and develop it into a complete building later without losing earlier work.

## 6. Complete Pascal and Three.js integration

Move the existing Pascal proof of concept into the actual Vision experience.

Construct architectural models from validated canonical geometry.

Do not substitute rectangular rooms or generic massing blocks for complex supported architectural geometry.

Support:

- Multiple interconnected spaces.
- Irregular building footprints.
- Curved and circular architecture.
- Multiple storeys.
- Doors and windows.
- Roofs.
- Staircases.
- Glazing.
- Pergolas and architectural extensions.
- Material assignments.

Retain a functional WebGL fallback when WebGPU is unavailable.

Both renderers must consume the same architectural model.

Do not silently omit unsupported elements.

## 7. Complete architectural visualisation

Derive the following views from one canonical model:

- Top.
- Bottom.
- Front.
- Rear.
- Left.
- Right.
- Isometric.
- Axonometric.
- Aerial.
- Eye-level.
- Interior perspective.
- Architectural sections.

Implement suitable camera framing, lighting, materials, shadows, glazing and rendering-quality controls.

The result should resemble a useful architectural model rather than disconnected white boxes.

Maintain acceptable mobile performance.

Distinguish conceptual previews from verified geometric reconstruction and external photorealistic renders.

## 8. Implement architectural verification and corrections

Compare reconstructed geometry against the supplied architectural references.

Use deterministic checks, visual overlays and Gemini-assisted verification where appropriate.

Detect missing architectural elements, incorrect proportions and geometry conflicts.

Allow natural-language corrections and targeted visual editing.

Preserve unrelated architectural elements during modifications.

Implement model updates consistently across every camera view.

## 9. Complete all implementation before Chrome testing

Follow the previously established execution order strictly.

During implementation:

- Inspect source code.
- Implement necessary components.
- Connect all required functionality.
- Run targeted local unit and integration tests.
- Resolve implementation errors.
- Create coherent local commits.

Do not repeatedly open Chrome to demonstrate individual components.

Do not stop after completing another isolated module and ask which feature to implement next.

After completing the implementation:

1. Run the full unit test suite.
2. Run integration tests.
3. Run geometry validation tests.
4. Run controlled live Gemini evaluations.
5. Run TypeScript validation.
6. Run ESLint.
7. Run security checks.
8. Run the production build.
9. Resolve all relevant failures.
10. Start the actual application locally.
11. Perform comprehensive Chrome end-to-end testing.

If Chrome is unavailable, complete everything that can be implemented and verified without it.

Do not fabricate browser-test results.

## 10. Mandatory real-world acceptance tests

Use all four supplied primary school notebook photographs as supplementary references of the same building.

Also test previously unseen examples across different architectural typologies and geometric complexities.

Verify these distinct workflows:

A. Floor plan uploaded; base model requested.
B. Floor plan uploaded; complete building requested.
C. Multiple architectural references uploaded.
D. Missing elevations supplemented through dynamic questions.
E. Text-only architectural design.
F. Existing model progressively developed across sessions.
G. Conflicting architectural references.
H. Targeted geometry modification.
I. Material-only modification.
J. Complete architectural reconstruction and six-direction visualisation.

Evaluate recognition accuracy, geometry fidelity, clarification relevance, rendering quality, correction effort and API consumption.

Do not use synthetic fixtures as proof of real-world automatic reconstruction.

## 11. Continuous execution rules

You are authorised to make appropriate engineering decisions within the approved scope and create local commits on the existing branch.

Do not request confirmation for ordinary implementation choices.

Only stop for essential blockers involving:

- Missing credentials or permissions.
- Potentially destructive operations.
- Paid infrastructure or significant additional costs.
- Licensing restrictions.
- Architectural information requiring genuine user confirmation.

If one component is blocked, continue implementing independently testable components.

Maintain an accurate progress document so development can resume after usage limits reset.

Do not merge, push or deploy without approval.

## Final completion condition

Do not consider this directive complete merely because the planning layer, Pascal viewer or automated tests work independently.

The actual Vision interface must demonstrate the complete integrated journey:

Upload → Understand intent → Analyse architectural references → Request missing information when necessary → Ask contextual questions → Reconstruct geometry → Generate interactive 3D model → Inspect all relevant views → Correct → Save → Export.

The system must adapt to diverse architectural designs and user intentions.

Build the complete experience, verify it locally and only then perform comprehensive Chrome testing.

Report actual limitations honestly. Do not claim that perfect architectural reconstruction from arbitrary incomplete drawings is achievable or verified.
