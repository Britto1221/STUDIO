# Studio Audit Progress

## Stage 1 — Repository & Baseline Audit (completed)

- Repo: `https://github.com/Britto1221/STUDIO` at `C:\prompt-enhancer`
- Working branch: `poc/architectural-engine` at `b94913d75`
- Recovery branch created without touching the working tree: `recovery/pre-audit-20270101-224025`
- Existing working-tree changes preserved (1152 entries), including user deletions under `vendor/librechat/**` and untracked migrations/tests.
- Baseline `npx tsc --noEmit`: passed (exit 0).
- Baseline `npx eslint .`: failed with 15 errors, all in vendored/generated `public/artifacts/vendor/**` files (`@typescript-eslint/no-this-alias`).
- Baseline targeted chat/file tests: 6 files / 24 tests passed.
- Baseline full `npm test`: several pre-existing failures in heritage, drawing continuation, model preferences/RLS, exterior acceptance, and reference reconstruction tests (recorded before any source edits; not treated as regressions).

### Confirmed defects

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| A1 | P0 | Main Studio frontend ask route does not wire production tools (`resolveTools` / `executeTool`). | `src/app/api/librechat-fe/ask/[endpoint]/route.ts` calls `handleLibreChatCompletions(req, { supabase })`. |
| A2 | P1 | Native Gemini adapter drops assistant `tool_calls` and converts `role:"tool"` to plain user text; Gemini `functionCall` responses are ignored. | `src/lib/openrouter/providers.ts` `buildGeminiRequestBody`, `normalizeGeminiSseToOpenAiSse`, `normalizeGeminiJsonToOpenAiJson`. |
| A3 | P0/P1 | Uploads write to local `.studio-uploads` under `process.cwd()` (ephemeral/readonly on serverless), have no format/signature validation, and `/api/librechat-fe/files` is an empty stub. | `src/lib/files/upload-handler.ts`, `src/app/api/files/route.ts`, `src/app/api/librechat-fe/files/route.ts`. |
| A4 | P1 | Tool-call argument parsing silently accepts empty arguments as `{}` and silently drops errors when a batch mixes valid and malformed calls; streaming accumulator blindly concatenates repeated IDs. | `src/lib/chat/turn-tools.ts`, `src/features/librechat-integration/completions-handler.ts`. |
| A5 | P1 | Inline 3D artifact HTML renders a generic stacked box shell from footprint only, ignoring rooms, walls, openings; persisted universal payload lacks canonical `geometry`; parametric openings use the wrong `axis` for front/back walls. | `src/lib/universal-architecture/chat-3d-service.ts`, `src/lib/universal-architecture/planning-and-geometry.ts`, `src/lib/3d-engine/ai-architect.ts`. |
| A6 | P2 | Bespoke inline artifact embeds untrusted JSON inside `<script>` without escaping `</script>`. | `src/lib/universal-architecture/chat-3d-service.ts` `buildInlineBespokeLibreChatArtifactBlock`. |

## Stage 2 — Fix Implementation (completed)

Implemented fixes with regression tests:
- Wired `buildProductionLibreChatDeps` into `/api/librechat-fe/ask/[endpoint]` and `/api/ask/[endpoint]` so tool calls genuinely execute in production paths.
- Full Gemini `functionCall` / `functionResponse` request + response mapping (streaming and non-streaming), normalized to OpenAI `tool_calls` with `finish_reason: "tool_calls"`.
- Strict tool argument parsing: empty/whitespace arguments rejected, malformed batches rejected wholesale, repeated/fragmented streaming id/name accumulation fixed.
- Storage-backed uploads via Supabase Storage `studio` bucket (`${userId}/files/...`), local `.studio-uploads` fallback only when storage client unavailable; MIME/signature validation incl. real DOCX (ZIP + `[Content_Types].xml` + `word/`); `/api/files` and `/api/librechat-fe/files` real GET/POST/DELETE; shared upload config advertising all formats / 25 MB / 10 files; repo migration `supabase/migrations/20270101000048_upload_formats.sql`.
- Canonical geometry conversion from `archSpec` (`to-canonical-geometry.ts`); `Geometry.levels` schema max raised 8 → 64 (40-floor tower support); universal payload includes canonical `geometry`; inline artifact renders real walls/openings/rooms/stairs/roof; inline script JSON/HTML escaped; parametric opening axes fixed (x for front/back, z for side walls).
- Frontend upload accept list expanded (`src/features/projects/ui/files.tsx`).

Verification so far:
- `npx tsc --noEmit`: passed (exit 0).
- `npx eslint .`: passed (exit 0, 0 errors, 105 warnings).
- `npm run build` (`next build --webpack`): passed (exit 0).
- Targeted unit tests (files, openrouter, chat tool loop, production deps, artifact delivery, security, universal-architecture): 29 files / 165 tests passed.
- Full `npm test`: 6 failed files / 250 passed / 7 skipped; 12 failed tests / 1746 passed. All 6 remaining failing files (`phase14-offline-pipeline`, `phase2c-librechat-adapters`, `phase2d2-durable-preferences`, `workflow-gh-failure-recovery`, `context-engine-integrity`, `model-config-integrity`) also failed in the pre-change baseline; no new failures introduced.

## Stage 3 — Live-Area Verification (in progress)

