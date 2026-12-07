# Building composition audit and offline acceptance

## Where composition was lost

1. **Brief and knowledge.** Chat retrieves typology, style and precedent guidance. Those records describe possible design moves. They do not by themselves prescribe the positions or sizes of occupied volumes.
2. **Spatial program.** The program identifies rooms, zones, circulation and functional requirements. The planner still needs to assign them to a coherent arrangement of solids and voids. A completed room schedule can fit inside a generic enclosure.
3. **Orchestration.** The staged text-only tool declaration omitted `strategy`, `design` and `masses`, even though the construction compiler already accepted them. Chat now exposes these inputs alongside the room and storey geometry. The saved source retains the plan used to compile each model.
4. **Geometry.** The existing planar boolean system resolves overlapping and subtractive contours by storey. It supports attached additions, detached ground pavilions, stepped setbacks, courtyard cuts, and supported upper masses. `plateStep` adds cumulative translation and rotation while retaining canonical walls, openings, slabs and exposed terraces. Smooth twisting shells remain a separate DSL surface; they do not become occupied plates automatically.
5. **Façades.** The default repeat module treated the different faces of an added mass alike. `facadeEdges` can make an original footprint edge quiet, regular, paired or fully glazed and assign it a different material. The rule follows the edge through plate transformation. The planner still decides where these changes suit the programme and climate.
6. **Component discovery.** Parametric and reusable assemblies can resolve structure, thresholds and screens, but those objects cannot define which volumes a brief needs or how occupants move between them.
7. **Inspection.** Validity, issue severity and architectural judgement measure different things. Some composition findings are advisory and previously absent from the short tool feedback, even when present in the full report. Chat now receives selected design notes. A model with zero errors or issues can still need human review of visual hierarchy, form, roof and site.

## Acceptance gate

- Exercise unfamiliar combinations through the real Chat route using scripted provider responses. Save the source, canonical model and editable projection. Include a deliberate compact typology as a control so a more complex footprint is never required by default.
- Check dimensions, reference preservation, occupied and open areas, circulation, support interfaces, façade directives, roofs and exported drawing consistency deterministically. Reject invalid or unsupported geometry and distinguish modelled support intent from engineering verification.
- Compare at least two eligible design directions for the same brief. Retain actual massing sketches and 3D evidence for both, then retain the chosen direction and the transformations leading to its developed form.
- Review architectural concept, massing, proportion, façade, typology, structural expression, climate response, entry, detailing, landscape, material realism, render quality, vector quality, functional completeness and editability separately. Record reasons and unresolved items in each category. Authored regression fixtures and automated results alone do not pass this gate.
- Request spending permission for the single agreed live library workflow only after the offline evidence passes these checks.

The current implementation has compiler tests for transformed plates, support, terraces and façade directions, plus a controlled Chat persistence fixture. Two [fabrication centre studies](../composition-engine/README.md) show distinct form strategies through the local renderer. An in-product alternative selection workflow and the broader architecture gate are still open.
