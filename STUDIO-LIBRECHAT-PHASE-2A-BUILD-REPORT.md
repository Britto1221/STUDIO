# STUDIO — LIBRECHAT PHASE 2A BUILD REPORT

## 1. Exact Commands & Exit Codes
| Step | Command | Exit Code | Result |
|---|---|---|---|
| Upstream checkout | `git -C vendor/librechat checkout 4d04904af36734f3e6703cfb61c183929f9de560` | `0` | `v0.7.7` sparse-checkout (`client/`, `packages/data-provider/` only) |
| Workspace install | `npm --prefix vendor/librechat install --workspace=packages/data-provider --workspace=client` | `0` | Installed `packages/data-provider` & `client` without `api/` |
| `data-provider` build | `npm --prefix vendor/librechat run build:data-provider` | `0` | Built `vendor/librechat/packages/data-provider/dist` cleanly |
| `client` missing `uuid` fix | `npm --prefix vendor/librechat/client install uuid --no-save --legacy-peer-deps` | `0` | Needed because `uuid` was hoisted from `api/` in upstream monorepo, and `vite@6.4.6` conflicts with `vite-plugin-node-polyfills@0.17.0` peer dep (`vite ^2..5`) |
| `client` Vite build | `npm --prefix vendor/librechat/client run build` (`NODE_OPTIONS=--max-old-space-size=4096`) | `CANCELLED` (stalled) | Stalled in `vite v6.1.0` `transforming...` on Windows; `client/dist/` was not produced |

## 2. Status & Next Action
- **Production `/app` route:** Untouched (`LibreChatStudioShell` remains active and passing).
- **Decision:** **`NO-GO`** for switching `/app` to `vendor/librechat/client/dist` until the Windows `vite build` transform stall (likely `vite-plugin-pwa` / `node-stdlib-browser` polyfills in `client/vite.config.ts`) is isolated.
