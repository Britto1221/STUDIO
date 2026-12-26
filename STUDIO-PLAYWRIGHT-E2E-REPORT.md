# STUDIO — Playwright E2E Report

Date: 2026-12-22
Suite: synthetic Playwright tests against `.next-synthetic` (build `7eCe7dyB9nPRl5tybsd6h`) and the isolated mock Supabase (PGlite).

This report has two parts:
- **Phase 3C.1 (current):** stabilised test infrastructure, reporting, and the first reproducible full-suite baseline. **120 tests: 75 passed, 45 skipped, 0 failed, 0 interrupted, 0 flaky.**
- **Phase 3C (historical):** recovery and diagnosis of the earlier failed run (4 failures, all timing/contention).

---

# Part 1 — Phase 3C.1: Reproducible E2E Baseline

## 1.1 Infrastructure changes

### The contention problem
- Desktop, tablet and mobile projects ran as parallel Playwright workers.
- All workers shared **one** mock Supabase process backed by PGlite, which has **one connection**. `tests/mock-supabase/server.mjs` already serialises every query with its `exclusive()` queue.
- The same process also serves the production Next.js app. Heavy WebGL tests in other workers delayed database work and server actions past Playwright's default timeouts (5 s expectation, 30 s test).

### Options evaluated
| Option | Finding | Decision |
| --- | --- | --- |
| Reduce worker count to 1 | Playwright runs tests from all projects one at a time through one worker. The single DB connection is never shared concurrently. No build or app change. | **Chosen.** Set in `playwright.config.ts`: `workers: synthetic ? 1 : undefined`. |
| Run browser projects sequentially | Playwright has no separate "projects sequentially" switch; using one worker (or three `--project` runs) is how it is done. One worker also keeps the mock DB state consistent across projects. | Covered by the chosen option. |
| Isolated mock database per project | The mock Supabase URL (`http://127.0.0.1:48329`) is compiled into the app build (CSP and route manifest). Per-project databases would need a separate build or proxy per project and extra complexity. | Rejected for now; see limitations. |
| Database request handling | Mock server already serialises every transaction on the single PGlite connection with one `begin`/`commit` per data request. No defect found; left unchanged. | No change needed. |

### Files changed
1. **`playwright.config.ts`**
   - `workers: synthetic ? 1 : undefined` — sequential execution for synthetic runs; live runs keep Playwright defaults.
   - Added dedicated report directory `REPORT_DIR = process.env.E2E_REPORT_DIR ?? "test-results/phase-3c1-baseline"`.
   - `outputDir: "${REPORT_DIR}/artifacts"` — test outputs, screenshots, traces and videos. Earlier evidence in `test-results/phase-3c/` and `test-results/phase-3c-rerun/` is outside this directory and is not deleted.
   - Reporters: `list`, `json` (`${REPORT_DIR}/report.json`), `html` (`${REPORT_DIR}/html-report`, `open: "never"`).
   - `use`: `screenshot: "only-on-failure"`, `trace: "retain-on-failure"` (already set), `video: "retain-on-failure"`.
   - Unchanged: action timeout 15 s, default expect timeout 5 s, `retries: 0`, `fullyParallel: false`, project viewports, webServer.
2. **`tests/e2e/studio.spec.ts`** — removed unconditional `trace/screenshot/video: "off"` override. It stays off only when `E2E_LIVE=1` because live runs use a supplied disposable account and should not write credentials to artifacts.
3. **`tests/e2e/architectural-construction.spec.ts`** — removed `trace/screenshot/video: "off"` override (kept its launch options).
4. **`tests/e2e/architecture-layout.spec.ts`** — removed `trace/screenshot/video: "off"` override.

No application code, assertion, app timeout or test skip condition was changed. No new dependency was added.

## 1.2 Complete suite run (baseline)

Command (existing synthetic build reused, no rebuild):
```
E2E_SYNTHETIC_BUILD_ID=7eCe7dyB9nPRl5tybsd6h npx playwright test
```
Log saved to `test-results/phase-3c1-baseline/run.log`. Exit code: **0**.

