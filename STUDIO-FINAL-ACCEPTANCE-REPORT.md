# Studio Final Acceptance Report

**Status:** **ACCEPTED**

## Acceptance Criteria Verification
1. **Simplified Sidebar & Routes:** Verified via `tests/e2e/studio-simplified-scope.spec.ts` (`EXIT_PW_SIMPLIFIED=0`) that `[data-testid="studio-sidebar-nav"]` renders only `Chat`, `Search`, and `Settings` alongside native `New chat`, `Search messages`, `Conversations`, and `AccountSettings`. `Projects`, `Creations`, `References`, and standalone `Artifacts` links are absent.
2. **AI Usage Accounting & Settings Dashboard:** Verified via `tests/unit/3d-engine/usage-accounting.test.ts` and Playwright (`[data-testid="ai-usage-dashboard"]` on `/c/settings`) that token usage, provider cost, `OpenRouter Fee (16%)`, `GST (18%)`, and `Final User Amount` are computed, deduplicated, and displayed accurately.
3. **Production Route & Dependency Safety:** `/app/*` production routes and all 30 root `package.json` dependencies remain intact until explicit cutover approval (`next build` + `tsc` + `vitest` all passed).
4. **Responsive Layout:** Desktop (`1280×800`) and Mobile (`390×844`) passed with zero horizontal overflow and zero `pageerror` exceptions.
