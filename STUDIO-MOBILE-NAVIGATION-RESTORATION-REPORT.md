# Studio — Mobile Navigation Restoration Report

## Root Cause & Fix

1. `vendor/librechat/client/src/components/Nav/Nav.tsx` previously checked `useMediaQuery('(max-width: 768px)')` while `MobileNav.tsx` used Tailwind `md:hidden` (`>= 768px`), leaving `768px` tablet viewports without either a mobile hamburger or an open sidebar.
2. When transitioning from desktop (`navVisible: true` in `localStorage`) to mobile, the drawer remained open over mobile content.
3. Fixed `Nav.tsx` to use `(max-width: 767px)`, auto-close on mobile (`setNavVisible(false)`), restore sidebar when transitioning back to desktop/tablet (`wasSmallScreenRef`), and set `aria-hidden={!navVisible}` + `pointerEvents: navVisible ? 'auto' : 'none'`.
4. Removed the custom mobile bottom bar from `Root.tsx` so LibreChat's native mobile drawer is used exclusively.

## Verification
Verified in Playwright (`tests/e2e/librechat-reference-video.spec.ts`) across `390×844`, `430×932`, `768×1024`, and `1440×900`:
- Closed drawer (`aria-hidden="true"`), open drawer (`aria-hidden="false"`), auto-close on route selection, and zero overlap on `/c/projects` (`mobile-390-drawer-closed.png`, `mobile-390-drawer-open.png`, `mobile-390-projects.png`).