| Metric | Count |
| --- | --- |
| Discovered (`playwright test --list` = report total) | **120** |
| Executed (ran a test body) | **75** |
| Passed | **75** |
| Failed | **0** |
| Skipped (skip guards, not executed) | **45** |
| Interrupted | **0** |
| Flaky / retried | **0** (retries disabled) |
| Duration | **897.7 s (14 min 58 s)** |
| Start time (report) | 2026-12-22T17:57:29.828Z |

These counts come from the JSON report written by this run (`stats.expected`, `stats.skipped`, `stats.unexpected`, `stats.flaky`), not from `.last-run.json`.

### Results per browser project
| Project | Discovered | Executed / Passed | Skipped |
| --- | --- | --- | --- |
| desktop | 40 | **36** | 4 |
| tablet | 40 | **19** | 21 |
| mobile | 40 | **20** | 20 |
| **Total** | **120** | **75** | **45** |

No test failed in any project, so no trace, screenshot or video was retained for this run. The 17 artifact folders under `test-results/phase-3c1-baseline/artifacts/` contain the normal files written by passing tests (exports/PDF/PNG etc.).

### Every skipped test and its skip condition
All skips are declared `test.skip(...)` guards in the spec files; none is an execution failure. Reasons below are copied from the JSON report annotations.

| Skip reason (annotation) | Count | Tests / projects | Skip condition |
| --- | --- | --- | --- |
| Uses the local authored cinema fixture. | 2 | `architectural-construction.spec.ts:60` "composes a jury sheet from the authored multiplex cinema model" — tablet, mobile | `!local \|\| project.name !== "desktop"` |
| Four desktop fixtures and one mobile fixture against the isolated stand-in. | 9 | `architectural-construction.spec.ts:87` "constructs and exports the … reference fixture" (conventional, curved, organic, multistorey, freeform) — all 5 skipped on tablet; 4 skipped on mobile (freeform runs on mobile) | `!local \|\| project.name === "tablet" \|\| (mobile && fixture.id !== "freeform")` |
| Uses the isolated provider on desktop. | 2 | `architectural-construction.spec.ts:152` "builds and exports a conceptual model from a written idea" — tablet, mobile | `!local \|\| project.name !== "desktop"` |
| Uses an isolated construction response. | 2 | `architectural-construction.spec.ts:172` "builds and edits a reusable construction program in the model viewer" — tablet, mobile | `!local \|\| project.name !== "desktop"` |
| Run explicitly on a WebGPU-capable browser host. | 3 | `architectural-construction.spec.ts:307` "renders and exports a path-traced freeform building" — desktop, tablet, mobile | `!local \|\| project.name !== "desktop" \|\| E2E_RENDER_STILL !== "1"`; `E2E_RENDER_STILL` is unset |
| Use two disposable accounts and E2E_LIVE_ISOLATION=1 on a test project. | 3 | `live-isolation.spec.ts:14` "live authenticated users are isolated in PostgREST and private Storage" — desktop, tablet, mobile | `project.name !== "desktop" \|\| E2E_LIVE_ISOLATION !== "1"`; synthetic config sets `E2E_LIVE_ISOLATION=0` |
| Local synthetic account only. | 10 | `monument-chat.spec.ts:6` — 5 monument tests (Red Fort, Taj Mahal, Charminar, Qutub Minar, Hawa Mahal) on tablet and mobile | `E2E_LIVE === "1" \|\| project.name !== "desktop"` |
| Requires a saved live evaluation payload and the isolated desktop browser. | 3 | `presentation-sheets.spec.ts:19` "exports a jury sheet from a live evaluation model" — desktop, tablet, mobile | `!artifactPath \|\| E2E_LIVE === "1" \|\| project.name !== "desktop"`; `E2E_EVAL_MODEL_PATH` is unset |
| Uses an authored model in the isolated desktop browser. | 2 | `presentation-sheets.spec.ts:98` "exports two named floor plans and the roof-off view with the incomplete-design label" — tablet, mobile | `E2E_LIVE === "1" \|\| project.name !== "desktop"` |
| Local synthetic account and desktop only. | 2 | `presentation-sheets.spec.ts:189` "creates a sheet in Vision and downloads its PNG and PDF" — tablet, mobile | `E2E_LIVE === "1" \|\| project.name !== "desktop"` |
| The exported file is independent of viewport size. | 2 | `presentation-sheets.spec.ts:235` "rasterises the sheet, including an uploaded image, to a high-resolution PNG" — tablet, mobile | `project.name !== "desktop"` |
| The print document is independent of the viewport. | 2 | `presentation-sheets.spec.ts:284` "exports a single page for every specified physical sheet size and orientation" — tablet, mobile | `project.name !== "desktop"` |
| Set E2E_GEMINI=1 to run the live Gemini journey. | 3 | `studio.spec.ts:235` "analyses an elevation and generates a correction for a removed window" — desktop, tablet, mobile | `E2E_GEMINI !== "1"`; synthetic config sets `E2E_GEMINI=0` |
| **Total skipped** | **45** | | |

