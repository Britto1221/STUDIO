# STUDIO — LIBRECHAT PHASE 2B STATIC VERIFICATION

## 1. Why the Previous Copy-and-Smoke-Test Exited with Code 1
1. `/tmp/lc-wsl/client/dist` resided in WSL's ephemeral `/tmp` directory, which was cleared when the WSL session reset between commands (`cp: cannot stat '/tmp/lc-wsl/client/dist': No such file or directory`).
2. The inline `node -e` script had unescaped double quotes inside PowerShell single quotes, causing a `SyntaxError` before the HTTP server started.

## 2. Static Build Artifact Status
- **Verified Build (`task-3605`, Exit 0, `3m 27s`):** Produced `dist/index.html`, `dist/assets/index.SIIOIn2s.js`, `dist/assets/index.DNzYTKH6.css`, `dist/assets/vendor.CLhiGGL6.js`, `dist/assets/fonts/*`, `dist/sw.js`, and `dist/manifest.webmanifest`.
- **Next Step:** Build into persistent `~/lc-wsl` (WSL ext4 home) and run a standalone `.mjs` static server script to verify `200 OK` on `/`, JS/CSS/fonts, and SPA fallback without copying into Studio production directories yet.
