# Synthetic browser validation

Follow-up on 2026-12-05: the Windows browser connectivity and webpack styling blockers were resolved in the isolated runner. A same-process IPv4 probe passed in Node and Chromium. The first authenticated run stopped at an invisible AI consent switch. The CSS response was HTTP 200 but contained raw Tailwind directives and no sizing or layout utilities. Webpack now runs the installed Tailwind compiler on the application stylesheet. The runner checks the actual served stylesheet as well as the instance token and loopback origin before starting tests.

The fresh isolated production build passed. Subsequent authenticated tests passed on desktop, tablet and mobile for the reviewed layout, hosted openings, canopy edit, editable JSON, GLB export, project save and reload, and Pascal preview. Four desktop construction fixtures used stubbed plans to generate conventional, curved, organic and freeform models through the UI. The freeform model also passed on an emulated touch phone at 320, 360, 390 and 430 CSS pixels, including touch orbit. The final result of this browser run was 8 passed, 9 intentionally skipped, and 1 failed. The failed test is the actual WebGPU still, which reported that no adapter could start. It produced no path traced PNG.

## Earlier Windows connectivity failure

An earlier desktop, tablet and mobile run failed at `page.goto("/login")` with Chromium's `net::ERR_CONNECTION_TIMED_OUT`. Those attempts did not reach authentication, model construction, selection, save, GLB export or Pascal preview.

- The first run used Playwright's default port 3100 while the app was on 3200. With matching ports, an old bundle still directed sign-in to hosted Supabase and the request was rejected. Next inlines the public Supabase URL at build time. Updating only the server environment did not repair that old bundle.
- The multi-server helper left Node children behind. Its log showed `EADDRINUSE` on ports 3200 and 54329. A port check had accepted the stale listeners. Sandboxed CIM process inspection and TCP inspection were unavailable, so unidentified processes were left alone.
- A local-only rebuild for ports 48329 and 48330 succeeded. Next and the PGlite stand-in both reported startup. Sandboxed HTTP was denied. The approved loopback diagnostics timed out on IPv4 and IPv6 even though the OS showed listeners. The newly started services were stopped.
- This blocked run made no live Gemini requests. Earlier successful mock-browser checks precede the expanded canopy journey and do not validate it or actual GPU still output.

## Next browser run

The repository's Playwright configuration now defaults to an isolated build. Run `npm run test:e2e -- tests/e2e/architecture-layout.spec.ts` when local browser connectivity is available. Use `E2E_PORT` and `E2E_MOCK_PORT` to select unused ports. Both services bind to `127.0.0.1`. Playwright manages their runner, which builds into `.next-synthetic` and waits for the login response to return the fresh instance token and expected mock Supabase origin. A port collision fails startup.

The runner overrides the Supabase URL and key during both build and serving. Vision endpoints disable live providers even if credentials exist in the developer environment. The synthetic browser fixture blocks external HTTP origins and service workers. Tests supply any needed AI responses by intercepting the same-origin application endpoints. Live tests remain available only under the separately selected live configuration and their individual opt-ins. Keep them disabled until the local validation gate passes.

For rerunning tests against the same application revision, set `E2E_SYNTHETIC_BUILD_ID` to that artifact's `.next-synthetic/BUILD_ID` and retain the matching mock port. The runner validates the required build ID and loopback CSP origin before it will reuse the artifact. Omit the variable after changing application code. Output can be preserved between runs with the Playwright `--output` option.

The Windows recovery method is one authorized Playwright invocation that owns both explicitly bound loopback services, the build, and Chromium. Invoke the path-traced fixture with `E2E_RENDER_STILL=1`. Use `E2E_RENDER_CHROMIUM_CHANNEL=chrome` to use installed Chrome with its sandbox and the system GPU.

## Actual Intel still

The platform probe opened Intel UHD WebGL2 and a non-fallback Intel WebGPU device. Playwright successfully rendered and downloaded a 1280 × 718 PNG from Studio on the actual Intel hardware. The UI used a synthetic Radiance HDRI and requested grain reduction. The exported image shows the lofted roof, canopy, wall openings and contact shadow. Strong residual grain near the glazing and lack of surrounding architectural context keep this short fixture below the professional visual bar. See [the actual exported image](../test-results/studio-hardware-still/architectural-construction-88c22-th-traced-freeform-building-desktop/freeform-path-traced.png).

The software SwiftShader run exposed a cloned-scene traversal crash, reproduced and fixed independently. It later stalled in shader preparation and produced no image. Keep that result separate from the hardware run. Chromium documents [SwiftShader test support](https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md).

## Current hardware still

The fresh isolated production build passed the 32-sample still journey in local Chrome. The test asserted a non-fallback WebGPU adapter, cancelled the first render, restarted it, checked the denoised state, downloaded the PNG and saved it to the session. The exported PNG is 1920 × 1078. The full browser journey took 5.3 minutes, including setup and the cancellation attempt. The list reporter retained the overall test duration. The adapter model and isolated render duration were attached to the in-memory result and were not retained as files.

The fixture used the synthetic Radiance environment and grain reduction. The [exported PNG](acceptance/freeform-hardware-32-samples.png) shows the actual path-traced result. Grain remains visible in the openings, and the clay-tile material is too strong for this lofted roof. The four architecture benchmark sheets use raster rendering.

A material follow-up explicitly set copper on the loft and metal on the canopy. Chrome reported the Intel Gen12LP architecture with `isFallbackAdapter: false`. The restarted render produced 1280 × 718 at 16 samples in 54.669 seconds, including grain reduction. The metal finish replaced the tile pattern, and grain remained in the glazing and unlit doorway. [Adapter details](acceptance/freeform-hardware-adapter.json), [render settings](acceptance/freeform-hardware-render.json), [PNG](acceptance/freeform-hardware-copper-16-samples.png).

## Browser gate follow-up

The first broad isolated run had 39 passes, 20 skips and four failures. The desktop layout journey timed out on Pascal readiness, and all three protected rendering-package journeys used a stale field label. The follow-up passed all 10 applicable tests. The desktop, tablet and mobile runs covered point-and-edit, layout modelling and persistence, Pascal, and protected package export. The desktop run also created and exported a text-only conceptual model. The same written-brief test was skipped on the other two viewports by design. The isolated runner verified the production CSS, instance marker and loopback Supabase origin before the tests. No live provider evaluation was part of this run.