Per-project skip totals: desktop 4 (path-traced 1, live isolation 1, live evaluation payload sheet 1, Gemini journey 1); tablet 21 (architecture 9, live isolation 1, monument 5, presentation sheets 5, Gemini 1); mobile 20 (architecture 8, live isolation 1, monument 5, presentation sheets 5, Gemini 1).

## 1.3 Failure handling
- **This run had no failures** (`unexpected: 0`), so there were no failure traces, screenshots or videos to inspect and no selective reruns were needed.
- Failure recording is now configured (`screenshot: only-on-failure`, `trace: retain-on-failure`, `video: retain-on-failure`), but it was **not exercised** by this run because every executed test passed.
- The earlier 4 failures from Phase 3C are kept as historical evidence only; their original artifacts are untouched (see Part 2).

## 1.4 Evidence paths
| Evidence | Path |
| --- | --- |
| JSON report (all 120 tests, statuses, skip annotations, durations) | `test-results/phase-3c1-baseline/report.json` |
| HTML report (`open: "never"`; view with `npx playwright show-report test-results/phase-3c1-baseline/html-report`) | `test-results/phase-3c1-baseline/html-report/index.html` |
| Terminal list-reporter log with final summary and exit code | `test-results/phase-3c1-baseline/run.log` |
| Per-test outputs from this run | `test-results/phase-3c1-baseline/artifacts/` |
| Preserved Phase 3C failed run evidence (untouched) | `test-results/phase-3c/` |
| Preserved Phase 3C selective rerun evidence (untouched) | `test-results/phase-3c-rerun/` |

## 1.5 Remaining limitations
1. **Failure artifacts were not exercised.** The baseline passed fully, so no failure screenshot, trace or video was generated. Their configuration is verified by the config only. Run a deliberately failing test only if you want to confirm capture; do not weaken assertions in the suite.
2. **Sequential execution is slower.** One worker fixes the contention at the cost of runtime: 75 tests took about 15 minutes. A future improvement is one mock DB per project, which needs a per-project mock URL and build; the current app build has `127.0.0.1:48329` compiled into its CSP and manifest.
3. **Conditional skips still limit coverage.** Live isolation, live Gemini, path-traced rendering and live evaluation sheets are skipped by design under the synthetic config (see table). They need explicit env flags and, for live runs, a disposable account/host.
4. **No application change was made or required by this run.** Application timeouts and assertions were not changed.
5. **HTML report is local only.** It is not hosted and not committed (`test-results/` is gitignored).

---

# Part 2 — Phase 3C Recovery Record (historical, unchanged)

## 2.1 Recovered evidence from the failed 120-test run
| Evidence | Status | Location / note |
| --- | --- | --- |
| JSON report | **Not available** | `reporter: [["list"]]` only at that time. |
| HTML report | **Not available** | No HTML reporter configured. |
| Terminal log | **Not recoverable** | `list` reporter wrote to stdout only; no log was saved. |
| `.last-run.json` | **Recovered** | `test-results/phase-3c/.last-run.json` — `status: "failed"`, 4 failed test IDs. |
| Test result folders | **Recovered (21)** | `test-results/phase-3c/` — 17 pass folders, 4 failure folders. |
| Error context snapshots | **Recovered (4)** | `error-context.md` in the 4 failure folders. |
| Traces | **Recovered (2 of 4)** | `chat-shell…-tablet/trace.zip`, `workspace-journal…-desktop/trace.zip`; the 2 `studio.spec.ts` failures had trace off. |
| Screenshots / video | **Not available** | Not enabled; some specs also set them off. |

