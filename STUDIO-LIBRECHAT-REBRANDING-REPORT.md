# Studio — LibreChat Rebranding Report

## Visible Branding Updates

All visible LibreChat product references were replaced with Studio identity while preserving internal upstream package names (`librechat-data-provider`, `@librechat/frontend`) and API compatibility:

- **`vendor/librechat/client/index.html`:**
  - `<title>LibreChat</title>` → `<title>Studio</title>`
  - `<meta name="description" ...>` → `"Studio - AI Architectural & 3D Design Workspace"`
  - `<meta name="theme-color" ...>` → `"#27352D"`
  - Favicon & Apple touch icon → `/icon` and `/apple-icon`
- **`vendor/librechat/client/vite.config.ts` (PWA Manifest):**
  - `name` / `short_name`: `'Studio'`
  - `start_url`: `'/c/new'`
  - `background_color`: `'#F7F6F0'`, `theme_color`: `'#27352D'`
- **`vendor/librechat/client/src/components/Chat/Footer.tsx` & `src/app/api/librechat-fe/config/route.ts`:**
  - Removed `[LibreChat v0.7.7](https://librechat.ai) - Every AI for Everyone.`
  - Replaced with `Studio — AI Architectural & 3D Design Workspace`.
- **`src/app/api/librechat-fe/config/route.ts` (`Landing.tsx`):**
  - `appTitle: "Studio"`
  - `interface.customWelcome: "Welcome to Studio. Describe what you want to design."`
- **`vendor/librechat/client/src/components/Auth/AuthLayout.tsx`:**
  - Updated logo `src` to `/icon` and fallback `appTitle` to `'Studio'`.
- **`vendor/librechat/client/src/components/Nav/MobileNav.tsx` & `StudioNavLinks.tsx`:**
  - Compact Studio badge (`S Studio`) in sidebar and mobile header.

## Verification
Playwright (`tests/e2e/librechat-unified-ui.spec.ts`) asserted `toHaveTitle(/Studio/i)` and `not.toContainText(/LibreChat|Every AI for Everyone|v0\.7\.7/i)` on both desktop (`1280×800`) and mobile (`390×844`).
