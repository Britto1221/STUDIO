# Courtyard institute benchmark

The [deterministic construction plan](../../../tests/fixtures/architecture/composition.ts) starts with a three-storey front elevation. It proposes two studio wings, a rear range leading to a lecture hall, an east terrace and a glazed review room cantilevered to the west.

## Geometry and presentation

- The courtyard remains open to the sky. The main block and rear range each have a courtyard door. The east studios join the primary building at all three levels. The shared edge from the rear range into the hall is free of walls across the hall width. The floor plates of the joined volumes share edges without overlapping in plan. Two stairs link the three storeys, with openings tested at both arrivals.
- The [clay perspective](S-composed-institute.hero-perspective-clay.jpg) and [aerial](S-composed-institute.hero-aerial-clay.jpg) show the terraces, wings and vaulted hall. The [front](S-composed-institute.hero-front-clay.jpg), [rear](S-composed-institute.hero-rear-clay.jpg), [left](S-composed-institute.hero-left-clay.jpg) and [right](S-composed-institute.hero-right-clay.jpg) elevations use the same canonical model.
- The [material perspective](S-composed-institute.hero-perspective-realistic.jpg), [eye-level view](S-composed-institute.hero-eye-realistic.jpg), [façade close-up](S-composed-institute.hero-detail-realistic.jpg) and [entrance close-up](S-composed-institute.hero-entrance-realistic.jpg) are 2400 × 1500 raster images using Chromium WebGL, HDR lighting and GTAO. The recessed glazing and horizontal bands are visible. The entry remains understated and some thin seams persist at façade junctions.
- The [edit sheet](S-composed-institute.edit.jpg) shows the hall crown raised 0.6 m through the scoped modelling operation, with its springing datum fixed. The surround change on the same sheet targets only the ground-storey front wall. The [GLB](S-composed-institute.glb) was decoded to verify that it contains the canonical slabs and roof form. See the [export report](report.json).

The corrected export contains 23,516 triangles, compared with 25,816 in the first compilable render. The wall count moved from 48 to 44 as inferred shared walls were dissolved and broken edges were rebuilt. The triangle count includes the two new stairs.

The first ground plates overlapped by 200 m² in plan. Each studio wing overlapped the front block by 20 m² and the rear range by 80 m². An independent grid calculation gives the same result from 2,032 m² of individual plate area minus 1,832 m² of area covered. The corrected fixture has zero floor-plate intersection area between slabs on a common datum and no same-facing slab-to-slab overlap in the mesh scan. The earlier scan, before the stairs, still reported 109.39 m² of same-facing wall caps meeting slabs at their structural datum and 7.05 m² of local façade overlap. Corner intersections and those cap surfaces remain open geometry work.

## Evidence boundary

The full-size images and GLB establish what Studio builds from this authored plan. Live recognition and independent completion from unseen drawings require the separate Gemini evaluation. The renderer also still requires physical WebGPU validation on the current revision.