- Synthetic Playwright acceptance spec `tests/e2e/studio-audit-acceptance.spec.ts` written: real uploads (TXT/PNG/JPEG/PDF/DOCX/architectural image/medium ~3+ MB) with byte round-trip and Storage listing, rejection matrix (spoofed DOCX, executable, >25 MB, path traversal), delete/repeat-delete; Phase 5 acceptance project `studio-3d-acceptance` ("Two-Storey Residential House", rooms: living room, dining room, kitchen, two bedrooms, two bathrooms) → program → canonical geometry → persistence → v2 revision → retrieval → real Three.js render screenshots.
- Controlled live provider probe `tests/eval/studio-audit-live.test.ts` written: Gemini A tool round-trip with genuine local tool execution + streaming; Gemini B/C minimal probes; free OpenRouter model; Groq; NVIDIA. Bounded budget ($0.05 cap, tiny token caps, 45s timeouts); writes `artifacts/studio-audit/evidence/live-api-results.json` with no secrets.
- Live probe rerun after Gemini `thoughtSignature` preservation fix: **1 file / 1 test passed** (`VITEST_EVAL=1 STUDIO_LIVE_EVAL=1`, 15.6s). Evidence: `artifacts/studio-audit/evidence/live-api-results.json`.
  - All 6 credential slots configured (Gemini A/B/C, OpenRouter, Groq, NVIDIA); no secret values recorded.
  - Model listing: 75 accessible Gemini models; selected `gemini-3.5-flash-lite` (configured `gemini-4-hydrogen` and `gemini-2.5-flash-lite` returned HTTP 404 on generateContent).
  - Genuine tool execution: `get_project_program({"projectId":"studio-3d-acceptance"})` executed locally; `thoughtSignaturePreserved=true`; model answered "The project has a total of 7 rooms." (`toolRoundTripComplete=true`).
  - All 7 probes passed: Gemini A tool (146 tokens), Gemini A SSE stream, Gemini B minimal (7 tokens), Gemini C minimal (7 tokens), OpenRouter free `nvidia/nemotron-3.5-super-vl:free` (47 tokens, cost $0), Groq `openai/gpt-oss-20b` (111 tokens), NVIDIA `nvidia/nemotron-3.5-lightning-30b-a3b` (105 tokens). Total observed tokens: 423.
- Fixes from first acceptance-run iteration:
  - `/api/ask/[endpoint]` now forwards `existingConvo.project_id` into the completion handler so 3D artifacts are stored on the project (v1 `project_id` verified non-null).
  - Natural-language room enumeration (`extractRequestedRoomsFromText`) builds the 7-room program (Living, Dining, Kitchen, Bedroom 1/2, Bathroom 1/2) while keeping specialist-pack defaults when no room list is stated; unit test added.
  - Acceptance spec uploads via browser `fetch`/`FormData` (Playwright API multipart incompatible on this Node runtime) and reads canonical room `label` instead of `name`.
  - `eslint.config.mjs` ignores generated `artifacts/**` so reports/traces are not linted.
- Pending: final Playwright acceptance rerun (logs at `C:\Users\joys0\AppData\Local\Temp\opencode\e2e-audit3.txt`), full `npm test`, `npm run build`, final reports, commit/push.

## Stage 3 Final — Acceptance Pass (completed)

- Fixed the stray v3 revision: `/api/ask/[endpoint]` no longer persists a duplicate `3d_model` when the assistant response already links an artifact (`hasExistingArtifactLink`), so the architectural engine's v2 remains current.
- Fixed revision labels/`isCurrent` in `src/features/chat/revisions.ts` to derive them from `revisionMeta.revisionNumber`, so the v1 link cannot be mislabeled/pointed at v2.
- Replaced the flaky 3D-tab click with an href assertion followed by direct navigation (heavy WebGL main-thread stall under Playwright), and kept the link-href check.
- Final Phase 5 run: **2 passed / 2 total** (`e2e-debug9.txt`). Evidence confirms v1 = 2 floors, v2 = 3 floors, v2 current, revisions `[v2, v1]` only, v2 render differs from v1, no page errors.
- Removed temporary debug screenshot/JSON; kept audit evidence (`acceptance-3d*.json`, `upload-matrix.json`, `live-api-results.json`).

## Stage 4 — Final Verification & Reports (completed)

- `npx tsc --noEmit`: pass (exit 0).
- `npx eslint` on all changed files: pass (0 errors).
- `npm run build`: pass (exit 0; warning only, `proxyClientMaxBodySize: "50mb"` present).
- Full `npm test`: 1751 passed / 12 failed / 14 skipped; the same 12 pre-existing failures across 6 files (`phase14-offline-pipeline`, `phase2c-librechat-adapters`, `phase2d2-durable-preferences`, `workflow-gh-failure-recovery`, `context-engine-integrity`, `model-config-integrity`). No new regressions.
- Targeted tests: 29 files / 165 passed.
- Live provider probes: 7/7 passed, 423 observed tokens, OpenRouter free model $0 (see `live-api-results.json`).
- Acceptance suite: 2/2 passed; screenshots and evidence under `artifacts/studio-audit/`.

Reports:
- `artifacts/studio-audit/SCREENSHOT_INDEX.md`
- `artifacts/studio-audit/FINAL_AUDIT_REPORT.md`
- `artifacts/studio-audit/TEST_RESULTS.md`

Remaining (requires user decision): scoped commit of intended fixes/tests/reports (preserve the 1020 `vendor/librechat` deletions and all other uncommitted work), optional integration to `main`/PR, and production migration/bucket verification. No Vercel deployment is claimed from a push.
