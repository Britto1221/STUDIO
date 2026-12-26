# Studio — Cleanup Candidates Final Disposition

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

> [!IMPORTANT]
> Only verified-disposable local artifacts (`debug.log`) and verified-unused direct dependencies (`konva`, `react-konva`) were removed. Nested Git repositories with uncommitted changes were **strictly preserved**.

## 1. Final Candidate Matrix

| Item | Type | Evidence & References | Classification | Final Disposition |
| --- | --- | --- | --- | --- |
| `konva` (`^10.12.0`), `react-konva` (`^19.3.2`) | npm deps | Zero imports in `src/`, `tests/`, `scripts/`, configs; confirmed absent in `package.json` | Proven unused | **REMOVED** (`EXIT_UNINSTALL=0`) |
| `debug.log` (55,805 bytes) | gitignored root log | Dec 3–7, 2026 Windows Chromium ANGLE/Vulkan/ReadPixels warnings; `secret_matches=0` | Reproducible | **REMOVED** (`Test-Path` → `False`) |
| `studio-pascal/` | nested Git repo | Branch `codex/studio`, **97 uncommitted/untracked entries**, 99,313 files on disk | Requires explicit approval | **RETAINED** (contains dirty uncommitted work) |
| `.worktrees/pascal-bun-1.4.4-clean/` | nested Git repo | Detached HEAD, **67 dirty entries** | Requires explicit approval | **RETAINED** (contains dirty uncommitted work) |
| `.worktrees/pascal-studio-benchmark/` | nested Git repo | Detached HEAD, **66 dirty entries** | Requires explicit approval | **RETAINED** (contains dirty uncommitted work) |
| `.worktrees/candidate-verification/` + logs | local worktree artifacts | Non-repo directory and `.log`/`.diff` files under `.worktrees/` (unregistered in `git worktree list`) | Development-only / Archive candidate | **RETAINED** (excluded from `tsc`/`eslint`) |
| `studio-autonomy-benchmark/` (171 top entries / 1,873 untracked) | benchmark evidence | Evaluation scripts, PNGs, zips, and reports | Development-only / Archive candidate | **RETAINED** (awaiting external archive approval) |
| `studio-quality-benchmark/` (42 top entries) | benchmark evidence | Fixture gallery, renders, reports | Development-only / Archive candidate | **RETAINED** (awaiting external archive approval) |
| `studio-repair-experiments/` (2 subdirs) | experiment evidence | `multi-room-architectural-intelligence`, `room-boundary-merge` | Development-only / Archive candidate | **RETAINED** (awaiting external archive approval) |
| `studio-production-benchmark/` (27 top entries) | benchmark evidence | Renders, reports, scripts | Development-only / Archive candidate | **RETAINED** (awaiting external archive approval) |
| Root `studio-luna-*.json` & `studio-sol-*.json` (8 files) | benchmark outputs | Test/eval JSON dumps (`262 B` to `2.91 MB`) | Development-only / Archive candidate | **RETAINED** (awaiting external archive approval) |
| `.tools/bun-v1.4.4/` | local toolchain binary | Local Bun executable for Pascal benchmark scripts | Development-only | **RETAINED** (excluded from `tsc`/`eslint`) |
| `src/features/dashboard/` (`actions.ts`, `dashboard-client.tsx`, `queries.ts`) | source module | Zero `git grep` matches in `src/` or `tests/` | Proven unused (pending approval) | **RETAINED** (awaiting explicit source-removal approval) |
| `src/features/vision/questions.tsx` | source module | Zero `git grep` matches in `src/` or `tests/` | Proven unused (pending approval) | **RETAINED** (awaiting explicit source-removal approval) |
| `src/components/chat/mascot.tsx` | source module | Imported by `tests/unit/chat/gen-ui.test.tsx:7` | Test-only | **RETAINED** |

## 2. Summary Counts
- **Dependencies removed:** `2` (`konva`, `react-konva` — 4 packages total with transitive deps).
- **Direct dependencies retained:** `30` (`dependencies`) + `16` (`devDependencies`), `0` vulnerabilities.
- **Files removed in this pass:** `1` (`debug.log`, gitignored).
- **Source files deleted:** `0` (safe archival/approval required before deleting unreferenced source files).
- **Nested dirty repos protected from deletion:** `3` (`studio-pascal`, `.worktrees/pascal-bun-1.4.4-clean`, `.worktrees/pascal-studio-benchmark`).