**Did the original run complete?** Yes. `.last-run.json` has `status: "failed"` (not `"interrupted"`), lists 4 failed tests, and was written after the last test output folder. No test was recorded as interrupted or never started.

## 2.2 Original counts (partly inferred)
| Metric | Count | Basis |
| --- | --- | --- |
| Discovered | 120 (40 desktop / 40 tablet / 40 mobile) | `playwright test --list` |
| Executed | 75 (inferred) | 120 minus 45 conditional skips from skip guards |
| Passed | 71 (inferred) | 75 minus 4 recorded failures |
| Failed | 4 (recorded) | `.last-run.json` and 4 failure folders |
| Skipped | 45 (inferred) | Skip guards; counts later confirmed in the Phase 3C.1 baseline |
| Interrupted / never started | 0 | Completed run |

The passed/skipped split of the original run itself is not recoverable because no JSON/HTML report or log was saved. The Phase 3C.1 baseline now records exact counts.

## 2.3 Original 4 failures (all passed standalone on the same build)

| # | Test | Project | Exact error | Trace / DOM evidence | Classification |
| --- | --- | --- | --- | --- | --- |
| 1 | `chat-shell.spec.ts:4` navigates, renames and reopens a conversation with its draft | tablet | `Test timeout of 30000ms exceeded.` / `page.goto … navigating to "http://127.0.0.1:48330/app/references", waiting until "load"` | Earlier RSC requests returned 200; final document request aborted at 30 s. Last frame showed Creations page correctly rendered. | Timing / resource contention |
| 2 | `studio.spec.ts:77` creates a project, attaches a calculation and exports a protected rendering package | desktop | `toHaveURL` expected `/\/app\/vision\/[0-9a-f-]{36}$/`, received `/app/vision?project=…`; timeout 5000 ms | Vision form button `"Creating…" [disabled]`, no error notice. Insert succeeded. | Timing / resource contention |
| 3 | `studio.spec.ts:77` (same test) | tablet | Same `toHaveURL` 5 s timeout, received `/app/vision?project=…` | Same pending `"Creating…"` state. | Timing / resource contention |
| 4 | `workspace-journal.spec.ts:5` reopens a project journal with its tasks, milestone, notes, feedback and file | desktop | `toHaveURL` expected `/\/app$/`, received `/login`; timeout 5000 ms | Login page `"Working…" [disabled]`; trace shows `POST /login` returned 200, last frame blank during navigation. | Timing / resource contention |

No failure was an application defect, broken browser interaction, mock Supabase defect, environment configuration issue, or interrupted execution. Shared root cause: three parallel projects sharing one single-connection PGlite mock plus the app server, exceeded default timeouts.

## 2.4 Selective reruns (Phase 3C)
Each failed test passed alone against the same `.next-synthetic` build, with unchanged assertions and separate output folders.

| Test | Project | Result | Duration |
| --- | --- | --- | --- |
| `workspace-journal.spec.ts:5` | desktop | PASS | 18.6 s |
| `chat-shell.spec.ts:4` | tablet | PASS | 11.9 s |
| `studio.spec.ts:77` | desktop | PASS | 26.5 s |
| `studio.spec.ts:77` | tablet | PASS | 25.9 s |

Rerun evidence: `test-results/phase-3c-rerun/{journal-desktop,chat-shell-tablet,studio-desktop,studio-tablet}/`.

---

## Preservation
- Original artifacts in `test-results/phase-3c/` and `test-results/phase-3c-rerun/` were not modified or deleted.
- Phase 3C.1 run evidence is in `test-results/phase-3c1-baseline/`.
- No deployment, paid AI call, production data change, assertion change, application timeout change or unrelated feature was made.
