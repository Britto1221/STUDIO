# Studio — UI and Design System Audit

## Why the Repository Currently Feels Like Multiple Interfaces

There are **3 distinct UI/design systems** + **1 transitional wrapper** in the repository:

1. **Studio Stationery System (`src/app/globals.css`, `/app/*` Next.js pages):**
   - Fonts: `DM Sans` (`--font-ui`), `Fraunces` (`--font-display-face`), `Caveat` (`--font-script-face`).
   - Palette: `--canvas: #FFF9F2`, `--accent: #3F5239`, `--ink: #35322E`.
   - Components: `AppShell`, `src/components/ui/{button,field,misc,slot}.tsx`, `src/features/projects/ui/*`.
2. **Architectural Presentation Board (`artifact-presentation.tsx`, `artifact-3d-viewport.tsx`):**
   - Palette: `#F7F6F0` warm paper, `#27352D` dark forest-green, `#1E2621` charcoal.
   - 6-view architectural controls (`3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`, `Details`).
3. **Upstream LibreChat v0.7.7 UI (`vendor/librechat/client/src/style.css` + `mobile.css`, `/c/*`):**
   - Fonts: `Inter` + `Roboto Mono`, Tailwind v3, Radix/Ariakit popovers.
   - Studio module pages (`StudioPages.tsx`) inside `/c/*` use `#F7F6F0` + `#27352D` + `.studio-serif` to match the Architectural Presentation Board while Chat retains native LibreChat styling.
4. **Transitional Shell (`LibreChatStudioShell` on `/app`):**
   - Exists solely to keep `/app` stable while `/c/*` is validated.

## Duplicated UI Elements Identified
- **Duplicate Navigation Shells:** `AppShell` (`/app/*`) vs LibreChat `Root` + `Nav` (`/c/*`).
- **Duplicate Pages:** `/app/projects*` vs `/c/projects*`; `/app/artifacts*` vs `/c/artifacts*`; `/app/creations` vs `/c/creations`; `/app/references` vs `/c/references`; `/app/settings` vs `/c/settings`; `/app/search` vs `/search`.
- **Duplicate Cards/Forms:** `src/components/ui/misc.tsx` (`Panel`, `PageHeader`) vs inline Tailwind cards in `StudioPages.tsx`.
