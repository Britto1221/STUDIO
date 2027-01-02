# Studio Audit — Final Report

**Repository:** `https://github.com/Britto1221/STUDIO`  
**Workspace:** `C:\prompt-enhancer`  
**Branch:** `poc/architectural-engine`  
**Baseline HEAD:** `b94913d75`  
**Recovery branch:** `recovery/pre-audit-20270101-224025` (preserved, untouched working tree)

## 1. Scope

Audit and remediation of the Studio monorepo for: production tool wiring, Gemini tool-call mapping,
strict tool-argument/streaming handling, Storage-backed uploads and validation, canonical 3D geometry,
inline 3D artifact rendering, safe escaping, revision persistence/linking, oversized uploads, and
real Three.js rendering. The audit was split into Stage 1 (baseline), Stage 2 (fixes), Stage 3 (live
acceptance), and Stage 4 (final verification/reports).

Uncommitted work was preserved throughout, including 1020 `vendor/librechat/**` entries and unrelated
pre-existing changes. No destructive reset/clean/stash/force-push/delete was used.

## 2. Defects found and fixed

| ID | Severity | Finding | Fix / evidence |
| --- | --- | --- | --- |
| A1 | P0 | Main Studio ask route did not wire production tools. | `buildProductionLibreChatDeps` wired into `/api/librechat-fe/ask/[endpoint]` and `/api/ask/[endpoint]`; tool round-trip verified live. |
| A2 | P1 | Gemini adapter dropped assistant `tool_calls` and mis-mapped `role:"tool"`; `functionCall` ignored. | Full request/response mapping for streaming and non-streaming, normalized to OpenAI tool calls; live Gemini tool probe passes. |
| A3 | P0/P1 | Local upload fallback, no validation, empty file routes. | Supabase Storage `studio` bucket uploads, MIME/signature validation (incl. real DOCX ZIP/`word/`), real GET/POST/DELETE routes, shared config; upload matrix passes. |
| A4 | P1 | Tool args silently accepted `{}`/dropped malformed batches; repeated streamed IDs concatenated. | Strict parsing: empty/whitespace rejected, malformed batches rejected wholesale, ID/name accumulation fixed; unit tests pass. |
| A5 | P1 | Inline 3D HTML ignored rooms/walls/openings; missing canonical geometry; wrong opening axes. | Canonical geometry from `archSpec`, 64-level schema, real inline geometry, opening axes fixed, `key={artifactId}` remount; v2 renders 3 floors and differs from v1. |
| A6 | P2 | Inline artifact embedded untrusted JSON in `<script>` without escaping. | HTML/JSON escaping in inline artifact blocks. |
| A7 | P1 | Oversized upload returned 400 (Next 16 body clone default 10 MB). | `experimental.proxyClientMaxBodySize: "50mb"` in `next.config.ts`; expected 413 now passes. |
| A8 | P1 | Stray v3 artifact created and marked current; v2 not current. | `/api/ask/[endpoint]` skips duplicate persistence when the response already links an artifact; v2 remains current, revisions `[v2, v1]`. |
| A9 | P1 | Revision labels/`isCurrent` derived by index, so v1 could be mislabeled/pointed at v2. | `filterRevisionsForArtifact` now uses `revisionMeta.revisionNumber` for labels/current status. |

## 3. Verification matrix

| Check | Result | Evidence |
| --- | --- | --- |
| `npx tsc --noEmit` | Pass (exit 0) | final run |
| `npx eslint` on changed files | Pass (0 errors) | final run |
| `npm run build` | Pass (exit 0; warning only) | `build-final.txt`; `proxyClientMaxBodySize: "50mb"` shown |
| Targeted unit tests | 29 files / 165 passed | prior targeted run |
| Full `npm test` | 1751 passed / 12 failed / 14 skipped; same 12 pre-existing failures across 6 files | `unit-test-final.txt` |
| Playwright acceptance (Phase 3 uploads + Phase 5 3D) | 2/2 passed | `e2e-debug9.txt`, `acceptance-3d.json` |
| Live provider probes | 7/7 passed, 423 tokens, OpenRouter $0 | `live-api-results.json` |

Pre-existing full-suite failures (not introduced by this work), all in files that also failed at
baseline: `phase14-offline-pipeline`, `phase2c-librechat-adapters`,
`phase2d2-durable-preferences`, `workflow-gh-failure-recovery`, `context-engine-integrity`,
`model-config-integrity` (12 tests total).

## 4. Acceptance evidence

- v1: 2 floors, 7 rooms, canvas length 358426, render status ready.
- v2: 3 floors, 3 geometry levels, 7 rooms, canvas length 399234, `differsFromV1: true`, current revision.
- Revision history: v2 (current) → v1; no stray v3.
- Screenshots: `acceptance-project.png`, `acceptance-v1-{threejs,canvas,plan,rooms}.png`,
  `acceptance-v2-{threejs,canvas}.png`, `acceptance-chat.png`, `projects-index.png`.
- Index: `artifacts/studio-audit/SCREENSHOT_INDEX.md`.

## 5. Caveats / remaining risks

- The upload-format migration
  `supabase/migrations/20270101000048_upload_formats.sql` is present but may not be applied to
  production if the live bucket rejects the configured MIME types; verify before relying on it there.
- The 12 full-suite failures are pre-existing baseline failures, not regressions; they were not
  repaired in this pass.
- No production bucket/RLS/DB changes were made without approval.
- No Vercel deployment is claimed from a push or build alone.

## 6. Recommended next steps

1. Review and commit only the intended fixes/tests/reports on `poc/architectural-engine`; preserve
   the 1020 `vendor/librechat` deletions and all other uncommitted work.
2. If `main` is protected, open a PR from `poc/architectural-engine`; otherwise merge only after review.
3. Apply/verify the upload-formats migration and Storage MIME behavior in production if required.
4. Optionally repair the 12 pre-existing failures as a separate follow-up.