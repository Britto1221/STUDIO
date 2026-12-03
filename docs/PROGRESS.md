# Progress checkpoints

## 2026-12-03
- [x] Wave 0: environment (Node 24, no Docker/Supabase CLI locally), skills cloned + installed (docs/SKILLS.md)
- [x] Next 16.5 scaffold, deps, tokens, shell, auth (invite-only), proxy, Supabase clients
- [x] Migration `20261203000001_init.sql`: all tables, composite-FK ownership, RLS, private bucket + policies
- [x] Shared contracts: `src/lib/vision/schemas.ts`, calculator registry, storage + file-signature helpers, docs
- [x] Measure: 20 calculator routes, deterministic formulas, history, favourites and project attachments. Led by the computation agent.
- [x] Workspace: project detail, tasks, milestones, deadline calendar, private files, confirmed design specifications, faculty corrections, and notes with revision history.
- [x] Vision: session UI, browser drafts, protected constraints, manual compilation, prepared assets, 3D reference, ZIP, and external render verification. The intelligence agent delivered the Gemini adapter and budget/cache migration. The visual agent delivered local structural and depth workers and a browser smoke test. The lead integrated these with the private workspace.
- [x] PostgreSQL verification asset ownership and transactional note revisions. PGlite tests exercise application migrations and private row and relationship policies.
- [x] Deployment guide, synthetic browser journeys, research revisions, and manual rendering comparison protocol.
- [x] Local verification. All 131 Vitest tests and 27 signed-out Playwright checks passed, along with TypeScript, ESLint, and the production build using the documented Windows sandbox settings. The production dependency audit returned zero advisories. Desktop and 375px dark-mode login screenshots were inspected. Login also passed keyboard focus and overflow checks in landscape and with reduced motion enabled.
- [ ] Live Supabase Auth/Storage/PostgREST and Gemini account verification. A disposable invited Supabase account, project credentials, and an eligible Gemini key are needed.
- [ ] Verify performance on physical mobile hardware and run the external-render A/B/C/D evaluation. Local worker timings and the comparison protocol are in [Vision evaluation](VISION-EVALUATION.md).

- [x] Hybrid rendering: per-request method routing (plan styling, 3D reference, sheet, prompt) and deterministic failure diagnosis with a method switch after repeated geometry failures. 182 unit tests, lint, typecheck and build pass. Signed-in UI not browser-checked here (no live Supabase).

## Production-readiness pass

- Vision keeps the original request through AI resolution and checks it during AI wording refinement. Confirmed project measurements take precedence over conflicting extracted dimensions. Hidden questions no longer spend the normal question allowance, and resolution ignores inapplicable saved answers.
- Multi-image analysis prepares each image in sequence. A failed Gemini correction no longer writes an image record or uses private storage. Account exports stream JSON, with a regression test above Vercel's fixed-response threshold.
- The deployment guide covers Free-plan email restrictions and administrator-provisioned accounts. Live browser checks include all three viewport journeys when Gemini is explicitly enabled and a two-account isolation check when both disposable accounts are configured.
- A single synthetic elevation comparison showed the same visible geometry outcomes for ordinary and manually compiled prompts. See [Vision evaluation](VISION-EVALUATION.md).

## Hand-drawn input (2026-12-03)

- [x] Local sketch preparation (surroundings, ruled lines, perspective page warp), duplicate fingerprints, up to four sources, sketch-aware analysis schema and prompts, a reviewable sketch model with curved outlines, and multi-reference verification.
- [x] The four supplied notebook photos (`tests/fixtures/sketches`, opt-in `VITEST_EVAL=1 npx vitest run`) gave these results:
  - Rules were detected in all four, at 38–45 px spacing, in about 1–2.5 s at 1200 px.
  - The plan-a/plan-b pair scored 16 ("same drawing"); other pairs scored 24–28.
  - Inspected outputs keep the art-room circle, toilet blocks, classrooms, curved stairs and labels.
  - Faint dashed rule residue remains in blank areas, and the vertical margin line is kept.
  - No page corners were found (the sheets run off the frame), so the surroundings are blanked rather than warped.
- [x] Signed-in browser check on the local Supabase stand-in at 390 px (`tests/mock-supabase/sketch-upload-check.mjs`): four uploads, the "Same drawing as 1" notice, the "Cleaned sketch" asset, and no overflow.
- [ ] **Not verified: live Gemini analysis of the sketches.** No API key was available. Label reading, room identification, curved-shape extraction, multi-view association, clarification efficiency and rendering fidelity are untested against the model. The sketch-model tests use a hand-written analysis fixture, not model output. The Sketch model panel appears only after an analysis, so it has not been seen in a browser.
- [ ] More diverse real sketches beyond these four (one school project, one hand) to check for overfitting.
