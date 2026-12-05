# Façade grammar: design and status

This was worked out from the earlier wall builder (`src/lib/geometry/reference-scene.ts`, where walls were boxes with
rectangular cuts and thin frames) and from the techniques studied in the four repositories (see KNOWLEDGE-SOURCES.md).

**Status (2026-12-05): implemented as planned, with these differences.**

- `surround` also has `archivolt` (stepped rings).
- `parapet` is a cornice type, not a separate field.
- Composed models use the occupied storey footprints and voids to determine the exterior side. Older models use even-odd parity against their storey's walls.
- A selected straight exterior wall can override the building-wide façade choices. A confirmed wall treatment is retained when the canonical model is refined from later references.
- Instancing was not needed: merging per material and element kept the draw calls low.
- The critic lives in `src/lib/architecture/assess.ts` (`critiqueFacade`). Compilation applies its fixes once to an unconfirmed façade.
- Curved (arc) walls keep the earlier builder.

Results and remaining deficiencies are in PROGRESS.md.

## Techniques taken

| Source | Licence | Technique | How it is used |
|---|---|---|---|
| ShapeML `venice_house.shp` | GPL | Splits into floors, bays and tiles with fixed (f) and flexible (s) sizes and repeat groups | Idea only |
| ShapeML `venice_house.shp` | GPL | Ledges as stacked bands that step further out (corbelled cornice) | Idea only |
| ShapeML `castle_brick_arch.shp` | GPL | Arch rings split into voussoirs with small variation | Idea only |
| arch_generator | GPL | Arch outlines as profile functions; cusped Mughal arches; columns stacked as base, shaft and capital | Idea only |
| ProceduralBuildingsThreeJS | MIT | Shared kit meshes drawn as instances; GTAO ambient occlusion for contact shadow | Code pattern may be adapted, with its MIT notice |

## Plan

1. **`src/lib/geometry/facade-schema.ts`.** An optional, editable `Geometry.facade`.
   - Fields:
     - `head` and `doorHead` (the existing arch shapes);
     - `surround`: none, band, architrave, alfiz, hood, aedicule or frame;
     - `sill`: none, slab or bracketed;
     - `keystone`, `voussoirs`;
     - `reveal`;
     - `glazing`: plain, cross, grid, tracery, lattice or louvred;
     - `plinth`, `stringCourse`;
     - `cornice`: none, band, corbelled, classical, chhajja, parapet or crenellated;
     - `parapet`;
     - `pilasters`: none, bays or corners;
     - `niches`: none, arched or panel;
     - `rustication`, `joints`, `fins`, `spandrels`;
     - `provenance`.
   - Defaults come from `design.styles` in `compileConstruction`.
   - The cornice is skipped where the plan already places a moulding component at the wall top.
2. **`src/lib/geometry/facade.ts`.** Builds exterior straight walls in the wall's local frame.
   - The exterior side is found by testing points either side of the wall against the slab outline of its level.
   - Arched heads are cut as extruded spandrel panels above the springing line. Glass sits in the opening's own outline at a reveal depth behind the outer face.
   - The opening assembly is a U-shaped band built by offsetting the arch curve, plus:
     - alfiz frames with recessed spandrels;
     - hood mouldings with label stops;
     - aedicules on the principal storey, with alternating triangular and segmental pediments;
     - voussoirs and keystones;
     - sills;
     - mullions and transoms, two-light tracery with an oculus, and lattice or louvred glazing.
   - Along the wall:
     - a plinth course on ground walls;
     - a string course where a storey stands above, otherwise a cornice at the top;
     - pilasters between bays;
     - blind arched niches in wide solid stretches, with a second tier above each bay on tall walls;
     - rustication and panel joints, split into courses that avoid the openings;
     - fins whose depth varies along the façade;
     - spandrel panels and mullion caps on curtain walls.
   - The parts of each wall are merged by material. Opening parts carry the opening id, so they stay selectable.
3. **Detail levels in `buildReferenceScene({ detail })`.**
   - 1: massing.
   - 2: the current frames and glass.
   - 3: façade articulation.
   - 4: keystones, voussoirs, dentils, brackets, merlons, tracery, joints. The viewer hides these meshes while the camera moves.
4. **Critic (`src/lib/architecture/critic.ts`).** Deterministic checks for façade depth layers, blank or repetitive façades, a missing base, top or entrance emphasis, and head shapes foreign to the style.
   - Each finding becomes a bounded `set_facade` operation.
   - It never touches confirmed geometry.
5. **Rendering.** Clay sheets, a GTAO pass and eye-level façade close-ups in the harness.
6. **Targets.**
   - Mughal tomb (I): the façade grammar replaces its hand-placed upper alcoves.
   - A new contemporary tower: podium, setback, curtain wall with spandrels and fins.
   - An organic shell with structural ribs and integrated glazing.
