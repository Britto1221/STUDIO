# STUDIO — LIBRECHAT PHASE 2A.2: REPRODUCIBLE LINUX WORKSPACE BUILD REPORT

## 1. Decision: **`GO`** (Reproducible Linux Build Verified; `/app` Remains Untouched Pending Phase 3 Static Serve & Compatibility Adapters)

---

## 2. Linux Environment & Tooling (WSL2 Ubuntu)
- **Kernel/Distro:** WSL2 Ubuntu
- **Node.js:** `/usr/bin/node` (`v22.22.1`)
- **User-Space npm:** `npm@10.9.2` bootstrapped into `/tmp/npm-cli` from `https://registry.npmjs.org/npm/-/npm-10.9.2.tgz` without `sudo` or system changes.
- **Native Linux Filesystem:** Built on Linux-native ext4/tmpfs (`/tmp/lc-wsl`), avoiding Windows 9P/NTFS overhead.

---

## 3. Upstream Workspace Installation & Provenance
- **Pinned Commit:** `4d04904af36734f3e6703cfb61c183929f9de560` (`danny-avila/LibreChat` `v0.7.7`, MIT License)
- **Workspaces Installed:** `packages/data-provider` + `client` (`1681 packages in 34s`, `EXIT=0`)
- **`uuid` Resolution:** `client/src/hooks/Chat/useChatFunctions.ts` imports `uuid` (hoisted from `api/` in upstream's full monorepo); resolved in `client` with `npm install uuid --no-save --legacy-peer-deps` (`1 package in 3s`, `EXIT=0`) due to `vite@6.4.6` vs `vite-plugin-node-polyfills@0.17.0` (`peer vite ^2..5`).

---

## 4. Build Commands, Exit Codes & Verified Artifacts (`task-3605`, `Exit 0`, `3m 27s`)
1. `npm run build:data-provider`: **Exit 0** (`librechat-data-provider@0.7.7` built via Rollup)
2. `NODE_OPTIONS="--max-old-space-size=4096" npm run build` (in `client/`): **Exit 0** (`vite v6.1.0`, `5233 modules transformed`, `✓ built in 2m 9s`)
3. **Generated `dist/` Artifacts:**
   - `dist/index.html` (`3.03 kB`)
   - `dist/assets/index.SIIOIn2s.js` (`1,169.75 kB`)
   - `dist/assets/index.DNzYTKH6.css` (`193.01 kB`)
   - `dist/assets/vendor.CLhiGGL6.js` (`3,088.83 kB`), `locales.DPWvdfYn.js` (`853.90 kB`), `radix-ui.DNvyx7cH.js` (`140.81 kB`), `tanstack-vendor.DqvX4Wol.js` (`109.29 kB`), `framer-motion.1s4FK8-r.js` (`112.65 kB`), `headlessui.D7OPJtwy.js` (`82.29 kB`), `markdown_highlight`, `markdown_large`
   - `dist/assets/fonts/*` (`Inter-*.woff2`, `roboto-mono-latin-*.woff2`)
   - `dist/sw.js`, `dist/workbox-4c320e2c.js`, `dist/manifest.webmanifest`
4. **Backend Isolation:** Zero Express `api/`, Mongoose, MongoDB, or Docker dependencies required.

---

## 5. Remaining Note
- Because `/tmp` in WSL2 is non-persistent across VM idle resets, the next phase should build into persistent `~/lc-wsl` and copy `dist/` to `vendor/librechat/client/dist` (or `public/librechat/`) for same-origin static serving and Playwright verification.
- `/app` (`LibreChatStudioShell`) remains untouched.
