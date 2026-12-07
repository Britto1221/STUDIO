# Exterior and vector gate checkpoint

This run uses three fresh, authored briefs and the production model operations. Each study starts from a staged plan and runs its checked additions and mass edits in order. The published model is the last successful state, and the evolution drawing uses the actual intermediate geometry. The controlled Chat route separately verifies concept presentation, selection, persistence, subsequent edits, and drawing requests. The fixtures do not establish independent Luna design quality.

| Brief | Evidence | Architectural review |
| --- | --- | --- |
| A. Fragmented community print works | [Exterior](fragmented-print-works.perspective.jpg) · [Aerial](fragmented-print-works.aerial.jpg) · [Vector perspective](fragmented-print-works.perspective.svg) · [PDF set](fragmented-print-works.vector.pdf) · [Evolution](fragmented-print-works.evolution.svg) · [Canonical model](fragmented-print-works.model.json) | A chamfered hall and a rotated teaching wing share a sheltered court route made from repeatable canopy bays. The last threshold and the main roof-to-shelter transitions still need development. |
| B. Monsoon seed exchange | [Exterior](monsoon-seed-exchange.perspective.jpg) · [Aerial](monsoon-seed-exchange.aerial.jpg) · [Vector perspective](monsoon-seed-exchange.perspective.svg) · [PDF set](monsoon-seed-exchange.vector.pdf) · [Evolution](monsoon-seed-exchange.evolution.svg) · [Canonical model](monsoon-seed-exchange.model.json) | A solid canopy spans both fronts, with a door to the nursery court and a marked gutter outlet on the roof plan. The public exchange, teaching workshop and sorting room meet their modelled area, portal and furnishing requirements. Weather sealing, accessible routes and specialist storage conditions remain unverified. |
| C. Civic memory archive | [Exterior](civic-memory-archive.perspective.jpg) · [Aerial](civic-memory-archive.aerial.jpg) · [Vector perspective](civic-memory-archive.perspective.svg) · [PDF set](civic-memory-archive.vector.pdf) · [Evolution](civic-memory-archive.evolution.svg) · [Canonical model](civic-memory-archive.model.json) | Symmetrical planted edges define the long approach to the portico. The trees obscure part of the main entry in the corner view, and the junctions between the higher hall and archive wings remain schematic. |

The PDF sets contain 13 A3 pages each, with measured plans, elevations and sections alongside exterior studies. Each model also has street-level, detail and lightweight preview images and retains the operations used in its evolution. The print works' curved roof has fewer mesh edges, with a dark patch of dense linework still visible. The [inspection and capture report](report.json) records the automated findings and mesh workload. The desktop perspective triangle counts are 7,636, 15,338 and 27,256 in case order. The lightweight previews use 2,968, 10,670 and 6,496 triangles. Capture durations include rendering and image encoding in Chromium's software renderer. The compact tree has 114 triangles and uses two shared primitives. The lightweight preview uses the compact mesh where eligible and the high-fidelity view uses procedural foliage. These runs give no physical-phone measurements.

The controlled HTTP tests exercise architectural knowledge retrieval, two geometry alternatives with vector previews, local selection, typed edits, reusable and custom components, inspection, captures, editable vector SVG, model-derived technical PDF, persistence and local revision restoration. The scripts supply every architectural decision. The tests verify Studio's support for those decisions.

## Regression checks

- The consolidated Vitest run passed 1,051 tests in 102 files using `node node_modules/vitest/vitest.mjs run --maxWorkers=1 --testTimeout=30000 --hookTimeout=60000` with live evaluation disabled and the provider key unset. This serial run precedes the late seed programme, drainage and asset changes. The targeted checks cover those changes separately.
- The synthetic browser run recorded 64 passes, 45 skips and two failures. Both failing tests passed in focused follow-ups. The viewer passed on retry. The drawing test exported the PDF and exposed an obsolete 11-page expectation. The corrected test now requires all 14 pages in the two-storey fixture and continues to check for zero raster images. This is separate from the one-storey visual evidence on this page.
- The Pascal checks cover a confirmed survey boundary and native slab material mapping. Shared-wall legacy mass migration and additional Pascal element mappings remain incomplete.

## Offline acceptance gate

| Criterion | Result |
| --- | --- |
| Run all three scripted workflows through Chat and persist model-derived alternatives, edits, revisions and exports. | Passed in the controlled route tests. |
| Confirm every essential space has an enclosed room or modelled outdoor area, a connection from arrival and the required fit-out. | The seed exchange's three indoor spaces pass the scripted programme. The print works and civic archive still have empty enclosed volumes. |
| Inspect the three exteriors for coherent roof and entrance relationships, continuous circulation, appropriate scale and a legible site approach. | Open. See the case findings above. |
| Inspect vector linework and annotations and retain editable geometry and raster-free SVG and PDF exports. | Exports verified. The print works barrel roof retains a line-density defect. |
| Verify the required capability mappings and editable dependency cases, and complete a consolidated unit run and applicable browser regression. | The serial suite passed at its checkpoint and the two browser failures passed in isolation. Shared-wall migration, broader Pascal mappings and reference-backed design coverage remain open. |

The independent library evaluation awaits the completed offline gate and explicit spending approval. Physical-phone performance and hosted infrastructure are tracked separately from these local runs.
