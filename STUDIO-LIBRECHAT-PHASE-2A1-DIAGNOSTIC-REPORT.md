# STUDIO — LIBRECHAT PHASE 2A.1: VITE BUILD DIAGNOSTIC & RECOVERY REPORT

## 1. Decision: **`NO-GO`**
- `librechat-data-provider@0.7.7` builds cleanly (`EXIT_DP_BUILD=0`).
- `@librechat/frontend@v0.7.7` (`vendor/librechat/client`) stalls during `vite v6.1.0` `transforming...` on Windows after CSS font resolution, and WSL2 Ubuntu lacks Linux `npm` (`/usr/bin/node` only).
- Studio's `/app` route (`LibreChatStudioShell`) remains untouched.

---

## 2. Root Cause & Supporting Evidence
1. **Missing `uuid` in `client/package.json`:** `client/src/hooks/Chat/useChatFunctions.ts` imports `uuid`, which is hoisted from `api/` in LibreChat's full monorepo. Installing only `packages/data-provider` + `client` omitted `uuid` (`EXIT_CLIENT_BUILD=1`: `Rollup failed to resolve import "uuid"`).
2. **`--legacy-peer-deps` conflict:** `client/package.json` resolves `vite@6.4.6` (`^6.1.0`) while `vite-plugin-node-polyfills@0.17.0` declares `peer vite@"^2.0.0 || ^3.0.0 || ^4.0.0 || ^5.0.0"`.
3. **Vite `transforming...` stall (`vite-diag-err.log`):**
   - `DEBUG=vite:*` (`task-3549`) logged `vite:resolve ... $fonts/roboto-mono-latin-400-italic.woff2` at `07:37:51.009Z`, followed by zero further `vite:resolve` events for 20+ seconds while `node` spun CPU (`206.8s` CPU / `410.9 MB` RAM in `task-3517`).
   - `client/dist/` was not emitted.

---

## 3. Commands Executed & Exit Codes
| Command | Exit Code | Notes |
|---|---|---|
| `git -C vendor/librechat rev-parse HEAD` | `0` | `4d04904af36734f3e6703cfb61c183929f9de560` (`v0.7.7`) |
| `npm --prefix vendor/librechat install --workspace=packages/data-provider --workspace=client` | `0` | `EXIT_WS_INSTALL=0` |
| `npm --prefix vendor/librechat run build:data-provider` | `0` | `EXIT_DP_BUILD=0` |
| `npm --prefix vendor/librechat/client run build:ci` (before `uuid`) | `1` | `Rollup failed to resolve import "uuid"` |
| `npm --prefix vendor/librechat/client install uuid --no-save --legacy-peer-deps` | `0` | Resolved missing `uuid` |
| `npm --prefix vendor/librechat/client run build` (`NODE_OPTIONS=--max-old-space-size=4096`) | `CANCELLED` | Stalled in `transforming...` |
| `wsl -e bash -lc "export PATH=/usr/local/bin:/usr/bin:/bin; ... npm install ..."` | `1` | `bash: line 1: npm: command not found` (`/usr/bin/node` present, `npm` absent in WSL2) |

---

## 4. Remaining Blockers & Next Step
1. Install `npm` inside WSL2 Ubuntu (`sudo apt-get install npm` or `nvm`) to run the Linux Vite build cleanly, **or** isolate the stalling plugin in `vendor/librechat/client/vite.config.ts` (`VitePWA` / `sourcemapExclude` / `nodePolyfills`).
2. Keep Studio's `/app` (`LibreChatStudioShell`) active until `vendor/librechat/client/dist` builds and passes independent static-serve + Playwright verification.
