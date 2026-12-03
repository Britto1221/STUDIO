# Studio K Vision evaluation

## Source review

The research repositories were shallow-cloned to a temporary directory outside the application. We reviewed relevant READMEs, example source, dependency manifests, and license files. Research scripts and diffusion weights are absent from the application.

| Source | Inspected commit | What informed Studio K |
|---|---|---|
| [ControlNet](https://github.com/lllyasviel/ControlNet) | `ed85cd1e25a5ed592f7d8178495b4483de0331bf` | Apache-2.0 source. Spatial conditioning is performed by the underlying diffusion model. Exported images in Studio K are visual references. |
| [ControlNet 1.1](https://github.com/lllyasviel/ControlNet-v1-1-nightly) | `e2b44154b72965c5e11b1ccee941d550682e4701` | Reviewed Canny, M-LSD, depth, segmentation and line-art variants. The Python/CUDA stack and separately licensed diffusion weights are excluded. |
| [Web ControlNet](https://github.com/Zhiyu-Lei/web-control-net) | `b00b7c29eb521022b7242673c96a0c7ad627c1d1` | Experimental WebGPU shaders and weights, with pinned tinygrad and FlashAttention submodules. The upstream author reports about 5.5 GB for FP32 weights and reduced-precision stability issues. No license was found at the repository root. |
| [Transformers.js](https://github.com/huggingface/transformers.js) | `367b140f273584c35c2c70aecc2c44c38aa33b9c` | Apache-2.0. Browser runtime with the installed `@huggingface/transformers` 4.3.2 and pinned model revision. |
| [Transformers.js examples](https://github.com/huggingface/transformers.js-examples) | `204b0948e88cd2bdc046316e78b754359653caea` | Apache-2.0. Reviewed browser depth, generic object detection, point-guided foreground segmentation and CLIP-based search. |
| [Hugging Face skills](https://github.com/huggingface/skills) | `b76dfd959d2b2efdd4ccd385df702a962b659cf2` | Project-local Transformers.js guidance and references. |
| [OpenCV](https://github.com/opencv/opencv) | `b081cec72ba4daa03417760a1cbe973783566a9e` | Apache-2.0. Canny, straight segments, adaptive thresholding, contours, morphology, and geometric transforms. Studio K uses the packaged 4.12 JS build in a browser worker. |

Local ControlNet generation stays disabled and outside the application. The upstream code uses custom WebGPU kernels and large, separately distributed weights. Its size and browser constraints are incompatible with the default student workflow. We did not download the weights or run its generator, so latency, peak memory, visual quality, and fidelity remain unmeasured.

## Local inference

[Depth Anything V2 Small ONNX](https://huggingface.co/onnx-community/depth-anything-v2-small-ONNX/tree/c3b67641fd837b2368757101311e5d21e511441e) uses Apache-2.0 weights, Q4, and a pinned source revision. The consent estimate rounds 27,625,582 bytes of model files plus up to 26,861,777 bytes of ONNX Runtime to 55 MB in decimal units. The browser may cache those files. The input image is processed in the worker. The CDN receives asset download requests only.

Relative depth is limited to perspective imagery. Floor and site plans use line-art references. Object detection, automated segmentation and image embeddings were evaluated from the upstream examples, without adding their weights. Generic detections offer little benefit for technical drawings, point-guided masks overlap the existing region editor, and CLIP similarity cannot verify sizes or opening locations. Those three inference features are not part of this release.

### Chromium preparation measurements

One 480 × 360 synthetic elevation exercised each worker in a local verification harness. The depth case exercised the runtime only. Vision's image-type gate excludes elevations from depth recommendations.

| Worker run | Time | Output |
|---|---:|---|
| OpenCV, desktop viewport, first run | 1.51 s | 21 detected segments, edge and line PNGs |
| OpenCV, mobile viewport emulation, first run | 1.16 s | 21 detected segments, edge and line PNGs |
| Relative depth, WebGPU first run | 19.30 s | 69,349-byte PNG |
| Relative depth, WASM first run | 23.14 s | 68,540-byte PNG |
| Relative depth, WASM second run in the same browser context | 11.39 s | 68,540-byte PNG |

The first depth runs include model and worker setup. A separate run cancelled before the WASM worker completed. Mobile emulation uses the same desktop hardware. Physical mobile performance, peak memory, and cross-browser timing remain unmeasured.

## Manual comparison

Use a synthetic reading room with an asymmetrical gable, two unequal windows and a side door. The Playwright journey builds an elevation and a variant missing the right window. The other cases below specify synthetic assets to prepare for a manual comparison. Keep the original and a short list of visible facts and intended changes for each case.

| Case | Input and instruction | What to check |
|---|---|---|
| Floor plan | Draw an L-shaped plan with an entrance and two separate reading rooms. Ask for a rendered overhead plan. | The footprint, room count, and opening positions stay fixed. |
| Exterior sketch | Draw the room in pencil on an angled sheet and request an exterior render. | The sketch's gable orientation and façade proportions survive cleanup. |
| Model screenshot | Make a plain 3D reference viewed from one corner and ask for a finished image in the same view. | The corner, vanishing direction, and visible wall count stay fixed. |
| Interior | Use a synthetic room perspective with a table, bench, and shelf. Ask for soft morning light. | The furniture layout, openings, and view survive the lighting change. |
| Elevation | Use the synthetic Playwright elevation and request a straight-on rendering. | The larger window and entrance remain in their original positions. |
| Material replacement | Use the exterior and request clay tile in one marked wall region. | The changed material stays in the marked region. |
| Colour modification | Ask to recolour the door only. | Window frames and all other surfaces retain their appearance. |
| Geometry protection | Ask for an aerial view of the L-shaped footprint and mark the recess as protected. | The recess, wings, and footprint remain recognisable. |
| Roof protection | Request a material change with the asymmetrical gable marked as protected. | The pitch direction, gable silhouette, and ridge position remain consistent. |
| Windows and doors | Ask for an evening render with the two unequal windows and side door protected. | Opening count, relative widths, and locations remain consistent. |
| Correction | Use the original elevation and the synthetic result missing its right window. Request repair of the missing opening. | The correction targets the missing window and retains the other opening, entry, and roof. |
| Multiple views | Use the plan, elevation, and corner screenshot from the same synthetic room. | Shared facts stay consistent and apparent view differences do not become geometry changes. |

Use a fresh ChatGPT conversation for each variant. Keep the model, source images, requested framing, and regeneration limit fixed.

| Variant | Send |
|---|---|
| A | Original source images and the user's one-line request. |
| B | Original source images and the enhanced prompt with prepared references and local evidence omitted. The incoming branch had Vision contracts but no runnable original Vision interface, so this is the available prompt-only baseline. |
| C | The same workflow with one recommended structural reference accompanying the original images. |
| D | Variant C plus relevant local evidence where available. In a perspective case, test the relative-depth PNG as the single supporting image. |

Record the questions answered, preparation time, Gemini requests, cold/warm browser runs, time to first acceptable image, and regeneration attempts. Score roof/form, openings, floor count, footprint or room layout, requested changes, and visual appeal separately. Mark any dimension you cannot measure from the evidence as unknown. Repeat in desktop and mobile browsers and distinguish emulated viewports from actual mobile hardware. Compare against the same fixture and visual rubric before drawing a conclusion.

### Release comparison on 2026-12-03

One A/B pair used the same synthetic reading-room elevation and the built-in ImageGen tool, with one generation per prompt. The ordinary prompt was “Render this reading room elevation in pale limestone in soft morning light.” The Studio K variant was compiled by the app's manual ChatGPT compiler from the same sentence and four protections covering the gable, the windows, the door, and the frontal one-storey composition. Both runs used the source image. Neither used a prepared structural map, Gemini output, or local depth evidence.

Both renders showed a left-of-centre ridge, two rectangular windows with the right window larger, one door just right of centre, and a straight-on one-storey façade. Both showed pale limestone and warm directional light. The elevation alone cannot validate plan depth or construction dimensions. This pair does not establish a rendering advantage. Replication, structural-map variants, physical mobile timing and measured user effort remain pending.
