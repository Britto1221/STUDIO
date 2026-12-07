# Exterior-first offline Studio checkpoint

**Status: incomplete. The offline quality gate is not passed, so the deferred live Luna library evaluation has not started.** No API calls, paid infrastructure, or deployment were used.

This checkpoint rebuilds twelve authored offline benchmark variants through Studio's canonical construction compiler, scene renderer, inspection path, and drawing exporter. These variants adapt stored source fixtures; they are not independently generated buildings and do not establish prompt-to-model quality.

## Evidence

The [exterior contact sheet](contact-sheets/exterior-perspective.jpg), [aerial sheet](contact-sheets/aerial-perspective.jpg), and [architectural detail sheet](contact-sheets/architectural-detail.jpg) cover all twelve scenes. Each scene has exterior perspective, eye-level, aerial, and detail images at 960 × 600 pixels.

The [interior sheet](contact-sheets/interior-perspective.jpg), [furnished floor plan sheet](contact-sheets/furnished-floor-plan.jpg), [top-down render sheet](contact-sheets/furnished-top-down-render.jpg), [section sheet](contact-sheets/sectional-perspective.jpg), and [final render sheet](contact-sheets/high-quality-final.jpg) show the developed pass. Final images are 1680 × 1050 pixels. The twelve PDFs in `furnished-drawings/` contain the editable, model-derived drawing sets; page counts vary with storeys and sheets. The vector plan sheet previews the first furnished plan page of each PDF.

The [canonical model exports](editable/) include twelve editable model JSON files and twelve SVG perspectives. Exterior geometry and inspections are summarized in [report.json](report.json); room contents, cameras, and developed render statistics are in [developed/report.json](developed/report.json). The [earlier five-scene before-and-after review](../developed-studio/README.md) remains available as the visual baseline.

## Results

- The exterior compiler report contains 48 views across twelve studies, with zero error- or issue-severity findings. It records three notes: five unusually tall library windows, and no modeled entry approach or outdoor room at the tower and airport.
- Every study has exterior, interior, aerial, detail, plan, section, and final-view outputs. The browser renderer uses local Chrome with SwiftShader; these are software-rendered images, not path-traced renders. Physical mobile performance is unmeasured.
- The plan exporter now includes furniture, seating, component fixtures, and floor-level fixture extrusions supported by the storey datum or a modeled landscape surface. The mosque's eight carpet rows and the stadium's pitch markings now appear in plan. The airport check-in counters, baggage carousel, and passenger seating were moved to the modeled floor datum and appear in the drawing. Focused regressions cover storey offsets and landscape-supported fixtures.
- The interiors are uneven. The school, library, and diagrid office have recognizable working areas; the library shows reading tables and open-access shelving. The airport camera now frames passenger seating and the glazed hall, but its drawings do not establish complete passenger circulation, gate, or baggage programs. The stadium camera now stands on the modeled pitch and shows both seating tiers, roof, and piers. The museum and palace remain sparse. The hospital has few room furnishings. The mosque has prayer rows but no named rooms. The mixed-use interior is also sparse.
- Exterior modelling still needs work: the museum fins dominate its massing, the tower's diagrid reads irregularly, and the stadium exterior view hides the seating bowl. An inspection report without findings does not establish architectural completeness.
- The stadium render contains about 1.35 million triangles. This desktop software-rendering result does not establish that the model is responsive on a phone.

## Remaining acceptance work

- Develop named rooms and functional arrangements for the mosque, stadium, airport, mixed-use project, and other sparse scenes. Check circulation and dimensions against their programs, not just whether geometry exists.
- Improve structural relationships and façade proportions in the museum, tower, and stadium, then visually review the changes.
- Build broader compact asset coverage. Only one reusable licensed GLB chair is bundled today; other furniture, books, kitchen and sanitary equipment, lighting, ornaments, and vegetation are procedural. The [asset register](../../../public/studio-assets/LICENSE.md) identifies individually reviewed CC0 candidates without downloading large collections.
- Validate four editable detail levels across geometry, exports, and mobile hardware. Verify texture variation, physically based materials, plausible light-source placement, and interior exposure on the actual developed models.
- Add and round-trip a DXF workflow, expand architectural vector details, and verify the drawing sets through a CAD editor.
- Run an unfamiliar end-to-end offline generation brief before reconsidering the Luna evaluation. Do not hardcode that future live brief into the benchmark fixtures.

## Reproduction and checks

The scene set is rendered by `tests/visual/render-benchmarks.mjs` using the `EXTERIOR=1` and `DEVELOPED=1` modes. Set `STUDIO_CHROMIUM_EXECUTABLE` to a local Chrome executable if the Playwright-managed browser is unavailable. No network request is needed for these rendering runs.

The current focused drawing, inspection, camera, developed-study, and exterior-fixture suites passed 47 tests across five files. TypeScript checking and changed-file lint passed after the camera and plan changes. The inspection and render evidence above is limited to these authored offline fixtures.
