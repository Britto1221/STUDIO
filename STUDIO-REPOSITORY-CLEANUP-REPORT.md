# Studio Repository Cleanup Report — Phase 3A

Date: 2026-12-22  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

## Summary

Phase 3A applied **minimal, surgical, zero-risk fixes** to repository tooling and defense-in-depth tool security while preserving all 139 pre-existing uncommitted tracked modifications and all existing Studio functionality. No product features, database schemas, or production AI model routing were changed.

## Files Modified

| File | Change | Reason |
| --- | --- | --- |
| [tsconfig.json](file:///c:/prompt-enhancer/tsconfig.json) | Added exclusions for `.worktrees`, `.tools`, `studio-pascal`, `studio-autonomy-benchmark`, `studio-quality-benchmark`, `studio-repair-experiments`, and `studio-production-benchmark`. | Prevented `tsc --noEmit` from scanning 185k+ files in nested worktrees/benchmarks (fixed previous 2 GB OOM / timeout). |
| [eslint.config.mjs](file:///c:/prompt-enhancer/eslint.config.mjs) | Added matching `globalIgnores` for `.worktrees/**`, `.tools/**`, `studio-pascal/**`, and benchmark directories. | Stopped `npm run lint` from crawling non-application worktrees and benchmark artifacts. |
| [src/lib/vision/tools.ts](file:///c:/prompt-enhancer/src/lib/vision/tools.ts) | Added server-only `allowConfirmedOverride?: boolean` on `ArchitecturalToolContext`; stripped model-supplied `acknowledge` inside `apply_targeted_correction` unless `ctx.allowConfirmedOverride` is explicitly set. | Defense-in-depth fix for Security Finding A-02 so direct callers of `executeArchitecturalTool("apply_targeted_correction", ...)` cannot silently override confirmed architecture. |
| [src/lib/agent/tool-orchestrator.ts](file:///c:/prompt-enhancer/src/lib/agent/tool-orchestrator.ts) | Propagated `allowOverride` (`actor === "user" && Boolean(auth.userConfirmedOverride)`) to `ctx.allowConfirmedOverride` inside a `try/finally` block around `executeArchitecturalToolAsync()`. | Keeps the Phase 1–2 orchestrator aligned with the new `tools.ts` guard while restoring prior context state. |

> Note: `git diff --stat -- tsconfig.json eslint.config.mjs src/lib/vision/tools.ts` shows `3 files changed, 383 insertions(+), 71 deletions(-)` because `src/lib/vision/tools.ts` already contained substantial pre-existing uncommitted work prior to Phase 3A (left intact).

## Files Removed

**None.** No files were deleted. Candidate unreferenced files (`src/features/dashboard/*`, `src/features/vision/questions.tsx`, `src/components/chat/mascot.tsx`) and large untracked benchmark folders (`studio-*-benchmark/`, `.worktrees/`, `studio-*-test.json`) were left intact and documented in [STUDIO-REPOSITORY-AUDIT.md](file:///c:/prompt-enhancer/STUDIO-REPOSITORY-AUDIT.md) for explicit user confirmation before removal.

## Dependencies Removed or Changed

**None.** `package.json` and `package-lock.json` were not modified.
- `npm ls --depth=0` exited `0` (reproducible tree verified).
- `npm audit` reported **0 vulnerabilities**.
- Identified unused runtime dependencies (`konva`, `react-konva`) — zero references in `src/`, `tests/`, `scripts/`, or configs, and no transitive dependents (`npm ls konva react-konva`). Left untouched pending approval to remove.

## Problems Fixed

1. **Full-repo TypeScript OOM / timeout (`A-01`):** Fixed by excluding `.worktrees/`, `.tools/`, `studio-pascal/`, and benchmark trees from `tsconfig.json` and `eslint.config.mjs`. Full-repository `npx tsc --noEmit` now completes cleanly in **1m21s (`EXIT_TSC=0`)**.
2. **Direct-caller `acknowledge` bypass (`A-02`):** Fixed in `src/lib/vision/tools.ts` and propagated from `src/lib/agent/tool-orchestrator.ts`.

## Remaining Issues (Documented, Not Modified in Phase 3A)

1. **Database-level atomic USD budget reservation (`A-03`):** Active migrations have no server-side `$3.00` cap; requires a justified Supabase migration plan before live autonomous rollout.
2. **2 genuine pre-existing test failures (`A-09`):** `tests/unit/chat/drawing-continuation.test.ts` (`later turn true`) and `tests/unit/vision/benchmarks.test.ts` (`B-multistorey`) — see [STUDIO-QUALITY-BASELINE.md](file:///c:/prompt-enhancer/STUDIO-QUALITY-BASELINE.md).
3. **No CI/CD workflow files (`A-12`):** Consider adding GitHub Actions for `tsc --noEmit`, `npm run lint`, and `npm test`.
4. **Unused packages (`konva`, `react-konva`) and unreferenced UI modules (`features/dashboard/*`, `features/vision/questions.tsx`):** Awaiting confirmation before removal.
5. **Untracked workspace clutter:** `.worktrees/` (185,880 files on disk) and `studio-*-benchmark/` directories.
