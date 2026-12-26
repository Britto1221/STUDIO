# Floor-plan reconstruction

The first reconstruction workflow uses the existing Vision session, geometry builder and interactive Three.js viewer. A drawing is interpreted into the existing structured Vision analysis. The browser builds editable building geometry from that analysis and stores it with the session. Camera changes and visibility controls run locally.

`VisionStudio` manages uploads and the review flow. The analysis route uses OpenAI for a single drawing, then `buildSketchModel` and `buildingFromSketch` convert the traced elements into the canonical scene. `GeometryStudio` renders that scene with Three.js. The existing Pascal preview remains available as an alternate view of the model. The single-plan prompt omits the separate conceptual construction plan.

## Configure drawing analysis

Set these server-side environment variables before starting Studio.

| Variable | Value |
| --- | --- |
| `STUDIO_VISION_PROVIDER` | `openai` (the default) |
| `OPENAI_API_KEY` | Your OpenAI API key |
| `OPENAI_VISION_MODEL` | A model available to your account that accepts image input and JSON output |
| `OPENAI_VISION_INPUT_USD_PER_MILLION` | The configured model's input price per million tokens |
| `OPENAI_VISION_OUTPUT_USD_PER_MILLION` | The configured model's output price per million tokens |

Use the model's current published prices. Usage costs are estimates based on these values and reported token counts. Missing usage is recorded as unknown. Drawing analysis requires AI enabled and consent in Settings, plus confirmation on the analysis request. The OpenAI analysis path makes one request and does not fall back to another provider. The existing Vision reservation and usage ledger remain in use.

## Try the workflow

1. Create a Vision session and upload a clear floor-plan image. Add the building dimensions and any known heights to the request.
2. Select the floor-plan workflow, confirm the OpenAI disclosure and choose **Understand the references**.
3. Review the interpretation and resolve important questions. Check the scale against a known dimension before relying on measurements.
4. Open the 3D model, inspect its openings and geometry, then save and reopen the session to confirm persistence.

## Scope and limitations

- The existing builder creates walls, openings, slabs and other supported elements from the interpreted plan. Uncalibrated scale and unprovided heights can use documented assumptions. A roof is not inferred from a floor plan. Check the model against the source drawings.
- OpenAI interpretation is implemented for the analysis step. Existing AI editing and verification routes still use the legacy provider and are not offered in the OpenAI-only analysis interface. Manual editing remains available.
- Multiple-floor reconstruction, fully coordinated sections and automated visual correction are outside this first workflow. The existing viewer and export tools remain available where supported.
- Automated tests with a simulated provider verify the application path and geometry creation. They do not establish the accuracy of a live model's drawing interpretation.

## Local checks

Run the focused tests with `npm test -- tests/unit/vision/openai-floor-plan.test.ts tests/unit/vision/analyze-route.test.ts tests/unit/vision/multi-reference-route.test.ts --maxWorkers=1`.

Run the focused type check with `npx tsc --project tsconfig.floor-plan-check.json --pretty false`.
