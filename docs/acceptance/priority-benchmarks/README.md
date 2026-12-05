# Priority architectural benchmarks

These tests use deterministic construction plans. Each benchmark folder or filename prefix includes full-size 2400 × 1500 clay and material perspectives, an aerial view, four elevations, eye-level and close-up views, a before-and-after edit sheet, and an exported GLB. The images use Chromium WebGL with the bundled HDR environments and GTAO. The GLB exports were decoded to verify that the model's slabs and parametric forms are present.

| Benchmark | Input and outputs |
|---|---|
| Mughal monument | [Construction plan](../../../tests/fixtures/architecture/completion.ts), [material perspective](I-mughal-front.hero-perspective-realistic.jpg), [portal close-up](I-mughal-front.hero-detail-realistic.jpg), [edit sheet](I-mughal-front.edit.jpg), [GLB](I-mughal-front.glb) |
| Contemporary tower | [Construction plan](../../../tests/fixtures/architecture/completion.ts), [material perspective](R-contemporary-tower.hero-perspective-realistic.jpg), [clay aerial](R-contemporary-tower.hero-aerial-clay.jpg), [edit sheet](R-contemporary-tower.edit.jpg), [GLB](R-contemporary-tower.glb) |
| Organic pavilion | [Construction plan](../../../tests/fixtures/architecture/benchmarks.ts), [material perspective](D-organic.hero-perspective-realistic.jpg), [clay aerial](D-organic.hero-aerial-clay.jpg), [edit sheet](D-organic.edit.jpg), [GLB](D-organic.glb) |
| Courtyard institute | [Plan, renders, edits, and GLB](../composed-institute/README.md) |

## Visual findings

- The original Mughal render showed partial overlap between a portal pier and an inner jaali window. The deterministic critic now reports this relationship. The benchmark portal was narrowed from 12 m to 10.4 m to clear the window openings without changing them. Inlay and the full interior chambers are outside the fixture. [Original close-up](I-mughal-front.before-portal-fit.jpg)
- The tower's stepped silhouette, podium and crown are visible, along with the curtain wall's spandrels and mullions. Some bands still read as a strong grid at distance, and its modest entry is difficult to pick out on the full elevation.
- The organic pavilion's opaque roof no longer has generated mullions or the default clay-tile finish. The glazing, canopy and annex are visible as separate elements. The roof still has visible creases between its authored sections, and the annex interior remains schematic.

The [export report](report.json) records the geometry and edit targets. Previous benchmark sheets are in the [earlier benchmark folder](../benchmarks/). Physical path-tracing evidence is documented in [synthetic browser validation](../../SYNTHETIC-BROWSER-VALIDATION.md).
