# Studio — Reference UI Analysis

## Component Provenance & Mismatch Audit

1. **Upstream LibreChat v0.7.7 Components Preserved:**
   - `Root.tsx`, `Nav.tsx`, `MobileNav.tsx`, `NewChat.tsx`, `AccountSettings.tsx`, `Conversations`, `SearchBar`, `Landing.tsx`, `Header.tsx`, `EndpointsMenu.tsx`, `Footer.tsx`, `Markdown.tsx`, `mobile.css`, `style.css`.
2. **Studio Additions:**
   - `StudioNavLinks.tsx` (7 Studio nav destinations + `S Studio` badge), `StudioPages.tsx` (`Projects`, `Artifacts`, `Creations`, `References`, `Settings`), `studio-theme.css` (design tokens), `Markdown.tsx` artifact preview card link, `/api/librechat-fe/*` routes, `/embed/artifacts/[id]`.
3. **Identified & Resolved Mismatches:**
   - **Drawer Width at 710px Reference:** `Nav.tsx` hardcoded `320px` (45% of `710px`). Updated to `clamp(260px, 66vw, 468px)` (`468px` = 66% at `710px`).
   - **Broken Avatar in Drawer Footer:** `AccountSettings.tsx` rendered an unguarded `<img>` when `avatarSrc` failed to load. Added `onError` + initials fallback (`bg-[#27352D] text-[#F7F6F0]`).
   - **Mobile Header Safe Area:** `MobileNav.tsx` lacked `pt-[env(safe-area-inset-top)]` and bottom border; updated to `min-h-[48px]` with safe-area padding.
   - **StudioPages Dark Mode:** Added `min-w-0 overflow-x-hidden` and `dark:bg-gray-800 dark:text-gray-100` across `Artifacts`, `Creations`, `References`, and `Settings`.
   - **Design Measurements Verified:** Drawer width at `710px`: `468px` (`~66%`); Mobile header height: `48px`; Page background (Studio pages): `#F7F6F0`; Active pill: `#27352D` with `#F7F6F0` text.
