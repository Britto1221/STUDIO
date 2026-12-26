# Floor-plan reconstruction validation

## Result

**Offline geometry validation completed. Live OpenAI interpretation remains unverified.** Four source drawings were exercised through the actual Vision analysis route with a mocked OpenAI response, then through `buildSketchModel`, `buildingFromSketch`, canonical validation and the Three.js scene renderer. The response for each drawing was a manually prepared, partial reference trace. These results measure the builder against that trace. They do not establish how accurately OpenAI reads any drawing.

No paid API requests were made. No production session or project was changed. Scene JSON round-tripping and a native wall edit were tested. This does not by itself prove database save and reopen for each of these four drawings.

## Sources and results

| Case | Source and scope | Model output |
| --- | --- | --- |
| A | [User-provided 12 × 8 m residential sheet](tests/fixtures/real-floor-plans/residential-12x8.png). The plan, elevations and section are on one sheet. Its origin and as-built status are unverified. | [Axonometric](docs/validation/floor-plans/a-axonometric.png) · [Top](docs/validation/floor-plans/a-top.png) · [Measurements](docs/validation/floor-plans/a.json) · [Editable scene](docs/validation/floor-plans/a-scene.json) |
| B | [Boereck's sample residential floor plan](tests/fixtures/real-floor-plans/complex-house.jpg), a [public-domain drawing](https://commons.wikimedia.org/wiki/File:Sample_Floorplan.jpg). It is an authored example, with no verified building scale. | [Axonometric](docs/validation/floor-plans/b-axonometric.png) · [Top](docs/validation/floor-plans/b-top.png) · [Measurements](docs/validation/floor-plans/b.json) · [Editable scene](docs/validation/floor-plans/b-scene.json) |
| C | [Tower House ground-floor plan](tests/fixtures/real-floor-plans/tower-house.jpg), William Burges, published in *The Building News* in 1880. [Source and public-domain status](https://commons.wikimedia.org/wiki/File:Tower_House_ground_floor_plan.jpg). The trace covers only selected rooms and openings. | [Axonometric](docs/validation/floor-plans/c-axonometric.png) · [Top](docs/validation/floor-plans/c-top.png) · [Measurements](docs/validation/floor-plans/c.json) · [Editable scene](docs/validation/floor-plans/c-scene.json) |
| D | [Ramsey House HABS sheet](tests/fixtures/real-floor-plans/ramsey-house.png), H. D. McMillan, 1934. [Source and public-domain status](https://commons.wikimedia.org/wiki/File:Ramsey-house-knox-floor-plan-habs-tn1.gif). The trace uses the first-floor drawing only. [Detail](docs/validation/floor-plans/ramsey-detail.png) · [Scale bar](docs/validation/floor-plans/ramsey-scale.png). | [Axonometric](docs/validation/floor-plans/d-axonometric.png) · [Top](docs/validation/floor-plans/d-top.png) · [Measurements](docs/validation/floor-plans/d.json) · [Editable scene](docs/validation/floor-plans/d-scene.json) |

The source images and rendered views are included so the trace can be checked visually. The renders are actual CPU-rendered views of the canonical scene, not screenshots of the interactive UI. Original HABS GIF is also retained alongside its PNG conversion.

The [contact sheet](docs/validation/floor-plans/contact-sheet.png) was visually reviewed in row order A, B, C, D. Each row shows the axonometric view and top view. The views show partial, roofless models. In C the stair is visibly separated from the traced slab. In D the source trace does not provide a complete building enclosure or a verified stair connection.

| Case | Rooms / walls / openings / stairs | Centerline bounds, model units | Calibration |
| --- | --- | --- | --- |
| A | 6 / 17 / 12 / 0 | 9.9245 × 7.1321 m | One 4 m bedroom side, manually selected |
| B | 7 / 31 / 7 / 1 | 28.7000 × 20.1833 | Proportional only, no physical scale |
| C | 4 / 12 / 4 / 1 | 13.5643 × 14.6594 m | Approximate scale-bar reading |
| D | 4 / 14 / 7 / 1 | 16.7205 × 12.1339 m | Approximate 20 ft bar, 105 pixels |

Counts describe the emitted partial traces. They are not full source-building inventories. Bounds use wall centerlines and exclude wall thickness. In A the 0.3 m exterior thickness gives approximately 10.2245 × 7.4321 m outside-to-outside, 1.7755 m and 0.5679 m below the printed 12 × 8 m. The centerline trace was calibrated from one bedroom side. The printed dimensions and the drawing proportions disagree. The traced exterior centerlines span 526 × 378 pixels, a ratio of 1.3915 compared with 1.5 for 12 × 8 m. The drawing's nominal 4 × 4 m bedrooms also do not resolve that disagreement. Confirm which dimensions govern before a dimensionally defensible reconstruction.

The reference checker reported footprint IoU 1.0, wall coverage 1.0 and unsupported-wall share 0 for all four traces. Those figures compare the model to the same manually supplied outlines, with normalized bounding boxes. They do not measure agreement with the original drawing or prove absolute scale. In particular, a score of 1.0 did not detect A's dimension discrepancy or C's unsupported stair.

## Geometry defect register

| Severity | Finding and evidence | Resolution |
| --- | --- | --- |
| High | Partial shared boundaries were duplicated. Before correction the independent check found 4 overlapping runs in A, 4 in B and 2 in C. | The builder now reuses existing collinear intervals and creates only uncovered segments. All four final traces have zero detected duplicate runs over 0.05 model units. Shared room wall references are retained. |
| High | A's specified 300 mm exterior walls were previously replaced by the 230 mm default. | Confirmed exterior thickness now reaches identified external walls. Internal partitions retain their 230 mm assumption. Curved or unclassified walls still need review. |
| Medium | Narrow traced doors were widened to the generic minimum. A's largest observed width change was 0.1264 m. | Two-point openings now use their projected jamb span. The maximum projected width delta is 0 for the four final traces. Opening heights and sills remain assumed. |
| High | C's stair begins outside the modelled base slabs. The original validator accepted the model without warning. | The validator now warns when a stair start misses all base-level slabs. C remains unresolved. Its partial trace needs the missing circulation and support geometry. |
| High | A's calibrated dimensions do not match the printed overall dimensions. | No distortion was applied. Clarify the authoritative dimensions and confirm a reliable scale. |
| Medium | B, C and D show stairs, but no destination level is modelled. B's simple trace also cannot represent the L-shaped flight accurately. | Keep the upper landing and staircase configuration unresolved until additional references are available. |
| Medium | Door swing is absent in all four outputs. Native geometry supports swing, but this single-plan trace does not carry hinge and side information. | Add evidence-based swing readback in a future focused change. Do not infer it from an opening span alone. |
| High | Without a walls-first layout, the builder treats each closed room outline as a wall boundary. Adjacent open-plan areas can acquire a partition absent from the drawing. | Use the existing walls-first layout where available. Carry explicit wall and passage evidence through single-plan interpretation before omitting or adding boundaries. |

The independent check also looked for unconnected wall ends and overlapping same-level slab polygons. Neither was found in these traces. It does not perform a complete solid intersection, structural or code-compliance analysis. C's missing slabs illustrate why validator success alone is insufficient.

## AI interpretation failure register

No live AI interpretation was performed, so no model-specific recognition failures or accuracy rates can be established. The following source ambiguities are the cases a live evaluation must resolve.

| Source | Evidence to check | Current treatment |
| --- | --- | --- |
| A | Printed dimensions conflict with drawn proportions. The section shows stairs and an upper volume that the ground plan does not locate reliably. | Preserve the plan trace and report the conflict. No upper-floor plan was invented. |
| B | Door arcs overlap labels, and the stair is L-shaped. The `BRH` notes are not a verified plan scale. | Limited opening trace and approximate stair path, with no physical scale. |
| C | Dense hatching, fireplace recesses and a curved stair bay complicate wall tracing. Only a portion was traced. | Approximate scale from the printed feet bar. Missing circulation and bay geometry remain unresolved. |
| D | Small scan, two plans on one sheet, thick hatched walls and small dimension text. | First-floor portion only, approximate scale from the bar. No upper floor was generated. |

## Roof investigation

The single-plan builder deliberately returns `roof.kind = "none"`. A plan alone does not establish the roof form, pitch, ridge direction, eaves, parapet or drainage. The existing canonical roof supports flat, shed and gable forms, a plan outline, holes and drainage. The existing `set_roof` operation and construction-plan compiler can apply a supported roof after the user supplies or confirms the necessary information.

Use a roof plan for extent, openings and drainage, elevations for eaves and parapet levels, and sections for pitch, ridge and floor-to-roof heights. Check that the roof sits on the intended upper envelope and preserves courtyards and terraces. No roof was inferred for these tests.

## Prioritized follow-up

1. Resolve contradictory dimensions and confirm scale before issuing a measured model.
2. Obtain a separately authorized live OpenAI evaluation on the source images to measure actual recognition quality and cost.
3. Extend source-aware tracing for door swings, curved and open circulation boundaries, and staircase landings. Use roof and section references for roof reconstruction.
4. Add full solid-intersection and source-to-model dimension checks, including partial and open-plan spaces.
5. Verify the database-backed save and reopen workflow with each source in an isolated account.

## Reproduction

Run `npm test -- tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/answer-geometry.test.ts --maxWorkers=1` from the project root. Set `STUDIO_FLOOR_PLAN_REPORT=1` in the shell to regenerate the JSON and rendered views. The test mocks the provider response and makes no paid request. The trace definitions are in [traces.ts](tests/fixtures/real-floor-plans/traces.ts). Source hashes are checked by the test and recorded in each result.

## Regression results

- The final focused floor-plan and answer-geometry run passed 12 tests in 2 files. The scoped TypeScript project `tsconfig.floor-plan-check.json` passed.
- An earlier focused run passed 41 tests across 6 files. The full Vitest run, before the final small fixture-report changes, passed 1,141 tests and failed 1 across 110 files.
- The failing chat continuation test also failed in isolation. Its later-turn case expects a fifth provider response after three truncated responses. The trace showed four calls, and the existing provider loop permits two recovery hints per run. The third truncated response stops the loop before the expected fifth call. This unrelated contract mismatch remains unresolved.
- The source and unit-test lint run completed with 0 errors and 105 warnings in vendor files. The full TypeScript check exceeded the available heap at 4 GB. A 6 GB attempt was stopped after prolonged execution without a result.
- The production build failed fetching Caveat, DM Sans and Fraunces from Google Fonts with an `ENOTFOUND` DNS error. No successful production build is claimed.
- A separate synthetic build succeeded with local substitute fonts and the synthetic TypeScript configuration. The architecture-layout browser test reported success on desktop, tablet and mobile. The runner remained in teardown and was interrupted after the three success lines, before its final summary.
